// Create Quote / Quote Builder — appears within the Estimation module once
// estimation is ready to quote (see EstimationPanel's showQuoteBuilder).
//
// Backed by the prestige-be quote endpoints (see fetchOpportunityQuote /
// createOpportunityQuote / *QuoteItem / *QuoteCost thunks in
// slices/leadsSlice.js); the quote lives on the server (state.leads.quote).
//
// The quote's life: a draft while it is built — every change saves as it is
// made — then generated: frozen as the next version and locked, nothing on it
// can be edited. To change a generated quote the estimator creates a new
// quote, which is the same quote as a draft again, pre-filled with every
// line, cost and setting of the generated version; generating that makes the
// next version. A new quote nothing was changed on can be cancelled, which
// locks it back onto the version it came from.
//
// Selects/dates dispatch immediately on change (discrete, infrequent).
// Free-text and number fields (project, project type "Other", GST rate, a
// cost's value/description) are buffered locally and dispatch on blur, so
// typing doesn't fire a request per keystroke. "Save draft" sends whatever
// is still buffered and says so — the draft strip reads "Unsaved changes"
// while anything typed has not reached the record, and "Saved just now"
// once it has. Generating waits until the draft is saved.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgePercent, Download, Eye, FileCheck, FilePlus, FileSpreadsheet, FileText, FileUp, HandCoins, History, Lock, Pencil, Plus, Receipt, Save, Sparkles, Trash2, Undo2, Zap } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import SearchSelect from "@/components/SearchSelect";
import NewProductDialog from "@/features/inventory/NewProductDialog";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "react-router-dom";
import SectionHead from "@/components/SectionHead";
import { COST_KINDS, PROJECT_TYPES, TAX_TREATMENTS, costKind } from "@/constants/quote";
import {
  additionalCostAmount,
  costsOfKind,
  findPriceItem,
  itemsSubtotal,
  lineTotal,
  quoteGstBreakdown,
} from "@/helpers/quote";
import { downloadInvoice, invoicePreviewUrl, invoiceSnapshot, isEnergyProposalVersion, isUploadedQuoteVersion, matchesSnapshot, versionOf } from "@/helpers/invoice";
import { formatDate, timeAgo } from "@/helpers/dateTimeHelpers";
import { formatCurrency } from "@/utils/formatCurrency";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchPriceList } from "@/slices/priceListSlice";
import usePriceList from "@/hooks/usePriceList";
import {
  addQuoteCost,
  addQuoteItem,
  createOpportunityQuote,
  deleteQuoteCost,
  deleteQuoteItem,
  fetchOpportunityQuote,
  fetchQuoteVersions,
  saveQuoteVersion,
  startQuoteDraft,
  updateOpportunityQuote,
  updateQuoteCost,
  updateQuoteItem,
} from "@/slices/leadsSlice";
import { useNotifications } from "@/hooks/useNotifications";
import AiQuoteModal from "./AiQuoteModal";
import ExternalQuoteModal from "./ExternalQuoteModal";
import EnergyProposalsPanel from "@/features/energyProposal/EnergyProposalsPanel";

/** The AI-assisted quote (Build with AI, Quote from bill) is hidden for now - set true to show its buttons again. */
const SHOW_AI_QUOTE = false;

const emptyItemForm = () => ({ itemKey: "", brand: "", quantity: 1, unit: "", unitPrice: "", discountPct: 0 });

/**
 * The price list as this line's pickers offer it. A saved line whose item or brand
 * has since been retired from the price list keeps it on offer, so the line can
 * still be edited as it was priced.
 */
function catalogForLine(catalogItems, initial) {
  if (!initial?.itemKey) return catalogItems;
  const saved = { name: initial.brand, unitPrice: initial.unitPrice };
  const listed = findPriceItem(catalogItems, initial.itemKey);
  if (!listed) {
    return [...catalogItems, { key: initial.itemKey, name: initial.itemName || initial.itemKey, unit: initial.unit, brands: initial.brand ? [saved] : [], retired: true }];
  }
  if (!initial.brand || listed.brands.some((b) => b.name === initial.brand)) return catalogItems;
  return catalogItems.map((item) => (item === listed ? { ...item, brands: [...item.brands, saved] } : item));
}

/** How a product reads in the item picker: its category, name and brand, and whether the unit has it in stock. */
function itemLabel(item) {
  if (item.retired) return `${item.name}${item.brands?.[0]?.name ? ` · ${item.brands[0].name}` : ""} (no longer offered)`;
  const brand = item.brands?.length === 1 && item.brands[0].name !== item.name ? ` · ${item.brands[0].name}` : "";
  const stock = item.stock ? (item.stock.out ? " — out of stock" : ` — ${item.stock.available} in stock`) : "";
  return `${item.category?.name ? `${item.category.name}: ` : ""}${item.name}${brand}${stock}`;
}

// What the item picker can be narrowed to: equipment, or labour and services (the Labour & Service page's list).
const TYPE_FILTERS = [
  ["", "All items"],
  ["equipment", "Equipment"],
  ["service", "Labour & services"],
];
const kindOfItem = (item) => item.category?.kind || "equipment";

function ItemModal({ initial, unitId, catalogItems: catalog, catalogLoading, onSave, onClose }) {
  const dispatch = useAppDispatch();
  const { hasPermission } = useAuth();
  const canCreateProduct = hasPermission(PERMISSIONS.INVENTORY_CREATE) && Boolean(unitId);
  const canSeeLabourPage = hasPermission(PERMISSIONS.LABOUR_READ);
  const [typeFilter, setTypeFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const [justMade, setJustMade] = useState(null); // the key of a product created here, picked once the price list has it
  // Stock may have arrived while the quote sat open: look again as the picker opens.
  useEffect(() => {
    dispatch(fetchPriceList(unitId));
  }, [unitId, dispatch]);
  const catalogItems = useMemo(() => catalogForLine(catalog, initial), [catalog, initial]);
  const [form, setForm] = useState(() =>
    initial
      ? {
          itemKey: initial.itemKey,
          brand: initial.brand,
          quantity: initial.quantity,
          unit: initial.unit ?? "",
          unitPrice: initial.unitPrice,
          discountPct: initial.discountPct,
        }
      : emptyItemForm(),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedItem = findPriceItem(catalogItems, form.itemKey);
  const brands = selectedItem?.brands || [];
  const showCost = brands.some((b) => b.cost !== undefined); // the server sends costs only to people allowed to see them

  const selectItem = useCallback(
    (key) => {
      const item = findPriceItem(catalogItems, key);
      // A product with one brand (every inventory product) takes it and its price;
      // otherwise the brand is the estimator's choice.
      const only = item?.brands?.length === 1 ? item.brands[0] : null;
      setForm((f) => ({ ...f, itemKey: key, unit: item?.unit || "", brand: only?.name ?? "", unitPrice: only?.unitPrice ?? "" }));
    },
    [catalogItems],
  );

  // A product that was not in the catalogue yet: created in the inventory, then the price list is read again and the item picked.
  const onCreated = async (saved) => {
    setCreating(false);
    setError("");
    try {
      const items = await dispatch(fetchPriceList(unitId)).unwrap();
      if (items.some((i) => i.key === `product:${saved.id}`)) setJustMade(`product:${saved.id}`);
      else setError(`${saved.name} was added to the inventory, but a quote needs a sales price. Give it one (or a supplier cost) in Inventory → Products, then pick it here.`);
    } catch (err) {
      setError(typeof err === "string" ? err : "The product was created, but the price list could not be reloaded. Close this and open it again.");
    }
  };
  useEffect(() => {
    if (justMade && findPriceItem(catalogItems, justMade)) {
      selectItem(justMade);
      setJustMade(null);
    }
  }, [justMade, catalogItems, selectItem]);

  const selectBrand = (name) => {
    const brand = brands.find((b) => b.name === name);
    setForm((f) => ({ ...f, brand: name, unitPrice: brand?.unitPrice ?? f.unitPrice }));
  };

  const total = lineTotal(form);

  const save = async () => {
    if (!form.itemKey) {
      setError("Select an item.");
      return;
    }
    if (!form.brand) {
      setError("Select a brand.");
      return;
    }
    if (!(Number(form.quantity) > 0)) {
      setError("Quantity must be greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        itemKey: form.itemKey,
        itemName: selectedItem?.name || "",
        brand: form.brand,
        unit: String(form.unit ?? "").trim(),
        quantity: Number(form.quantity),
        unitPrice: Number(form.unitPrice) || 0,
        discountPct: Number(form.discountPct) || 0,
      });
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Could not save the item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initial ? "Edit item" : "Add item"}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save item"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Show" className="span-2">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Show">
            {TYPE_FILTERS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Item" className="span-2" hint={catalogLoading ? "loading products…" : "type to search · out-of-stock products can still be quoted"}>
          <SearchSelect
            value={form.itemKey}
            disabled={catalogLoading}
            placeholder="Type an item name…"
            emptyText="No items match"
            options={catalogItems.filter((i) => !typeFilter || kindOfItem(i) === typeFilter || i.key === form.itemKey).map((i) => ({ value: i.key, label: itemLabel(i) }))}
            onChange={selectItem}
          />
          {canCreateProduct ? (
            <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 6 }} onClick={() => setCreating(true)}>
              <Plus size={12} /> Not listed? New equipment product
            </button>
          ) : null}
          {canSeeLabourPage ? (
            <span className="row-meta" style={{ display: "block", marginTop: 4 }}>
              Labour and services are kept on the <Link to="/labour">Labour &amp; Service</Link> page.
            </span>
          ) : null}
        </Field>
        <Field label="Brand">
          <select value={form.brand} disabled={!selectedItem} onChange={(e) => selectBrand(e.target.value)}>
            <option value="">Select a brand</option>
            {brands.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <NumberInput value={form.quantity} min={0} onChange={(v) => setForm((f) => ({ ...f, quantity: v }))} />
        </Field>
        <Field label="Unit Price">
          {/* Comes from the item and brand picked; not typed over. */}
          <NumberInput value={form.unitPrice} min={0} disabled onChange={() => {}} />
        </Field>
        {showCost && form.brand ? (
          <Field label="Cost price" hint="what we pay — internal only">
            <NumberInput value={brands.find((b) => b.name === form.brand)?.cost ?? ""} disabled onChange={() => {}} />
          </Field>
        ) : null}
        <Field label="Discount %">
          <NumberInput value={form.discountPct} min={0} max={100} onChange={(v) => setForm((f) => ({ ...f, discountPct: v }))} />
        </Field>
      </div>
      <p className="lede" style={{ marginTop: 12 }}>
        Line total: <strong>{formatCurrency(total, { withCents: true })}</strong>
      </p>
      {error ? (
        <Alert tone="danger" style={{ marginTop: 12 }}>
          {error}
        </Alert>
      ) : null}
      {creating ? <NewProductDialog unitId={unitId} onClose={() => setCreating(false)} onSaved={onCreated} /> : null}
    </Modal>
  );
}

const errText = (err, fallback) => (typeof err === "string" ? err : err?.message || fallback);

/**
 * Shows the quote PDF in the browser. `source` is { version } for a saved
 * version or {} for the live quote; the blob URL is released on close.
 */
function QuotePreviewModal({ opp, quote, unit, source, title, actions, onClose }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let created = null;
    invoicePreviewUrl({ opp, quote, unit, version: source.version })
      .then((next) => {
        created = next;
        if (cancelled) URL.revokeObjectURL(next);
        else setUrl(next);
      })
      .catch((err) => {
        if (!cancelled) setError(errText(err, "Could not build the quote PDF."));
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
    // Built once per open — the modal is remounted for each preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal confirmClose={false} title={title} className="document" onClose={onClose} actions={actions}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!url && !error ? <LoadingState label="Building the PDF…" /> : null}
      {url ? <iframe className="invoice-frame" src={url} title={title} /> : null}
    </Modal>
  );
}


export default function QuoteBuilder({ opp, unit, canEdit }) {
  const dispatch = useAppDispatch();
  const { notify, error: notifyError } = useNotifications();
  const quote = useAppSelector((s) => s.leads.quote);
  // Generated = locked: the builder is read-only until a new quote is started.
  const locked = quote?.status === "generated";
  const editable = canEdit && !locked;
  const [modal, setModal] = useState(null); // null closed, { item } open (item null = add, set = edit)
  const [deleteId, setDeleteId] = useState(null);
  const [deletingItemBusy, setDeletingItemBusy] = useState(false);
  const [downloading, setDownloading] = useState(null); // the version id being prepared
  const [savingVersion, setSavingVersion] = useState(false);
  const [startingDraft, setStartingDraft] = useState(false);
  const [preview, setPreview] = useState(null); // null closed, { version } open
  const [history, setHistory] = useState(false); // the earlier versions, in a modal
  const [externalQuote, setExternalQuote] = useState(false); // the upload-an-external-quote dialog
  const [aiQuote, setAiQuote] = useState(null); // the AI-assisted quote dialog: null closed, { source: "job" | "bill" } open
  const [energyProposals, setEnergyProposals] = useState(false); // the commercial Solar + BESS proposal PDFs, in a dialog
  const versions = useAppSelector((s) => s.leads.versions);
  const versionsStatus = useAppSelector((s) => s.leads.versionsStatus);
  const versionsError = useAppSelector((s) => s.leads.versionsError);
  const [creating, setCreating] = useState(false);
  const [projectDraft, setProjectDraft] = useState("");
  const [projectTypeOtherDraft, setProjectTypeOtherDraft] = useState("");
  const [gstRateDraft, setGstRateDraft] = useState(10);
  const [costDrafts, setCostDrafts] = useState({});
  const [savingDraft, setSavingDraft] = useState(false);
  // When the draft last reached the record (any change saved — a field, an
  // item, a cost), for the "Saved just now" in the draft strip. Set from the
  // requests themselves, so nothing is called saved that was only loaded.
  const [savedAt, setSavedAt] = useState(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** Marks the draft saved once a quote request succeeds; returns the thunk promise untouched. */
  const tracked = (promise) => {
    promise.then((action) => {
      if (!action?.error && mounted.current) setSavedAt(new Date());
    });
    return promise;
  };

  // The price list carries the unit's free stock, so it is read per unit — and again each time this opens.
  const unitId = opp?.businessUnitId ?? unit?.id ?? null;
  const { items: catalogItems, status: catalogStatus } = usePriceList(unitId);

  const hasQuote = Boolean(quote);
  useEffect(() => {
    if (hasQuote) dispatch(fetchQuoteVersions(opp.id));
  }, [hasQuote, opp.id, dispatch]);

  // The typed-but-unsent fields follow the quote the server returns — but only
  // the ones nobody has touched. Every save answers with the whole quote, and
  // with a slow database an earlier save lands while the person is already
  // typing in the next field; resetting every draft then wiped what they had
  // typed. A field is "untouched" while it still equals the server value it
  // was last set from (`seen`).
  const seen = useRef(null);
  useEffect(() => {
    if (!quote) return;
    const before = seen.current?.id === quote.id ? seen.current : null;
    const same = (draft, was) => !before || String(draft ?? "") === String(was ?? "");
    seen.current = {
      id: quote.id,
      project: quote.project || "",
      other: quote.projectTypeOther || "",
      gst: quote.gstRatePct ?? 10,
      costs: Object.fromEntries(quote.additionalCosts.map((c) => [c.id, { value: c.value, description: c.description }])),
    };
    setProjectDraft((d) => (same(d, before?.project) ? quote.project || "" : d));
    setProjectTypeOtherDraft((d) => (same(d, before?.other) ? quote.projectTypeOther || "" : d));
    setGstRateDraft((d) => (same(d, before?.gst) ? quote.gstRatePct ?? 10 : d));
    setCostDrafts((drafts) => {
      const next = {};
      for (const c of quote.additionalCosts) {
        const mine = drafts[c.id];
        const was = before?.costs[c.id];
        next[c.id] = {
          ...(mine?.otherName !== undefined ? { otherName: mine.otherName } : {}),
          value: !mine || !was || same(mine.value, was.value) ? c.value : mine.value,
          description: !mine || !was || same(mine.description, was.description) ? c.description : mine.description,
        };
      }
      return next;
    });
  }, [quote]);

  const createQuote = async () => {
    setCreating(true);
    try {
      await dispatch(createOpportunityQuote(opp.id)).unwrap();
      return true;
    } catch (err) {
      notifyError(typeof err === "string" ? err : err?.message || "Could not create the quote.");
      return false;
    } finally {
      setCreating(false);
    }
  };

  /**
   * The upload-an-external-quote dialog. It is the same one in every state of the
   * quote (none yet, a draft, generated), and is drawn outside the state-specific
   * markup so it stays open while the quote is created or restarted under it.
   * The PDF can always be saved as the quote itself; turning its rows into quote
   * lines needs the price list and a saved draft.
   */
  const renderExternalModal = (unsaved) => {
    if (!externalQuote) return null;
    const rowsBlocked = unsaved
      ? "Save the draft first if you want the PDF's rows turned into quote lines - until then it can only be used as it is."
      : catalogStatus !== "succeeded"
        ? "The product list is not loaded yet, so the PDF's rows cannot be matched - it can be used as it is."
        : "";
    return (
      <ExternalQuoteModal
        opp={opp}
        quote={quote}
        allowRows={!rowsBlocked}
        blockedReason={rowsBlocked}
        startsNewDraft={quote?.status === "generated"}
        defaultQuoteNumber={quote?.quoteNumber ?? ""}
        prepareRows={async () => {
          if (!quote) return createQuote();
          if (quote.status !== "generated") return true;
          setStartingDraft(true);
          try {
            await dispatch(startQuoteDraft(opp.id)).unwrap();
            return true;
          } catch (err) {
            notifyError(errText(err, "Could not start a new quote."));
            return false;
          } finally {
            setStartingDraft(false);
          }
        }}
        onClose={() => setExternalQuote(false)}
        onApplied={({ items: added }) => {
          setExternalQuote(false);
          setSavedAt(new Date());
          notify(`External quote added to the draft - ${added} item${added === 1 ? "" : "s"} at the PDF's prices. Review it, then generate.`);
        }}
        onSavedFile={(version) => {
          setExternalQuote(false);
          // A job with no quote gets one when the PDF is saved: load it, so the builder shows it.
          if (!quote) dispatch(fetchOpportunityQuote(opp.id));
          dispatch(fetchQuoteVersions(opp.id));
          notify(`The quote PDF is saved as version ${versionOf(version) ?? ""}`.trim() + " - choose it when you send the proposal.");
        }}
      />
    );
  };

  if (!quote) {
    return (
      <>
      <div className="section" style={{ marginTop: 20 }}>
        <SectionHead icon={<FileSpreadsheet size={13} />} title="Quote" />
        <p className="lede" style={{ marginBottom: 12 }}>
          Estimation is ready - create a quote to start pricing this job.
        </p>
        {editable ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={createQuote} disabled={creating}>
              {creating ? "Creating…" : "Create Quote"}
            </button>
            {/* A quote that came from outside: it is saved as it is, or its rows are read into a draft made on approval. */}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExternalQuote(true)}
              disabled={creating}
              title="Upload a quote PDF you received - send it to the customer as it is, or turn its rows into a quote"
            >
              <FileUp size={14} /> Upload external quote
            </button>
          </div>
        ) : null}
      </div>
      {renderExternalModal(false)}
      </>
    );
  }

  // The server numbers the versions; the list comes back newest first, so a
  // row with no number falls back to its position in the list.
  // A final Solar + BESS proposal is saved as a version of this quote too
  // (kind "energy_proposal"): it shares the numbering, but this builder's own
  // row and messages are about the versions built here.
  const manualVersions = versions.filter((v) => !isEnergyProposalVersion(v) && !isUploadedQuoteVersion(v));
  const nextVersion = (versions.reduce((max, v) => Math.max(max, versionOf(v) ?? 0), 0) || versions.length) + 1;
  const latestVersion = manualVersions.reduce((max, v) => Math.max(max, versionOf(v) ?? 0), 0);
  const savedMatch = manualVersions.some((version) => matchesSnapshot({ opp, quote }, version));
  const versionLabel = (version) =>
    `Version ${versionOf(version) ?? versions.length - versions.indexOf(version)}${isEnergyProposalVersion(version) ? " · Solar + BESS proposal" : isUploadedQuoteVersion(version) ? " · Uploaded quote" : ""}`;
  // The one the buttons act on, and the rest behind the link.
  const latest = manualVersions.length
    ? manualVersions.reduce((best, v) => ((versionOf(v) ?? 0) > (versionOf(best) ?? 0) ? v : best), manualVersions[0])
    : null;
  const earlier = versions.filter((v) => v.id !== latest?.id);

  const items = itemsSubtotal(quote.items);
  const gst = quoteGstBreakdown({
    itemsTotal: items.total,
    additionalCosts: quote.additionalCosts,
    taxTreatment: quote.taxTreatment,
    gstRatePct: quote.gstRatePct,
  });
  const deletingItem = quote.items.find((i) => i.id === deleteId);

  const patchHeader = (body) => tracked(dispatch(updateOpportunityQuote({ id: opp.id, body })));
  const patchHeaderField = (field, value) => patchHeader({ [field]: value });

  const blurProject = () => {
    if (projectDraft !== (quote.project || "")) patchHeaderField("project", projectDraft);
  };
  const blurProjectTypeOther = () => {
    if (projectTypeOtherDraft !== (quote.projectTypeOther || "")) patchHeaderField("projectTypeOther", projectTypeOtherDraft);
  };
  const blurGstRate = () => {
    const value = Number(gstRateDraft) || 0;
    if (value !== quote.gstRatePct) patchHeaderField("gstRatePct", value);
  };

  const saveItem = async (values) => {
    if (modal.item) await tracked(dispatch(updateQuoteItem({ id: opp.id, itemId: modal.item.id, body: values }))).unwrap();
    else await tracked(dispatch(addQuoteItem({ id: opp.id, body: values }))).unwrap();
    setModal(null);
  };

  const confirmDeleteItem = async () => {
    setDeletingItemBusy(true);
    try {
      await tracked(dispatch(deleteQuoteItem({ id: opp.id, itemId: deleteId }))).unwrap();
      setDeleteId(null);
    } catch (err) {
      notifyError(typeof err === "string" ? err : err?.message || "Could not delete the item.");
    } finally {
      setDeletingItemBusy(false);
    }
  };

  const addCost = async (kind) => {
    try {
      await tracked(
        dispatch(
          addQuoteCost({
            id: opp.id,
            body: { kind, costType: "", calcType: "fixed", value: 0, description: "" },
          }),
        ),
      ).unwrap();
    } catch (err) {
      notifyError(errText(err, `Could not add the ${COST_KINDS[kind].label.toLowerCase()}.`));
    }
  };

  const patchCostField = (costId, patch) => tracked(dispatch(updateQuoteCost({ id: opp.id, costId, body: patch })));

  const setCostDraftField = (costId, field, value) =>
    setCostDrafts((d) => ({ ...d, [costId]: { ...d[costId], [field]: value } }));

  const blurCostField = (cost, field) => {
    const draft = costDrafts[cost.id];
    if (!draft || draft[field] === undefined) return;
    const value = field === "value" ? Number(draft.value) || 0 : draft.description;
    if (value !== cost[field]) patchCostField(cost.id, { [field]: value });
  };

  const removeCost = async (costId) => {
    try {
      await tracked(dispatch(deleteQuoteCost({ id: opp.id, costId }))).unwrap();
    } catch (err) {
      notifyError(errText(err, "Could not remove the line."));
    }
  };

  // ---- What is typed but not yet on the record ----
  // The buffered fields, compared with the quote the server last returned.
  // Items and costs save the moment they are added or edited in their modal,
  // so only these fields can be pending.
  const headerEdits = {};
  if (projectDraft !== (quote.project || "")) headerEdits.project = projectDraft;
  if (quote.projectType === "Other" && projectTypeOtherDraft !== (quote.projectTypeOther || "")) headerEdits.projectTypeOther = projectTypeOtherDraft;
  if (quote.taxTreatment !== "no_gst" && (Number(gstRateDraft) || 0) !== quote.gstRatePct) headerEdits.gstRatePct = Number(gstRateDraft) || 0;
  const costEdits = [];
  for (const cost of quote.additionalCosts) {
    const draft = costDrafts[cost.id];
    if (!draft) continue;
    const patch = {};
    if (draft.value !== undefined && (Number(draft.value) || 0) !== cost.value) patch.value = Number(draft.value) || 0;
    if (draft.description !== undefined && draft.description !== cost.description) patch.description = draft.description;
    const otherType = COST_KINDS[costKind(cost)].otherType;
    if (otherType && draft.otherName !== undefined) {
      const next = String(draft.otherName ?? "").trim() || otherType;
      if (next !== cost.costType) patch.costType = next;
    }
    if (Object.keys(patch).length) costEdits.push([cost.id, patch]);
  }
  const dirty = Object.keys(headerEdits).length > 0 || costEdits.length > 0;
  const saveStatus = dirty ? "Unsaved changes" : savedAt ? `Saved ${timeAgo(savedAt)}` : "All changes saved";

  /** Sends whatever is still buffered — one request for the header, one per cost — and says so. */
  const saveDraft = async () => {
    setSavingDraft(true);
    try {
      const hadEdits = dirty;
      await Promise.all([
        ...(Object.keys(headerEdits).length ? [patchHeader(headerEdits).unwrap()] : []),
        ...costEdits.map(([costId, patch]) => patchCostField(costId, patch).unwrap()),
      ]);
      setSavedAt(new Date());
      notify(hadEdits ? "Draft saved" : "Draft saved - everything is already on the record");
    } catch (err) {
      notifyError(errText(err, "Could not save the draft."));
    } finally {
      setSavingDraft(false);
    }
  };

  const saveButton = (
    <button
      type="button"
      className={`btn btn-sm ${dirty ? "btn-primary" : "btn-ghost"}`}
      onClick={saveDraft}
      disabled={savingDraft}
      title={dirty ? "Save what you have typed" : "Everything is saved - save again anyway"}
    >
      <Save size={14} /> {savingDraft ? "Saving…" : "Save draft"}
    </button>
  );

  // A quote PDF that came from outside - sent as it is, or turned into quote lines. Sits beside Save draft.
  const uploadQuoteButton = (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      onClick={() => setExternalQuote(true)}
      title="Upload a quote PDF you received - send it to the customer as it is, or turn its rows into quote lines"
    >
      <FileUp size={14} /> Upload external quote
    </button>
  );

  /**
   * One of the three cost sections. They work the same way — only the cost
   * types on offer and whether the amount is added or deducted differ.
   */
  const costSection = ({ kind, icon, addLabel, emptyText, hint }) => {
    const meta = COST_KINDS[kind];
    const rows = costsOfKind(quote.additionalCosts, kind);
    return (
      <div style={{ marginTop: 24 }}>
        <SectionHead icon={icon} title={`${meta.label}s`} />
        {hint ? (
          <p className="lede" style={{ marginBottom: 12 }}>
            {hint}
          </p>
        ) : null}
        {editable ? (
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 12 }} onClick={() => addCost(kind)}>
            <Plus size={14} /> {addLabel}
          </button>
        ) : null}

        {rows.length ? (
          <div className="table-wrap">
            <table className="table stack">
              <thead>
                <tr>
                  <th>{meta.label} type</th>
                  <th>Calculation Type</th>
                  <th>Value</th>
                  <th>{meta.deduction ? "Deducted" : "Calculated Amount"}</th>
                  <th>Description</th>
                  {editable ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((cost) => {
                  const draft = { value: cost.value, description: cost.description, ...costDrafts[cost.id] };
                  // "Other": a type outside the list is a name the estimator typed.
                  const otherType = meta.otherType;
                  const isOther = Boolean(otherType) && Boolean(cost.costType) && (cost.costType === otherType || !meta.types.includes(cost.costType));
                  const otherName = draft.otherName ?? (cost.costType === otherType ? "" : cost.costType);
                  return (
                    <tr key={cost.id}>
                      <td data-label={`${meta.label} type`}>
                        {editable ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 180 }}>
                            <select
                              value={isOther ? otherType : cost.costType}
                              onChange={(e) => {
                                setCostDraftField(cost.id, "otherName", undefined);
                                patchCostField(cost.id, { costType: e.target.value });
                              }}
                            >
                              <option value="" disabled>
                                Select from options
                              </option>
                              {(otherType ? meta.types : [...new Set([...meta.types, cost.costType].filter(Boolean))]).map((t) => (
                                <option key={t} value={t}>
                                  {t === otherType ? "Other" : t}
                                </option>
                              ))}
                            </select>
                            {isOther ? (
                              <input
                                type="text"
                                maxLength={50}
                                value={otherName}
                                placeholder={`Name the ${meta.label.toLowerCase()}`}
                                aria-label={`Other ${meta.label.toLowerCase()} name`}
                                onChange={(e) => setCostDraftField(cost.id, "otherName", e.target.value)}
                                onBlur={() => {
                                  const name = String(otherName ?? "").trim();
                                  const next = name || otherType;
                                  if (next !== cost.costType) patchCostField(cost.id, { costType: next });
                                }}
                              />
                            ) : null}
                          </div>
                        ) : cost.costType === otherType ? (
                          "Other"
                        ) : (
                          cost.costType
                        )}
                      </td>
                      <td data-label="Calculation Type">
                        {editable ? (
                          <select value={cost.calcType} onChange={(e) => patchCostField(cost.id, { calcType: e.target.value })}>
                            <option value="fixed">Fixed Amount</option>
                            <option value="percentage">Percentage</option>
                          </select>
                        ) : cost.calcType === "percentage" ? (
                          "Percentage"
                        ) : (
                          "Fixed Amount"
                        )}
                      </td>
                      <td data-label="Value">
                        {editable ? (
                          <NumberInput
                            value={draft.value}
                            min={0}
                            max={cost.calcType === "percentage" ? 100 : undefined}
                            onChange={(v) => setCostDraftField(cost.id, "value", v)}
                            onBlur={() => blurCostField(cost, "value")}
                          />
                        ) : cost.calcType === "percentage" ? (
                          `${cost.value}%`
                        ) : (
                          formatCurrency(cost.value, { withCents: true })
                        )}
                      </td>
                      <td data-label={meta.deduction ? "Deducted" : "Calculated Amount"}>
                        {formatCurrency(additionalCostAmount(cost, items.total), { withCents: true })}
                      </td>
                      <td data-label="Description">
                        {editable ? (
                          <input
                            type="text"
                            value={draft.description}
                            placeholder="Optional"
                            onChange={(e) => setCostDraftField(cost.id, "description", e.target.value)}
                            onBlur={() => blurCostField(cost, "description")}
                          />
                        ) : (
                          cost.description || "-"
                        )}
                      </td>
                      {editable ? (
                        <td data-label="Actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => removeCost(cost.id)}
                            aria-label={`Delete ${meta.label.toLowerCase()}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="lede">{emptyText}</p>
        )}
      </div>
    );
  };

  /** Downloads one generated version as a PDF — there is no PDF of a draft. */
  const handleDownload = async (version) => {
    setDownloading(version.id);
    try {
      await downloadInvoice({ opp, quote, unit, version });
    } catch (err) {
      notifyError(errText(err, "Could not generate the PDF."));
    } finally {
      setDownloading(null);
    }
  };

  /**
   * Generates the quote: frozen as the next version and locked. An unchanged
   * new quote comes back locked onto the version it was started from — the
   * server decides, so "cancel new quote" is this same call.
   */
  const handleGenerate = async () => {
    setSavingVersion(true);
    try {
      const snapshot = invoiceSnapshot({ opp, quote });
      const generated = await dispatch(
        saveQuoteVersion({
          id: opp.id,
          body: { quoteNumber: quote.quoteNumber, version: nextVersion, grandTotal: snapshot.grandTotal, snapshot },
        }),
      ).unwrap();
      const number = versionOf(generated) ?? nextVersion;
      if (savedMatch) notify(`New quote cancelled - ${quote.quoteNumber} stays at version ${number}`, "info");
      else notify(`Version ${number} generated - the quote is now locked`);
    } catch (err) {
      notifyError(errText(err, "Could not generate the quote."));
    } finally {
      setSavingVersion(false);
    }
  };

  /** A new quote from the generated one: a draft again, pre-filled from it. → whether it started. */
  const handleNewQuote = async () => {
    setStartingDraft(true);
    try {
      await dispatch(startQuoteDraft(opp.id)).unwrap();
      notify(`New quote started from version ${latestVersion} - edit it, then generate it as version ${nextVersion}`, "info");
      return true;
    } catch (err) {
      notifyError(errText(err, "Could not start a new quote."));
      return false;
    } finally {
      setStartingDraft(false);
    }
  };

  /** A new quote sized from an electricity bill: the draft first, then the bill dialog. */
  const handleNewQuoteFromBill = async () => {
    if (await handleNewQuote()) setAiQuote({ source: "bill" });
  };

  const generatedVersion = quote.generatedVersion ?? latest;

  return (
    <>
    <div className="section" style={{ marginTop: 20 }}>
      <SectionHead icon={<FileSpreadsheet size={13} />} title="Quote" />

      {/* ---- Where the quote is in its life ----
          Locked once generated; a draft saves as it is edited. */}
      {locked ? (
        <Alert tone="info" style={{ marginBottom: 16 }}>
          <div className="quote-state">
            <span className="quote-state-text">
              <Lock size={14} />
              <span>
                <strong>Generated as version {versionOf(generatedVersion) ?? latestVersion}</strong>
                {generatedVersion?.createdAt ? ` on ${formatDate(generatedVersion.createdAt, { withTime: true })}` : ""}
                {generatedVersion?.createdByName ? ` by ${generatedVersion.createdByName}` : ""} - this quote is locked and cannot be edited.
                {canEdit ? " To change anything, create a new quote: it starts from this one." : ""}
              </span>
            </span>
            {canEdit ? (
              <span className="quote-state-actions">
                {SHOW_AI_QUOTE ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleNewQuoteFromBill}
                      disabled={startingDraft || catalogStatus !== "succeeded"}
                      title="Start a new quote and size it from the customer's electricity bill"
                    >
                      <Zap size={14} /> New quote from a bill
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setExternalQuote(true)}
                  disabled={startingDraft}
                  title="Upload a quote PDF you received - send it to the customer as it is, or turn its rows into a new quote"
                >
                  <FileUp size={14} /> Upload external quote
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleNewQuote} disabled={startingDraft}>
                  <FilePlus size={14} /> {startingDraft ? "Starting…" : "Create new quote"}
                </button>
              </span>
            ) : null}
          </div>
        </Alert>
      ) : (
        <div className="quote-state" style={{ marginBottom: 16 }}>
          <p className="lede quote-state-text" style={{ margin: 0 }}>
            <Badge tone="warning">Draft</Badge>
            <span>
              {manualVersions.length ? `New quote from version ${latestVersion}. ` : ""}
              Save the draft as you go - generate it when it is final to lock it as version {nextVersion}.
            </span>
          </p>
          {editable ? (
            <span className="save-bar" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
              <span className={`row-meta${dirty ? " is-dirty" : ""}`}>{saveStatus}</span>
              {uploadQuoteButton}
              {saveButton}
            </span>
          ) : null}
        </div>
      )}

      <div className="form-grid" style={{ marginBottom: 20 }}>
        <Field label="Quote No">
          <input type="text" value={quote.quoteNumber} disabled />
        </Field>
        <Field label="Customer">
          <input type="text" value={quote.customer} disabled />
        </Field>
        <Field label="Estimator">
          <input type="text" value={quote.estimatorName || "-"} disabled />
        </Field>
        <Field label="Project" className="span-2">
          <input
            type="text"
            value={projectDraft}
            disabled={!editable}
            placeholder="e.g. 100 kW Solar + 200 kWh Battery"
            onChange={(e) => setProjectDraft(e.target.value)}
            onBlur={blurProject}
          />
        </Field>
        <Field label="Project type">
          <select value={quote.projectType || ""} disabled={!editable} onChange={(e) => patchHeaderField("projectType", e.target.value)}>
            <option value="">Select from options</option>
            {PROJECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        {quote.projectType === "Other" ? (
          <Field label="Specify project type">
            <input
              type="text"
              value={projectTypeOtherDraft}
              disabled={!editable}
              placeholder="e.g. EV Charging"
              onChange={(e) => setProjectTypeOtherDraft(e.target.value)}
              onBlur={blurProjectTypeOther}
            />
          </Field>
        ) : null}
        <Field label="Quote date">
          <input
            type="date"
            value={quote.quoteDate}
            disabled={!editable}
            onChange={(e) => patchHeaderField("quoteDate", e.target.value)}
          />
        </Field>
      </div>

      {editable ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ item: null })}>
            <Plus size={14} /> Add Item
          </button>
          {SHOW_AI_QUOTE ? (
            <>
              {/* Proposes the lines from the job details and the products; reviewed before anything is added. */}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAiQuote({ source: "job" })}
                disabled={dirty || catalogStatus !== "succeeded"}
                title={dirty ? "Save the draft first" : "Let AI propose the quote's lines from the job details - you review them first"}
              >
                <Sparkles size={14} /> Build with AI
              </button>
              {/* Reads the customer's electricity bill, sizes the system from it, then proposes the lines. */}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAiQuote({ source: "bill" })}
                disabled={dirty || catalogStatus !== "succeeded"}
                title={dirty ? "Save the draft first" : "Upload or choose the customer's electricity bill - AI sizes the system from it and proposes the quote"}
              >
                <Zap size={14} /> Quote from bill
              </button>
            </>
          ) : null}
          {/* The commercial proposal PDF (Prestige template): AI reads the bills to the admin's skill, the calculator works out the figures. */}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setEnergyProposals(true)}
            title="Draft the commercial Solar + BESS proposal PDF from the customer's bills, to the AI skill set on Admin → AI skills"
          >
            <FileText size={14} /> Solar + BESS proposal
          </button>
        </div>
      ) : null}
      {catalogStatus === "failed" ? (
        <Alert tone="danger" style={{ marginBottom: 12 }}>
          Could not load the products - try again shortly.
        </Alert>
      ) : null}

      {quote.items.length ? (
        <div className="table-wrap">
          <table className="table stack">
            <thead>
              <tr>
                <th>Item</th>
                <th>Brand</th>
                <th>Qty</th>
                <th>Unit</th>
                <th>Unit Price</th>
                <th>Discount</th>
                <th>Total</th>
                {editable ? <th>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {quote.items.map((item) => (
                <tr key={item.id}>
                  <td data-label="Item">{item.itemName}</td>
                  <td data-label="Brand">{item.brand}</td>
                  <td data-label="Qty">{item.quantity}</td>
                  <td data-label="Unit">{item.unit}</td>
                  <td data-label="Unit Price">{formatCurrency(item.unitPrice, { withCents: true })}</td>
                  <td data-label="Discount">{item.discountPct}%</td>
                  <td data-label="Total">{formatCurrency(lineTotal(item), { withCents: true })}</td>
                  {editable ? (
                    <td data-label="Actions">
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ item })} aria-label="Edit item">
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setDeleteId(item.id)}
                          aria-label="Delete item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="lede">No items yet - add the first line item.</p>
      )}

      {costSection({
        kind: "cost",
        icon: <Receipt size={13} />,
        addLabel: "Add Cost",
        emptyText: "No additional costs yet.",
      })}

      {costSection({
        kind: "rebate",
        icon: <HandCoins size={13} />,
        addLabel: "Add Rebate",
        emptyText: "No rebates yet.",
        hint: "Entered as positive values and taken off the quote before GST.",
      })}

      {costSection({
        kind: "discount",
        icon: <BadgePercent size={13} />,
        addLabel: "Add Discount",
        emptyText: "No discounts yet.",
        hint: "Entered as positive values and taken off the quote before GST.",
      })}

      {/* Asked once there is something to apply it to: the treatment decides how
          the prices on the quote are read, so it has no meaning on an
          empty quote. */}
      {quote.items.length ? (
        <div style={{ marginTop: 24 }}>
          <SectionHead icon={<Receipt size={13} />} title="Tax treatment" />
          <p className="lede" style={{ marginBottom: 12 }}>
            Choose whether the line prices above include or exclude GST.
          </p>
          <div className="form-grid" style={{ marginBottom: 8 }}>
            <Field label="Tax treatment">
              <select
                value={quote.taxTreatment}
                disabled={!editable}
                onChange={(e) => patchHeaderField("taxTreatment", e.target.value)}
              >
                {/* No GST is not offered; a quote saved with it still shows it. */}
                {TAX_TREATMENTS.filter((t) => t.key !== "no_gst" || quote.taxTreatment === "no_gst").map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="GST rate">
              <NumberInput
                value={gstRateDraft}
                min={0}
                max={100}
                // The standard rate: not edited on a quote.
                disabled
                onChange={setGstRateDraft}
                onBlur={blurGstRate}
              />
            </Field>
          </div>
        </div>
      ) : null}

      <div className="list-stack" style={{ marginTop: 20, maxWidth: 320, marginLeft: "auto" }}>
        <div className="list-row">
          <span className="row-title">Items subtotal</span>
          <span className="row-meta">{formatCurrency(items.beforeDiscount, { withCents: true })}</span>
        </div>
        <div className="list-row">
          <span className="row-title">Item discounts</span>
          <span className="row-meta">-{formatCurrency(items.discount, { withCents: true })}</span>
        </div>
        <div className="list-row">
          <span className="row-title">Additional costs</span>
          <span className="row-meta">{formatCurrency(gst.chargesTotal, { withCents: true })}</span>
        </div>
        {gst.rebatesTotal ? (
          <div className="list-row">
            <span className="row-title">Rebates</span>
            <span className="row-meta">-{formatCurrency(gst.rebatesTotal, { withCents: true })}</span>
          </div>
        ) : null}
        {gst.discountsTotal ? (
          <div className="list-row">
            <span className="row-title">Discounts</span>
            <span className="row-meta">-{formatCurrency(gst.discountsTotal, { withCents: true })}</span>
          </div>
        ) : null}
        <div className="list-row">
          <span className="row-title">Pre-Tax Total</span>
          <span className="row-meta">{formatCurrency(gst.preTaxTotal, { withCents: true })}</span>
        </div>
        <div className="list-row">
          <span className="row-title">GST {quote.taxTreatment !== "no_gst" ? `(${quote.gstRatePct}%)` : ""}</span>
          <span className="row-meta">{formatCurrency(gst.gst, { withCents: true })}</span>
        </div>
        <div className="list-row">
          <span className="row-title">Grand Total</span>
          <span className="row-meta">
            <strong>{formatCurrency(gst.grandTotal, { withCents: true })}</strong>
          </span>
        </div>
      </div>

      {/* ---- Generating, and the PDFs that come out of it ----
          A PDF is only ever of a generated version: there is nothing to
          preview or download until the quote has been generated, and on a new
          quote the buttons stay on the version it came from until it is
          generated again. */}
      {versionsError ? (
        <Alert tone="warning" style={{ marginTop: 16 }}>
          Generated versions could not be loaded ({versionsError}).
        </Alert>
      ) : null}

      <div className="quote-version-bar">
        {versionsStatus === "loading" && !versions.length ? <LoadingState label="Loading versions…" /> : null}

        {editable ? uploadQuoteButton : null}
        {editable ? saveButton : null}
        {editable ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleGenerate}
            disabled={savingVersion || savedMatch || dirty || !quote.items.length}
            title={
              !quote.items.length
                ? "Add an item before generating the quote"
                : dirty
                  ? "Save the draft first"
                  : savedMatch
                    ? `Nothing has changed since version ${latestVersion}`
                    : undefined
            }
          >
            <FileCheck size={14} />{" "}
            {savingVersion ? "Generating…" : versions.length ? `Generate version ${nextVersion}` : "Generate quote"}
          </button>
        ) : null}
        {editable && savedMatch && !dirty ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleGenerate}
            disabled={savingVersion}
            title={`Nothing has changed - lock the quote back onto version ${latestVersion}`}
          >
            <Undo2 size={14} /> Cancel new quote
          </button>
        ) : null}
        {locked && canEdit ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={handleNewQuote} disabled={startingDraft}>
            <FilePlus size={14} /> {startingDraft ? "Starting…" : "Create new quote"}
          </button>
        ) : null}

        {latest ? (
          <span className="quote-version-latest">
            <span className="row-lines">
              <span className="row-title">{versionLabel(latest)}</span>
              <span className="row-meta">
                {formatCurrency(latest.grandTotal ?? latest.snapshot?.grandTotal, { withCents: true })} ·{" "}
                {locked ? "generated - locked" : savedMatch ? "unchanged in the new quote" : "the new quote has changed"}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPreview({ version: latest })}
              disabled={!latest.snapshot}
              title={`Preview ${versionLabel(latest)}`}
              aria-label={`Preview ${versionLabel(latest)}`}
            >
              <Eye size={14} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleDownload(latest)}
              disabled={!latest.snapshot || downloading === latest.id}
              title={`Download ${versionLabel(latest)}`}
              aria-label={`Download ${versionLabel(latest)}`}
            >
              <Download size={14} />
            </button>
          </span>
        ) : null}

        {earlier.length ? (
          <button type="button" className="enquiry-link quote-version-link" onClick={() => setHistory(true)}>
            <History size={13} /> Previous version{earlier.length === 1 ? "" : "s"} ({earlier.length})
          </button>
        ) : null}
      </div>

      {!manualVersions.length && versionsStatus !== "loading" ? (
        <p className="lede" style={{ marginTop: 10 }}>
          {quote.items.length
            ? "Generate the quote to get the PDF - preview and download come from a generated version, and generating locks the quote."
            : "Add the items, then generate the quote to get the PDF."}
        </p>
      ) : null}

      {history ? (
        <Modal
          title="Generated versions"
          body={`Every version of ${quote.quoteNumber} that was generated, exactly as it was then.`}
          confirmClose={false}
          onClose={() => setHistory(false)}
          actions={
            <button type="button" className="btn btn-ghost" onClick={() => setHistory(false)}>
              Close
            </button>
          }
        >
          <div className="list-stack">
            {versions.map((version) => (
              <div className="list-row" key={version.id}>
                <span className="row-lines">
                  <span className="row-title">
                    {versionLabel(version)}
                    {version.id === latest?.id ? " · latest" : ""}
                  </span>
                  <span className="row-meta">
                    {formatCurrency(version.grandTotal ?? version.snapshot?.grandTotal, { withCents: true })} ·{" "}
                    {formatDate(version.createdAt, { withTime: true })}
                    {version.createdByName ? ` · ${version.createdByName}` : ""}
                  </span>
                </span>
                <span style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setHistory(false);
                      setPreview({ version });
                    }}
                    disabled={!version.snapshot}
                    title={`Preview ${versionLabel(version)}`}
                    aria-label={`Preview ${versionLabel(version)}`}
                  >
                    <Eye size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleDownload(version)}
                    disabled={!version.snapshot || downloading === version.id}
                    title={`Download ${versionLabel(version)}`}
                    aria-label={`Download ${versionLabel(version)}`}
                  >
                    <Download size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </Modal>
      ) : null}

      {preview ? (
        <QuotePreviewModal
          opp={opp}
          quote={quote}
          unit={unit}
          source={preview}
          title={`${quote.quoteNumber} · ${versionLabel(preview.version)}`}
          onClose={() => setPreview(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => handleDownload(preview.version)}
                disabled={downloading !== null}
              >
                <Download size={14} /> Download
              </button>
            </>
          }
        />
      ) : null}

      {energyProposals ? (
        <Modal title="Solar + BESS proposals" className="document" confirmClose={false} onClose={() => setEnergyProposals(false)}>
          <EnergyProposalsPanel opp={opp} canEdit={canEdit} />
        </Modal>
      ) : null}

      {aiQuote ? (
        <AiQuoteModal
          opp={opp}
          quote={quote}
          startWith={aiQuote.source}
          onClose={() => setAiQuote(null)}
          onApplied={({ items: added, costs: addedCosts, fromBill }) => {
            setAiQuote(null);
            setSavedAt(new Date());
            notify(
              `${fromBill ? "Quote from the bill" : "AI quote"} added to the draft - ${added} item${added === 1 ? "" : "s"}${addedCosts ? ` and ${addedCosts} cost line${addedCosts === 1 ? "" : "s"}` : ""}. Review it, then generate.`,
            );
          }}
        />
      ) : null}

      {modal ? (
        <ItemModal
          initial={modal.item}
          unitId={unitId}
          catalogItems={catalogItems}
          catalogLoading={catalogStatus === "loading"}
          onSave={saveItem}
          onClose={() => setModal(null)}
        />
      ) : null}

      {deletingItem ? (
        <Modal
          title="Delete item"
          confirmClose={false}
          body={`Remove ${deletingItem.itemName} (${deletingItem.brand}) from this quote?`}
          onClose={() => setDeleteId(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleteId(null)} disabled={deletingItemBusy}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmDeleteItem} disabled={deletingItemBusy}>
                {deletingItemBusy ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        />
      ) : null}
    </div>
    {renderExternalModal(dirty)}
    </>
  );
}
