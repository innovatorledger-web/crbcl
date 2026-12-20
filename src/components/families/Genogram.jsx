import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { familiesApi } from '@/api/families';
import { config } from '@/lib/config';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import jsPDF from 'jspdf';
import {
  User,
  Users,
  Sparkles,
  Plus,
  GitBranch,
  LayoutGrid,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  FileUp,
  Trash2,
  Pencil,
  Link2,
  FileCode2,
  Maximize2,
  Loader2,
} from "lucide-react";

const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 680;
const GEN_Y = { [-1]: 105, [0]: 275, [1]: 445, [2]: 595 };

const ROLE_OPTIONS = [
  "Index Client / Child",
  "Child",
  "Mother / Birth Parent",
  "Father / Birth Parent",
  "Kinship Caregiver",
  "Guardian",
  "Foster Parent",
  "Grandparent / Elder",
  "Aunt / Uncle",
  "Sibling",
  "Cousin",
  "Spouse / Partner",
  "Elder Mentor",
  "Member",
];

const RELATIONSHIP_TYPE_OPTIONS = [
  { value: "mother_of", label: "Mother of" },
  { value: "father_of", label: "Father of" },
  { value: "guardian_of", label: "Guardian of" },
  { value: "caregiver_of", label: "Kinship Caregiver of" },
  { value: "foster_parent_of", label: "Foster Parent of" },
  { value: "spouse_of", label: "Married / Spouse of" },
  { value: "partner_of", label: "Common-Law / Partner of" },
  { value: "separated_from", label: "Separated from" },
  { value: "divorced_from", label: "Divorced from" },
  { value: "sibling_of", label: "Sibling of" },
  { value: "grandparent_of", label: "Grandparent of" },
  { value: "aunt_of", label: "Aunt of" },
  { value: "uncle_of", label: "Uncle of" },
  { value: "cousin_of", label: "Cousin of" },
  { value: "elder_mentor_of", label: "Elder / Cultural Mentor of" },
  { value: "other", label: "Other Connection" },
];

const EMOTIONAL_STYLE_OPTIONS = [
  { value: "normal", label: "Standard Bond" },
  { value: "close", label: "Close (Double Line)" },
  { value: "very_close", label: "Very Close / Fused (Triple Line)" },
  { value: "supportive", label: "Supportive / Cultural Tie" },
  { value: "distant", label: "Distant (Dotted)" },
  { value: "conflicted", label: "Conflicted / Strained (Jagged)" },
  { value: "cutoff", label: "Cut-Off / Estranged (||)" },
];

const UNION_TYPES = new Set(["spouse_of", "partner_of", "married_to", "common_law", "separated_from", "divorced_from"]);
const KINSHIP_TYPES = new Set(["guardian_of", "caregiver_of", "foster_parent_of", "elder_mentor_of"]);

function inferGenerationFromRole(role) {
  const r = (role || "").toLowerCase();
  if (r.includes("grandparent") || r.includes("elder")) return "-1";
  if (
    r.includes("mother") ||
    r.includes("father") ||
    r.includes("parent") ||
    r.includes("caregiver") ||
    r.includes("guardian") ||
    r.includes("foster") ||
    r.includes("aunt") ||
    r.includes("uncle") ||
    r.includes("spouse") ||
    r.includes("partner")
  ) {
    return "0";
  }
  return "1";
}

function computeAge(dob) {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age >= 0 && age <= 125 ? age : null;
}

function snapGrid(val) {
  return Math.round(val / 10) * 10;
}

function buildAutoLayout(nodes) {
  const byGen = { [-1]: [], [0]: [], [1]: [], [2]: [] };
  (nodes || []).forEach((node) => {
    const gen = node.data?.generation ?? 1;
    const bucket = gen <= -1 ? -1 : gen >= 2 ? 2 : gen;
    byGen[bucket].push(node);
  });

  const positions = {};
  Object.entries(byGen).forEach(([genKey, list]) => {
    const g = Number(genKey);
    const y = GEN_Y[g] ?? 275;
    const count = list.length;
    if (count === 0) return;
    const spacing = Math.min(200, Math.max(145, Math.floor((CANVAS_WIDTH - 140) / Math.max(count, 1))));
    const totalWidth = (count - 1) * spacing;
    const startX = Math.max(95, (CANVAS_WIDTH - totalWidth) / 2);
    list
      .slice()
      .sort((a, b) => (a.data?.fullName || "").localeCompare(b.data?.fullName || ""))
      .forEach((node, idx) => {
        positions[node.id] = {
          x: snapGrid(startX + idx * spacing),
          y,
        };
      });
  });
  return positions;
}

function buildJaggedPoints(x1, y1, x2, y2, segments = 10, amplitude = 6) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts = [`${x1.toFixed(1)},${y1.toFixed(1)}`];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const sign = i % 2 === 0 ? 1 : -1;
    const px = x1 + dx * t + nx * amplitude * sign;
    const py = y1 + dy * t + ny * amplitude * sign;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  pts.push(`${x2.toFixed(1)},${y2.toFixed(1)}`);
  return pts.join(" ");
}

function resolveDownloadUrl(rawUrl) {
  if (!rawUrl) return "#";
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
  const base = (config.apiBaseUrl || "").replace(/\/+$/, "");
  return `${base}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
}

function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Genogram({
  familyId,
  familyName,
  genogramData,
  onChange,
  onSelectPerson,
  onOpenFull,
  compact = false,
}) {
  const { toast } = useToast();
  const svgRef = useRef(null);
  const filesSectionRef = useRef(null);

  const nodes = genogramData?.nodes || [];
  const edges = genogramData?.edges || [];
  const files = genogramData?.files || [];

  const [positions, setPositions] = useState({});
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [zoom, setZoom] = useState(compact ? 0.82 : 1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragState, setDragState] = useState(null); // { type: 'node' | 'pan', id?, startX, startY, origX, origY, moved }

  // Member Dialog state
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState(null);
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberForm, setMemberForm] = useState({
    first_name: "",
    last_name: "",
    preferred_name: "",
    gender: "Female",
    role: "Child",
    generation: "1",
    date_of_birth: "",
    is_index_client: false,
    is_deceased: false,
    death_year: "",
    notes: "",
  });

  // Relationship Dialog state
  const [relModalOpen, setRelModalOpen] = useState(false);
  const [relSaving, setRelSaving] = useState(false);
  const [relForm, setRelForm] = useState({
    person_a_id: "",
    person_b_id: "",
    relationship_type: "mother_of",
    emotional_style: "normal",
    notes: "",
  });

  // GenoPro File Upload state
  const [showFilesPanel, setShowFilesPanel] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadDesc, setUploadDesc] = useState("");
  const [autoImportGno, setAutoImportGno] = useState(true);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState(null);

  // Compute/merge layout whenever nodes change
  useEffect(() => {
    const auto = buildAutoLayout(nodes);
    const next = {};
    nodes.forEach((node) => {
      if (node.position && typeof node.position.x === "number" && typeof node.position.y === "number") {
        next[node.id] = { x: node.position.x, y: node.position.y };
      } else if (typeof node.data?.x === "number" && typeof node.data?.y === "number") {
        next[node.id] = { x: node.data.x, y: node.data.y };
      } else {
        next[node.id] = auto[node.id] || { x: 200, y: 200 };
      }
    });
    setPositions(next);
  }, [nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) || null,
    [edges, selectedEdgeId]
  );

  const connectedEdges = useMemo(() => {
    if (!selectedNodeId) return [];
    return edges.filter((e) => e.source === selectedNodeId || e.target === selectedNodeId);
  }, [edges, selectedNodeId]);

  const refreshData = useCallback(
    async (newData) => {
      if (onChange) {
        await onChange(newData);
      }
    },
    [onChange]
  );

  // Convert client pointer delta to SVG viewBox coordinate delta
  const getSvgDelta = useCallback(
    (dxPx, dyPx) => {
      const svgEl = svgRef.current;
      if (!svgEl) return { dx: dxPx / zoom, dy: dyPx / zoom };
      const rect = svgEl.getBoundingClientRect();
      const scaleX = rect.width ? (CANVAS_WIDTH / zoom) / rect.width : 1 / zoom;
      const scaleY = rect.height ? (CANVAS_HEIGHT / zoom) / rect.height : 1 / zoom;
      return { dx: dxPx * scaleX, dy: dyPx * scaleY };
    },
    [zoom]
  );

  const handleNodePointerDown = (e, node) => {
    if (compact) return;
    e.stopPropagation();
    const pos = positions[node.id] || { x: 200, y: 200 };
    setDragState({
      type: "node",
      id: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    });
  };

  const handleCanvasPointerDown = (e) => {
    if (compact) return;
    if (e.target.closest("[data-genogram-node]")) return;
    setDragState({
      type: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    });
  };

  const handleCanvasPointerMove = (e) => {
    if (!dragState) return;
    const rawDx = e.clientX - dragState.startX;
    const rawDy = e.clientY - dragState.startY;
    const hasMoved = dragState.moved || Math.hypot(rawDx, rawDy) > 4;
    if (!hasMoved) return;

    const { dx, dy } = getSvgDelta(rawDx, rawDy);
    if (dragState.type === "node") {
      setPositions((prev) => ({
        ...prev,
        [dragState.id]: {
          x: snapGrid(Math.max(55, Math.min(CANVAS_WIDTH - 55, dragState.origX + dx))),
          y: snapGrid(Math.max(55, Math.min(CANVAS_HEIGHT - 65, dragState.origY + dy))),
        },
      }));
    } else if (dragState.type === "pan") {
      setPan({ x: dragState.origX - dx, y: dragState.origY - dy });
    }
    if (!dragState.moved) {
      setDragState((prev) => (prev ? { ...prev, moved: true } : null));
    }
  };

  const handleCanvasPointerUp = async () => {
    if (!dragState) return;
    const current = dragState;
    setDragState(null);

    if (current.type === "node" && current.moved && familyId) {
      try {
        await familiesApi.saveGenogramLayout(familyId, positions);
      } catch (err) {
        console.error("Failed to save genogram node position:", err);
      }
    }
  };

  const handleAutoArrange = async () => {
    const auto = buildAutoLayout(nodes);
    setPositions(auto);
    setPan({ x: 0, y: 0 });
    setZoom(1);
    if (familyId && nodes.length > 0) {
      try {
        await familiesApi.saveGenogramLayout(familyId, auto);
        toast({ title: "Layout arranged", description: "Generational tree positions saved." });
      } catch (err) {
        toast({ title: "Error", description: err.message || "Could not save layout.", variant: "destructive" });
      }
    }
  };

  const openAddMemberModal = () => {
    setEditingNode(null);
    setMemberForm({
      first_name: "",
      last_name: "",
      preferred_name: "",
      gender: "Female",
      role: "Child",
      generation: "1",
      date_of_birth: "",
      is_index_client: false,
      is_deceased: false,
      death_year: "",
      notes: "",
    });
    setMemberModalOpen(true);
  };

  const openEditMemberModal = (node) => {
    const d = node.data || {};
    setEditingNode(node);
    setMemberForm({
      first_name: d.firstName || (d.fullName || "").split(" ")[0] || "",
      last_name: d.lastName || (d.fullName || "").split(" ").slice(1).join(" ") || "",
      preferred_name: d.preferredName || "",
      gender: d.gender || "Unknown",
      role: d.role || "Member",
      generation: String(d.generation ?? 1),
      date_of_birth: d.dateOfBirth || "",
      is_index_client: Boolean(d.isIndexClient),
      is_deceased: Boolean(d.isDeceased),
      death_year: d.deathYear || "",
      notes: d.notes || "",
    });
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    if (!familyId) return;
    setMemberSaving(true);
    try {
      const payload = {
        first_name: memberForm.first_name.trim(),
        last_name: memberForm.last_name.trim(),
        preferred_name: memberForm.preferred_name.trim() || null,
        gender: memberForm.gender,
        role: memberForm.role,
        generation: Number(memberForm.generation),
        date_of_birth: memberForm.date_of_birth || null,
        is_index_client: Boolean(memberForm.is_index_client),
        is_deceased: Boolean(memberForm.is_deceased),
        death_year: memberForm.is_deceased ? (memberForm.death_year.trim() || null) : null,
        notes: memberForm.notes || "",
      };

      const updated = editingNode
        ? await familiesApi.updateGenogramMember(familyId, editingNode.data.personId, payload)
        : await familiesApi.addGenogramMember(familyId, payload);

      await refreshData(updated);
      setMemberModalOpen(false);
      toast({
        title: editingNode ? "Member updated" : "Member added to genogram",
        description: `${payload.first_name} ${payload.last_name} saved.`,
      });
    } catch (err) {
      toast({ title: "Save failed", description: err.message || "Unable to save member.", variant: "destructive" });
    } finally {
      setMemberSaving(false);
    }
  };

  const handleDeleteMember = async (node) => {
    if (!familyId || !node?.data?.personId) return;
    if (!window.confirm(`Remove ${node.data.fullName} and their relationships from this genogram?`)) return;
    try {
      const updated = await familiesApi.deleteGenogramMember(familyId, node.data.personId);
      setSelectedNodeId(null);
      await refreshData(updated);
      toast({ title: "Member removed", description: `${node.data.fullName} was removed.` });
    } catch (err) {
      toast({ title: "Remove failed", description: err.message || "Could not remove member.", variant: "destructive" });
    }
  };

  const openAddRelationshipModal = (preselectedPersonId = "") => {
    const firstId = preselectedPersonId || nodes[0]?.id || "";
    const secondId = nodes.find((n) => n.id !== firstId)?.id || "";
    setRelForm({
      person_a_id: firstId,
      person_b_id: secondId,
      relationship_type: "mother_of",
      emotional_style: "normal",
      notes: "",
    });
    setRelModalOpen(true);
  };

  const handleSaveRelationship = async (e) => {
    e.preventDefault();
    if (!familyId) return;
    if (!relForm.person_a_id || !relForm.person_b_id || relForm.person_a_id === relForm.person_b_id) {
      toast({ title: "Select two different members", variant: "destructive" });
      return;
    }
    setRelSaving(true);
    try {
      await familiesApi.addRelationship(familyId, relForm);
      await refreshData();
      setRelModalOpen(false);
      toast({ title: "Connection added", description: "Genogram relationship updated." });
    } catch (err) {
      toast({ title: "Connection failed", description: err.message || "Could not add relationship.", variant: "destructive" });
    } finally {
      setRelSaving(false);
    }
  };

  const handleDeleteRelationship = async (relationshipId) => {
    if (!familyId || !relationshipId) return;
    try {
      const updated = await familiesApi.deleteRelationship(familyId, relationshipId);
      setSelectedEdgeId(null);
      await refreshData(updated);
      toast({ title: "Connection removed" });
    } catch (err) {
      toast({ title: "Error", description: err.message || "Could not remove connection.", variant: "destructive" });
    }
  };

  const serializeSvgString = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const clone = svgEl.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(CANVAS_WIDTH * 2));
    clone.setAttribute("height", String(CANVAS_HEIGHT * 2));
    clone.setAttribute("viewBox", `0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`);
    return new XMLSerializer().serializeToString(clone);
  };

  const handleExportSvg = () => {
    const svgStr = serializeSvgString();
    if (!svgStr) return;
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(familyName || "family").replace(/\s+/g, "_")}_genogram.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderCanvasToPngUrl = () =>
    new Promise((resolve, reject) => {
      const svgStr = serializeSvgString();
      if (!svgStr) {
        reject(new Error("Genogram canvas unavailable"));
        return;
      }
      const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = CANVAS_WIDTH * 2;
        canvas.height = CANVAS_HEIGHT * 2;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#0b1120";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });

  const handleExportPng = async () => {
    try {
      const pngUrl = await renderCanvasToPngUrl();
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `${(familyName || "family").replace(/\s+/g, "_")}_genogram.png`;
      a.click();
    } catch (err) {
      toast({ title: "PNG export failed", description: "Could not render SVG image.", variant: "destructive" });
    }
  };

  const handleExportPdf = async () => {
    try {
      const pngUrl = await renderCanvasToPngUrl();
      const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
      const pageW = pdf.internal.pageSize.getWidth();
      pdf.setFontSize(14);
      pdf.text(`CRBCL Family Genogram — ${familyName || "Family File"}`, 32, 34);
      pdf.setFontSize(9);
      pdf.text(`Generated ${new Date().toLocaleDateString()} • ${nodes.length} Individuals • ${edges.length} Connections`, 32, 50);
      const imgW = pageW - 64;
      const imgH = (imgW * CANVAS_HEIGHT) / CANVAS_WIDTH;
      pdf.addImage(pngUrl, "PNG", 32, 64, imgW, imgH);
      pdf.save(`${(familyName || "family").replace(/\s+/g, "_")}_genogram.pdf`);
    } catch (err) {
      toast({ title: "PDF export failed", description: err.message || "Could not export PDF.", variant: "destructive" });
    }
  };

  const handleUploadGnoFile = async (e) => {
    e.preventDefault();
    if (!familyId || !uploadFile) return;
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("description", uploadDesc);
      formData.append("import_nodes", autoImportGno ? "true" : "false");

      const res = await familiesApi.uploadGenogramFile(familyId, formData);
      setUploadFile(null);
      setUploadDesc("");
      await refreshData(res?.genogram);
      const importedMsg =
        res?.imported_members > 0
          ? ` Imported ${res.imported_members} members and ${res.imported_relationships || 0} relationships.`
          : "";
      toast({ title: "GenoPro file attached", description: `Saved ${res?.document?.original_filename || "file"}.${importedMsg}` });
    } catch (err) {
      toast({ title: "Upload failed", description: err.message || "Could not upload GenoPro file.", variant: "destructive" });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDeleteGnoFile = async (docId) => {
    if (!familyId || !docId) return;
    setDeletingFileId(docId);
    try {
      await familiesApi.deleteGenogramFile(familyId, docId);
      await refreshData();
      toast({ title: "File deleted" });
    } catch (err) {
      toast({ title: "Delete failed", description: err.message || "Could not remove file.", variant: "destructive" });
    } finally {
      setDeletingFileId(null);
    }
  };

  const viewW = CANVAS_WIDTH / zoom;
  const viewH = CANVAS_HEIGHT / zoom;
  const viewX = (CANVAS_WIDTH - viewW) / 2 + pan.x;
  const viewY = (CANVAS_HEIGHT - viewH) / 2 + pan.y;

  const renderEdge = (edge) => {
    const src = positions[edge.source];
    const dst = positions[edge.target];
    if (!src || !dst) return null;

    const relType = String(edge.data?.relationshipType || "").toLowerCase();
    const emo = String(edge.data?.emotionalStyle || "normal").toLowerCase();
    const isUnion = UNION_TYPES.has(relType);
    const isKinship = KINSHIP_TYPES.has(relType);
    const isSelected = selectedEdgeId === edge.id;

    let stroke = "#94a3b8";
    let strokeWidth = 2;
    let dashArray = undefined;

    if (isUnion) stroke = "#f59e0b";
    if (isKinship) {
      stroke = "#10b981";
      dashArray = "6 4";
    }
    if (relType === "partner_of" || relType === "common_law") dashArray = "7 4";
    if (emo === "supportive") stroke = "#38bdf8";
    if (emo === "distant") {
      stroke = "#94a3b8";
      dashArray = "3 5";
    }
    if (emo === "close" || emo === "very_close") stroke = "#22c55e";
    if (emo === "conflicted") stroke = "#ef4444";
    if (emo === "cutoff") stroke = "#f97316";
    if (isSelected) strokeWidth = 3.2;

    const midX = (src.x + dst.x) / 2;
    const midY = (src.y + dst.y) / 2;

    // Parallel offset helper for close / very_close double & triple lines
    const dx = dst.x - src.x;
    const dy = dst.y - src.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 4;
    const ny = (dx / len) * 4;

    const sameRow = Math.abs(src.y - dst.y) < 35;
    const elbowPath = sameRow
      ? `M ${src.x} ${src.y} L ${dst.x} ${dst.y}`
      : `M ${src.x} ${src.y} L ${src.x} ${midY} L ${dst.x} ${midY} L ${dst.x} ${dst.y}`;

    return (
      <g
        key={edge.id}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEdgeId(edge.id);
          setSelectedNodeId(null);
        }}
        style={{ cursor: compact ? "default" : "pointer" }}
      >
        {/* Invisible wide hit target */}
        <path d={elbowPath} fill="none" stroke="transparent" strokeWidth={14} />

        {emo === "conflicted" ? (
          <polyline
            points={buildJaggedPoints(src.x, src.y, dst.x, dst.y)}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        ) : emo === "close" || emo === "very_close" ? (
          <>
            <line x1={src.x + nx} y1={src.y + ny} x2={dst.x + nx} y2={dst.y + ny} stroke={stroke} strokeWidth={strokeWidth} />
            <line x1={src.x - nx} y1={src.y - ny} x2={dst.x - nx} y2={dst.y - ny} stroke={stroke} strokeWidth={strokeWidth} />
            {emo === "very_close" && (
              <line x1={src.x} y1={src.y} x2={dst.x} y2={dst.y} stroke={stroke} strokeWidth={strokeWidth} />
            )}
          </>
        ) : (
          <path
            d={elbowPath}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
        )}

        {/* Separated slash / Divorced double-slash / Cutoff bars */}
        {relType === "separated_from" && (
          <line x1={midX - 5} y1={midY + 9} x2={midX + 5} y2={midY - 9} stroke="#ef4444" strokeWidth={2.5} />
        )}
        {relType === "divorced_from" && (
          <>
            <line x1={midX - 8} y1={midY + 9} x2={midX + 2} y2={midY - 9} stroke="#ef4444" strokeWidth={2.5} />
            <line x1={midX - 1} y1={midY + 9} x2={midX + 9} y2={midY - 9} stroke="#ef4444" strokeWidth={2.5} />
          </>
        )}
        {emo === "cutoff" && (
          <>
            <line x1={midX - nx * 2 - (dx / len) * 4} y1={midY - ny * 2 - (dy / len) * 4} x2={midX + nx * 2 - (dx / len) * 4} y2={midY + ny * 2 - (dy / len) * 4} stroke="#f97316" strokeWidth={2.5} />
            <line x1={midX - nx * 2 + (dx / len) * 4} y1={midY - ny * 2 + (dy / len) * 4} x2={midX + nx * 2 + (dx / len) * 4} y2={midY + ny * 2 + (dy / len) * 4} stroke="#f97316" strokeWidth={2.5} />
          </>
        )}

        {/* Label pill */}
        <g transform={`translate(${midX}, ${midY})`}>
          <rect
            x={-52}
            y={-10}
            width={104}
            height={19}
            rx={6}
            fill={isSelected ? "#1e293b" : "#0f172a"}
            stroke={isSelected ? "#f59e0b" : "#334155"}
            strokeWidth={1}
          />
          <text
            x={0}
            y={3}
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="600"
            fill="#e2e8f0"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {(edge.label || "Related").slice(0, 17)}
          </text>
        </g>
      </g>
    );
  };

  const renderNode = (node) => {
    const pos = positions[node.id];
    if (!pos) return null;
    const d = node.data || {};
    const gender = String(d.gender || "Unknown").toLowerCase();
    const isMale = gender === "male" || gender === "m";
    const isFemale = gender === "female" || gender === "f";
    const isNonBinary = !isMale && !isFemale && gender !== "unknown" && gender !== "";
    const isSelected = selectedNodeId === node.id;
    const age = computeAge(d.dateOfBirth);

    const fill = isMale ? "#172554" : isFemale ? "#500724" : isNonBinary ? "#3b0764" : "#1e293b";
    const stroke = isSelected
      ? "#fbbf24"
      : isMale
        ? "#60a5fa"
        : isFemale
          ? "#f472b6"
          : isNonBinary
            ? "#c084fc"
            : "#94a3b8";

    return (
      <g
        key={node.id}
        data-genogram-node="true"
        transform={`translate(${pos.x}, ${pos.y})`}
        onPointerDown={(e) => handleNodePointerDown(e, node)}
        onClick={(e) => {
          e.stopPropagation();
          if (dragState?.moved) return;
          setSelectedNodeId(node.id);
          setSelectedEdgeId(null);
          if (onSelectPerson) onSelectPerson(d);
        }}
        style={{ cursor: compact ? "pointer" : "grab" }}
      >
        {/* Selection halo */}
        {isSelected && <circle cx={0} cy={0} r={37} fill="none" stroke="#fbbf24" strokeWidth={2} strokeDasharray="4 3" />}

        {/* Standard GenoPro Symbols */}
        {isMale ? (
          <>
            {d.isIndexClient && (
              <rect x={-32} y={-32} width={64} height={64} rx={6} fill="none" stroke={stroke} strokeWidth={2} />
            )}
            <rect x={-26} y={-26} width={52} height={52} rx={4} fill={fill} stroke={stroke} strokeWidth={2.5} />
          </>
        ) : isFemale ? (
          <>
            {d.isIndexClient && (
              <circle cx={0} cy={0} r={32} fill="none" stroke={stroke} strokeWidth={2} />
            )}
            <circle cx={0} cy={0} r={26} fill={fill} stroke={stroke} strokeWidth={2.5} />
          </>
        ) : isNonBinary ? (
          <>
            {d.isIndexClient && (
              <polygon points="0,-35 35,0 0,35 -35,0" fill="none" stroke={stroke} strokeWidth={2} />
            )}
            <polygon points="0,-28 28,0 0,28 -28,0" fill={fill} stroke={stroke} strokeWidth={2.5} />
          </>
        ) : (
          <>
            {d.isIndexClient && (
              <rect x={-32} y={-32} width={64} height={64} rx={6} fill="none" stroke={stroke} strokeWidth={2} strokeDasharray="5 3" />
            )}
            <rect x={-26} y={-26} width={52} height={52} rx={4} fill={fill} stroke={stroke} strokeWidth={2.5} strokeDasharray="5 3" />
          </>
        )}

        {/* Age or symbol text inside shape */}
        <text
          x={0}
          y={5}
          textAnchor="middle"
          fontSize="13"
          fontWeight="700"
          fill="#f8fafc"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {age !== null ? age : !isMale && !isFemale && !isNonBinary ? "?" : ""}
        </text>

        {/* Deceased X overlay */}
        {d.isDeceased && (
          <>
            <line x1={-24} y1={-24} x2={24} y2={24} stroke="#f8fafc" strokeWidth={2.2} strokeOpacity={0.9} />
            <line x1={24} y1={-24} x2={-24} y2={24} stroke="#f8fafc" strokeWidth={2.2} strokeOpacity={0.9} />
          </>
        )}

        {/* Name + Role Plate */}
        <rect x={-72} y={32} width={144} height={d.preferredName ? 50 : 38} rx={6} fill="#0f172a" fillOpacity={0.9} stroke="#1e293b" strokeWidth={1} />
        <text
          x={0}
          y={46}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="700"
          fill="#f8fafc"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {(d.fullName || "Member").slice(0, 22)}
        </text>
        {d.preferredName && (
          <text
            x={0}
            y={59}
            textAnchor="middle"
            fontSize="9.5"
            fontStyle="italic"
            fill="#cbd5e1"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            "{d.preferredName.slice(0, 18)}"
          </text>
        )}
        <text
          x={0}
          y={d.preferredName ? 73 : 62}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="600"
          fill={d.isIndexClient ? "#fbbf24" : "#94a3b8"}
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {(d.role || "Member").slice(0, 22)}{d.isDeceased ? ` †${d.deathYear || ""}` : ""}
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border rounded-xl p-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span className="text-sm font-semibold text-foreground">
            {familyName ? `${familyName} — Genogram` : "Kinship & Family Genogram"}
          </span>
          <Badge variant="outline" className="text-xs">{nodes.length} Members</Badge>
          <Badge variant="outline" className="text-xs">{edges.length} Ties</Badge>
          {files.length > 0 && (
            <Badge variant="secondary" className="text-xs">{files.length} GenoPro File{files.length > 1 ? "s" : ""}</Badge>
          )}
        </div>

        {compact ? (
          onOpenFull && (
            <Button size="sm" variant="outline" onClick={onOpenFull} className="gap-1.5 text-xs">
              <Maximize2 className="w-3.5 h-3.5" /> Open Full Genogram Builder
            </Button>
          )
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={openAddMemberModal} className="gap-1.5 text-xs">
              <Plus className="w-3.5 h-3.5" /> Add Member
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={nodes.length < 2}
              onClick={() => openAddRelationshipModal()}
              title={nodes.length < 2 ? "Add at least 2 members to draw a relationship" : "Connect two family members"}
              className="gap-1.5 text-xs"
            >
              <GitBranch className="w-3.5 h-3.5" /> Add Relationship
            </Button>
            <Button size="sm" variant="outline" onClick={handleAutoArrange} className="gap-1.5 text-xs" title="Auto-arrange generations">
              <LayoutGrid className="w-3.5 h-3.5" /> Auto-Arrange
            </Button>
            <div className="flex items-center border border-border rounded-md bg-background">
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))} title="Zoom out">
                <ZoomOut className="w-3.5 h-3.5" />
              </Button>
              <span className="px-1.5 text-xs font-mono text-muted-foreground">{Math.round(zoom * 100)}%</span>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} title="Zoom in">
                <ZoomIn className="w-3.5 h-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Reset view">
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            </div>
            <Button size="sm" variant="outline" onClick={handleExportPng} disabled={nodes.length === 0} className="gap-1 text-xs">
              <Download className="w-3.5 h-3.5" /> PNG
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportPdf} disabled={nodes.length === 0} className="gap-1 text-xs">
              <Download className="w-3.5 h-3.5" /> PDF
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportSvg} disabled={nodes.length === 0} className="gap-1 text-xs">
              <Download className="w-3.5 h-3.5" /> SVG
            </Button>
            <Button
              size="sm"
              variant={showFilesPanel ? "default" : "outline"}
              onClick={() => {
                setShowFilesPanel((v) => !v);
                setTimeout(() => filesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
              }}
              className="gap-1.5 text-xs"
            >
              <FileUp className="w-3.5 h-3.5" /> GenoPro (.gno) Files
            </Button>
          </div>
        )}
      </div>

      {/* Main Canvas or Empty State */}
      {nodes.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center text-muted-foreground space-y-3">
            <Users className="w-12 h-12 mx-auto opacity-40 text-primary" />
            <div>
              <p className="font-semibold text-foreground">No Genogram Members Recorded Yet</p>
              <p className="text-sm mt-1">
                Build the visual family tree directly below or import an existing GenoPro (.gno / .xml) file.
              </p>
            </div>
            {!compact && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <Button onClick={openAddMemberModal} className="gap-1.5">
                  <Plus className="w-4 h-4" /> Add First Family Member
                </Button>
                <Button variant="outline" onClick={() => setShowFilesPanel(true)} className="gap-1.5">
                  <FileUp className="w-4 h-4" /> Import GenoPro (.gno) File
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-xl border border-border bg-slate-950 overflow-hidden shadow-inner">
          <svg
            ref={svgRef}
            viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
            className={`w-full select-none ${compact ? "h-[300px]" : "h-[540px]"}`}
            style={{ touchAction: "none", background: "#0b1120" }}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
            onClick={() => {
              if (!dragState?.moved) {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }
            }}
          >
            <defs>
              <pattern id="geno-grid" width="30" height="30" patternUnits="userSpaceOnUse">
                <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect x={-500} y={-500} width={CANVAS_WIDTH + 1000} height={CANVAS_HEIGHT + 1000} fill="url(#geno-grid)" />

            {/* Subtle Generation Guides */}
            {[
              { y: GEN_Y[-1], label: "Elders / Grandparents" },
              { y: GEN_Y[0], label: "Parents / Caregivers" },
              { y: GEN_Y[1], label: "Children / Youth" },
              { y: GEN_Y[2], label: "Grandchildren" },
            ].map((row) => (
              <g key={row.label} opacity={0.45}>
                <line x1={20} y1={row.y} x2={CANVAS_WIDTH - 20} y2={row.y} stroke="#334155" strokeDasharray="3 6" strokeWidth={1} />
                <text x={24} y={row.y - 8} fontSize="10" fill="#64748b" fontFamily="system-ui, sans-serif">
                  {row.label}
                </text>
              </g>
            ))}

            {/* Edges underneath Nodes */}
            <g>{edges.map(renderEdge)}</g>

            {/* Nodes */}
            <g>{nodes.map(renderNode)}</g>
          </svg>

          {/* Clinical Symbol Legend */}
          <div className="bg-slate-900/95 border-t border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-3.5 rounded-[2px] border-2 border-blue-400 bg-blue-950" /> Male
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-pink-400 bg-pink-950" /> Female
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rotate-45 border-2 border-purple-400 bg-purple-950" /> Non-Binary / Two-Spirit
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-3.5 rounded-[2px] border-2 border-amber-400 ring-1 ring-amber-400" /> Index Client
              </span>
              <span className="flex items-center gap-1.5">
                <span className="font-bold text-slate-100">✕</span> Deceased
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-400">
              <span><strong className="text-amber-400">—</strong> Union</span>
              <span><strong className="text-emerald-400">- -</strong> Kinship Care</span>
              <span><strong className="text-emerald-400">═</strong> Close Tie</span>
              <span><strong className="text-red-400">∿</strong> Conflicted</span>
              <span><strong className="text-orange-400">||</strong> Cut-Off</span>
            </div>
          </div>
        </div>
      )}

      {/* Selected Edge Inspector */}
      {!compact && selectedEdge && (
        <Card className="border-amber-500/40 bg-muted/30">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <span className="font-semibold text-foreground">{selectedEdge.label}</span>
              <span className="text-muted-foreground mx-2">•</span>
              <span className="text-xs text-muted-foreground">
                Emotional style: {selectedEdge.data?.emotionalStyle || "normal"}
              </span>
              {selectedEdge.data?.notes && (
                <p className="text-xs text-muted-foreground mt-1">{selectedEdge.data.notes}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => handleDeleteRelationship(selectedEdge.relationshipId)}
                className="gap-1.5 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Connection
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedEdgeId(null)}>Close</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Selected Member Inspector */}
      {!compact && selectedNode && (
        <Card className="bg-muted/30 border-primary/40 animate-in fade-in slide-in-from-top-2">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <User className="w-4 h-4 text-primary" />
                  {selectedNode.data.fullName}
                  {selectedNode.data.isIndexClient && <Badge className="text-[10px]">Index Client</Badge>}
                  {selectedNode.data.isDeceased && <Badge variant="secondary" className="text-[10px]">Deceased</Badge>}
                </CardTitle>
                <CardDescription>
                  Role: {selectedNode.data.role} • Gender: {selectedNode.data.gender}
                  {selectedNode.data.dateOfBirth ? ` • DOB: ${selectedNode.data.dateOfBirth}` : ""}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openEditMemberModal(selectedNode)} className="gap-1.5 text-xs">
                  <Pencil className="w-3.5 h-3.5" /> Edit Member
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={nodes.length < 2}
                  onClick={() => openAddRelationshipModal(selectedNode.id)}
                  className="gap-1.5 text-xs"
                >
                  <Link2 className="w-3.5 h-3.5" /> Connect Member
                </Button>
                <Button size="sm" variant="destructive" onClick={() => handleDeleteMember(selectedNode)} className="gap-1.5 text-xs">
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedNodeId(null)}>Close</Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="text-xs space-y-3">
            {selectedNode.data.notes && (
              <p className="text-muted-foreground bg-background/60 border border-border rounded-lg p-2.5">
                {selectedNode.data.notes}
              </p>
            )}
            <div>
              <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px] mb-1.5">
                Connected Relationships ({connectedEdges.length})
              </p>
              {connectedEdges.length === 0 ? (
                <p className="text-muted-foreground">No connections drawn for this individual yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {connectedEdges.map((edge) => {
                    const srcName = nodes.find((n) => n.id === edge.source)?.data?.fullName || "Member A";
                    const dstName = nodes.find((n) => n.id === edge.target)?.data?.fullName || "Member B";
                    return (
                      <div key={edge.id} className="flex items-center justify-between gap-2 bg-card border border-border rounded-lg px-3 py-2">
                        <span className="truncate">
                          <strong>{srcName}</strong> <span className="text-primary mx-1">({edge.label})</span> <strong>{dstName}</strong>
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-destructive shrink-0"
                          onClick={() => handleDeleteRelationship(edge.relationshipId)}
                          title="Delete relationship"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* GenoPro (.gno / .xml / .pdf) Files Attachment & Import Panel */}
      {!compact && (showFilesPanel || files.length > 0) && (
        <Card ref={filesSectionRef} className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-primary" /> GenoPro Files (.gno / .xml) & Saved Exports
            </CardTitle>
            <CardDescription>
              Attach original GenoPro diagrams (.gno, .xml, .ged) or exported PDF/PNG trees directly to this family record.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleUploadGnoFile} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-muted/30 p-3.5 rounded-xl border border-border">
              <div className="md:col-span-5 space-y-1.5">
                <Label className="text-xs">Select GenoPro / Export File</Label>
                <Input
                  type="file"
                  accept=".gno,.xml,.ged,.pdf,.png,.jpg,.jpeg,.svg,.zip"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="text-xs cursor-pointer"
                />
              </div>
              <div className="md:col-span-4 space-y-1.5">
                <Label className="text-xs">Description / Notes</Label>
                <Input
                  placeholder="e.g. Initial intake genogram v1"
                  value={uploadDesc}
                  onChange={(e) => setUploadDesc(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="md:col-span-3 flex items-center justify-end gap-2">
                <Button type="submit" disabled={!uploadFile || uploadingFile} className="w-full gap-1.5 text-xs">
                  {uploadingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                  {uploadingFile ? "Uploading..." : "Upload File"}
                </Button>
              </div>
              <div className="md:col-span-12 flex items-center gap-2 pt-1">
                <input
                  id="auto-import-gno"
                  type="checkbox"
                  checked={autoImportGno}
                  onChange={(e) => setAutoImportGno(e.target.checked)}
                  className="rounded border-border"
                />
                <label htmlFor="auto-import-gno" className="text-xs text-muted-foreground cursor-pointer">
                  Auto-import individuals & relationships into interactive canvas when uploading a GenoPro (.gno / .xml) file
                </label>
              </div>
            </form>

            {files.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">
                No GenoPro files attached to this family yet.
              </p>
            ) : (
              <div className="divide-y divide-border border border-border rounded-xl overflow-hidden">
                {files.map((f) => (
                  <div key={f.id} className="p-3 flex flex-wrap items-center justify-between gap-3 bg-card text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{f.original_filename}</p>
                      <p className="text-muted-foreground">
                        {formatFileSize(f.size_bytes)}
                        {f.description ? ` • ${f.description}` : ""}
                        {f.created_at ? ` • Uploaded ${new Date(f.created_at).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" asChild className="h-7 text-xs gap-1">
                        <a href={resolveDownloadUrl(f.download_url)} target="_blank" rel="noopener noreferrer">
                          <Download className="w-3 h-3" /> Download
                        </a>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        disabled={deletingFileId === f.id}
                        onClick={() => handleDeleteGnoFile(f.id)}
                        title="Delete file"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Add / Edit Member Dialog */}
      <Dialog open={memberModalOpen} onOpenChange={setMemberModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingNode ? "Edit Family Member" : "Add Family Member to Genogram"}</DialogTitle>
            <DialogDescription>
              Configure clinical genogram symbol, generation row, and kinship role.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMember} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>First Name *</Label>
                <Input value={memberForm.first_name} onChange={(e) => setMemberForm({ ...memberForm, first_name: e.target.value })} required />
              </div>
              <div>
                <Label>Last Name *</Label>
                <Input value={memberForm.last_name} onChange={(e) => setMemberForm({ ...memberForm, last_name: e.target.value })} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Preferred / Spirit Name</Label>
                <Input value={memberForm.preferred_name} onChange={(e) => setMemberForm({ ...memberForm, preferred_name: e.target.value })} />
              </div>
              <div>
                <Label>Date of Birth</Label>
                <Input type="date" value={memberForm.date_of_birth} onChange={(e) => setMemberForm({ ...memberForm, date_of_birth: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Gender (Symbol Shape)</Label>
                <Select value={memberForm.gender} onValueChange={(v) => setMemberForm({ ...memberForm, gender: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Female">Female (Circle)</SelectItem>
                    <SelectItem value="Male">Male (Square)</SelectItem>
                    <SelectItem value="Non-Binary / Two-Spirit">Non-Binary / Two-Spirit (Diamond)</SelectItem>
                    <SelectItem value="Unknown">Unknown (?)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Generation Row</Label>
                <Select value={memberForm.generation} onValueChange={(v) => setMemberForm({ ...memberForm, generation: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="-1">Elders / Grandparents (Top)</SelectItem>
                    <SelectItem value="0">Parents / Caregivers (Middle Top)</SelectItem>
                    <SelectItem value="1">Children / Youth (Middle Bottom)</SelectItem>
                    <SelectItem value="2">Grandchildren (Bottom)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Kinship / Family Role</Label>
              <Select
                value={memberForm.role}
                onValueChange={(v) =>
                  setMemberForm((prev) => ({
                    ...prev,
                    role: v,
                    generation: editingNode ? prev.generation : inferGenerationFromRole(v),
                  }))
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={memberForm.is_index_client}
                  onChange={(e) => setMemberForm({ ...memberForm, is_index_client: e.target.checked })}
                />
                Mark as Index Client (Double Border)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={memberForm.is_deceased}
                  onChange={(e) => setMemberForm({ ...memberForm, is_deceased: e.target.checked })}
                />
                Deceased (Cross Symbol)
              </label>
            </div>
            {memberForm.is_deceased && (
              <div>
                <Label>Year / Date Passed</Label>
                <Input placeholder="e.g. 2019" value={memberForm.death_year} onChange={(e) => setMemberForm({ ...memberForm, death_year: e.target.value })} />
              </div>
            )}
            <div>
              <Label>Clinical / Kinship Notes</Label>
              <Textarea rows={2} value={memberForm.notes} onChange={(e) => setMemberForm({ ...memberForm, notes: e.target.value })} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMemberModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={memberSaving}>
                {memberSaving ? "Saving..." : editingNode ? "Save Changes" : "Add to Genogram"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Relationship Dialog */}
      <Dialog open={relModalOpen} onOpenChange={setRelModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Connect Family Members</DialogTitle>
            <DialogDescription>
              Draw a kinship, union, or emotional relationship line on the genogram.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRelationship} className="space-y-4">
            <div>
              <Label>First Person</Label>
              <Select value={relForm.person_a_id} onValueChange={(v) => setRelForm({ ...relForm, person_a_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select person" /></SelectTrigger>
                <SelectContent>
                  {nodes.map((n) => (
                    <SelectItem key={n.id} value={n.id}>{n.data.fullName} ({n.data.role})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Relationship Type</Label>
              <Select value={relForm.relationship_type} onValueChange={(v) => setRelForm({ ...relForm, relationship_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RELATIONSHIP_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Second Person</Label>
              <Select value={relForm.person_b_id} onValueChange={(v) => setRelForm({ ...relForm, person_b_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select person" /></SelectTrigger>
                <SelectContent>
                  {nodes.map((n) => (
                    <SelectItem key={n.id} value={n.id}>{n.data.fullName} ({n.data.role})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Emotional / Support Line Style</Label>
              <Select value={relForm.emotional_style} onValueChange={(v) => setRelForm({ ...relForm, emotional_style: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EMOTIONAL_STYLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Notes (optional)</Label>
              <Textarea rows={2} value={relForm.notes} onChange={(e) => setRelForm({ ...relForm, notes: e.target.value })} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRelModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={relSaving}>{relSaving ? "Connecting..." : "Add Connection"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
