"""Family management endpoints with members, relationships, genogram, and map views."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit.service import AuditService
from app.core.database import get_db
from app.models.document import Document
from app.models.family import Family
from app.models.person import Person
from app.models.relationship import FamilyMember, FamilyRelationship
from app.models.user import User
from app.permissions.constants import Permissions
from app.permissions.dependencies import require_any_permission, require_permission
from app.permissions.service import PermissionService
from app.repositories.family_repo import FamilyRepository
from app.repositories.person_repo import PersonRepository
from app.repositories.relationship_repo import RelationshipRepository
from app.schemas.common import PaginatedResponse, PaginationMeta
from app.schemas.family import FamilyCreate, FamilyResponse, FamilyUpdate
from app.services.file_security import generate_signed_file_url
from app.services.genogram_service import (
    GenogramService,
    _encode_meta_notes,
    _infer_generation,
    _parse_meta_notes,
    parse_genopro_file,
)
from app.storage.service import StorageService
from app.workflows.timeline import TimelineEventType, TimelineService

router = APIRouter(prefix="/families", tags=["Families"])


# ── Family Sub-Schemas ───────────────────────────────────────


class FamilyMemberCreate(BaseModel):
    person_id: uuid.UUID
    role: str = "Member"
    start_date: date | None = None
    notes: str = ""


class RelationshipCreate(BaseModel):
    person_a_id: uuid.UUID
    person_b_id: uuid.UUID
    relationship_type: str
    emotional_style: str = "normal"
    notes: str = ""


class GenogramMemberCreate(BaseModel):
    person_id: uuid.UUID | None = None
    first_name: str | None = None
    last_name: str | None = None
    preferred_name: str | None = None
    gender: str = "Unknown"
    date_of_birth: date | None = None
    role: str = "Member"
    is_deceased: bool = False
    death_year: str | None = None
    is_index_client: bool = False
    generation: int | None = None
    x: float | None = None
    y: float | None = None
    notes: str = ""


class GenogramMemberUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    preferred_name: str | None = None
    gender: str | None = None
    date_of_birth: date | None = None
    role: str | None = None
    is_deceased: bool | None = None
    death_year: str | None = None
    is_index_client: bool | None = None
    generation: int | None = None
    x: float | None = None
    y: float | None = None
    notes: str | None = None


class GenogramLayoutUpdate(BaseModel):
    positions: dict[str, dict[str, float]]


_ALLOWED_GENOGRAM_EXTENSIONS = {".gno", ".xml", ".ged", ".pdf", ".png", ".jpg", ".jpeg", ".svg", ".zip"}
_MAX_GENOGRAM_FILE_BYTES = 25 * 1024 * 1024


async def _get_authorized_family(
    family_id: uuid.UUID, user: User, db: AsyncSession
) -> Family:
    repo = FamilyRepository(db)
    family = await repo.get(family_id)
    if not family or family.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "FAMILY_NOT_FOUND", "message": "Family not found"}},
        )
    perm_service = PermissionService(db)
    if not await perm_service.user_can_access_team(user.id, family.assigned_team_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "TEAM_ACCESS_DENIED", "message": "Access restricted to assigned team"}},
        )
    return family


async def _sync_family_member_count(db: AsyncSession, family: Family) -> None:
    count_res = await db.execute(
        select(func.count(FamilyMember.id)).where(
            FamilyMember.family_id == family.id, FamilyMember.is_active == True  # noqa: E712
        )
    )
    family.total_members = max(int(count_res.scalar_one() or 0), 0)


# ── Family Endpoints ─────────────────────────────────────────


@router.get("", response_model=PaginatedResponse[FamilyResponse])
async def list_families(
    request: Request,
    query: str | None = Query(default=None, description="Search family name or contact"),
    status_filter: str | None = Query(default=None, alias="status"),
    risk_level: str | None = Query(default=None),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    sort: str | None = Query(default=None),
    user: User = Depends(require_permission(Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    perm_service = PermissionService(db)
    accessible_team_ids = await perm_service.get_user_accessible_team_ids(user.id)

    repo = FamilyRepository(db)
    families, total = await repo.search(
        query_text=query,
        status=status_filter,
        risk_level=risk_level,
        accessible_team_ids=accessible_team_ids,
        offset=offset,
        limit=limit,
        sort_by=sort,
    )

    return PaginatedResponse[FamilyResponse](
        items=[FamilyResponse.model_validate(f) for f in families],
        pagination=PaginationMeta(
            total=total,
            limit=limit,
            offset=offset,
            has_more=(offset + limit) < total,
        ),
    )


@router.get("/{family_id}", response_model=FamilyResponse)
async def get_family(
    family_id: uuid.UUID,
    request: Request,
    user: User = Depends(require_permission(Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    repo = FamilyRepository(db)
    family = await repo.get(family_id)
    if not family or family.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "FAMILY_NOT_FOUND", "message": "Family not found"}},
        )

    perm_service = PermissionService(db)
    if not await perm_service.user_can_access_team(user.id, family.assigned_team_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "TEAM_ACCESS_DENIED", "message": "Access restricted to assigned team"}},
        )

    return FamilyResponse.model_validate(family)


@router.post("", response_model=FamilyResponse, status_code=status.HTTP_201_CREATED)
async def create_family(
    payload: FamilyCreate,
    request: Request,
    user: User = Depends(require_permission(Permissions.FAMILY_CREATE)),
    db: AsyncSession = Depends(get_db),
):
    repo = FamilyRepository(db)
    family_data = payload.model_dump()
    family_data["created_by"] = user.id
    family_data["updated_by"] = user.id

    family = await repo.create(**family_data)

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="FAMILY_CREATED",
        user_id=user.id,
        entity_type="family",
        entity_id=family.id,
        after_data=payload.model_dump(mode="json"),
        ip_address=request.client.host if request.client else None,
    )

    timeline_service = TimelineService(db)
    await timeline_service.record_event(
        event_type=TimelineEventType.FAMILY_CREATED,
        title=f"Family File Opened: {family.family_name}",
        description=f"Primary Contact: {family.primary_contact_name or 'Not specified'}, Members: {family.total_members}",
        entity_type="family",
        entity_id=family.id,
        family_id=family.id,
        created_by=user.id,
    )

    await db.commit()
    return FamilyResponse.model_validate(family)


@router.patch("/{family_id}", response_model=FamilyResponse)
async def update_family(
    family_id: uuid.UUID,
    payload: FamilyUpdate,
    request: Request,
    user: User = Depends(require_permission(Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    repo = FamilyRepository(db)
    family = await repo.get(family_id)
    if not family or family.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "FAMILY_NOT_FOUND", "message": "Family not found"}},
        )

    perm_service = PermissionService(db)
    if not await perm_service.user_can_access_team(user.id, family.assigned_team_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "TEAM_ACCESS_DENIED", "message": "Unauthorized to update this family"}},
        )

    before_data = FamilyResponse.model_validate(family).model_dump(mode="json")
    update_data = payload.model_dump(exclude_unset=True)
    update_data["updated_by"] = user.id

    updated_family = await repo.update(family, **update_data)

    audit_service = AuditService(db)
    await audit_service.log_event(
        event_type="FAMILY_UPDATED",
        user_id=user.id,
        entity_type="family",
        entity_id=family.id,
        before_data=before_data,
        after_data=update_data,
        ip_address=request.client.host if request.client else None,
    )

    await db.commit()
    return FamilyResponse.model_validate(updated_family)


# ── Family Members & Relationships ───────────────────────────


@router.get("/{family_id}/members")
async def list_family_members(
    family_id: uuid.UUID,
    user: User = Depends(require_permission(Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    repo = RelationshipRepository(db)
    members = await repo.list_family_members(family_id)
    return members


@router.post("/{family_id}/members", status_code=status.HTTP_201_CREATED)
async def add_family_member(
    family_id: uuid.UUID,
    payload: FamilyMemberCreate,
    user: User = Depends(require_permission(Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    repo = RelationshipRepository(db)
    member = await repo.add_family_member(
        family_id=family_id,
        person_id=payload.person_id,
        role=payload.role,
        notes=payload.notes,
    )
    await db.commit()
    return member


@router.get("/{family_id}/relationships")
async def list_family_relationships(
    family_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_READ, Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    await _get_authorized_family(family_id, user, db)
    repo = RelationshipRepository(db)
    relationships = await repo.list_family_relationships(family_id=family_id)
    return relationships


@router.post("/{family_id}/relationships", status_code=status.HTTP_201_CREATED)
async def create_family_relationship(
    family_id: uuid.UUID,
    payload: RelationshipCreate,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    await _get_authorized_family(family_id, user, db)
    if payload.person_a_id == payload.person_b_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": {"code": "INVALID_RELATIONSHIP", "message": "Cannot link a person to themselves"}},
        )
    repo = RelationshipRepository(db)
    encoded_notes = _encode_meta_notes(
        payload.notes,
        {"emotionalStyle": payload.emotional_style or "normal"},
    )
    rel = await repo.add_relationship(
        person_a_id=payload.person_a_id,
        person_b_id=payload.person_b_id,
        relationship_type=payload.relationship_type,
        family_id=family_id,
        notes=encoded_notes,
    )
    await db.commit()
    return rel


@router.delete("/{family_id}/relationships/{relationship_id}")
async def delete_family_relationship(
    family_id: uuid.UUID,
    relationship_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    await _get_authorized_family(family_id, user, db)
    res = await db.execute(
        select(FamilyRelationship).where(
            FamilyRelationship.id == relationship_id,
            FamilyRelationship.family_id == family_id,
            FamilyRelationship.is_active == True,  # noqa: E712
        )
    )
    rel = res.scalar_one_or_none()
    if not rel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "RELATIONSHIP_NOT_FOUND", "message": "Relationship not found"}},
        )
    rel.is_active = False
    await db.commit()
    return await GenogramService(db).get_family_genogram(family_id)


@router.get("/{family_id}/genogram")
async def get_family_genogram(
    family_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_READ, Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    """Fetch Genogram graph structure for visualization."""
    await _get_authorized_family(family_id, user, db)
    service = GenogramService(db)
    return await service.get_family_genogram(family_id)


@router.post("/{family_id}/genogram/members", status_code=status.HTTP_201_CREATED)
async def add_genogram_member(
    family_id: uuid.UUID,
    payload: GenogramMemberCreate,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Add an existing Person or create a new Person + FamilyMember with genogram metadata."""
    family = await _get_authorized_family(family_id, user, db)

    person_id = payload.person_id
    if person_id is None:
        if not (payload.first_name and payload.first_name.strip()) or not (payload.last_name and payload.last_name.strip()):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"error": {"code": "MISSING_NAME", "message": "First name and last name are required"}},
            )
        person_id_number = await PersonRepository(db).generate_person_id_number()
        person = Person(
            person_id_number=person_id_number,
            first_name=payload.first_name.strip(),
            last_name=payload.last_name.strip(),
            preferred_name=(payload.preferred_name or "").strip() or None,
            gender=payload.gender or "Unknown",
            date_of_birth=payload.date_of_birth,
            created_by=user.id,
            updated_by=user.id,
        )
        db.add(person)
        await db.flush()
        person_id = person.id

    existing_res = await db.execute(
        select(FamilyMember).where(
            FamilyMember.family_id == family_id,
            FamilyMember.person_id == person_id,
            FamilyMember.is_active == True,  # noqa: E712
        )
    )
    member = existing_res.scalars().first()
    generation = payload.generation if payload.generation is not None else _infer_generation(payload.role)
    meta = {
        "isDeceased": bool(payload.is_deceased),
        "deathYear": payload.death_year,
        "isIndexClient": bool(payload.is_index_client),
        "generation": int(generation),
        "x": payload.x,
        "y": payload.y,
    }
    encoded_notes = _encode_meta_notes(payload.notes, meta)

    if member:
        member.role = payload.role or member.role
        member.notes = encoded_notes
    else:
        member = FamilyMember(
            family_id=family_id,
            person_id=person_id,
            role=payload.role or "Member",
            is_active=True,
            notes=encoded_notes,
        )
        db.add(member)

    await db.flush()
    await _sync_family_member_count(db, family)
    await db.commit()
    return await GenogramService(db).get_family_genogram(family_id)


@router.patch("/{family_id}/genogram/members/{person_id}")
async def update_genogram_member(
    family_id: uuid.UUID,
    person_id: uuid.UUID,
    payload: GenogramMemberUpdate,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Update a person's profile details and genogram metadata within a family."""
    await _get_authorized_family(family_id, user, db)

    person_res = await db.execute(
        select(Person).where(Person.id == person_id, Person.deleted_at.is_(None))
    )
    person = person_res.scalar_one_or_none()
    if not person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "PERSON_NOT_FOUND", "message": "Person not found"}},
        )

    if payload.first_name is not None:
        person.first_name = payload.first_name.strip() or person.first_name
    if payload.last_name is not None:
        person.last_name = payload.last_name.strip() or person.last_name
    if payload.preferred_name is not None:
        person.preferred_name = payload.preferred_name.strip() or None
    if payload.gender is not None:
        person.gender = payload.gender
    if "date_of_birth" in payload.model_fields_set:
        person.date_of_birth = payload.date_of_birth
    person.updated_by = user.id

    mem_res = await db.execute(
        select(FamilyMember).where(
            FamilyMember.family_id == family_id,
            FamilyMember.person_id == person_id,
            FamilyMember.is_active == True,  # noqa: E712
        )
    )
    member = mem_res.scalars().first()
    if member:
        if payload.role is not None:
            member.role = payload.role
        plain_text, meta = _parse_meta_notes(member.notes)
        if payload.notes is not None:
            plain_text = payload.notes
        if payload.is_deceased is not None:
            meta["isDeceased"] = payload.is_deceased
        if "death_year" in payload.model_fields_set:
            meta["deathYear"] = payload.death_year
        if payload.is_index_client is not None:
            meta["isIndexClient"] = payload.is_index_client
        if payload.generation is not None:
            meta["generation"] = int(payload.generation)
        if payload.x is not None:
            meta["x"] = payload.x
        if payload.y is not None:
            meta["y"] = payload.y
        member.notes = _encode_meta_notes(plain_text, meta)

    await db.commit()
    return await GenogramService(db).get_family_genogram(family_id)


@router.put("/{family_id}/genogram/layout")
async def save_genogram_layout(
    family_id: uuid.UUID,
    payload: GenogramLayoutUpdate,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Persist node (x, y) coordinates on the genogram canvas."""
    await _get_authorized_family(family_id, user, db)
    res = await db.execute(
        select(FamilyMember).where(
            FamilyMember.family_id == family_id,
            FamilyMember.is_active == True,  # noqa: E712
        )
    )
    members = list(res.scalars().all())
    saved = 0
    for member in members:
        coords = payload.positions.get(str(member.person_id))
        if not coords:
            continue
        x_val = coords.get("x")
        y_val = coords.get("y")
        if x_val is None or y_val is None:
            continue
        plain_text, meta = _parse_meta_notes(member.notes)
        meta["x"] = float(x_val)
        meta["y"] = float(y_val)
        member.notes = _encode_meta_notes(plain_text, meta)
        saved += 1

    await db.commit()
    return {"saved": saved}


@router.delete("/{family_id}/genogram/members/{person_id}")
async def delete_genogram_member(
    family_id: uuid.UUID,
    person_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Remove a member and their family relationships from the family genogram."""
    family = await _get_authorized_family(family_id, user, db)
    mem_res = await db.execute(
        select(FamilyMember).where(
            FamilyMember.family_id == family_id,
            FamilyMember.person_id == person_id,
            FamilyMember.is_active == True,  # noqa: E712
        )
    )
    members = list(mem_res.scalars().all())
    for m in members:
        m.is_active = False

    rel_res = await db.execute(
        select(FamilyRelationship).where(
            FamilyRelationship.family_id == family_id,
            FamilyRelationship.is_active == True,  # noqa: E712
            (FamilyRelationship.person_a_id == person_id) | (FamilyRelationship.person_b_id == person_id),
        )
    )
    for r in rel_res.scalars().all():
        r.is_active = False

    await db.flush()
    await _sync_family_member_count(db, family)
    await db.commit()
    return await GenogramService(db).get_family_genogram(family_id)


@router.get("/{family_id}/genogram/files")
async def list_genogram_files(
    family_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_READ, Permissions.FAMILY_READ)),
    db: AsyncSession = Depends(get_db),
):
    """List GenoPro (.gno/.xml) and exported image/PDF files attached to a family."""
    await _get_authorized_family(family_id, user, db)
    res = await db.execute(
        select(Document)
        .where(
            Document.entity_type == "family_genogram",
            Document.entity_id == family_id,
            Document.deleted_at.is_(None),
        )
        .order_by(Document.created_at.desc())
    )
    return [
        {
            "id": str(doc.id),
            "original_filename": doc.original_filename,
            "content_type": doc.content_type,
            "size_bytes": doc.size_bytes,
            "description": doc.description,
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
            "download_url": generate_signed_file_url(doc.id),
        }
        for doc in res.scalars().all()
    ]


@router.post("/{family_id}/genogram/files", status_code=status.HTTP_201_CREATED)
async def upload_genogram_file(
    family_id: uuid.UUID,
    file: UploadFile = File(...),
    description: str = Form(""),
    import_nodes: bool = Form(False),
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Upload a GenoPro (.gno/.xml) or exported genogram file, optionally importing nodes."""
    family = await _get_authorized_family(family_id, user, db)
    filename = os.path.basename(file.filename or "genogram.gno")
    _, ext = os.path.splitext(filename.lower())
    if ext not in _ALLOWED_GENOGRAM_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "error": {
                    "code": "INVALID_FILE_TYPE",
                    "message": f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(_ALLOWED_GENOGRAM_EXTENSIONS))}",
                }
            },
        )

    content = await file.read()
    if len(content) > _MAX_GENOGRAM_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"error": {"code": "FILE_TOO_LARGE", "message": "File exceeds 25MB limit"}},
        )

    content_type = file.content_type or "application/octet-stream"
    storage_service = StorageService(db)
    doc = await storage_service.store_document(
        filename=filename,
        content=content,
        content_type=content_type,
        uploaded_by=user.id,
        entity_type="family_genogram",
        entity_id=family_id,
        description=description,
    )

    imported_members = 0
    imported_relationships = 0
    if import_nodes and ext in {".gno", ".xml", ".zip"}:
        parsed = parse_genopro_file(content, filename)
        person_repo = PersonRepository(db)
        ref_to_person_id: dict[str, uuid.UUID] = {}
        for ind in parsed.get("individuals", []):
            dob_val = None
            if ind.get("date_of_birth"):
                try:
                    dob_val = date.fromisoformat(ind["date_of_birth"])
                except ValueError:
                    dob_val = None
            person_id_number = await person_repo.generate_person_id_number()
            person = Person(
                person_id_number=person_id_number,
                first_name=ind["first_name"],
                last_name=ind["last_name"],
                preferred_name=ind.get("preferred_name"),
                gender=ind.get("gender") or "Unknown",
                date_of_birth=dob_val,
                created_by=user.id,
                updated_by=user.id,
            )
            db.add(person)
            await db.flush()
            ref_to_person_id[ind["ref_id"]] = person.id

            meta = {
                "isDeceased": bool(ind.get("is_deceased")),
                "deathYear": ind.get("death_year"),
                "isIndexClient": False,
                "generation": 0,
            }
            member = FamilyMember(
                family_id=family_id,
                person_id=person.id,
                role="Family Member",
                is_active=True,
                notes=_encode_meta_notes(ind.get("notes") or "", meta),
            )
            db.add(member)
            imported_members += 1

        for rel in parsed.get("relationships", []):
            p_a = ref_to_person_id.get(rel["person_a_ref"])
            p_b = ref_to_person_id.get(rel["person_b_ref"])
            if not p_a or not p_b or p_a == p_b:
                continue
            db.add(
                FamilyRelationship(
                    family_id=family_id,
                    person_a_id=p_a,
                    person_b_id=p_b,
                    relationship_type=rel["relationship_type"],
                    is_active=True,
                    notes=_encode_meta_notes(
                        rel.get("notes") or "",
                        {"emotionalStyle": rel.get("emotional_style") or "normal"},
                    ),
                )
            )
            imported_relationships += 1

        if imported_members > 0:
            await db.flush()
            await _sync_family_member_count(db, family)

    await db.commit()
    genogram = await GenogramService(db).get_family_genogram(family_id)
    return {
        "document": {
            "id": str(doc.id),
            "original_filename": doc.original_filename,
            "content_type": doc.content_type,
            "size_bytes": doc.size_bytes,
            "description": doc.description,
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
            "download_url": generate_signed_file_url(doc.id),
        },
        "imported_members": imported_members,
        "imported_relationships": imported_relationships,
        "genogram": genogram,
    }


@router.delete("/{family_id}/genogram/files/{document_id}")
async def delete_genogram_file(
    family_id: uuid.UUID,
    document_id: uuid.UUID,
    user: User = Depends(require_any_permission(Permissions.FAMILY_RELATIONSHIPS_WRITE, Permissions.FAMILY_UPDATE)),
    db: AsyncSession = Depends(get_db),
):
    """Soft-delete an attached GenoPro or exported genogram file."""
    await _get_authorized_family(family_id, user, db)
    res = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.entity_type == "family_genogram",
            Document.entity_id == family_id,
            Document.deleted_at.is_(None),
        )
    )
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "DOCUMENT_NOT_FOUND", "message": "File not found"}},
        )
    doc.deleted_at = datetime.now(UTC)
    doc.updated_by = user.id
    await db.commit()
    return {"deleted": True}


@router.get("/{family_id}/map")
async def get_family_map_locations(
    family_id: uuid.UUID,
    user: User = Depends(require_permission(Permissions.HOUSEHOLD_READ)),
    db: AsyncSession = Depends(get_db),
):
    """Fetch pin locations for family households and dwellings."""
    service = GenogramService(db)
    genogram = await service.get_family_genogram(family_id)
    households = genogram.get("households", [])
    valid_locations = [h for h in households if h.get("latitude") is not None and h.get("longitude") is not None]
    return {"family_id": str(family_id), "locations": valid_locations}
