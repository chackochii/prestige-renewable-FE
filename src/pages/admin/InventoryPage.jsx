// Inventory: products and the unit's stock, warehouses, movements and
// write-offs, jobs' stock needs, and the purchase orders raised from them.
// The tab lives in the URL (?tab=).
import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Alert from "@/components/Alert";
import StatCard from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import { PERMISSIONS } from "@/constants/permissions";
import JobsTab from "@/features/inventory/JobsTab";
import MovementsTab from "@/features/inventory/MovementsTab";
import ProductsTab from "@/features/inventory/ProductsTab";
import PurchaseOrdersTab from "@/features/inventory/PurchaseOrdersTab";
import ToOrderTab from "@/features/inventory/ToOrderTab";
import WarehousesTab from "@/features/inventory/WarehousesTab";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useUrlParam } from "@/hooks/useUrlParam";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchInventoryBasics, refreshSummary } from "@/slices/inventorySlice";
import { formatCurrency, formatNumber } from "@/utils/formatCurrency";

const TABS = [
  { key: "products", label: "Products" },
  { key: "to-order", label: "To order" },
  { key: "orders", label: "Purchase orders" },
  { key: "jobs", label: "Jobs" },
  { key: "movements", label: "Movements" },
  { key: "warehouses", label: "Warehouses" },
];

export default function InventoryPage() {
  const dispatch = useAppDispatch();
  const { unit, unitId } = useBusinessUnit();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useUrlParam("tab", "products");
  const basics = useAppSelector((s) => s.inventory);
  const { summary } = basics;

  useEffect(() => {
    if (unitId) dispatch(fetchInventoryBasics(unitId));
  }, [unitId, dispatch]);
  const changed = () => unitId && dispatch(refreshSummary(unitId));
  const active = TABS.some((t) => t.key === tab) ? tab : "products";
  const ready = basics.unitId === unitId;

  return (
    <>
      <PageHeader title="Inventory" description={`Products and stock for ${unit?.name || "this unit"}, across its warehouses — and the purchase orders raised from what the jobs need.`} />
      {basics.status === "failed" ? <Alert tone="danger">{basics.error}</Alert> : null}
      <div className="stats">
        <StatCard label="Products" value={formatNumber(summary?.products ?? 0)} hint={`${formatNumber(summary?.outOfStock ?? 0)} out of stock`} />
        <StatCard
          label="Low stock"
          value={formatNumber(summary?.lowStock ?? 0)}
          hint="at or under reorder level"
          hintTone={summary?.lowStock ? "danger" : undefined}
          onClick={() => setTab("products")}
          icon={summary?.lowStock ? <AlertTriangle size={14} /> : undefined}
        />
        <StatCard label="Open orders" value={formatNumber(summary?.openOrders ?? 0)} hint={`${formatNumber(summary?.awaitingApproval ?? 0)} awaiting approval`} onClick={() => setTab("orders")} />
        <StatCard label="Write-offs to approve" value={formatNumber(summary?.pendingWriteOffs ?? 0)} onClick={() => setTab("movements")} />
        {hasPermission(PERMISSIONS.PRICING_COST_READ) && summary?.stockValue !== undefined ? <StatCard label="Stock value" value={formatCurrency(summary.stockValue)} hint="at purchase cost" /> : null}
      </div>
      <Tabs items={TABS} value={active} onChange={setTab} />
      {unitId && ready ? (
        <>
          {active === "products" ? <ProductsTab unitId={unitId} basics={basics} onChanged={changed} /> : null}
          {active === "to-order" ? <ToOrderTab unitId={unitId} basics={basics} onChanged={changed} onOrdered={() => setTab("orders")} /> : null}
          {active === "orders" ? <PurchaseOrdersTab unitId={unitId} basics={basics} onChanged={changed} /> : null}
          {active === "jobs" ? <JobsTab unitId={unitId} onChanged={changed} /> : null}
          {active === "movements" ? <MovementsTab unitId={unitId} basics={basics} onChanged={changed} /> : null}
          {active === "warehouses" ? <WarehousesTab unitId={unitId} basics={basics} onChanged={changed} /> : null}
        </>
      ) : null}
    </>
  );
}
