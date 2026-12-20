"""Genogram graph building service for interactive family tree visualization."""

from __future__ import annotations

import io
import json
import uuid
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.document import Document
from app.models.family import Family
from app.models.person import Person
from app.models.relationship import FamilyMember, FamilyRelationship, HouseholdMembership
from app.services.file_security import generate_signed_file_url

_GENOGRAM_ENVELOPE_KEY = "__genogram_v1"
_MAX_GNO_XML_BYTES = 50 * 1024 * 1024  # 50MB decompressed limit


def _parse_meta_notes(raw: str | None) -> tuple[str, dict[str, Any]]:
    """Extract (plain_text_notes, metadata_dict) from a notes string."""
    if not raw:
        return "", {}
    stripped = raw.strip()
    if stripped.startswith("{"):
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, dict) and parsed.get(_GENOGRAM_ENVELOPE_KEY):
                text = parsed.get("text")
                meta = parsed.get("meta")
                return (
                    str(text) if text is not None else "",
                    dict(meta) if isinstance(meta, dict) else {},
                )
        except (ValueError, TypeError):
            pass
    return raw, {}


def _encode_meta_notes(text: str | None, meta: dict[str, Any] | None) -> str:
    """Encode human notes text + genogram metadata into JSON envelope string."""
    clean_text = text or ""
    clean_meta = {k: v for k, v in (meta or {}).items() if v is not None}
    if not clean_meta:
        return clean_text
    return json.dumps(
        {
            _GENOGRAM_ENVELOPE_KEY: True,
            "text": clean_text,
            "meta": clean_meta,
        }
    )


def _infer_generation(role: str | None) -> int:
    """Infer generational row (-1 Elder/Grandparent, 0 Parent/Guardian, 1 Child/Client, 2 Grandchild)."""
    r = (role or "").strip().lower()
    if any(k in r for k in ("grandparent", "grandmother", "grandfather", "elder", "kookum", "moshom", "kokum", "mosom")):
        return -1
    if any(k in r for k in ("grandchild", "grandson", "granddaughter")):
        return 2
    if any(k in r for k in ("parent", "mother", "father", "mom", "dad", "aunt", "uncle", "guardian", "caregiver", "foster", "spouse", "partner")):
        return 0
    if any(k in r for k in ("child", "client", "youth", "sibling", "brother", "sister", "cousin", "son", "daughter")):
        return 1
    return 1


def _map_gno_gender(raw: str | None) -> str:
    g = (raw or "").strip().upper()
    if g in ("M", "MALE"):
        return "Male"
    if g in ("F", "FEMALE"):
        return "Female"
    if g in ("X", "O", "NB", "NON-BINARY", "TWO-SPIRIT"):
        return "Non-Binary / Two-Spirit"
    return "Unknown"


def _parse_gno_date(raw: str | None) -> str | None:
    """Extract YYYY-MM-DD when possible from GenoPro date text, else None."""
    if not raw:
        return None
    val = raw.strip()
    if len(val) >= 10 and val[4] == "-" and val[7] == "-":
        return val[:10]
    if len(val) == 4 and val.isdigit():
        return f"{val}-01-01"
    return None


def _extract_gno_xml_bytes(file_bytes: bytes, filename: str) -> bytes | None:
    """Return raw XML bytes from a ZIP-compressed .gno or plain XML file."""
    if not file_bytes:
        return None
    if file_bytes[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
                xml_names = [
                    info for info in zf.infolist()
                    if not info.is_dir() and info.filename.lower().endswith((".xml", ".gno"))
                ]
                if not xml_names:
                    xml_names = [info for info in zf.infolist() if not info.is_dir()]
                for info in xml_names:
                    if info.file_size > _MAX_GNO_XML_BYTES:
                        continue
                    data = zf.read(info.filename)
                    if len(data) > _MAX_GNO_XML_BYTES:
                        continue
                    if b"<GenoPro" in data or b"<Individual" in data or data.lstrip().startswith(b"<"):
                        return data
        except zipfile.BadZipFile:
            return None
        return None

    stripped = file_bytes.lstrip()
    if stripped.startswith(b"<") and (b"<GenoPro" in stripped or b"<Individual" in stripped or filename.lower().endswith(".xml")):
        return file_bytes
    return None


def parse_genopro_file(file_bytes: bytes, filename: str = "") -> dict[str, Any]:
    """
    Parse GenoPro (.gno ZIP or .xml) content into normalized individuals and relationships.
    Returns {"individuals": [...], "relationships": [...], "parsed": bool}.
    """
    xml_bytes = _extract_gno_xml_bytes(file_bytes, filename)
    if not xml_bytes:
        return {"individuals": [], "relationships": [], "parsed": False}

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return {"individuals": [], "relationships": [], "parsed": False}

    def _strip_ns(tag: str) -> str:
        return tag.split("}", 1)[-1] if "}" in tag else tag

    individuals_by_ref: dict[str, dict[str, Any]] = {}
    individuals: list[dict[str, Any]] = []
    relationships: list[dict[str, Any]] = []

    for elem in root.iter():
        if _strip_ns(elem.tag) != "Individual":
            continue
        ext_id = elem.attrib.get("ID") or f"ind-{len(individuals) + 1}"

        name_el = None
        gender_val = None
        birth_date = None
        death_date = None
        is_dead_attr = elem.attrib.get("IsDead") or ""
        is_dead = is_dead_attr.upper() in ("Y", "YES", "TRUE", "1")
        comment_parts: list[str] = []

        for child in elem:
            ctag = _strip_ns(child.tag)
            if ctag == "Name":
                name_el = child
            elif ctag == "Gender":
                gender_val = (child.text or "").strip()
            elif ctag == "IsDead":
                if (child.text or "").strip().upper() in ("Y", "YES", "TRUE", "1"):
                    is_dead = True
            elif ctag == "Birth":
                for bchild in child:
                    if _strip_ns(bchild.tag) == "Date":
                        birth_date = _parse_gno_date(bchild.text)
            elif ctag == "Death":
                is_dead = True
                for dchild in child:
                    if _strip_ns(dchild.tag) == "Date":
                        death_date = (dchild.text or "").strip() or None
            elif ctag == "Comment" and child.text:
                comment_parts.append(child.text.strip())

        first_name = ""
        last_name = ""
        preferred_name = None
        if name_el is not None:
            for nchild in name_el:
                ntag = _strip_ns(nchild.tag)
                ntext = (nchild.text or "").strip()
                if ntag == "First" and ntext:
                    first_name = ntext
                elif ntag == "Last" and ntext:
                    last_name = ntext
                elif ntag in ("Nick", "Preferred") and ntext:
                    preferred_name = ntext
            if not first_name and not last_name and (name_el.text or "").strip():
                parts = (name_el.text or "").strip().split(None, 1)
                first_name = parts[0]
                last_name = parts[1] if len(parts) > 1 else "Family"
        if not first_name:
            first_name = elem.attrib.get("Name") or "Unknown"
        if not last_name:
            last_name = "Member"

        ind_record = {
            "ref_id": ext_id,
            "first_name": first_name,
            "last_name": last_name,
            "preferred_name": preferred_name,
            "gender": _map_gno_gender(gender_val or elem.attrib.get("Gender")),
            "date_of_birth": birth_date,
            "is_deceased": is_dead,
            "death_year": death_date[:4] if death_date and len(death_date) >= 4 else death_date,
            "notes": " ".join(comment_parts).strip(),
        }
        individuals_by_ref[ext_id] = ind_record
        individuals.append(ind_record)

    # Parse PedigreeLink + Family unions
    family_parents: dict[str, list[tuple[str, str]]] = {}
    family_children: dict[str, list[str]] = {}
    for elem in root.iter():
        if _strip_ns(elem.tag) != "PedigreeLink":
            continue
        link_type = (elem.attrib.get("PedigreeLink") or elem.attrib.get("Type") or "").strip().lower()
        fam_ref = elem.attrib.get("Family")
        ind_ref = elem.attrib.get("Individual")
        if not fam_ref or not ind_ref or ind_ref not in individuals_by_ref:
            continue
        if link_type in ("parent", "mother", "father", "biologicalparent", "adoptiveparent", "fosterparent"):
            family_parents.setdefault(fam_ref, []).append((ind_ref, link_type))
        elif link_type in ("child", "biological", "adopted", "foster", "son", "daughter"):
            family_children.setdefault(fam_ref, []).append(ind_ref)

    for elem in root.iter():
        if _strip_ns(elem.tag) != "Family":
            continue
        fam_ref = elem.attrib.get("ID")
        if not fam_ref:
            continue
        parents = family_parents.get(fam_ref, [])
        if len(parents) >= 2:
            relationships.append({
                "person_a_ref": parents[0][0],
                "person_b_ref": parents[1][0],
                "relationship_type": "spouse_of",
                "emotional_style": "normal",
                "notes": "",
            })
        for parent_ref, _ptype in parents:
            parent_gender = individuals_by_ref.get(parent_ref, {}).get("gender")
            rel_type = "mother_of" if parent_gender == "Female" else ("father_of" if parent_gender == "Male" else "guardian_of")
            for child_ref in family_children.get(fam_ref, []):
                relationships.append({
                    "person_a_ref": parent_ref,
                    "person_b_ref": child_ref,
                    "relationship_type": rel_type,
                    "emotional_style": "normal",
                    "notes": "",
                })

    # Parse SocialRelationship / EmotionalRelationship tags if present
    for elem in root.iter():
        tag = _strip_ns(elem.tag)
        if tag not in ("SocialRelationship", "EmotionalRelationship"):
            continue
        src = elem.attrib.get("Individual1") or elem.attrib.get("Source")
        dst = elem.attrib.get("Individual2") or elem.attrib.get("Target")
        if not src or not dst or src not in individuals_by_ref or dst not in individuals_by_ref:
            continue
        raw_rel = (elem.attrib.get("Type") or elem.attrib.get("Relationship") or "other").strip().lower()
        emo_map = {
            "close": "close",
            "veryclose": "very_close",
            "very_close": "very_close",
            "hostile": "conflicted",
            "conflict": "conflicted",
            "conflicted": "conflicted",
            "cutoff": "cutoff",
            "estranged": "cutoff",
            "distant": "distant",
        }
        emo = emo_map.get(raw_rel.replace(" ", "").replace("-", ""), "supportive")
        relationships.append({
            "person_a_ref": src,
            "person_b_ref": dst,
            "relationship_type": raw_rel or "emotional_bond",
            "emotional_style": emo,
            "notes": "",
        })

    return {
        "individuals": individuals,
        "relationships": relationships,
        "parsed": bool(individuals or relationships),
    }


class GenogramService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_family_genogram(self, family_id: uuid.UUID) -> dict:
        """
        Builds interactive Genogram node, edge, household, and file representation for a family.
        """
        family_res = await self.db.execute(select(Family).where(Family.id == family_id))
        family_obj = family_res.scalar_one_or_none()

        # 1. Fetch Family Members
        members_res = await self.db.execute(
            select(FamilyMember)
            .where(FamilyMember.family_id == family_id, FamilyMember.is_active == True)  # noqa: E712
            .options(selectinload(FamilyMember.person))
            .order_by(FamilyMember.created_at.asc())
        )
        members = list(members_res.scalars().all())
        members_by_person = {m.person_id: m for m in members if m.person_id}

        # Collect person IDs
        person_ids = {m.person_id for m in members if m.person}

        # 2. Fetch Relationships within or connected to this family
        rel_filter = FamilyRelationship.family_id == family_id
        if person_ids:
            rel_filter = (
                (FamilyRelationship.family_id == family_id)
                | (FamilyRelationship.person_a_id.in_(person_ids))
                | (FamilyRelationship.person_b_id.in_(person_ids))
            )

        relationships_res = await self.db.execute(
            select(FamilyRelationship)
            .where(rel_filter, FamilyRelationship.is_active == True)  # noqa: E712
            .options(
                selectinload(FamilyRelationship.person_a),
                selectinload(FamilyRelationship.person_b),
            )
        )
        relationships = list(relationships_res.scalars().all())

        # Also include any connected persons who might not be direct family members
        for r in relationships:
            if r.person_a_id:
                person_ids.add(r.person_a_id)
            if r.person_b_id:
                person_ids.add(r.person_b_id)

        # 3. Load all unique persons
        persons: dict[uuid.UUID, Person] = {}
        person_households: dict[str, str] = {}
        household_details: dict[str, dict[str, Any]] = {}

        if person_ids:
            persons_res = await self.db.execute(
                select(Person).where(Person.id.in_(person_ids), Person.deleted_at.is_(None))
            )
            persons = {p.id: p for p in persons_res.scalars().all()}

            # 4. Fetch Household Memberships for these persons
            households_res = await self.db.execute(
                select(HouseholdMembership)
                .where(HouseholdMembership.person_id.in_(person_ids), HouseholdMembership.is_current == True)  # noqa: E712
                .options(selectinload(HouseholdMembership.household))
            )
            for hm in households_res.scalars().all():
                person_households[str(hm.person_id)] = str(hm.household_id)
                if hm.household:
                    household_details[str(hm.household_id)] = {
                        "id": str(hm.household.id),
                        "name": hm.household.name,
                        "address": hm.household.address_line_1,
                        "city": hm.household.city,
                        "latitude": hm.household.latitude,
                        "longitude": hm.household.longitude,
                    }

        # 5. Build Genogram Nodes
        nodes = []
        for p_id, p in persons.items():
            member = members_by_person.get(p_id)
            member_role = member.role if member else "Relative / Contact"
            plain_notes, meta = _parse_meta_notes(member.notes if member else None)
            pos_x = meta.get("x")
            pos_y = meta.get("y")
            has_pos = isinstance(pos_x, (int, float)) and isinstance(pos_y, (int, float))
            raw_gen = meta.get("generation")
            try:
                generation = int(raw_gen) if raw_gen is not None and raw_gen != "" else _infer_generation(member_role)
            except (ValueError, TypeError):
                generation = _infer_generation(member_role)

            nodes.append(
                {
                    "id": str(p.id),
                    "memberId": str(member.id) if member else None,
                    "type": "personNode",
                    "position": {"x": float(pos_x), "y": float(pos_y)} if has_pos else None,
                    "data": {
                        "personId": str(p.id),
                        "firstName": p.first_name,
                        "lastName": p.last_name,
                        "fullName": f"{p.first_name} {p.last_name}".strip(),
                        "preferredName": p.preferred_name,
                        "gender": p.gender or "Unknown",
                        "dateOfBirth": str(p.date_of_birth) if p.date_of_birth else None,
                        "role": member_role,
                        "householdId": person_households.get(str(p.id)),
                        "photoUrl": p.photo_url,
                        "isDeceased": bool(meta.get("isDeceased", False)),
                        "deathYear": meta.get("deathYear"),
                        "isIndexClient": bool(meta.get("isIndexClient", False)),
                        "generation": generation,
                        "notes": plain_notes,
                        "x": float(pos_x) if has_pos else None,
                        "y": float(pos_y) if has_pos else None,
                    },
                }
            )

        # 6. Build Genogram Edges (filter out edges pointing to soft-deleted persons)
        edges = []
        for r in relationships:
            if r.person_a_id not in persons or r.person_b_id not in persons:
                continue
            plain_notes, meta = _parse_meta_notes(r.notes)
            rel_type = (r.relationship_type or "other").strip() or "other"
            edges.append(
                {
                    "id": f"rel-{r.id}",
                    "relationshipId": str(r.id),
                    "source": str(r.person_a_id),
                    "target": str(r.person_b_id),
                    "type": "smoothstep",
                    "label": rel_type.replace("_", " ").title(),
                    "data": {
                        "relationshipType": rel_type,
                        "emotionalStyle": meta.get("emotionalStyle", "normal"),
                        "notes": plain_notes,
                    },
                }
            )

        # 7. Fetch attached GenoPro / visual genogram files
        files_res = await self.db.execute(
            select(
                Document.id,
                Document.original_filename,
                Document.content_type,
                Document.size_bytes,
                Document.description,
                Document.created_at,
            )
            .where(
                Document.entity_type == "family_genogram",
                Document.entity_id == family_id,
                Document.deleted_at.is_(None),
            )
            .order_by(Document.created_at.desc())
        )
        files = [
            {
                "id": str(doc_id),
                "original_filename": orig_name,
                "content_type": ctype,
                "size_bytes": sz,
                "description": desc,
                "created_at": created_at.isoformat() if created_at else None,
                "download_url": generate_signed_file_url(doc_id),
            }
            for doc_id, orig_name, ctype, sz, desc, created_at in files_res.all()
        ]

        return {
            "familyId": str(family_id),
            "familyName": family_obj.family_name if family_obj else None,
            "nodes": nodes,
            "edges": edges,
            "households": list(household_details.values()),
            "files": files,
        }
