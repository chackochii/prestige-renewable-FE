// Split invoicing: a job's accepted value, billed in stages. Each stage is a
// percentage of that value; variations and extras are added on top of the final
// one. All amounts include GST.

import { formatDate } from "@/helpers/dateTimeHelpers";
import { formatCurrency } from "@/utils/formatCurrency";

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n) => formatCurrency(n, { withCents: true });

export const DEFAULT_SPLIT = [
  { key: "deposit", label: "Deposit", percent: 20 },
  { key: "delivery", label: "Delivery", percent: 40 },
  { key: "final", label: "Final payment", percent: 40 },
];

export const PAYMENT_METHODS = [
  ["bank_transfer", "Bank transfer"],
  ["card", "Card"],
  ["cash", "Cash"],
  ["cheque", "Cheque"],
  ["finance", "Finance"],
  ["other", "Other"],
];
export const methodLabel = (value) => PAYMENT_METHODS.find(([v]) => v === value)?.[1] || value || "";

export const STATUS_META = {
  planned: { label: "Not raised", tone: "neutral" },
  unpaid: { label: "Unpaid", tone: "info" },
  partial: { label: "Part paid", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  overdue: { label: "Overdue", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** The unit's billing split, as the unit settings have it. */
export function unitSplit(unit) {
  const split = (Array.isArray(unit?.billingSplit) ? unit.billingSplit : [])
    .filter((m) => m?.key)
    .map((m) => ({ key: m.key, label: m.label || m.key, percent: Number(m.percent) || 0 }));
  return split.length ? split : DEFAULT_SPLIT;
}

/** The stage variations are added to: "final", else the last one. */
export const finalKeyOf = (plan) => (plan.find((m) => m.key === "final") || plan[plan.length - 1])?.key;

// The extras on an invoice are kept as lines of its notes: "+ 250.00 | Extra cable run".
const EXTRA_LINE = /^\+ (\d+(?:\.\d{1,2})?) \| (.+)$/;

export const readExtras = (notes) =>
  String(notes || "")
    .split("\n")
    .map((line) => line.match(EXTRA_LINE))
    .filter(Boolean)
    .map((m) => ({ amount: Number(m[1]), description: m[2] }));

export const writeExtras = (extras) =>
  extras.map((e) => `+ ${round2(e.amount).toFixed(2)} | ${String(e.description).replace(/\s+/g, " ").trim()}`).join("\n");

export const sumAmounts = (rows) => round2(rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0));

/** An invoice's share of the contract, without its extras. */
export const baseAmountOf = (payment) => round2(Number(payment.amountInc) - sumAmounts(readExtras(payment.notes)));

/**
 * The job's schedule: the plan's stages, each with its invoice once raised, then
 * any invoice that belongs to no stage. Cancelled invoices are left out.
 * → [{ key, label, percent, base, amount, extras, payment }]
 */
export function buildSchedule(contract, plan, payments) {
  const live = payments.filter((p) => p.status !== "cancelled");
  const used = new Set();
  const raised = (payment) => {
    used.add(payment.id);
    const base = baseAmountOf(payment);
    return { payment, base, percent: contract ? round2((base / contract) * 100) : 0, amount: payment.amountInc, extras: readExtras(payment.notes) };
  };

  const rows = plan.map((stage) => {
    const payment = live.find((p) => p.milestone === stage.key && !used.has(p.id));
    if (payment) return { key: stage.key, label: stage.label, ...raised(payment) };
    const base = round2((contract * stage.percent) / 100);
    return { key: stage.key, label: stage.label, percent: stage.percent, base, amount: base, extras: [], payment: null };
  });
  live.filter((p) => !used.has(p.id)).forEach((p) => rows.push({ key: `payment-${p.id}`, label: p.description, ...raised(p) }));

  // When the stages add to 100%, the last one still to raise takes the cents lost to rounding.
  const last = [...rows].reverse().find((r) => !r.payment);
  if (last && Math.abs(scheduledPercent(rows) - 100) <= 0.02) {
    last.base = round2(contract - rows.reduce((sum, r) => sum + (r === last ? 0 : r.base), 0));
    last.amount = last.base;
  }
  return rows;
}

export const scheduledPercent = (rows) => round2(rows.reduce((sum, r) => sum + r.percent, 0));

/**
 * The plan with one stage set to `percent`. The last other stage still to be
 * raised takes up the difference, so the schedule stays at 100%.
 */
export function rebalance(plan, rows, key, percent) {
  const next = plan.map((m) => (m.key === key ? { ...m, percent } : m));
  const balancer = [...rows].reverse().find((r) => !r.payment && r.key !== key);
  if (!balancer) return next;
  const others = rows.reduce((sum, r) => sum + (r.key === balancer.key ? 0 : r.key === key ? percent : r.percent), 0);
  return next.map((m) => (m.key === balancer.key ? { ...m, percent: Math.max(0, round2(100 - others)) } : m));
}

export const invoiceNumberFor = (job, payments) => `INV-${job.number}-${payments.length + 1}`;

/** yyyy-mm-dd, `days` from today on this computer's calendar. */
export function dateFromToday(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export const totalsOf = (payments) =>
  payments
    .filter((p) => p.status !== "cancelled")
    .reduce(
      (acc, p) => ({
        owed: round2(acc.owed + p.amountInc),
        received: round2(acc.received + p.received),
        balance: round2(acc.balance + p.balance),
        overdue: round2(acc.overdue + (p.status === "overdue" ? p.balance : 0)),
        overdueCount: acc.overdueCount + (p.status === "overdue" ? 1 : 0),
      }),
      { owed: 0, received: 0, balance: 0, overdue: 0, overdueCount: 0 },
    );

export const invoiceEmailSubject = (invoice) => `Tax invoice ${invoice.number} from ${invoice.business.name}`;

export function invoiceEmailBody({ invoice, link, senderName }) {
  return [
    `Hi ${invoice.customer.firstName || "there"},`,
    "",
    `Please find attached tax invoice ${invoice.number} for ${invoice.description} on job ${invoice.jobNumber}.`,
    "",
    `Amount due: ${money(invoice.balance)} (including GST)`,
    invoice.dueAt ? `Due by: ${formatDate(invoice.dueAt)}` : "",
    ...(invoice.paymentDetails ? ["", "How to pay:", invoice.paymentDetails] : []),
    "",
    "Please open this link to accept the invoice and, once you have paid, upload your payment receipt:",
    link,
    "",
    "Kind regards,",
    [senderName, invoice.business.name].filter(Boolean).join("\n"),
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n");
}
