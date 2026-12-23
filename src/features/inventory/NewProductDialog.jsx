// "New product" from the screen that needed it: a purchase order, the stock to
// order, a job's materials, a quote. The product is created in the inventory
// (the same form as Inventory → Products), then handed back so the screen can
// use it straight away. The warehouses, categories and suppliers the form
// needs are loaded here when the page has not already. Only stocked-goods
// categories are offered: labour and other services are added on the
// Labour & Service page.

import { useEffect } from "react";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import { fetchInventoryBasics } from "@/slices/inventorySlice";
import { useAppDispatch, useAppSelector } from "@/store";
import { isUnstockedKind } from "@/features/labour/kinds";
import ProductFormModal from "./ProductFormModal";

export default function NewProductDialog({ unitId, onClose, onSaved }) {
  const dispatch = useAppDispatch();
  const basics = useAppSelector((s) => s.inventory);
  const ready = basics.unitId === unitId && basics.status === "succeeded";

  useEffect(() => {
    if (unitId && basics.unitId !== unitId && basics.status !== "loading") dispatch(fetchInventoryBasics(unitId));
  }, [unitId, basics.unitId, basics.status, dispatch]);

  if (ready) {
    return <ProductFormModal unitId={unitId} warehouses={basics.warehouses} categories={basics.categories.filter((c) => !isUnstockedKind(c.kind))} suppliers={basics.suppliers} onClose={onClose} onSaved={onSaved} />;
  }
  return (
    <Modal title="New product" confirmClose={false} onClose={onClose} actions={<button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>}>
      {basics.status === "failed" ? <Alert tone="danger">{basics.error}</Alert> : <LoadingState label="Loading…" />}
    </Modal>
  );
}
