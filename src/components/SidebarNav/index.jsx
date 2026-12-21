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

const NAV_ORDER = ["home", "leads", "pipeline", "approvals", "procurement", "inventory", "purchasing", "quotes", "admin"];
const NAV_LABELS = { leads: "Lead Board", pipeline: "Jobs Board", procurement: "Product Allocation", admin: "Control Centre" };

export default function SidebarNav({ open, onClose, onSearch }) {
  const { user } = useAuth();
  const { unit } = useBusinessUnit();
  const pages = useAppSelector((s) => s.pages.items);
  // Business units and DNSP networks are Control Centre tabs.
  const inSuperadmin = useLocation().pathname.startsWith("/superadmin");
  // The order and names the business asked for (UAT, Oct 2026): these first,
  // in this order, then any other page the person can open, as the registry
  // lists them.
  const items = useMemo(() => {
    // The crew calendar is a page of its own that the page registry does not list yet:
    // it sits under Construction for anyone who can open Construction.
    const base = buildNav({ pages, user, unit });
    const at = base.findIndex((item) => item.code === "construction");
    if (at !== -1) base.splice(at + 1, 0, { code: "crew-availability", label: "Crew Availability", path: "/crew-availability" });
    const built = base.map((item) => (NAV_LABELS[item.code] ? { ...item, label: NAV_LABELS[item.code] } : item));
    const rank = (item) => {
      const at = NAV_ORDER.indexOf(item.code);
      return at === -1 ? NAV_ORDER.length : at;
    };
    return built.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item);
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
