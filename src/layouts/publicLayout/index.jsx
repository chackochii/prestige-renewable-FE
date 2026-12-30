// Sign-in and other public screens render their own full-page layout.

import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import LoadingState from "@/components/LoadingState";
import NotificationBanner from "@/components/NotificationBanner";

export default function PublicLayout() {
  return (
    <>
      <Suspense fallback={<LoadingState label="Loading…" />}>
        <Outlet />
      </Suspense>
      <NotificationBanner />
    </>
  );
}
