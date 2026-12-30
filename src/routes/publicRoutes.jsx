// Public routes: sign in / sign out and the website enquiry form. The landing
// page is served on "/" by RequireAuth when nobody is signed in (see
// adminRoutes.jsx).

import { lazy } from "react";
import PublicLayout from "@/layouts/publicLayout";
import LoginPage from "@/pages/public/LoginPage";
import LogoutPage from "@/pages/public/LogoutPage";
import RouteErrorPage from "@/pages/public/RouteErrorPage";
import { RedirectIfAuthenticated } from "./routeGuards";

// Only sign-in, sign-out and the error page ship with the first download. Every other screen
// here is opened by a customer, supplier or crew from a link (staff almost never), so it loads
// when that link is opened instead of weighing down every staff sign-in. PublicLayout holds the
// Suspense fallback shown while one downloads.
const EnquiryPage = lazy(() => import("@/pages/public/EnquiryPage"));
const ReferPage = lazy(() => import("@/pages/public/ReferPage"));
const SiteVisitPage = lazy(() => import("@/pages/public/SiteVisitPage"));
const ProposalPage = lazy(() => import("@/pages/public/ProposalPage"));
const PurchaseOrderPage = lazy(() => import("@/pages/public/PurchaseOrderPage"));
const CrewFormPage = lazy(() => import("@/pages/public/CrewFormPage"));
const ClientDocumentPage = lazy(() => import("@/pages/public/ClientDocumentPage"));
const FeedbackPage = lazy(() => import("@/pages/public/FeedbackPage"));
const CrewPreStartPage = lazy(() => import("@/pages/public/CrewPreStartPage"));
const CustomerInvoicePage = lazy(() => import("@/pages/public/CustomerInvoicePage"));
const CustomerDatesPage = lazy(() => import("@/pages/public/CustomerDatesPage"));

export const publicRoutes = [
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        path: "/login",
        element: (
          <RedirectIfAuthenticated>
            <LoginPage />
          </RedirectIfAuthenticated>
        ),
      },
      { path: "/logout", element: <LogoutPage /> },
      // Anyone can reach this, signed in or not: it is a lead-capture form, not an app screen.
      { path: "/enquiry", element: <EnquiryPage /> },
      // The shared referral link (Referrals page → Copy link): anyone may name people to refer.
      { path: "/refer", element: <ReferPage /> },
      // Same again for the site-visit report: the token in the link is the
      // whole of the caller's authority, so no sign-in and no app shell.
      { path: "/site-visit/:token", element: <SiteVisitPage /> },
      // The customer's proposal, from the link in the email sales sent them.
      { path: "/proposal/:token", element: <ProposalPage /> },
      // A supplier's purchase order, from the link in the email we sent them.
      { path: "/purchase-order/:token", element: <PurchaseOrderPage /> },
      // A crew's pre-start form, from the link in the WhatsApp message the office sent.
      { path: "/crew-pre-start/:token", element: <CrewPreStartPage /> },
      // A crew's Install & commission form, from the link in the WhatsApp message or email the office sent.
      { path: "/crew-form/:token", element: <CrewFormPage /> },
      // A document shared with a client (the CCEW), from the link in the message the office sent.
      { path: "/client-documents/:token", element: <ClientDocumentPage /> },
      // The client's feedback form, sent from the Close stage.
      { path: "/feedback/:token", element: <FeedbackPage /> },
      // A customer's invoice: accept it and upload the payment receipt.
      { path: "/customer-invoice/:token", element: <CustomerInvoicePage /> },
      // The customer picks the days they can do for the install.
      { path: "/customer-dates/:token", element: <CustomerDatesPage /> },
    ],
  },
];
