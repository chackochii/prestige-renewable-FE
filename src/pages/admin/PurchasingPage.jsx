// Procurement: everything about buying from suppliers - what the jobs and the
// reorder levels say is to be ordered (To order), and the purchase orders
// themselves: raise one, approve it, email it to the supplier, see their
// accept or reject, and receive the goods. The tab lives in the URL (?tab=).
// (The old "procurement" stage is Product Allocation; this page's code is
// "purchasing".)

import { useEffect } from "react";
import Alert from "@/components/Alert";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import PurchaseOrdersTab from "@/features/purchasing/PurchaseOrdersTab";
import ToOrderTab from "@/features/purchasing/ToOrderTab";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useUrlParam } from "@/hooks/useUrlParam";
import { fetchInventoryBasics, refreshSummary } from "@/slices/inventorySlice";
import { useAppDispatch, useAppSelector } from "@/store";
import { formatNumber } from "@/utils/formatCurrency";

const TABS = [
  { key: "to-order", label: "To order" },
  { key: "orders", label: "Purchase orders" },
];

export default function PurchasingPage() {
  const dispatch = useAppDispatch();
  const { unit, unitId } = useBusinessUnit();
  const [tab, setTab] = useUrlParam("tab", "to-order");
  const basics = useAppSelector((s) => s.inventory);
  const { summary } = basics;

  useEffect(() => {
    if (unitId) dispatch(fetchInventoryBasics(unitId));
  }, [unitId, dispatch]);
  const changed = () => unitId && dispatch(refreshSummary(unitId));
  const active = TABS.some((t) => t.key === tab) ? tab : "to-order";
  const ready = basics.unitId === unitId;

  return (
    <>
      <PageHeader title="Procurement" description={`Order from suppliers for ${unit?.name || "this unit"}: what is to be ordered, and the purchase orders - sent, accepted or rejected, and received.`} />
      {basics.status === "failed" ? <Alert tone="danger">{basics.error}</Alert> : null}
      <div className="stats">
        <StatCard label="Open orders" value={formatNumber(summary?.openOrders ?? 0)} hint={`${formatNumber(summary?.awaitingApproval ?? 0)} awaiting approval`} onClick={() => setTab("orders")} />
      </div>
      <Tabs items={TABS} value={active} onChange={setTab} />
      {unitId && ready ? (
        <>
          {active === "to-order" ? <ToOrderTab unitId={unitId} basics={basics} onChanged={changed} onOrdered={() => setTab("orders")} /> : null}
          {active === "orders" ? <PurchaseOrdersTab unitId={unitId} basics={basics} onChanged={changed} /> : null}
        </>
      ) : null}
    </>
  );
}
