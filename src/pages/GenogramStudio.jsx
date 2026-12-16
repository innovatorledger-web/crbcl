import React, { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { familiesApi } from "@/api/families";
import { api } from "@/api";
import Genogram from "@/components/families/Genogram";
import PageHeader from "@/components/shared/PageHeader";
import EmptyState from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";
import { GitFork, Plus, Search, Heart, ExternalLink } from "lucide-react";

export default function GenogramStudio() {
  const { familyId: routeFamilyId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedFamilyId, setSelectedFamilyId] = useState(routeFamilyId || "");
  const [familyFilter, setFamilyFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newFamilyForm, setNewFamilyForm] = useState({
    family_name: "",
    primary_contact_name: "",
    primary_contact_phone: "",
    indigenous_identity: "First Nations",
    band_nation: "",
    notes: "",
  });

  const { data: families = [], isLoading: familiesLoading } = useQuery({
    queryKey: ["genogram-families-list"],
    queryFn: () => familiesApi.list({ sort: "-created_date", limit: 200 }),
  });

  useEffect(() => {
    if (routeFamilyId) {
      setSelectedFamilyId(routeFamilyId);
    } else if (!selectedFamilyId && families.length > 0) {
      setSelectedFamilyId(families[0].id);
    }
  }, [routeFamilyId, families, selectedFamilyId]);

  const activeFamily = families.find((f) => f.id === selectedFamilyId) || null;

  const { data: genogramData, isLoading: genogramLoading } = useQuery({
    queryKey: ["family-genogram", selectedFamilyId],
    queryFn: () => familiesApi.getGenogram(selectedFamilyId),
    enabled: Boolean(selectedFamilyId),
  });

  const handleSelectFamily = (famId) => {
    setSelectedFamilyId(famId);
    navigate(`/genogram/${famId}`, { replace: true });
  };

  const handleGenogramChange = async (newData) => {
    if (newData && selectedFamilyId) {
      queryClient.setQueryData(["family-genogram", selectedFamilyId], newData);
    } else if (selectedFamilyId) {
      await queryClient.invalidateQueries({ queryKey: ["family-genogram", selectedFamilyId] });
    }
    await queryClient.invalidateQueries({ queryKey: ["genogram-families-list"] });
  };

  const handleCreateFamily = async (e) => {
    e.preventDefault();
    if (!newFamilyForm.family_name.trim()) return;
    setCreating(true);
    try {
      const created = await api.entities.Family.create({
        ...newFamilyForm,
        status: "Active",
        risk_level: "Low",
        total_members: 1,
      });
      await queryClient.invalidateQueries({ queryKey: ["genogram-families-list"] });
      setCreateOpen(false);
      setNewFamilyForm({
        family_name: "",
        primary_contact_name: "",
        primary_contact_phone: "",
        indigenous_identity: "First Nations",
        band_nation: "",
        notes: "",
      });
      if (created?.id) {
        handleSelectFamily(created.id);
      }
      toast({ title: "Family file created", description: "You can now build its genogram." });
    } catch (err) {
      toast({ title: "Create failed", description: err.message || "Could not create family.", variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const filteredFamilies = families.filter(
    (f) =>
      !familyFilter.trim() ||
      f.family_name?.toLowerCase().includes(familyFilter.toLowerCase()) ||
      f.primary_contact_name?.toLowerCase().includes(familyFilter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Genogram & Kinship Builder"
        subtitle="GenoPro-compatible visual family trees, kinship maps, emotional ties, and .gno file management"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {selectedFamilyId && (
              <Button variant="outline" size="sm" asChild className="gap-1.5">
                <Link to={`/families/${selectedFamilyId}`}>
                  <ExternalLink className="w-3.5 h-3.5" /> Open Family File
                </Link>
              </Button>
            )}
            <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" /> New Family File
            </Button>
          </div>
        }
      />

      {/* Family Selector Bar */}
      <div className="bg-card border border-border rounded-xl p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Filter families..."
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        <div className="flex-1 min-w-[240px]">
          <Select value={selectedFamilyId} onValueChange={handleSelectFamily}>
            <SelectTrigger className="h-9 text-sm">
              <SelectValue placeholder={familiesLoading ? "Loading families..." : "Select a family file to open genogram"} />
            </SelectTrigger>
            <SelectContent>
              {filteredFamilies.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.family_name} ({f.total_members || 0} members{f.band_nation ? ` • ${f.band_nation}` : ""})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {activeFamily && (
          <div className="text-xs text-muted-foreground flex items-center gap-2">
            <Heart className="w-3.5 h-3.5 text-primary" />
            <span>Status: <strong className="text-foreground">{activeFamily.status}</strong></span>
            <span>•</span>
            <span>Risk: <strong className="text-foreground">{activeFamily.risk_level}</strong></span>
          </div>
        )}
      </div>

      {/* Main Builder Area */}
      {familiesLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        </div>
      ) : families.length === 0 ? (
        <EmptyState
          icon={GitFork}
          title="No family files yet"
          description="Create a family file to start drawing a GenoPro-style genogram or importing .gno files."
          action={
            <Button onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" /> Create First Family File
            </Button>
          }
        />
      ) : !selectedFamilyId ? (
        <EmptyState
          icon={GitFork}
          title="Select a family"
          description="Choose a family file above to view or edit its interactive genogram."
        />
      ) : genogramLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <Genogram
          familyId={selectedFamilyId}
          familyName={activeFamily?.family_name || genogramData?.familyName}
          genogramData={genogramData}
          onChange={handleGenogramChange}
        />
      )}

      {/* New Family Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New Family File</DialogTitle>
            <DialogDescription>Create a family record to begin mapping kinship relationships and genograms.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateFamily} className="space-y-4">
            <div>
              <Label>Family Name *</Label>
              <Input
                placeholder="e.g. Bear / Kequahtooway Family"
                value={newFamilyForm.family_name}
                onChange={(e) => setNewFamilyForm({ ...newFamilyForm, family_name: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Primary Contact</Label>
                <Input
                  value={newFamilyForm.primary_contact_name}
                  onChange={(e) => setNewFamilyForm({ ...newFamilyForm, primary_contact_name: e.target.value })}
                />
              </div>
              <div>
                <Label>Phone</Label>
                <Input
                  value={newFamilyForm.primary_contact_phone}
                  onChange={(e) => setNewFamilyForm({ ...newFamilyForm, primary_contact_phone: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Indigenous Identity</Label>
                <Select
                  value={newFamilyForm.indigenous_identity}
                  onValueChange={(v) => setNewFamilyForm({ ...newFamilyForm, indigenous_identity: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["First Nation", "First Nations", "Non-Status First Nation", "Métis", "Inuit", "Non-Indigenous", "Mixed"].map((i) => (
                      <SelectItem key={i} value={i}>{i}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Band / Nation</Label>
                <Input
                  value={newFamilyForm.band_nation}
                  onChange={(e) => setNewFamilyForm({ ...newFamilyForm, band_nation: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={newFamilyForm.notes}
                onChange={(e) => setNewFamilyForm({ ...newFamilyForm, notes: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={creating || !newFamilyForm.family_name.trim()}>
                {creating ? "Creating..." : "Create & Open Builder"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
