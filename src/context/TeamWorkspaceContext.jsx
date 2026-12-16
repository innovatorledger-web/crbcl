import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "@/api";
import { useAuth } from "@/context/AuthContext";
import { PATH_TO_TEAM_ID, TEAMS, TEAM_CANONICAL_PATHS } from "@/pages/Teams";

const ACTIVE_TEAM_STORAGE_KEY = "crbcl_active_team_id";

const ROUTE_EXIT_TO_GLOBAL_PREFIXES = [
  "/admin",
  "/ceo",
  "/executive",
  "/director",
  "/board",
];

const EXTRA_TEAM_PATH_MATCHERS = [
  { prefix: "/post-majority", teamId: 22 },
  { prefix: "/intake-contact-us", teamId: 24 },
  { prefix: "/front-desk", teamId: 24 },
  { prefix: "/office-coordinator", teamId: 23 },
  { prefix: "/office-coordination-facilities", teamId: 23 },
  { prefix: "/policy-data", teamId: 25 },
];

export const TEAM_WORKSPACE_CONFIGS = {
  1: {
    teamCode: "executive_leadership",
    primaryDepartment: "Governance & Executive Leadership",
    departmentAliases: ["executive leadership", "governance & executive leadership", "executive", "executive administration"],
    caseTypes: [],
    keywords: ["executive"],
    sidebarPaths: ["/executive-leadership", "/cases", "/clients", "/programs", "/funding", "/employees", "/reports", "/company-policy", "/schedule"],
  },
  2: {
    teamCode: "cfs_protection",
    primaryDepartment: "Growing Up Well (Protection Services)",
    departmentAliases: ["child & family services", "child & family services (protection)", "case management", "resource team"],
    caseTypes: ["CHILD_PROTECTION", "FAMILY_SUPPORT", "PLACEMENT"],
    keywords: ["protection", "child & family", "cfs", "safety plan"],
    sidebarPaths: ["/child-family-services", "/intake/new", "/intake", "/cases", "/clients", "/families", "/genogram", "/placement-homes", "/resource-team", "/schedule", "/schedule/team", "/staffing", "/incidents", "/company-policy"],
  },
  3: {
    teamCode: "prevention",
    primaryDepartment: "Enhancement & Preservation (Prevention Services)",
    departmentAliases: ["prevention", "prevention & healing", "enhancement & preservation (prevention services)", "prevention - miyo mahcihowin", "prevention - eagle's nest", "prevention - household wellness", "prevention - youth, middle years & early years coordinators"],
    caseTypes: ["PREVENTION", "FAMILY_PRESERVATION", "PREVENTION_WELLNESS"],
    keywords: ["prevention", "healing", "miyo mahcihowin", "eagle", "wellness"],
    sidebarPaths: ["/prevention-healing", "/intake/new", "/intake", "/cases", "/clients", "/families", "/programs", "/schedule", "/schedule/team", "/staffing", "/company-policy"],
  },
  4: {
    teamCode: "sacred_wolf_lodge",
    primaryDepartment: "Sacred Wolf Lodge",
    departmentAliases: ["sacred wolf lodge"],
    caseTypes: ["RESIDENTIAL", "FAMILY_SUPPORT"],
    keywords: ["sacred wolf"],
    sidebarPaths: ["/sacred-wolf-lodge", "/cases", "/clients", "/families", "/programs", "/schedule", "/schedule/team", "/incidents", "/company-policy"],
  },
  5: {
    teamCode: "housing",
    primaryDepartment: "Housing (Home Fire)",
    departmentAliases: ["housing", "home fire", "housing (home fire)"],
    caseTypes: ["HOUSING_SUPPORT"],
    keywords: ["home fire", "housing", "shelter"],
    sidebarPaths: ["/home-fire", "/housing", "/cases", "/clients", "/families", "/schedule", "/company-policy"],
  },
  6: {
    teamCode: "good_life_program",
    primaryDepartment: "Family Support Liaison",
    departmentAliases: ["good life program", "family support liaison"],
    caseTypes: ["FAMILY_SUPPORT", "PREVENTION"],
    keywords: ["good life", "liaison", "fsl"],
    sidebarPaths: ["/family-support-liaison", "/cases", "/clients", "/families", "/schedule", "/staffing", "/company-policy"],
  },
  7: {
    teamCode: "cultural_connections",
    primaryDepartment: "Culture & Traditional Healing",
    departmentAliases: ["cultural connections", "cultural & traditional healing", "culture & traditional healing", "culture & wellness"],
    caseTypes: ["CULTURAL_SUPPORT"],
    keywords: ["cultural", "ceremony", "elder", "traditional"],
    sidebarPaths: ["/cultural-traditional-healing", "/programs", "/clients", "/terminology", "/schedule", "/company-policy"],
  },
  8: {
    teamCode: "youth_engagement",
    primaryDepartment: "Early Learning / Daycare",
    departmentAliases: ["youth engagement", "youth & children programs", "early learning / daycare"],
    caseTypes: ["YOUTH_PROGRAMS"],
    keywords: ["youth", "daycare", "early learning", "ohpikinawasowin"],
    sidebarPaths: ["/youth-children-programs", "/programs", "/clients", "/schedule", "/schedule/team", "/company-policy"],
  },
  9: {
    teamCode: "clinical_wellness",
    primaryDepartment: "Therapy",
    departmentAliases: ["clinical & wellness", "nursing", "therapy"],
    caseTypes: ["CLINICAL", "THERAPY", "MENTAL_HEALTH"],
    keywords: ["clinical", "nursing", "therapy", "counselling"],
    sidebarPaths: ["/clinical-wellness", "/clinical-notes", "/cases", "/clients", "/schedule", "/incidents", "/company-policy"],
  },
  10: {
    teamCode: "intake_investigations",
    primaryDepartment: "Intake & Referrals",
    departmentAliases: ["intake & assessment", "intake & investigations", "intake & referrals"],
    caseTypes: ["INTAKE", "INVESTIGATION"],
    keywords: ["intake", "referral", "screening"],
    sidebarPaths: ["/intake-assessment", "/intake/new", "/intake", "/cases", "/clients", "/families", "/schedule", "/incidents", "/company-policy"],
  },
  11: {
    teamCode: "quality_assurance",
    primaryDepartment: "Quality Assurance & Practice",
    departmentAliases: ["quality assurance & practice", "quality assurance & practice standards", "quality assurance"],
    caseTypes: [],
    keywords: ["quality assurance", "qa", "audit", "compliance"],
    sidebarPaths: ["/quality-assurance-practice", "/qa", "/reports", "/cases", "/incidents", "/company-policy"],
  },
  12: {
    teamCode: "legal_jurisdiction",
    primaryDepartment: "Legal & Jurisdiction",
    departmentAliases: ["legal & jurisdiction"],
    caseTypes: ["LEGAL", "COURT"],
    keywords: ["legal", "court", "miyo pimatisowin"],
    sidebarPaths: ["/legal-jurisdiction", "/cases", "/incidents", "/schedule", "/company-policy"],
  },
  13: {
    teamCode: "human_resources",
    primaryDepartment: "Human Resources",
    departmentAliases: ["human resources"],
    caseTypes: [],
    keywords: ["human resources", "hr", "staffing"],
    sidebarPaths: ["/human-resources", "/employees", "/hr", "/schedule", "/company-policy"],
  },
  14: {
    teamCode: "finance",
    primaryDepartment: "Finance & Administration",
    departmentAliases: ["finance", "finance & administration", "administration"],
    caseTypes: [],
    keywords: ["finance", "invoice", "budget", "purchase order", "funding"],
    sidebarPaths: ["/finance-administration", "/finance", "/finance/requests", "/finance/invoices", "/finance/ledger", "/funding", "/donations", "/company-policy"],
  },
  15: {
    teamCode: "it_asset_mgmt",
    primaryDepartment: "IT & Systems",
    departmentAliases: ["it & asset management", "it & innovation", "it & systems"],
    caseTypes: [],
    keywords: ["it", "system", "asset"],
    sidebarPaths: ["/it-innovation", "/assets", "/company-policy", "/schedule"],
  },
  16: {
    teamCode: "communications",
    primaryDepartment: "Communications",
    departmentAliases: ["communications", "communications & community"],
    caseTypes: [],
    keywords: ["communications", "community", "media"],
    sidebarPaths: ["/communications-community", "/communications", "/programs", "/donations", "/company-policy"],
  },
  17: {
    teamCode: "training",
    primaryDepartment: "Training & Professional Dev.",
    departmentAliases: ["training", "training & professional development", "training & professional dev."],
    caseTypes: [],
    keywords: ["training", "development", "certification"],
    sidebarPaths: ["/training-professional-development", "/employees", "/programs", "/schedule", "/company-policy"],
  },
  18: {
    teamCode: "research_data",
    primaryDepartment: "Data",
    departmentAliases: ["research, data & reporting", "data"],
    caseTypes: [],
    keywords: ["research", "data", "reporting", "outcomes"],
    sidebarPaths: ["/research-data-reporting", "/reports", "/cases", "/clients", "/programs", "/funding", "/company-policy"],
  },
  19: {
    teamCode: "navigation_coordination",
    primaryDepartment: "Prevention - Off-Reserve Navigators",
    departmentAliases: ["navigation", "navigation / case coordination", "navigation team", "prevention - off-reserve navigators"],
    caseTypes: ["NAVIGATION", "REFERRAL_COORDINATION"],
    keywords: ["navigation", "navigator", "off-reserve"],
    sidebarPaths: ["/navigation-team", "/navigator", "/intake/new", "/intake", "/cases", "/clients", "/schedule", "/company-policy"],
  },
  20: {
    teamCode: "growing_up_well",
    primaryDepartment: "Growing Up Well (Protection Services)",
    departmentAliases: ["growing up well", "growing up well (protection services)", "growing up well - intervention & healing"],
    caseTypes: ["CHILD_PROTECTION", "INTERVENTION"],
    keywords: ["growing up well", "intervention", "protective"],
    sidebarPaths: ["/growing-up-well", "/intake/new", "/intake", "/cases", "/clients", "/families", "/genogram", "/incidents", "/schedule", "/schedule/team", "/staffing", "/company-policy"],
  },
  21: {
    teamCode: "culture_team",
    primaryDepartment: "Culture & Wellness",
    departmentAliases: ["culture team", "culture & traditional healing", "culture & wellness", "culture & wellness - kukom/mushoms"],
    caseTypes: ["CULTURAL_SUPPORT"],
    keywords: ["culture", "ceremony", "language", "kukom", "mushom"],
    sidebarPaths: ["/culture-team", "/programs", "/clients", "/terminology", "/schedule", "/company-policy"],
  },
  22: {
    teamCode: "post_majority",
    primaryDepartment: "Post-Majority (Young Adults)",
    departmentAliases: ["post majority", "post-majority", "post-majority (young adults)", "post majority (young adult) team", "growing up well - young adulthood", "young adulthood", "young adulthood (post-majority)"],
    caseTypes: ["POST_MAJORITY_SUPPORT"],
    keywords: ["post-majority", "post majority", "young adult", "aftercare", "transition"],
    sidebarPaths: ["/post-majority", "/post-majority/monthly-reports", "/cases", "/clients", "/programs", "/intake/new", "/intake", "/schedule", "/schedule/team", "/staffing", "/company-policy"],
  },
  23: {
    teamCode: "office_coordinator",
    primaryDepartment: "Operations & Facilities",
    departmentAliases: ["office coordination & facilities", "operations & facilities", "maintenance & facilities", "operations"],
    caseTypes: [],
    keywords: ["office", "facility", "facilities", "fleet", "vehicle", "asset"],
    sidebarPaths: ["/office-coordinator", "/fleet", "/facilities", "/assets", "/housing", "/schedule", "/schedule/team", "/company-policy"],
  },
  24: {
    teamCode: "intake_contact_us",
    primaryDepartment: "Intake / Contact Us",
    departmentAliases: ["intake / contact us", "front desk / first impression", "i & c staff"],
    caseTypes: [],
    keywords: ["intake / contact", "front desk", "public intake", "reception"],
    sidebarPaths: ["/intake-contact-us", "/intake/new", "/intake", "/clients", "/schedule", "/company-policy"],
  },
  25: {
    teamCode: "policy_data",
    primaryDepartment: "Policy & Data",
    departmentAliases: ["policy & data", "policy"],
    caseTypes: [],
    keywords: ["policy", "governance", "compliance"],
    sidebarPaths: ["/policy-data", "/company-policy", "/cases", "/clients", "/reports", "/qa", "/schedule"],
  },
};

const TeamWorkspaceContext = createContext(null);

function resolveTeamIdFromPath(pathname) {
  if (!pathname) return undefined;
  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (normalized === "/" || normalized === "/teams") {
    return null;
  }
  if (ROUTE_EXIT_TO_GLOBAL_PREFIXES.some((p) => normalized === p || normalized.startsWith(`${p}/`))) {
    return null;
  }
  if (PATH_TO_TEAM_ID[normalized]) {
    return PATH_TO_TEAM_ID[normalized];
  }
  const teamRouteMatch = normalized.match(/^\/teams\/(\d+)$/);
  if (teamRouteMatch) {
    return parseInt(teamRouteMatch[1], 10);
  }
  for (const matcher of EXTRA_TEAM_PATH_MATCHERS) {
    if (normalized === matcher.prefix || normalized.startsWith(`${matcher.prefix}/`)) {
      return matcher.teamId;
    }
  }
  // undefined = neutral sub-page (/cases, /clients, /programs, /schedule, etc.) -> preserve activeTeamId
  return undefined;
}

export function TeamWorkspaceProvider({ children }) {
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const [backendTeams, setBackendTeams] = useState([]);
  const [backendTeamsLoaded, setBackendTeamsLoaded] = useState(false);
  const [activeTeamId, setActiveTeamIdState] = useState(() => {
    const initialPathId =
      typeof window !== "undefined" ? resolveTeamIdFromPath(window.location.pathname) : undefined;
    if (initialPathId !== undefined) return initialPathId;
    try {
      const saved = sessionStorage.getItem(ACTIVE_TEAM_STORAGE_KEY);
      return saved ? parseInt(saved, 10) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!isAuthenticated) {
      setBackendTeams([]);
      setBackendTeamsLoaded(true);
      return;
    }
    let mounted = true;
    setBackendTeamsLoaded(false);
    api
      .get("/api/v1/teams")
      .then((res) => {
        if (!mounted) return;
        const list = Array.isArray(res) ? res : res?.items || [];
        setBackendTeams(list);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setBackendTeamsLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  const setActiveTeam = useCallback((teamId) => {
    const parsed = teamId ? parseInt(teamId, 10) : null;
    setActiveTeamIdState(parsed);
    try {
      if (parsed) {
        sessionStorage.setItem(ACTIVE_TEAM_STORAGE_KEY, String(parsed));
      } else {
        sessionStorage.removeItem(ACTIVE_TEAM_STORAGE_KEY);
      }
    } catch {}
  }, []);

  const clearTeam = useCallback(() => {
    setActiveTeam(null);
  }, [setActiveTeam]);

  useEffect(() => {
    const resolved = resolveTeamIdFromPath(location.pathname);
    if (resolved !== undefined && resolved !== activeTeamId) {
      setActiveTeam(resolved);
    }
  }, [location.pathname, activeTeamId, setActiveTeam]);

  const activeTeam = useMemo(() => {
    if (!activeTeamId) return null;
    const base = TEAMS.find((t) => t.id === activeTeamId);
    const cfg = TEAM_WORKSPACE_CONFIGS[activeTeamId];
    if (!base || !cfg) return null;

    const aliases = new Set([
      cfg.teamCode.toLowerCase(),
      base.name.toLowerCase(),
      base.short.toLowerCase(),
      ...(cfg.departmentAliases || []).map((a) => a.toLowerCase()),
    ]);

    const backendTeam =
      backendTeams.find((bt) => {
        const bCode = String(bt.code || "").toLowerCase().trim();
        const bName = String(bt.name || "").toLowerCase().trim();
        const bShort = String(bt.short_name || "").toLowerCase().trim();
        return aliases.has(bCode) || aliases.has(bName) || aliases.has(bShort);
      }) || null;

    return {
      ...base,
      ...cfg,
      canonicalPath: TEAM_CANONICAL_PATHS[activeTeamId] || `/teams/${activeTeamId}`,
      backendTeam,
      backendTeamId: backendTeam?.id || null,
    };
  }, [activeTeamId, backendTeams]);

  const filterRecordsForActiveTeam = useCallback(
    (records, kind = "generic") => {
      if (!Array.isArray(records) || !activeTeam) return Array.isArray(records) ? records : [];
      const bId = activeTeam.backendTeamId ? String(activeTeam.backendTeamId).toLowerCase() : null;
      const aliases = new Set(
        [
          activeTeam.teamCode,
          activeTeam.name,
          activeTeam.primaryDepartment,
          ...(activeTeam.departmentAliases || []),
        ]
          .filter(Boolean)
          .map((s) => String(s).toLowerCase().trim())
      );
      const caseTypeSet = new Set((activeTeam.caseTypes || []).map((c) => c.toUpperCase()));
      const keywords = (activeTeam.keywords || []).map((k) => k.toLowerCase());

      return records.filter((rec) => {
        if (!rec || typeof rec !== "object") return false;

        const recTeamId = rec.assigned_team_id || rec.team_id || rec.destination_team_id;
        if (bId && recTeamId) {
          return String(recTeamId).toLowerCase() === bId;
        }

        const deptCandidates = [
          rec.department,
          rec.team_name,
          rec.assigned_team_name,
          rec.destination_department,
          rec.program_area,
        ]
          .filter(Boolean)
          .map((v) => String(v).toLowerCase().trim());

        if (deptCandidates.some((d) => aliases.has(d) || [...aliases].some((a) => d.includes(a)))) {
          return true;
        }

        if (kind === "case" && rec.case_type && caseTypeSet.has(String(rec.case_type).toUpperCase())) {
          return true;
        }

        const haystack = [
          rec.title,
          rec.name,
          rec.program_name,
          rec.case_type,
          rec.description,
          rec.notes,
          rec.referral_source,
          rec.summary,
          rec.category,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (keywords.length > 0 && keywords.some((kw) => haystack.includes(kw))) {
          return true;
        }

        return false;
      });
    },
    [activeTeam]
  );

  const value = useMemo(
    () => ({
      activeTeamId,
      activeTeam,
      activeBackendTeam: activeTeam?.backendTeam || null,
      backendTeams,
      backendTeamsLoaded,
      setActiveTeam,
      clearTeam,
      filterRecordsForActiveTeam,
    }),
    [activeTeamId, activeTeam, backendTeams, backendTeamsLoaded, setActiveTeam, clearTeam, filterRecordsForActiveTeam]
  );

  return <TeamWorkspaceContext.Provider value={value}>{children}</TeamWorkspaceContext.Provider>;
}

export function useTeamWorkspace() {
  const ctx = useContext(TeamWorkspaceContext);
  if (!ctx) {
    return {
      activeTeamId: null,
      activeTeam: null,
      activeBackendTeam: null,
      backendTeams: [],
      backendTeamsLoaded: true,
      setActiveTeam: () => {},
      clearTeam: () => {},
      filterRecordsForActiveTeam: (r) => r,
    };
  }
  return ctx;
}
