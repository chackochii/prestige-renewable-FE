// Sidebar: brand, search trigger and the permission-driven nav.

import { NavLink, useLocation } from "react-router-dom";
import {
  Briefcase,
  CalendarDays,
  CircleDollarSign,
  ClipboardCheck,
  FileText,
  Gauge,
  HardHat,
  House,
  LayoutGrid,
  Megaphone,
  Boxes,
  Receipt,
  Wrench,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useMemo } from "react";
import { useAppSelector } from "@/store";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { buildNav } from "@/helpers/navigation";
import { unitLogo } from "@/helpers/brand";

const ICONS = {
  home: House,
  leads: ClipboardCheck,
  pipeline: Briefcase,
  proposals: Send,
  marketing: Megaphone,
  inventory: Boxes,
  labour: Wrench,
  purchasing: Truck,
  approvals: FileText,
  procurement: ShoppingCart,
  construction: HardHat,
  "crew-availability": CalendarDays,
  quotes: Receipt,
  costs: CircleDollarSign,
  billing: Wallet,
  warranty: ShieldCheck,
  referrers: Users,
  dashboards: Gauge,
  admin: Settings,
};

// The sidebar is exactly these pages, in this order (and only the ones this person may open in this
// business unit). Other registry pages (Costs, Warranty, Dashboards) keep their routes but
// are not in the sidebar - add a page's code here to show it.
const NAV_ORDER = [
  "home",
  "leads",
  "pipeline",
  "quotes",
  "proposals",
  "billing",
  "approvals",
  "procurement",
  "inventory",
  "labour",
  "purchasing",
  "construction",
  "marketing",
  "referrers",
  "crew-availability",
  "admin",
];
const NAV_LABELS = {
  leads: "Lead Board",
  pipeline: "Jobs Board",
  procurement: "Product Allocation",
  purchasing: "Procurement",
  labour: "Labour & Service",
  billing: "Invoicing",
  referrers: "Referrals",
  "crew-availability": "Crew Availability",
  admin: "Control Centre",
};

export default function SidebarNav({ open, onClose, onSearch }) {
  const { user } = useAuth();
  const { unit } = useBusinessUnit();
  const pages = useAppSelector((s) => s.pages.items);
  // Business units and DNSP networks are Control Centre tabs.
  const inSuperadmin = useLocation().pathname.startsWith("/superadmin");
  // The pages and names the business asked for, in the order they asked for.
  const items = useMemo(() => {
    // The crew calendar is a page of its own that the page registry does not list yet:
    // it shows for anyone who can open Construction.
    const base = buildNav({ pages, user, unit });
    const at = base.findIndex((item) => item.code === "construction");
    if (at !== -1) base.splice(at + 1, 0, { code: "crew-availability", label: "Crew Availability", path: "/crew-availability" });
    const built = base.map((item) => (NAV_LABELS[item.code] ? { ...item, label: NAV_LABELS[item.code] } : item));
    return built.filter((item) => NAV_ORDER.includes(item.code)).sort((a, b) => NAV_ORDER.indexOf(a.code) - NAV_ORDER.indexOf(b.code));
  }, [pages, user, unit]);

  return (
    <aside className={`sidebar ${open ? "open" : ""}`.trim()}>
      <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="Close menu">
        <X size={18} />
      </button>

      <div className="brand">
        <img {...unitLogo(unit, { dark: true })} style={{ width: "100%" }} />
      </div>

      <button type="button" className="sidebar-search" onClick={onSearch}>
        <Search size={15} />
        <span>Search…</span>
        <kbd>⌘K</kbd>
      </button>

      <nav className="nav" onClick={onClose}>
        {items.map((item) => {
          const Icon = ICONS[item.code] || LayoutGrid;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) => (isActive || (inSuperadmin && item.code === "admin") ? "active" : "")}
            >
              <Icon size={17} />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

    </aside>
  );
}
