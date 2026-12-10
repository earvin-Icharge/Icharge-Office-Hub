import type { Viewer } from "@/lib/viewer";

export type NavIcon =
  | "myday" | "tasks" | "calendar" | "projects" | "meetings" | "issues" | "clients" | "cs" | "team"
  | "employees" | "attendance" | "leave" | "discipline" | "performance"
  | "dashboard" | "reports" | "access" | "updates" | "settings" | "audit" | "trash";

export type NavItem = {
  key: string;
  href: string;
  icon: NavIcon;
  section: "work" | "hr" | "admin";
  /** Build step in SPEC.md section 14 that delivers this page. */
  step: string;
  /** Who sees this menu item (spec 3.3). Pages a person can't use are hidden. */
  canSee: (v: Viewer) => boolean;
};

const leader = (v: Viewer) => v.level === "leader";
const manager = (v: Viewer) => v.level === "manager";
const heads = (v: Viewer, code: string) => v.headOf.includes(code);
const everyone = () => true;

/** Business Development is two departments (owner decision 10 Dec 2026): iCharge ("bd") and iScreen ("bd_iscreen"). Same list as is_bd_code() in the database. */
export const BD_CODES = ["bd", "bd_iscreen"];
export const inBd = (v: Viewer) => v.departmentCode != null && BD_CODES.includes(v.departmentCode);
const headsBd = (v: Viewer) => v.headOf.some((c) => BD_CODES.includes(c));

/**
 * Customer service staff (owner decision 26 Nov 2026): Staff-level people in the CS department see only the CS menu below.
 * A CS lead (head of CS), people with HR or Finance access, Managers and Leaders keep the full menu.
 */
export const isCsStaff = (v: Viewer) => v.level === "staff" && v.departmentCode === "cs" && !v.hr && !v.finance && !heads(v, "cs");
const CS_STAFF_MENU = new Set(["myday", "tasks", "calendar", "meetings", "issues", "cs", "attendance", "leave", "settings"]);

export const NAV: NavItem[] = [
  { key: "myday", href: "/today", icon: "myday", section: "work", step: "1a", canSee: everyone },
  { key: "tasks", href: "/tasks", icon: "tasks", section: "work", step: "2", canSee: everyone },
  { key: "calendar", href: "/calendar", icon: "calendar", section: "work", step: "4", canSee: everyone },
  { key: "projects", href: "/projects", icon: "projects", section: "work", step: "4", canSee: everyone },
  { key: "meetings", href: "/meetings", icon: "meetings", section: "work", step: "5", canSee: everyone },
  { key: "issues", href: "/issues", icon: "issues", section: "work", step: "6", canSee: everyone },
  {
    key: "clients", href: "/clients", icon: "clients", section: "work", step: "6",
    canSee: (v) => leader(v) || v.finance || headsBd(v) || inBd(v),
  },
  {
    key: "cs", href: "/cs", icon: "cs", section: "work", step: "6",
    canSee: (v) => leader(v) || manager(v) || v.finance || v.departmentCode === "cs" || v.departmentCode === "ops",
  },
  { key: "team", href: "/team", icon: "team", section: "work", step: "11", canSee: (v) => leader(v) || manager(v) },

  { key: "employees", href: "/hr/employees", icon: "employees", section: "hr", step: "7", canSee: everyone },
  { key: "attendance", href: "/hr/attendance", icon: "attendance", section: "hr", step: "8", canSee: everyone },
  { key: "leave", href: "/hr/leave", icon: "leave", section: "hr", step: "9", canSee: everyone },
  { key: "discipline", href: "/hr/discipline", icon: "discipline", section: "hr", step: "10", canSee: everyone }, // own cases for everyone (Staff basics)
  { key: "performance", href: "/performance", icon: "performance", section: "hr", step: "11", canSee: everyone }, // own snapshot for everyone

  // Only Leaders see the Dashboard (owner's strict rule, 10 Dec 2026).
  { key: "dashboard", href: "/dashboard", icon: "dashboard", section: "admin", step: "11", canSee: leader },
  { key: "reports", href: "/reports", icon: "reports", section: "admin", step: "11", canSee: everyone },
  { key: "access", href: "/settings/access", icon: "access", section: "admin", step: "1b", canSee: (v) => leader(v) || v.hr },
  { key: "updates", href: "/settings/updates", icon: "updates", section: "admin", step: "1c", canSee: leader },
  {
    key: "settings", href: "/settings", icon: "settings", section: "admin", step: "12",
    canSee: everyone,
  },
  { key: "audit", href: "/audit", icon: "audit", section: "admin", step: "12", canSee: (v) => leader(v) || v.hr },
  { key: "trash", href: "/trash", icon: "trash", section: "admin", step: "12", canSee: leader },
];

export function visibleNav(v: Viewer) {
  const cs = isCsStaff(v);
  return NAV.filter((item) => item.canSee(v) && (!cs || CS_STAFF_MENU.has(item.key)));
}

export function findNav(pathname: string) {
  return NAV.find((item) => item.href === pathname);
}

/** Phone bottom menu (spec 2): My day, Tasks, [Time in], Leave, Issues. */
export const PHONE_NAV = ["myday", "tasks", "timein", "leave", "issues"] as const;
