// Workspace routes. Every screen sits under the app shell; which ones a
// person can open is decided by RequirePage (registry page + permission +
// unit toggle) or RequirePermission (module actions), never by role name.
//
// Screens are lazy-loaded so each page ships as its own chunk; AdminLayout
// renders the Suspense fallback while a chunk downloads.
//
// `workspaceRoutes` is the list of known screens. RequireAuth uses it to tell
// a protected URL (→ sign in, then come back) from an unknown one (→ 404).

import { lazy } from "react";
import { Navigate } from "react-router-dom";
import { RequireAuth, RequirePage, RequirePermission } from "./routeGuards";
import { superadminRoutes } from "./superadminRoutes";
import { PAGE_CODES, PERMISSIONS } from "@/constants/permissions";
import AdminLayout from "@/layouts/adminLayout";
import ForbiddenPage from "@/pages/public/ForbiddenPage";
import NotFoundPage from "@/pages/public/NotFoundPage";
import RouteErrorPage from "@/pages/public/RouteErrorPage";

const LandingPage = lazy(() => import("@/pages/public/LandingPage"));
const HomePage = lazy(() => import("@/pages/admin/HomePage"));
const LeadsPage = lazy(() => import("@/pages/admin/LeadsPage"));
const LeadInboxPage = lazy(() => import("@/pages/admin/LeadInboxPage"));
const NewLeadPage = lazy(() => import("@/pages/admin/NewLeadPage"));
const OpportunityPage = lazy(() => import("@/pages/admin/OpportunityPage"));
const PipelinePage = lazy(() => import("@/pages/admin/PipelinePage"));
const ProposalsPage = lazy(() => import("@/pages/admin/ProposalsPage"));
const MarketingPage = lazy(() => import("@/pages/admin/MarketingPage"));
const InventoryPage = lazy(() => import("@/pages/admin/InventoryPage"));
const LabourPage = lazy(() => import("@/pages/admin/LabourPage"));
const PurchasingPage = lazy(() => import("@/pages/admin/PurchasingPage"));
const ApprovalsPage = lazy(() => import("@/pages/admin/ApprovalsPage"));
const ProcurementPage = lazy(() => import("@/pages/admin/ProcurementPage"));
const ConstructionPage = lazy(() => import("@/pages/admin/ConstructionPage"));
const QuotesPage = lazy(() => import("@/pages/admin/QuotesPage"));
const LeadQuotePage = lazy(() => import("@/pages/admin/LeadQuotePage"));
const CostsPage = lazy(() => import("@/pages/admin/CostsPage"));
const InvoicingPage = lazy(() => import("@/pages/admin/InvoicingPage"));
const WarrantyPage = lazy(() => import("@/pages/admin/WarrantyPage"));
const ReferralsPage = lazy(() => import("@/pages/admin/ReferralsPage"));
const DashboardsPage = lazy(() => import("@/pages/admin/DashboardsPage"));
const NotificationsPage = lazy(() => import("@/pages/admin/NotificationsPage"));
const RequestsPage = lazy(() => import("@/pages/admin/RequestsPage"));
const UsersPage = lazy(() => import("@/pages/admin/UsersPage"));
const RolesPage = lazy(() => import("@/pages/admin/RolesPage"));
const PagesPage = lazy(() => import("@/pages/admin/PagesPage"));
const SuppliersPage = lazy(() => import("@/pages/admin/SuppliersPage"));
const CrewsPage = lazy(() => import("@/pages/admin/CrewsPage"));
const CrewCalendarPage = lazy(() => import("@/pages/admin/CrewCalendarPage"));
const UnitSettingsPage = lazy(() => import("@/pages/admin/UnitSettingsPage"));
const ConnectionsPage = lazy(() => import("@/pages/admin/ConnectionsPage"));
const AiSkillsPage = lazy(() => import("@/pages/admin/AiSkillsPage"));
const ExportPage = lazy(() => import("@/pages/admin/ExportPage"));

const page = (code, element) => (
  <RequirePage code={code}>{element}</RequirePage>
);
const permission = (code, element) => (
  <RequirePermission permission={code}>{element}</RequirePermission>
);
const anyPermission = (codes, element) => (
  <RequirePermission anyOf={codes}>{element}</RequirePermission>
);
// What the API itself asks to read a record and to work requests: leads.read
// or estimation.read (prestige-be opportunityRoutes readAny, collaborationRoutes
// read). Asking for leads.read alone sent procurement and operations staff —
// who hold estimation.read — to "Forbidden" from their own notifications.
const RECORD_READERS = [PERMISSIONS.LEADS_READ, PERMISSIONS.ESTIMATION_READ];

export const workspaceRoutes = [
  { index: true, element: <HomePage /> },
  { path: "leads", element: page(PAGE_CODES.LEADS, <LeadsPage />) },
  {
    path: "leads/new",
    element: permission(PERMISSIONS.LEADS_CREATE, <NewLeadPage />),
  },
  // Ad-platform leads awaiting review; part of the Leads page, so the same gate.
  { path: "leads/inbox", element: page(PAGE_CODES.LEADS, <LeadInboxPage />) },
  { path: "opportunities", element: <Navigate to="/pipeline" replace /> },
  {
    path: "opportunities/:id",
    element: anyPermission(RECORD_READERS, <OpportunityPage />),
  },
  { path: "pipeline", element: page(PAGE_CODES.PIPELINE, <PipelinePage />) },
  { path: "proposals", element: page(PAGE_CODES.PROPOSALS, <ProposalsPage />) },
  { path: "marketing", element: page(PAGE_CODES.MARKETING, <MarketingPage />) },
  { path: "inventory", element: page(PAGE_CODES.INVENTORY, <InventoryPage />) },
  { path: "labour", element: page(PAGE_CODES.LABOUR, <LabourPage />) },
  { path: "purchasing", element: page(PAGE_CODES.PURCHASING, <PurchasingPage />) },
  { path: "approvals", element: page(PAGE_CODES.APPROVALS, <ApprovalsPage />) },
  {
    path: "procurement",
    element: page(PAGE_CODES.PROCUREMENT, <ProcurementPage />),
  },
  {
    path: "construction",
    element: page(PAGE_CODES.CONSTRUCTION, <ConstructionPage />),
  },
  { path: "crew-availability", element: page(PAGE_CODES.CONSTRUCTION, <CrewCalendarPage />) },
  // The page's old address.
  { path: "crew-calendar", element: <Navigate to="/crew-availability" replace /> },
  { path: "quotes", element: page(PAGE_CODES.QUOTES, <QuotesPage />) },
  // A lead's quote, sized from its electricity bill (Quotes → New quote).
  { path: "quotes/lead/:id", element: page(PAGE_CODES.QUOTES, <LeadQuotePage />) },
  { path: "costs", element: page(PAGE_CODES.COSTS, <CostsPage />) },
  { path: "billing", element: page(PAGE_CODES.BILLING, <InvoicingPage />) },
  { path: "warranty", element: page(PAGE_CODES.WARRANTY, <WarrantyPage />) },
  { path: "referrers", element: page(PAGE_CODES.REFERRERS, <ReferralsPage />) },
  {
    path: "dashboards",
    element: page(PAGE_CODES.DASHBOARDS, <DashboardsPage />),
  },
  { path: "notifications", element: <NotificationsPage /> },
  // Cross-department requests. Guarded by leads.read rather than a registry
  // page so it works before the page catalog has a "requests" entry; add one
  // to put it in the sidebar.
  {
    path: "requests",
    element: anyPermission(RECORD_READERS, <RequestsPage />),
  },
  { path: "admin", element: page(PAGE_CODES.ADMIN, <UsersPage />) },
  { path: "admin/users", element: <Navigate to="/admin" replace /> },
  { path: "admin/roles", element: page(PAGE_CODES.ADMIN, <RolesPage />) },
  { path: "admin/pages", element: page(PAGE_CODES.ADMIN, <PagesPage />) },
  {
    path: "admin/settings",
    element: page(PAGE_CODES.ADMIN, <UnitSettingsPage />),
  },
  {
    path: "admin/connections",
    element: page(PAGE_CODES.ADMIN, <ConnectionsPage />),
  },
  { path: "admin/suppliers", element: page(PAGE_CODES.ADMIN, <SuppliersPage />) },
  { path: "admin/crews", element: page(PAGE_CODES.ADMIN, <CrewsPage />) },
  // Excel export of the unit's jobs and its backup: admin.export (the API asks for the same).
  { path: "admin/export", element: page(PAGE_CODES.ADMIN, permission(PERMISSIONS.ADMIN_EXPORT, <ExportPage />)) },
  // The proposal skill: readable by admin readers, changed with skills.manage (checked on the page and by the API).
  {
    path: "admin/skills",
    element: page(PAGE_CODES.ADMIN, <AiSkillsPage />),
  },
  ...superadminRoutes,
  // Legacy / convenience aliases
  { path: "home", element: <Navigate to="/" replace /> },
  { path: "dashboard", element: <Navigate to="/" replace /> },
  { path: "settings", element: <Navigate to="/admin/settings" replace /> },
  { path: "forbidden", element: <ForbiddenPage /> },
];

export const adminRoutes = [
  {
    element: (
      <RequireAuth fallback={<LandingPage />} routes={workspaceRoutes} />
    ),
    errorElement: <RouteErrorPage />,
    children: [
      {
        path: "/",
        element: <AdminLayout />,
        children: [
          ...workspaceRoutes,
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
