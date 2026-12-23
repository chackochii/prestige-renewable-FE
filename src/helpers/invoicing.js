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
 * `amount` percent shared equally between `rows`: Map(key -> percent). The cents that do not divide go to the
 * last one (30% over two stages is 15% and 15%). The server does the same sum.
 */
export function shareEqually(rows, amount) {
  const shares = new Map();
  if (!rows.length) return shares;
  const each = Math.floor((amount / rows.length) * 100) / 100;
  rows.forEach((row, index) => shares.set(row.key, index === rows.length - 1 ? round2(amount - each * (rows.length - 1)) : each));
  return shares;
}

/**
 * What each stage still to be raised ends up with when `key` is set to `percent`. The stages before it keep their
 * shares, it keeps what was typed (never more than is left), and the stages after it share the rest equally:
 * 70% on the first of three leaves 15% and 15%. When it is the last stage to raise, the one before it takes the
 * difference. → { shares: Map(key -> percent), left, balancer }
 */
function spread(rows, key, percent) {
  const left = Math.max(0, round2(100 - rows.reduce((sum, r) => sum + (r.payment ? r.percent : 0), 0)));
  const open = rows.filter((r) => !r.payment);
  const at = open.findIndex((r) => r.key === key);
  const shares = new Map();
  let remaining = left;
  const take = (row) => {
    const got = Math.min(row.key === key ? percent : row.percent, remaining);
    shares.set(row.key, got);
    remaining = round2(remaining - got);
  };
  let balancer = null;
  if (at >= 0 && at < open.length - 1) {
    open.slice(0, at + 1).forEach(take);
    shareEqually(open.slice(at + 1), remaining).forEach((got, k) => shares.set(k, got));
  } else {
    balancer = [...open].reverse().find((r) => r.key !== key) ?? null;
    open.filter((r) => r !== balancer).forEach(take);
    if (balancer) shares.set(balancer.key, remaining);
  }
  return { shares, left, balancer };
}

/** The plan with one stage set to `percent` and the stages still to be raised shared out as `spread` says, so it stays at 100%. */
export function rebalance(plan, rows, key, percent) {
  const { shares } = spread(rows, key, percent);
  return plan.map((m) => (m.key === key && !shares.has(key) ? { ...m, percent } : shares.has(m.key) ? { ...m, percent: shares.get(m.key) } : m));
}

/** The next invoice number of a job: INV-<job>-<n>, skipping any number the job's invoices already carry. */
export const invoiceNumberFor = (job, payments) => {
  const used = new Set(payments.map((p) => String(p.invoiceNumber || "").toLowerCase()));
  let n = payments.length + 1;
  while (used.has(`inv-${job.number}-${n}`.toLowerCase())) n += 1;
  return `INV-${job.number}-${n}`;
};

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

// ---- Checks ------------------------------------------------------------------------------------------
// The same rules the server applies, so a mistake is shown beside the box before anything is sent. Each
// returns the words to show, or "" when it is fine. The server still has the last word.

export const MAX_STAGES = 12;

const realDay = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/** An email address, or several split by commas or semicolons. */
export function emailProblem(value) {
  const list = String(value ?? "")
    .split(/[;,]/)
    .map((a) => a.trim())
    .filter(Boolean);
  if (!list.length) return "Enter the customer's email address.";
  const bad = list.find((a) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a));
  return bad ? `"${bad}" is not an email address.` : "";
}

/** A due date: a real day, not before today (unless it is the one the invoice already has) and not years away. */
export function dueDateProblem(value, current = "") {
  if (!value) return "Choose the date the invoice is due.";
  if (!realDay(value)) return "Choose a real date.";
  if (value === current) return "";
  const today = dateFromToday(0);
  if (value < today) return "The due date cannot be before today.";
  if (daysBetween(today, value) > 365) return "That is more than a year away. Check the year.";
  return "";
}

/** The customer's name on the accept form. */
export function nameProblem(name) {
  const text = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Enter your name to accept the invoice.";
  if (text.length < 2 || !/\p{L}/u.test(text)) return "Enter your full name.";
  return "";
}

/** A stage's name: given, and not another stage's. */
export function stageNameProblem(label, plan, key) {
  const text = String(label ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Give the stage a name.";
  if (plan.some((m) => m.key !== key && String(m.label).trim().toLowerCase() === text.toLowerCase())) return `Another stage is already called "${text}".`;
  return "";
}

/**
 * The receipt fields: { amount?, paidAt?, file? }. `maxAmount` is what is still owing; the date cannot be ahead
 * of today. The file only counts when `fileRequired`.
 */
export function receiptProblems({ amount, paidAt, file }, { maxAmount = null, fileRequired = false } = {}) {
  const problems = {};
  const n = Number(amount);
  if (amount === "" || amount == null) problems.amount = "Enter the amount paid.";
  else if (!(n >= 0.01)) problems.amount = "The amount must be more than $0.";
  else if (maxAmount !== null && n > maxAmount + 0.005) problems.amount = `Only ${money(maxAmount)} is owing on this invoice.`;
  if (!paidAt) problems.paidAt = "Enter the date paid.";
  else if (!realDay(paidAt)) problems.paidAt = "Enter a real date.";
  else if (paidAt > dateFromToday(0)) problems.paidAt = "The date paid cannot be in the future.";
  if (fileRequired && !file) problems.file = "Attach your payment receipt.";
  return problems;
}

/**
 * Why a share typed on a stage not yet raised cannot be kept, or "". Mirrors the server: between 0 and 100; a
 * stage cannot take more than is left once what is invoiced and the stages before it are taken off; and a last
 * stage still to raise has to take whatever is left. Later stages may end up at 0% (100% billed first).
 */
export function shareProblem(rows, key, typed) {
  if (typed === "" || typed == null || !Number.isFinite(Number(typed))) return "Enter a share between 0% and 100%.";
  const percent = round2(typed);
  if (percent < 0 || percent > 100) return "A share is between 0% and 100%.";
  const { shares, left } = spread(rows, key, percent);
  const kept = shares.get(key) ?? percent;
  const label = rows.find((r) => r.key === key)?.label ?? "this stage";
  if (Math.abs(kept - percent) > 0.005) return `Only ${kept}% is left to invoice for ${label}. Lower another stage's share first.`;
  const open = rows.filter((r) => !r.payment);
  if (open.length === 1 && open[0].key === key && left > 0 && Math.abs(percent - left) > 0.02) return `The last stage has to take what is left: ${left}%.`;
  return "";
}
