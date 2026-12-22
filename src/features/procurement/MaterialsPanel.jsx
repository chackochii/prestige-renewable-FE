// A job's materials: each product line of the BOQ, how much is secured
// (reserved from a warehouse, requested from Inventory, on order) and what is
// still to do. "Secure" opens the warehouse picker for the line. Quantities the
// site needs can be changed, and lines found on site added; services are
// listed but not stocked. Purchase orders are raised by Inventory — what
// has been ordered for the job is shown read-only below.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Undo2, X } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import SectionHead from "@/components/SectionHead";
import StatCard from "@/components/StatCard";
import NewProductDialog from "@/features/inventory/NewProductDialog";
import { PERMISSIONS } from "@/constants/permissions";
import { LINE_STATES, PO_STATUSES } from "@/constants/procurement";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchPriceList } from "@/slices/priceListSlice";
import { formatDate } from "@/helpers/dateTimeHelpers";
import SecureLineModal from "./SecureLineModal";

const qty = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);
const errText = (err, fallback) => (typeof err === "string" ? err : err?.message || fallback);

export default function MaterialsPanel({ job, canEdit = false, onReserve, onRelease, onSecureAll, onRequestAll, onRequest, onWithdraw, onSaveBoq, error, onClearError }) {
  const dispatch = useAppDispatch();
  const canCreateProduct = useAuth().hasPermission(PERMISSIONS.INVENTORY_CREATE);
  const [creatingFor, setCreatingFor] = useState(null); // "add" (a line found on site) or the key of a line to link
  const [created, setCreated] = useState([]); // products made from this panel: the quote price list leaves out one with no sales price yet
  const priceItems = useAppSelector((s) => s.priceList.items);
  const priceStatus = useAppSelector((s) => s.priceList.status);
  const priceUnit = useAppSelector((s) => s.priceList.unitId);
  const [securing, setSecuring] = useState(null); // line key
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ productId: "", siteQty: "" });
  const [busy, setBusy] = useState("");
  const [localError, setLocalError] = useState("");

  const unitId = job.businessUnitId ?? null;
  useEffect(() => {
    if (priceStatus === "loading") return;
    if (priceStatus === "idle" || (unitId && priceUnit !== unitId)) dispatch(fetchPriceList(unitId));
  }, [priceStatus, priceUnit, unitId, dispatch]);

  const run = async (name, call) => {
    setBusy(name);
    setLocalError("");
    onClearError?.();
    try {
      await call();
    } catch (err) {
      setLocalError(errText(err, "That did not work."));
    } finally {
      setBusy("");
    }
  };
  const stocked = job.boq.filter((l) => l.stocked);
  const others = job.boq.filter((l) => !l.stocked);
  const securingLine = securing ? job.boq.find((l) => l.key === securing) : null;
  const productOptions = [
    ...priceItems.filter((i) => i.productId && i.category?.kind !== "service"),
    ...created.filter((c) => !priceItems.some((i) => i.productId === c.productId)),
  ];
  const shown = localError || error;

  // Whole-job helpers. "Take" fills each line from the nearest warehouses with free stock;
  // "Ask" requests from Inventory what no warehouse can cover.
  const round3 = (n) => Math.round(n * 1000) / 1000;
  const takePlan = stocked
    .map((line) => {
      let left = Math.max(0, round3(line.needed - line.issued - line.reserved));
      const allocations = [];
      for (const w of job.warehouses) {
        const free = line.availability.find((a) => a.warehouseId === w.id)?.available ?? 0;
        const take = Math.min(left, Math.max(0, free));
        if (take > 0) allocations.push({ warehouseId: w.id, quantity: take });
        left = round3(left - take);
      }
      return { key: line.key, allocations };
    })
    .filter((p) => p.allocations.length);
  const askPlan = stocked
    .map((line) => {
      const free = line.availability.reduce((sum, a) => sum + Math.max(0, a.available), 0);
      return { key: line.key, quantity: round3(Math.min(line.toSecure, Math.max(0, line.needed - line.issued - line.reserved - free))) };
    })
    .filter((p) => p.quantity > 0 && stocked.find((l) => l.key === p.key).toSecure > 0);
  // One request for the whole job: every row changes together, instead of line by line.
  const batch = (call) => async () => {
    const result = await call();
    if (result?.batch?.failed?.length) setLocalError(result.batch.failed.map((f) => `${f.item}: ${f.message}`).join(" · "));
  };
  const takeAll = () => run("take-all", batch(onSecureAll));
  const askAll = () => run("ask-all", batch(onRequestAll));
  const working = busy === "take-all" || busy === "ask-all";

  // A product that was not in the inventory yet: created there, then used for the line that asked for it.
  const onProductCreated = (saved) => {
    const target = creatingFor;
    setCreatingFor(null);
    if (saved.category?.kind === "service") {
      setLocalError(`${saved.name} is a service, so it is not stocked. Add it to the quote instead.`);
      return;
    }
    run("create-product", async () => {
      setCreated((c) => [...c, { productId: saved.id, name: saved.name, unit: saved.unit, brands: saved.brand ? [{ name: saved.brand }] : [], category: saved.category }]);
      dispatch(fetchPriceList(unitId)); // it joins the price list once it has a sales price
      if (target === "add") setDraft((d) => ({ ...d, productId: String(saved.id) }));
      else await onSaveBoq({ lines: [{ key: target, productId: saved.id }] });
    });
  };

  const addLine = () =>
    run("add", async () => {
      const item = productOptions.find((i) => String(i.productId) === draft.productId);
      await onSaveBoq({ add: [{ item: item.name, brand: item.brands?.[0]?.name, unit: item.unit, kind: "material", siteQty: Number(draft.siteQty), productId: item.productId }] });
      setAdding(false);
      setDraft({ productId: "", siteQty: "" });
    });

  return (
    <>
      <div className="stats" style={{ marginBottom: 16 }}>
        <StatCard label="Product lines" value={job.summary.lines} hint="from the accepted quote" />
        <StatCard label="Secured" value={job.summary.covered} hint="taken from stock in full" hintTone={job.summary.ready ? "success" : undefined} />
        <StatCard label="Requested" value={job.summary.requested} hint="asked of Inventory, or on order" />
        <StatCard label="Still to secure" value={job.summary.toSecure} hint={job.summary.ready ? "ready to move on" : "secure or request"} hintTone={job.summary.toSecure ? "danger" : undefined} />
      </div>
      {shown ? (
        <Alert tone="danger" style={{ marginBottom: 12 }}>
          {shown}
        </Alert>
      ) : null}

      <SectionHead title="Materials" />
      {stocked.length ? (
        <div className="table-wrap" style={{ opacity: working ? 0.55 : 1, transition: "opacity 0.25s ease", pointerEvents: working ? "none" : undefined }}>
          <table className="table stack">
            <thead>
              <tr>
                <th>Product</th>
                <th>Needed</th>
                <th>Secured from</th>
                <th>Requested / on order</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {stocked.map((line) => {
                const state = LINE_STATES[line.state];
                const secured = line.issued + line.reserved;
                return (
                  <tr key={line.key}>
                    <td data-label="Product">
                      <div className="row-title">{line.product.label}</div>
                      <div className="row-meta">{line.added ? "added on site" : `quoted ${qty(line.proposalQty)} ${line.unit}`}</div>
                    </td>
                    <td data-label="Needed">
                      {canEdit ? (
                        <NumberInput
                          value={line.siteQty}
                          min={0}
                          step={1}
                          onChange={() => {}}
                          onBlur={(e) => {
                            const next = Number(e.target.value);
                            if (Number.isFinite(next) && next !== Number(line.siteQty)) run("qty", () => onSaveBoq({ lines: [{ key: line.key, siteQty: next }] }));
                          }}
                        />
                      ) : (
                        `${qty(line.siteQty)} ${line.unit}`
                      )}
                      {Number(line.product.unitsPerStockItem) !== 1 ? <div className="row-meta">= {qty(line.needed)} {line.product.unit}</div> : null}
                    </td>
                    <td data-label="Secured from">
                      {line.issued ? (
                        <div>
                          {qty(line.issued)} taken from stock
                          {canEdit ? (
                            <button type="button" className="btn btn-sm btn-ghost" style={{ marginLeft: 6 }} disabled={Boolean(busy)} title="Put this stock back in its warehouse" onClick={() => run("release", () => onRelease({ boqKey: line.key }))}>
                              <Undo2 size={12} />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {line.holds.map((h) => (
                        <div key={h.id}>
                          {qty(h.open)} from {h.warehouse}
                          {canEdit ? (
                            <button type="button" className="btn btn-sm btn-ghost" style={{ marginLeft: 6 }} disabled={Boolean(busy)} title="Release this hold" onClick={() => run("release", () => onRelease({ reservationId: h.id }))}>
                              <Undo2 size={12} />
                            </button>
                          ) : null}
                        </div>
                      ))}
                      {!secured ? <span className="row-meta">Nothing yet</span> : null}
                    </td>
                    <td data-label="Requested / on order">
                      {line.requests.map((r) => (
                        <div key={r.id}>
                          {qty(r.quantity)} requested{Number(r.orderedQty) > 0 ? `, ${qty(r.orderedQty)} ordered` : ""}
                          {canEdit && Number(r.orderedQty) === 0 ? (
                            <button type="button" className="btn btn-sm btn-ghost" style={{ marginLeft: 6 }} disabled={Boolean(busy)} title="Withdraw the request" onClick={() => run("withdraw", () => onWithdraw(r.id))}>
                              <X size={12} />
                            </button>
                          ) : null}
                        </div>
                      ))}
                      {line.onOrder && !line.requests.length ? <div>{qty(line.onOrder)} on order</div> : null}
                      {!line.requests.length && !line.onOrder ? <span className="row-meta">—</span> : null}
                    </td>
                    <td data-label="Status">
                      <Badge tone={state.tone}>{state.label}</Badge>
                      {line.toSecure > 0 && line.state !== "covered" ? <div className="row-meta">{qty(line.toSecure)} {line.product.unit} to secure</div> : null}
                    </td>
                    <td data-label="" style={{ textAlign: "right" }}>
                      {canEdit && line.toSecure > 0 ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setSecuring(line.key)}>
                          Secure
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="row-meta">No line of this job is a stocked product yet. Add one below, or link a line to an inventory product.</p>
      )}

      {canEdit && stocked.length ? (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end", margin: "14px 0" }}>
          <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !takePlan.length} onClick={takeAll} title="Take every product the nearest warehouses can cover">
            {busy === "take-all" ? "Taking…" : `Take all${takePlan.length ? ` (${takePlan.length})` : ""}`}
          </button>
          <button type="button" className="btn btn-gold" disabled={Boolean(busy) || !askPlan.length} onClick={askAll} title="Ask Inventory for every product no warehouse can cover">
            {busy === "ask-all" ? "Asking…" : `Request all${askPlan.length ? ` (${askPlan.length})` : ""}`}
          </button>
        </div>
      ) : null}

      {others.length ? (
        <>
          <SectionHead title="Services and other lines" />
          <div className="table-wrap">
            <table className="table stack">
              <tbody>
                {others.map((line) => (
                  <tr key={line.key}>
                    <td data-label="Line">
                      <div className="row-title">{line.item}</div>
                      <div className="row-meta">{[line.brand, `${qty(line.siteQty)} ${line.unit}`].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td data-label="Kind">{line.kind === "service" ? "Service — not stocked" : <Badge tone="warning">Not linked to an inventory product</Badge>}</td>
                    <td data-label="" style={{ textAlign: "right" }}>
                      {canEdit && line.kind !== "service" ? (
                        <select value="" onChange={(e) => e.target.value && run("link", () => onSaveBoq({ lines: [{ key: line.key, productId: Number(e.target.value) }] }))} aria-label={`Link ${line.item} to a product`}>
                          <option value="">Link to a product…</option>
                          {productOptions.map((i) => (
                            <option key={i.productId} value={i.productId}>
                              {i.name} · {i.brands?.[0]?.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {canEdit && canCreateProduct && line.kind !== "service" ? (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCreatingFor(line.key)}>
                          <Plus size={12} /> New product
                        </button>
                      ) : null}
                      {canEdit && line.added ? (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => run("remove", () => onSaveBoq({ remove: [line.key] }))} aria-label={`Remove ${line.item}`}>
                          <X size={12} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {canEdit ? (
        adding ? (
          <div className="decision-card" style={{ marginTop: 12 }}>
            <div className="form-grid">
              <Field label="Product found on site">
                <select value={draft.productId} onChange={(e) => setDraft({ ...draft, productId: e.target.value })}>
                  <option value="">Pick a product</option>
                  {productOptions.map((i) => (
                    <option key={i.productId} value={i.productId}>
                      {i.name} · {i.brands?.[0]?.name}
                    </option>
                  ))}
                </select>
                {canCreateProduct ? (
                  <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 6 }} onClick={() => setCreatingFor("add")}>
                    <Plus size={12} /> Not listed? New product
                  </button>
                ) : null}
              </Field>
              <Field label="Quantity">
                <NumberInput value={draft.siteQty} min={0} step={1} onChange={(v) => setDraft({ ...draft, siteQty: v })} />
              </Field>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={!draft.productId || !(Number(draft.siteQty) > 0) || Boolean(busy)} onClick={addLine}>
                Add line
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>
            <Plus size={14} /> Add a line found on site
          </button>
        )
      ) : null}

      <SectionHead title="Purchase orders for this job" />
      {job.purchaseOrders.length ? (
        <div className="table-wrap">
          <table className="table stack">
            <tbody>
              {job.purchaseOrders.map((po) => {
                const status = PO_STATUSES[po.status] ?? PO_STATUSES.draft;
                return (
                  <tr key={po.id}>
                    <td data-label="Order">
                      <div className="row-title">{po.number}</div>
                      <div className="row-meta">{po.supplier}</div>
                    </td>
                    <td data-label="For this job">{po.productLines.length ? po.productLines.map((l) => `${qty(l.quantity)} ${l.unit} ${l.label}`).join("; ") : "Raised on the job before Inventory"}</td>
                    <td data-label="Delivery">{po.deliveredAt ? `Received ${formatDate(po.deliveredAt)}` : po.scheduledFor ? `Booked ${formatDate(po.scheduledFor)}` : po.deliveryEta ? `ETA ${formatDate(po.deliveryEta)}` : "—"}</td>
                    <td data-label="Status">
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="row-meta">
          Nothing ordered for this job. Anything you request from Inventory is ordered by Procurement; it goes straight to this job when it arrives.
        </p>
      )}

      {securingLine ? (
        <SecureLineModal
          job={job}
          line={securingLine}
          onReserve={onReserve}
          onRequest={onRequest}
          onClose={() => setSecuring(null)}
        />
      ) : null}
      {creatingFor ? <NewProductDialog unitId={unitId} onClose={() => setCreatingFor(null)} onSaved={onProductCreated} /> : null}
    </>
  );
}
