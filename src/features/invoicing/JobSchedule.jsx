// One job's split invoicing: the accepted value in stages, each a share the user
// can raise or lower before it is billed, and the variations and extras added to
// the final one. A stage becomes an invoice when it is raised.
//
// The plan (the stages and their shares) lives on the server, which keeps the
// stages still to be invoiced adding up to 100%: raise the first invoice at 40%
// and the balance is worked out at once, for everyone. This screen only asks the
// server for it again whenever the job's invoices change.

import { useEffect, useState } from "react";
import { ArrowLeft, Plus, ReceiptText, RotateCcw, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import NumberInput from "@/components/NumberInput";
import StatCard from "@/components/StatCard";
import FinalExtras from "@/features/invoicing/FinalExtras";
import InvoiceButtons from "@/features/invoicing/InvoiceButtons";
import { formatDate } from "@/helpers/dateTimeHelpers";
import {
  MAX_STAGES,
  STATUS_META,
  buildSchedule,
  dateFromToday,
  dueDateProblem,
  finalKeyOf,
  invoiceNumberFor,
  money,
  readExtras,
  rebalance,
  round2,
  scheduledPercent,
  shareProblem,
  stageNameProblem,
  sumAmounts,
  unitSplit,
  writeExtras,
} from "@/helpers/invoicing";
import { oppTitle } from "@/helpers/opportunity";
import { changeInvoice, fetchPlan, raiseInvoice, savePlan } from "@/slices/invoicingSlice";
import { useAppDispatch, useAppSelector } from "@/store";
import { contractIncGstOf, gstRateOf } from "@/helpers/invoiceContract";

// Extras not yet on an invoice have no place in the API yet, so they are remembered in this browser.
const readStored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows may refuse; the figures still hold while the page is open.
  }
};

const describe = (label, percent, extras) =>
  (percent > 0 ? `${label} (${percent}% of contract)${extras.length ? " plus variations" : ""}` : `${label} (variations and extras)`).slice(0, 255);

export default function JobSchedule({ job, unit, payments, canCreate, canUpdate, onAction, onBack, onError, onNotice }) {
  const dispatch = useAppDispatch();
  const extrasKey = `invoice-extras:${job.id}`;
  const contract = contractIncGstOf(job);
  const jobPayments = payments.filter((p) => p.job.id === job.id);

  const serverPlan = useAppSelector((s) => s.invoicing.plans[job.id]);
  const [pending, setPending] = useState(null); // the plan as just edited, until the server has answered
  const plan = pending ?? serverPlan?.stages ?? unitSplit(unit);
  const planReady = Boolean(pending || serverPlan);
  const finalKey = finalKeyOf(plan);
  const rows = buildSchedule(contract, plan, jobPayments);
  const finalPayment = rows.find((r) => r.key === finalKey)?.payment ?? null;

  const [extras, setExtras] = useState(() => (finalPayment ? readExtras(finalPayment.notes) : readStored(extrasKey) || []));
  // The GST a new invoice starts with: the accepted quote's rate (0 for a no-GST quote). Each invoice can change it.
  const defaultGst = serverPlan?.gstRatePct ?? gstRateOf(job);
  const [drafts, setDrafts] = useState({}); // stage key → { percent?, dueAt?, gst? } typed and not yet saved
  const [busy, setBusy] = useState(null);
  const [unchargedVariations, setUnchargedVariations] = useState(0); // variations from Construction not on the final invoice yet

  // Ask the server for the plan again whenever this job's invoices change (raised, changed, cancelled, paid ...).
  const invoicesSignature = jobPayments.map((p) => `${p.id}:${p.status}:${p.amountInc}:${p.milestone}:${p.notes ?? ""}`).join("|");
  useEffect(() => {
    dispatch(fetchPlan(job.id)).unwrap().catch((err) => onError(err));
    // onError is the page's setter; the plan is fetched when the job or its invoices change, not when it is re-created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, job.id, invoicesSignature]);

  /** The plan as edited here goes to the server, which balances it. changedKey: the stage whose share was just typed. */
  const savePlanTo = async (next, changedKey = null) => {
    setPending(next);
    try {
      await dispatch(savePlan({ opportunityId: job.id, body: { stages: next, changedKey: changedKey ?? undefined } })).unwrap();
    } catch (err) {
      onError(err);
      dispatch(fetchPlan(job.id));
    }
    setPending(null);
  };
  const changeExtras = (next) => {
    setExtras(next);
    store(extrasKey, next);
  };
  const draft = (key, patch) => setDrafts((all) => ({ ...all, [key]: { ...all[key], ...patch } }));
  const clearDraft = (key) => setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)));

  const raisedBase = round2(rows.reduce((sum, r) => sum + (r.payment ? r.base : 0), 0));
  const received = round2(rows.reduce((sum, r) => sum + (r.payment?.received || 0), 0));
  const billedExtras = round2(rows.reduce((sum, r) => sum + (r.payment ? sumAmounts(r.extras) : 0), 0));
  const scheduled = scheduledPercent(rows);
  const firstOpenKey = rows.find((r) => !r.payment)?.key;
  const extrasChanged = finalPayment && writeExtras(extras) !== writeExtras(readExtras(finalPayment.notes));
  const clampPercent = (value) => Math.min(100, Math.max(0, round2(value)));
  /** The GST rate on a row: what was typed, else the invoice's own, else the job's default. */
  const gstOf = (row) => {
    const typed = drafts[row.key]?.gst;
    if (typed !== undefined && typed !== "") return Number(typed);
    return row.payment ? Number(row.payment.gstRatePct) : defaultGst;
  };
  const gstProblem = (row) => {
    const typed = drafts[row.key]?.gst;
    if (typed === undefined) return "";
    return typed === "" || !Number.isFinite(Number(typed)) || Number(typed) < 0 || Number(typed) > 100 ? "GST is between 0% and 100%." : "";
  };
  /** The GST inside an amount that includes it. */
  const gstIn = (amount, rate) => round2(amount - amount / (1 + rate / 100));

  const overContract = (base, exceptKey) =>
    round2(rows.reduce((sum, r) => sum + (r.payment && r.key !== exceptKey ? r.base : 0), 0) + base) > contract + 0.01;
  const roomLeft = (exceptKey) => Math.max(0, round2(contract - rows.reduce((sum, r) => sum + (r.payment && r.key !== exceptKey ? r.base : 0), 0)));

  // A stage still to raise at 0% because the other stages already cover the whole price (100% billed up front).
  const nothingToBill = (row) => !row.payment && !(Number(row.percent) > 0) && scheduledPercent(rows.filter((r) => r.key !== row.key)) >= 99.99;

  // What is wrong with a row's share and due date, if anything - shown beside the boxes, and it holds the buttons back.
  const problemsOf = (row) => {
    const typed = drafts[row.key]?.percent;
    const dueTyped = drafts[row.key]?.dueAt;
    const percent = typed === undefined ? row.percent : typed;
    let share = "";
    if (row.payment) {
      if (typed !== undefined) {
        if (typed === "" || !Number.isFinite(Number(typed)) || Number(typed) < 0.01 || Number(typed) > 100) share = "An invoice's share is between 0.01% and 100%. Cancel the invoice to remove it.";
        else if (overContract(round2((contract * clampPercent(typed)) / 100), row.key)) share = `Only ${money(roomLeft(row.key))} is left to invoice. Lower the share.`;
      }
      // An invoice for the extras alone needs at least one extra left on it.
      if (!share && row.key === finalKey && !(row.base > 0.004) && !(sumAmounts(extras) >= 0.01)) share = "This invoice is for extras only, so it needs at least one. Cancel the invoice to remove it.";
    } else if (typed !== undefined) {
      share = shareProblem(rows, row.key, typed);
    }
    // A stage with no share yet is not an error, just not ready: said quietly under the box, and it cannot be raised.
    // The final stage is the exception when it carries extras: it can be raised for the extras alone.
    let hint = "";
    const extrasOnly = row.key === finalKey && extras.length > 0;
    if (!share && !row.payment && !(Number(percent) > 0) && !extrasOnly) hint = nothingToBill(row) ? `Nothing to bill on ${row.label}: the other stages already cover the whole price.${row.key === finalKey ? " Add a variation or extra below to raise it for the extras alone." : ""}` : `Give ${row.label} a share above 0% to raise it.`;
    if (!share && !row.payment && overContract(round2((contract * clampPercent(percent)) / 100), row.key)) share = `Only ${money(roomLeft(row.key))} is left to invoice.`;
    // The extras alone only once the rest of the price is invoiced (the server holds to the same rule).
    if (!share && !row.payment && row.key === finalKey && !(Number(percent) > 0) && extras.length && roomLeft(row.key) > 0.02)
      share = `${money(roomLeft(row.key))} of the accepted price is not invoiced yet. Give ${row.label} a share, or raise the other stages first, before invoicing the extras alone.`;
    const due = row.payment ? (dueTyped === undefined ? "" : dueDateProblem(dueTyped, row.payment.dueAt || "")) : dueDateProblem(dueTyped ?? dateFromToday(7));
    const gst = gstProblem(row);
    return { share, hint, due, gst, any: Boolean(share || hint || due || gst) };
  };

  /** A share typed on a stage not yet raised: keep it, and let the last open stage take up the difference. */
  const commitShare = (row) => {
    const typed = drafts[row.key]?.percent;
    if (typed === undefined || row.payment) return;
    if (shareProblem(rows, row.key, typed)) return; // the problem stays beside the box until the share is fixed
    savePlanTo(rebalance(plan, rows, row.key, round2(typed)), row.key);
    clearDraft(row.key);
  };

  /** Bill the whole accepted price on this stage (the first one still to raise): the later stages drop to 0%. */
  const billInFull = (row) => {
    savePlanTo(rebalance(plan, rows, row.key, 100), row.key);
    clearDraft(row.key);
  };

  /** A stage's name typed: kept when it is a good one, otherwise the problem is shown beside the box. */
  const commitLabel = (row) => {
    const typed = drafts[row.key]?.label;
    if (typed === undefined) return;
    const label = typed.replace(/\s+/g, " ").trim();
    if (stageNameProblem(label, plan, row.key)) return;
    if (label !== row.label) savePlanTo(plan.map((m) => (m.key === row.key ? { ...m, label } : m)));
    setDrafts((all) => ({ ...all, [row.key]: { ...all[row.key], label: undefined } }));
  };

  const standardSplit = () => {
    const next = unitSplit(unit);
    const kept = rows.find((r) => r.payment && plan.some((m) => m.key === r.key) && !next.some((m) => m.key === r.key));
    if (kept) return onError(`${kept.label} has already been invoiced, so the standard split cannot replace it. Cancel its invoice first.`);
    return savePlanTo(next);
  };

  const send = async (key, action, done) => {
    setBusy(key);
    onError("");
    try {
      await dispatch(action).unwrap();
      clearDraft(key);
      onNotice(done);
    } catch (err) {
      onError(err);
    }
    setBusy(null);
  };

  const raise = (row) => {
    // A share typed on this stage counts even if the box has not lost focus yet.
    const typed = drafts[row.key]?.percent;
    const percent = typed === undefined ? row.percent : clampPercent(typed);
    const base = percent === row.percent ? row.base : round2((contract * percent) / 100);
    const problems = problemsOf(row);
    if (problems.any) return onError(problems.share || problems.hint || problems.due || problems.gst);
    const lines = row.key === finalKey ? extras : [];
    const number = invoiceNumberFor(job, jobPayments);
    return send(
      row.key,
      raiseInvoice({
        opportunityId: job.id,
        milestone: row.key,
        description: describe(row.label, percent, lines),
        amountInc: round2(base + sumAmounts(lines)),
        gstRatePct: gstOf(row),
        invoiceNumber: number,
        dueAt: drafts[row.key]?.dueAt ?? dateFromToday(7),
        notes: lines.length ? writeExtras(lines) : undefined,
      }),
      `Invoice ${number} raised. Email it to the customer from the stage below.`,
    );
  };

  /** Saves a changed share, due date or (final stage) extras onto an invoice already raised. */
  const update = (row) => {
    const typed = drafts[row.key]?.percent;
    const percent = typed === undefined ? row.percent : clampPercent(typed);
    const base = percent === row.percent ? row.base : round2((contract * percent) / 100);
    const problems = problemsOf(row);
    if (problems.any) return onError(problems.share || problems.due || problems.gst);
    const lines = row.key === finalKey ? extras : row.extras;
    return send(
      row.key,
      changeInvoice({
        id: row.payment.id,
        body: {
          amountInc: round2(base + sumAmounts(lines)),
          gstRatePct: gstOf(row),
          description: describe(row.label, percent, lines),
          dueAt: drafts[row.key]?.dueAt ?? row.payment.dueAt,
          notes: writeExtras(lines),
        },
      }),
      `${row.payment.invoiceNumber || row.label} updated. Send the customer the new invoice.`,
    );
  };

  const addStage = () => {
    if (plan.length >= MAX_STAGES) return onError(`A plan has at most ${MAX_STAGES} stages.`);
    const stage = { key: `stage-${Date.now().toString(36)}`, label: "Extra stage", percent: 0 };
    const at = plan.findIndex((m) => m.key === finalKey);
    savePlanTo([...plan.slice(0, at), stage, ...plan.slice(at)]);
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 14 }}>
        <ArrowLeft size={14} /> All jobs
      </button>

      <div className="stats">
        <StatCard label={`${job.number} · ${oppTitle(job)}`} value={money(contract)} hint="Accepted value, inc GST" />
        <StatCard label="Invoiced" value={money(raisedBase + billedExtras)} hint={billedExtras ? `Includes ${money(billedExtras)} extras` : `${contract ? round2((raisedBase / contract) * 100) : 0}% of the accepted value`} />
        <StatCard label="Received" value={money(received)} hint={`${money(raisedBase + billedExtras - received)} outstanding`} />
        <StatCard label="Still to invoice" value={money(Math.max(0, round2(contract - raisedBase)))} hint="Of the accepted value" />
      </div>

      <Card
        title="Invoice schedule"
        icon={<ReceiptText size={16} />}
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={standardSplit}>
              <RotateCcw size={14} /> Standard split
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={plan.length >= MAX_STAGES} title={plan.length >= MAX_STAGES ? `A plan has at most ${MAX_STAGES} stages` : undefined} onClick={addStage}>
              <Plus size={14} /> Add stage
            </button>
          </>
        }
      >
        {rows.map((row) => {
          const { payment } = row;
          const idle = nothingToBill(row) && !(row.key === finalKey && extras.length > 0);
          const status = idle ? { label: "Nothing to bill", tone: "neutral" } : STATUS_META[payment?.status || "planned"];
          const planned = plan.find((m) => m.key === row.key);
          const typed = drafts[row.key]?.percent;
          const shareLocked = payment ? !canUpdate || payment.received > 0 || !contract : !canCreate;
          const changed =
            payment &&
            ((typed !== undefined && typed !== row.percent) ||
              (drafts[row.key]?.dueAt !== undefined && drafts[row.key].dueAt !== payment.dueAt) ||
              (drafts[row.key]?.gst !== undefined && Number(drafts[row.key].gst) !== Number(payment.gstRatePct)) ||
              (row.key === finalKey && extrasChanged));
          const lines = payment ? row.extras : row.key === finalKey ? extras : [];
          const problems = problemsOf(row);
          const nameTyped = drafts[row.key]?.label;
          const nameError = nameTyped !== undefined ? stageNameProblem(nameTyped, plan, row.key) : "";
          return (
            <div key={row.key} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 16, marginBottom: 12, opacity: idle ? 0.6 : 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  {planned && !payment && row.key.startsWith("stage-") ? (
                    <div className={`field${nameError ? " invalid" : ""}`} style={{ margin: 0 }}>
                      <input aria-label="Stage name" value={nameTyped ?? planned.label} maxLength={60} onChange={(e) => draft(row.key, { label: e.target.value })} onBlur={() => commitLabel(row)} />
                      {nameError ? <span className="field-error">{nameError}</span> : null}
                    </div>
                  ) : (
                    <strong>{row.label}</strong>
                  )}
                  <Badge tone={status.tone}>{status.label}</Badge>
                  {payment ? <span className="row-meta">{payment.invoiceNumber}</span> : null}
                </div>
                <span style={{ textAlign: "right" }}>
                  <strong style={{ fontSize: "calc(20px * var(--text-scale))" }}>{money(payment ? row.amount : row.base + sumAmounts(lines))}</strong>
                  <span className="row-meta" style={{ display: "block" }}>
                    {gstOf(row) > 0 ? `Includes ${money(gstIn(payment ? row.amount : row.base + sumAmounts(lines), gstOf(row)))} GST (${gstOf(row)}%)` : "No GST"}
                  </span>
                </span>
              </div>

              <div className="form-grid auto" style={{ alignItems: "end" }}>
                <div className={`field${problems.share ? " invalid" : ""}`}>
                  <label htmlFor={`share-${row.key}`}>Share of accepted value (%)</label>
                  <NumberInput
                    id={`share-${row.key}`}
                    value={typed ?? row.percent}
                    min={0}
                    max={100}
                    step="0.01"
                    disabled={shareLocked}
                    onChange={(percent) => draft(row.key, { percent })}
                    onBlur={() => commitShare(row)}
                  />
                  {problems.share ? <span className="field-error">{problems.share}</span> : null}
                  {!problems.share && problems.hint ? <span className="hint" style={{ display: "block", marginTop: 4 }}>{problems.hint}</span> : null}
                </div>
                <div className={`field${problems.due ? " invalid" : ""}`}>
                  <label htmlFor={`due-${row.key}`}>Due date</label>
                  <input
                    id={`due-${row.key}`}
                    type="date"
                    disabled={payment ? !canUpdate : !canCreate}
                    value={drafts[row.key]?.dueAt ?? (payment ? payment.dueAt || "" : dateFromToday(7))}
                    min={payment ? undefined : dateFromToday(0)}
                    onChange={(e) => draft(row.key, { dueAt: e.target.value })}
                  />
                  {problems.due ? <span className="field-error">{problems.due}</span> : null}
                </div>
                <div className={`field${problems.gst ? " invalid" : ""}`}>
                  <label htmlFor={`gst-${row.key}`}>GST (%)</label>
                  <NumberInput
                    id={`gst-${row.key}`}
                    value={drafts[row.key]?.gst ?? (payment ? Number(payment.gstRatePct) : defaultGst)}
                    min={0}
                    max={100}
                    step="0.01"
                    disabled={payment ? !canUpdate || payment.received > 0 : !canCreate}
                    onChange={(gst) => draft(row.key, { gst })}
                  />
                  {problems.gst ? (
                    <span className="field-error">{problems.gst}</span>
                  ) : (
                    <span className="hint" style={{ display: "block", marginTop: 4 }}>
                      {payment && payment.received > 0 ? "Locked once money arrives." : `0 for no GST. The quote had ${defaultGst > 0 ? `${defaultGst}%` : "no GST"}.`}
                    </span>
                  )}
                </div>
              </div>

              {row.key === finalKey && unchargedVariations > 0 && (!payment || canUpdate) ? (
                <Alert tone="info">
                  {unchargedVariations} variation{unchargedVariations === 1 ? "" : "s"} from Construction {unchargedVariations === 1 ? "is" : "are"} not on this invoice yet. Tick {unchargedVariations === 1 ? "it" : "them"} under Variations &amp; extras below to charge {unchargedVariations === 1 ? "it" : "them"}.
                </Alert>
              ) : null}
              {lines.length ? (
                <p className="row-meta" style={{ marginBottom: 0 }}>
                  Includes extras: {lines.map((l) => `${l.description} ${money(l.amount)}`).join(", ")}
                </p>
              ) : null}
              {payment?.submission?.status === "waiting" ? (
                <p className="row-meta" style={{ marginBottom: 0 }}>
                  <Badge tone="warning">Receipt to check</Badge> The customer says they paid {money(payment.submission.amount)}.
                </p>
              ) : payment?.submission?.status === "rejected" ? (
                <p className="row-meta" style={{ marginBottom: 0 }}>
                  Last receipt rejected: {payment.submission.reason}
                </p>
              ) : payment?.acceptance && payment.balance > 0 ? (
                <p className="row-meta" style={{ marginBottom: 0 }}>
                  Accepted by {payment.acceptance.name} on {formatDate(payment.acceptance.at)}. Waiting for their receipt.
                </p>
              ) : null}
              {payment?.received > 0 ? (
                <p className="row-meta" style={{ marginBottom: 0 }}>
                  {money(payment.received)} received
                  {payment.receipts.length ? ` (last on ${formatDate(payment.receipts[payment.receipts.length - 1].receivedAt)})` : ""}. The share is locked once money arrives.
                </p>
              ) : null}

              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {!payment && canCreate && row.key === firstOpenKey && !rows.some((r) => r.payment) && Number(typed ?? row.percent) < 100 && row.key !== finalKey ? (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => billInFull(row)}>
                      <ReceiptText size={14} /> Bill 100% in one invoice
                    </button>
                  ) : null}
                  {!payment && planned && row.key !== finalKey ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => savePlanTo(rebalance(plan, rows, row.key, 0).filter((m) => m.key !== row.key))}>
                      <Trash2 size={14} /> Remove stage
                    </button>
                  ) : null}
                </div>
                {payment ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {changed && canUpdate ? (
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy === row.key || problems.any} onClick={() => update(row)}>
                        {busy === row.key ? "Saving…" : "Save changes"}
                      </button>
                    ) : null}
                    <InvoiceButtons payment={payment} job={job} unit={unit} canUpdate={canUpdate} onAction={onAction} onError={onError} />
                  </div>
                ) : canCreate ? (
                  <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || problems.any} onClick={() => raise(row)}>
                    <ReceiptText size={14} /> {busy === row.key ? "Raising…" : "Raise invoice"}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
        {planReady && Math.abs(scheduled - 100) > 0.02 ? (
          <Alert tone="warning">
            The stages add up to {scheduled}% of the accepted value, not 100%.
          </Alert>
        ) : null}
      </Card>

      <Card title="Variations & extras on the final payment" icon={<Plus size={16} />} style={{ marginTop: 20 }}>
        <p className="lede" style={{ marginBottom: 14 }}>
          Optional. Add what changed on site to the final payment: the job&apos;s variations, and the bills uploaded under its extra materials (listed automatically, ticked on only if you want them charged). Prices include GST: the customer pays exactly what you enter. If the whole price was billed up front, the final payment can still be raised for the extras alone.
        </p>
        <FinalExtras jobId={job.id} value={extras} onChange={changeExtras} onUncharged={setUnchargedVariations} disabled={finalPayment ? !canUpdate : !canCreate} />
        {extrasChanged && canUpdate ? <Alert tone="info">Press Save changes on the final payment above to put this on its invoice.</Alert> : null}
      </Card>
    </>
  );
}
