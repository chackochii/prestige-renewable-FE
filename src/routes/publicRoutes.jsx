// Public routes: sign in / sign out and the website enquiry form. The landing
// page is served on "/" by RequireAuth when nobody is signed in (see
// adminRoutes.jsx).

import PublicLayout from "@/layouts/publicLayout";
import EnquiryPage from "@/pages/public/EnquiryPage";
import LoginPage from "@/pages/public/LoginPage";
import LogoutPage from "@/pages/public/LogoutPage";
import SiteVisitPage from "@/pages/public/SiteVisitPage";
import ProposalPage from "@/pages/public/ProposalPage";
import PurchaseOrderPage from "@/pages/public/PurchaseOrderPage";
import CrewFormPage from "@/pages/public/CrewFormPage";
import CrewPreStartPage from "@/pages/public/CrewPreStartPage";
import CustomerInvoicePage from "@/pages/public/CustomerInvoicePage";
import RouteErrorPage from "@/pages/public/RouteErrorPage";
import { RedirectIfAuthenticated } from "./routeGuards";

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
      // A customer's invoice: accept it and upload the payment receipt.
      { path: "/customer-invoice/:token", element: <CustomerInvoicePage /> },
    ],
  },
];
