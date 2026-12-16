import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { 
  LayoutDashboard, Users, Heart, FolderOpen, BookOpen, 
  Calendar, DollarSign, Gift, FileText, AlertTriangle,
  UserCog, MessageCircle, ChevronLeft, ChevronRight,
  Shield, Menu, X, LayoutGrid, Inbox, Clock, Home,
  CalendarDays, UserCheck, Receipt, BarChart3, CheckSquare, Truck,
  Crown, TrendingUp, Building, ConciergeBell, Landmark, Compass, WifiOff, GitFork
} from "lucide-react";

import { api } from "@/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useTeamWorkspace } from "@/context/TeamWorkspaceContext";
import crbclEmblem from "@/assets/crbcl-emblem.png";
import crbclLogo from "@/assets/crbcl-logo.png";
import crbclLogoDark from "@/assets/crbcl-logo-dark.png";



const getStoredUser = () => api.auth.getStoredUser();

export const getNavItems = (userRoles = [], userEmail = "", userPermissions = [], userMeta = {}) => {
  const normalizedRoles = (Array.isArray(userRoles) ? userRoles : [userRoles])
    .map((r) => (typeof r === "string" ? r : (r?.key || r?.name || r?.role || "")))
    .map((r) => String(r).toLowerCase().trim());
  const email = String(userEmail || "").toLowerCase().trim();
  const perms = new Set(
    (Array.isArray(userPermissions) ? userPermissions : [])
      .map((p) => String(p).toLowerCase().trim())
  );
  const isVerified = userMeta?.isVerified !== false;
  const isSystem = Boolean(userMeta?.isSystem);

  const isItAdmin =
    isVerified &&
    (
      (email === "admin@crbcl.ca" && isSystem) ||
      normalizedRoles.includes("it_admin") ||
      normalizedRoles.includes("admin") ||
      normalizedRoles.includes("administrator") ||
      normalizedRoles.includes("system administrator")
    );

  const isCEO = normalizedRoles.includes("ceo");
  const isExecutiveOffice =
    isCEO ||
    normalizedRoles.includes("executive_officer") ||
    normalizedRoles.includes("executive_assistant");
  const isExecutive = normalizedRoles.includes("executive_director");
  const isDirector = normalizedRoles.includes("director_manager");
  const isProgramDirector = normalizedRoles.includes("program_director");
  const isBoardMember = normalizedRoles.includes("board_member");
  const isSupervisor = normalizedRoles.includes("supervisor");
  const isOfficeCoordinator = normalizedRoles.includes("office_coordinator");

  const hasAny = (...keys) => keys.some((k) => perms.has(k));

  // Board Member navigation: strictly restricted to governance oversight
  if (isBoardMember && !isCEO && !isItAdmin) {
    return [
      { label: "Board Overview", icon: LayoutDashboard, path: "/board" },
      { label: "Actions & Decisions", icon: CheckSquare, path: "/board?tab=actions" },
      { label: "Strategic Initiatives", icon: TrendingUp, path: "/board?tab=initiatives" },
      { label: "Performance & Risk", icon: BarChart3, path: "/board?tab=performance" },
      { label: "Department Reports", icon: FileText, path: "/board?tab=reports" },
    ];
  }

  const items = [];

  // Dedicated Portals
  if (isItAdmin) {
    items.push({ label: "Admin & IT Portal", icon: Shield, path: "/admin" });
  }
  if (isExecutiveOffice) {
    items.push({ label: "CEO Dashboard", icon: Crown, path: "/ceo" });
  }
  if (isExecutive) {
    items.push({ label: "Executive Dashboard", icon: TrendingUp, path: "/executive" });
  }

  // Intake & Triage
  if (hasAny("intake.create", "intake.read")) {
    items.push({ label: "Intake Form", icon: Inbox, path: "/intake/new" });
  }
  if (hasAny("intake.read")) {
    items.push({ label: "Intake & Referrals", icon: FileText, path: "/intake" });
  }
  if (hasAny("public_intake.read", "front_desk.dashboard.read")) {
    items.push({ label: "Intake / Contact Us", icon: ConciergeBell, path: "/intake-contact-us" });
  }

  // General Staff & Scheduling
  if (hasAny("case.read", "intake.read", "client.read", "placement_home.read")) {
    items.push({ label: "Offline Workspace", icon: WifiOff, path: "/offline-workspace" });
  }
  items.push({ label: "My Schedule", icon: Calendar, path: "/schedule" });
  if (hasAny("calendar.read_team", "calendar.write") || isSupervisor || isDirector || isProgramDirector || isOfficeCoordinator) {
    items.push({ label: "Team Calendar", icon: CalendarDays, path: "/schedule/team" });
  }
  if (hasAny("staffing.read", "staffing.create", "case.read")) {
    items.push({ label: "Staffing Facilitator", icon: UserCheck, path: "/staffing" });
  }
  items.push(
    { label: "Team Dashboards", icon: LayoutGrid, path: "/teams" },
    { label: "Company Policy", icon: BookOpen, path: "/company-policy" },
  );

  // Casework, Clients & Families
  if (hasAny("case.read")) {
    items.push({ label: "Cases", icon: FolderOpen, path: "/cases" });
  }
  if (hasAny("placement_home.read", "resource_home.read")) {
    items.push({ label: "Placement Homes", icon: Home, path: "/placement-homes" });
  }
  if (hasAny("resource_dashboard.read")) {
    items.push({ label: "Resource Team", icon: Building, path: "/resource-team" });
  }
  if (hasAny("resource_recruitment.read")) {
    items.push({ label: "Recruitment Pipeline", icon: Users, path: "/resource-team/recruitment" });
  }

  // Finance, Reporting, QA & Fleet
  if (hasAny("finance.request.read", "finance.budget.read")) {
    items.push({ label: "Finance & Billing", icon: DollarSign, path: "/finance" });
  }
  if (hasAny("report.read")) {
    items.push({ label: "Reporting & Hub", icon: BarChart3, path: "/reports" });
  }
  if (hasAny("qa.read")) {
    items.push({ label: "Quality Assurance", icon: CheckSquare, path: "/qa" });
  }
  if (hasAny("fleet.read", "fleet.vehicle.read")) {
    items.push({ label: "Fleet & Vehicles", icon: Truck, path: "/fleet" });
  }
  if (hasAny("finance.request.read")) {
    items.push({ label: "Purchase Orders", icon: FileText, path: "/finance/requests" });
  }
  if (hasAny("finance.invoice.read")) {
    items.push({ label: "Placement Invoices", icon: Receipt, path: "/finance/invoices" });
  }
  if (hasAny("finance.ledger.read", "finance.request.read")) {
    items.push({ label: "Financial Ledger", icon: BookOpen, path: "/finance/ledger" });
  }

  if (hasAny("client.read")) {
    items.push({ label: "Clients", icon: Users, path: "/clients" });
  }
  if (hasAny("family.read")) {
    items.push({ label: "Families", icon: Heart, path: "/families" });
  }
  if (hasAny("family.relationships.read", "family.read")) {
    items.push({ label: "Genogram Builder", icon: GitFork, path: "/genogram" });
  }

  // Programs, HR, Facilities & Community
  if (hasAny("program.manage")) {
    items.push({ label: "Programs", icon: BookOpen, path: "/programs" });
  }
  if (hasAny("hr.employee.read", "hr.dashboard.read")) {
    items.push({ label: "Staff Directory", icon: Users, path: "/employees" });
  }
  if (hasAny("housing.unit.read")) {
    items.push({ label: "Housing Units", icon: Home, path: "/housing" });
  }
  if (hasAny("facilities.facility.read")) {
    items.push({ label: "Facilities", icon: LayoutGrid, path: "/facilities" });
  }
  if (hasAny("asset.item.read")) {
    items.push({ label: "IT Assets", icon: Shield, path: "/assets" });
  }
  if (hasAny("volunteer.record.read")) {
    items.push({ label: "Volunteers", icon: UserCheck, path: "/volunteers" });
  }
  if (hasAny("grant.manage", "finance.budget.read")) {
    items.push({ label: "Funding", icon: DollarSign, path: "/funding" });
  }
  if (hasAny("donation.donor.read", "donation.donor.manage")) {
    items.push({ label: "Donations", icon: Gift, path: "/donations" });
  }
  if (hasAny("clinical.note.read")) {
    items.push({ label: "Clinical Notes", icon: FileText, path: "/clinical-notes" });
  }
  if (hasAny("incident.manage", "case.read")) {
    items.push({ label: "Incidents", icon: AlertTriangle, path: "/incidents" });
  }
  if (hasAny("terminology.manage", "client.cultural.read")) {
    items.push({ label: "Cultural Terminology", icon: BookOpen, path: "/terminology" });
  }
  if (hasAny("ai.query", "case.read")) {
    items.push({ label: "Ask Red Bear", icon: MessageCircle, path: "/ask-red-bear" });
  }

  return items;
};

export default function Sidebar() {
  const location = useLocation();
  const { user: authUser } = useAuth();
  const { isDark, activeAccent } = useTheme();
  const { activeTeam, clearTeam } = useTeamWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userRoles, setUserRoles] = useState(() => {
    const u = getStoredUser();
    return Array.isArray(u?.roles) ? u.roles : (u?.role ? [u.role] : []);
  });
  const [userEmail, setUserEmail] = useState(() => getStoredUser()?.email || "");
  const [userPermissions, setUserPermissions] = useState(() => {
    const u = getStoredUser();
    return Array.isArray(u?.permissions) ? u.permissions : [];
  });
  const [userMeta, setUserMeta] = useState(() => {
    const u = getStoredUser();
    return {
      isVerified: u?.is_verified !== false,
      isSystem: Boolean(u?.is_system),
    };
  });

  React.useEffect(() => {
    if (authUser) {
      const roles = Array.isArray(authUser?.roles)
        ? authUser.roles
        : (authUser?.role ? [authUser.role] : []);
      setUserRoles(roles);
      setUserEmail(authUser?.email || "");
      setUserPermissions(Array.isArray(authUser?.permissions) ? authUser.permissions : []);
      setUserMeta({
        isVerified: authUser?.is_verified !== false,
        isSystem: Boolean(authUser?.is_system),
      });
    }
  }, [authUser]);

  React.useEffect(() => {
    api.auth.me().then((u) => {
      if (u) {
        const roles = Array.isArray(u?.roles) ? u.roles : (u?.role ? [u.role] : []);
        setUserRoles(roles);
        setUserEmail(u?.email || "");
        setUserPermissions(Array.isArray(u?.permissions) ? u.permissions : []);
        setUserMeta({
          isVerified: u?.is_verified !== false,
          isSystem: Boolean(u?.is_system),
        });
      }
    }).catch(() => {});
  }, []);

  const normalizedRoles = (Array.isArray(userRoles) ? userRoles : [userRoles])
    .map((r) => (typeof r === "string" ? r : (r?.key || r?.name || r?.role || "")))
    .map((r) => String(r).toLowerCase().trim());
  const normalizedEmail = String(userEmail || "").toLowerCase().trim();
  const isItAdmin =
    userMeta?.isVerified !== false &&
    (
      (normalizedEmail === "admin@crbcl.ca" && Boolean(userMeta?.isSystem)) ||
      normalizedRoles.includes("it_admin") ||
      normalizedRoles.includes("admin") ||
      normalizedRoles.includes("administrator") ||
      normalizedRoles.includes("system administrator")
    );
  const isBoardOnly =
    normalizedRoles.includes("board_member") &&
    !normalizedRoles.includes("ceo") &&
    !isItAdmin;

  const baseNavItems = getNavItems(userRoles, userEmail, userPermissions, userMeta);
  const navByPath = new Map(baseNavItems.map((item) => [item.path, item]));

  const visibleNavItems = React.useMemo(() => {
    if (!activeTeam || isBoardOnly) {
      return baseNavItems;
    }

    const extraTeamRoutes = {
      [activeTeam.canonicalPath]: {
        label: `${activeTeam.short} Overview`,
        icon: LayoutDashboard,
        path: activeTeam.canonicalPath,
      },
      "/post-majority/monthly-reports": {
        label: "Monthly Reports",
        icon: FileText,
        path: "/post-majority/monthly-reports",
      },
      "/office-coordinator": {
        label: "Office Coordinator",
        icon: Building,
        path: "/office-coordinator",
      },
      "/hr": {
        label: "HR Workspace",
        icon: Users,
        path: "/hr",
      },
      "/navigator": {
        label: "Navigator Workspace",
        icon: Compass,
        path: "/navigator",
      },
      "/policy-data": {
        label: "Policy & Data",
        icon: FileText,
        path: "/policy-data",
      },
      "/communications": {
        label: "Communications",
        icon: MessageCircle,
        path: "/communications",
      },
    };

    const items = [];
    const seen = new Set();
    const paths = Array.isArray(activeTeam.sidebarPaths) && activeTeam.sidebarPaths.length > 0
      ? activeTeam.sidebarPaths
      : [activeTeam.canonicalPath];

    for (const p of paths) {
      if (!p || seen.has(p)) continue;
      const item = extraTeamRoutes[p] || navByPath.get(p);
      if (item) {
        items.push(item);
        seen.add(p);
      }
    }

    if (items.length === 0 && activeTeam.canonicalPath) {
      items.push({
        label: `${activeTeam.short} Overview`,
        icon: LayoutDashboard,
        path: activeTeam.canonicalPath,
      });
    }

    return items;
  }, [activeTeam, isBoardOnly, baseNavItems, navByPath]);

  const navContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="p-3 border-b border-sidebar-border flex items-center justify-center min-h-[72px]">
        <Link
          to="/"
          onClick={() => {
            clearTeam();
            setMobileOpen(false);
          }}
          className="group focus:outline-none flex items-center justify-center w-full transition-transform hover:scale-[1.02] duration-200"
          title="Chief Red Bear Children's Lodge"
        >
          {collapsed ? (
            <div className={!isDark && activeAccent?.logoNeedsLightPill ? "bg-white/85 p-1 rounded-lg shadow-sm ring-1 ring-black/5" : ""}>
              <img
                src={crbclEmblem}
                alt="Chief Red Bear Children's Lodge"
                className={`w-10 h-10 object-contain mx-auto transition-transform group-hover:scale-110 ${
                  isDark ? "drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]" : ""
                }`}
              />
            </div>
          ) : (
            <div className={!isDark && activeAccent?.logoNeedsLightPill ? "bg-white/85 rounded-xl px-3 py-1.5 shadow-sm ring-1 ring-black/5" : ""}>
              <img
                src={isDark ? crbclLogoDark : crbclLogo}
                alt="Chief Red Bear Children's Lodge"
                className={`h-16 w-auto max-w-[200px] object-contain mx-auto py-0.5 ${
                  isDark ? "drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]" : ""
                }`}
              />
            </div>
          )}
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto scrollbar-thin">
        {activeTeam && !isBoardOnly && !collapsed && (
          <div className="px-3 pt-1 pb-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sidebar-foreground/60">
              Active Team
            </div>
            <div className="text-xs font-semibold text-sidebar-foreground truncate">
              {activeTeam.name}
            </div>
          </div>
        )}
        {visibleNavItems.map((item) => {
          const isActive =
            item.path === activeTeam?.canonicalPath
              ? location.pathname === item.path
              : item.path === "/intake"
                ? location.pathname === "/intake" ||
                  (location.pathname.startsWith("/intake/") && !location.pathname.startsWith("/intake/new"))
                : location.pathname === item.path ||
                  (item.path !== "/" && location.pathname.startsWith(`${item.path}/`));
          return (
            <Link
              key={`${item.label}-${item.path}`}
              to={item.path}
              onClick={(e) => {
                setMobileOpen(false);
                if (item.path === "/admin") {
                  e.preventDefault();
                  clearTeam();
                  api.auth.handoffStaffToAdminPortal();
                } else if (item.path === "/teams") {
                  clearTeam();
                }
              }}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200 group
                ${isActive 
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm" 
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }
              `}
            >
              <item.icon className={`w-[18px] h-[18px] flex-shrink-0 ${isActive ? "" : "opacity-70 group-hover:opacity-100"}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

        {activeTeam && !isBoardOnly && (
          <div className="pt-3 mt-3 border-t border-sidebar-border space-y-0.5">
            <Link
              to="/teams"
              onClick={() => {
                clearTeam();
                setMobileOpen(false);
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-all duration-200 group"
            >
              <LayoutGrid className="w-[18px] h-[18px] flex-shrink-0 opacity-70 group-hover:opacity-100" />
              {!collapsed && <span className="truncate">Switch Team</span>}
            </Link>
            {isItAdmin && (
              <button
                type="button"
                onClick={() => {
                  clearTeam();
                  setMobileOpen(false);
                  api.auth.handoffStaffToAdminPortal();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-all duration-200 group text-left"
              >
                <Shield className="w-[18px] h-[18px] flex-shrink-0 opacity-70 group-hover:opacity-100" />
                {!collapsed && <span className="truncate">Admin &amp; IT Portal</span>}
              </button>
            )}
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <>
      {/* Mobile toggle */}
      <button 
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-primary text-primary-foreground rounded-lg shadow-lg"
        onClick={() => setMobileOpen(!mobileOpen)}
      >
        {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div 
          className="lg:hidden fixed inset-0 bg-black/50 z-40"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile sidebar */}
      <aside className={`lg:hidden fixed top-0 left-0 h-full w-64 bg-sidebar z-50 transform transition-transform duration-300 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        {navContent}
      </aside>

      {/* Desktop sidebar */}
      <aside className={`hidden lg:flex flex-col bg-sidebar border-r border-sidebar-border transition-all duration-300 ${collapsed ? "w-[68px]" : "w-60"} relative h-screen sticky top-0`}>
        {navContent}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-20 w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center shadow-md hover:scale-110 transition-transform"
        >
          {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      </aside>
    </>
  );
}