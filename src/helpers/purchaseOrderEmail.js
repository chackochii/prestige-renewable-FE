// The emails to a supplier about an order, in two steps:
//   quoteRequestEmail - the products and quantities, asking for their unit
//                       prices and total (no link; they reply with their quote)
//   purchaseOrderEmail - the order itself: every item at the price they quoted,
//                        subtotal, GST and total, and the link where they accept
//                        or reject it. An order never priced from a quote (an
//                        older one) lists the items without prices.
// Who it goes to, the subject and a plain-text body. The same mail-app and
// Gmail hand-off as a proposal (helpers/proposals.js); the PDF is downloaded
// alongside for the sender to attach, as a mail link cannot carry a file.

import { COMPANY } from "@/constants/proposalTerms";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { gmailComposeUrl, mailtoUrl } from "@/helpers/proposals";
import { formatCurrency } from "@/utils/formatCurrency";
import { withGst } from "@/features/purchasing/quoteMath";

const num = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

/** Where the supplier opens and answers the order: the public page, from the order's short link token. */
export const purchaseOrderLink = (token) => `${window.location.origin}/purchase-order/${encodeURIComponent(token)}`;

const deliveryLines = (po) => {
  const to = po.deliverTo;
  if (to?.kind === "site") return [`Site ${to.job.number}`, to.address].filter(Boolean);
  if (to?.kind === "warehouse") return [to.warehouse.name, to.warehouse.address || COMPANY.address].filter(Boolean);
  return [COMPANY.address];
};

const money = (n) => formatCurrency(n, { withCents: true });

/** Every item as a numbered line: quantity, and with `priced` the unit price and line total. */
const itemLines = (po, priced) => {
  const lines = po.lines ?? [];
  const extras = po.extras ?? [];
  const row = (name, l, i) => {
    const qty = `${num(l.quantity)}${l.unit ? ` ${l.unit}` : ""}`;
    return `${i + 1}. ${name} - ${qty}${priced ? ` x ${money(l.unitCost)} = ${money((Number(l.quantity) || 0) * (Number(l.unitCost) || 0))}` : ""}`;
  };
  return [...lines.map((l, i) => row(`${l.label || l.name}${l.sku ? ` (${l.sku})` : ""}`, l, i)), ...extras.map((x, i) => row(x.description, x, lines.length + i))];
};
const contactOf = (sender) => [sender?.name, sender?.email, sender?.phone].filter(Boolean);
const finish = (email) => ({ ...email, mailUrl: mailtoUrl(email), gmailUrl: gmailComposeUrl(email) });

/** The request for a quote: the products and quantities, asking for each unit price and the total. sender as below. */
export function quoteRequestEmail({ po, sender, reminder = false }) {
  const body = [
    `Hi ${po.supplier?.name || "there"},`,
    "",
    reminder
      ? `A quick reminder about our request for a quote (${po.number}), sent on ${formatDate(po.quoteRequestedAt || po.createdAt)}. We have not had your quote yet.`
      : `Could you please send us a quote for the items below (our reference ${po.number})? The list is also attached.`,
    "",
    "Please give us:",
    "- the unit price of each item, excluding GST",
    "- the total for the order, excluding GST",
    "- any freight or delivery charge",
    "- how soon you can deliver",
    "",
    "REQUEST FOR QUOTE",
    `Reference: ${po.number}`,
    `Date: ${formatDate(po.quoteRequestedAt || po.createdAt)}`,
    po.eta ? `Needed by: ${formatDate(po.eta)}` : null,
    "",
    "FROM",
    COMPANY.legalName,
    `Trading as ${COMPANY.name}`,
    `ABN ${COMPANY.abn}`,
    COMPANY.address,
    "",
    "DELIVER TO",
    ...deliveryLines(po),
    "",
    "ITEMS",
    ...itemLines(po, false),
    po.notes ? "" : null,
    po.notes ? "NOTES" : null,
    po.notes || null,
    "",
    "Please reply to this email with your quote. This is not an order yet - we will send a purchase order once we have your prices.",
    "",
    "Best Regards,",
    ...contactOf(sender),
    COMPANY.name,
  ]
    .filter((line) => line !== null)
    .join("\n");
  return finish({ to: po.supplier?.email || "", subject: `${reminder ? "Reminder: request for quote" : "Request for quote"} ${po.number} from ${COMPANY.name}`, body });
}

/** sender: the signed-in user - { name, email?, phone? } - named as the contact. link: purchaseOrderLink(po.linkToken). */
export function purchaseOrderEmail({ po, link, sender, reminder = false }) {
  const priced = Boolean(po.priced);
  const items = itemLines(po, priced);
  const contact = contactOf(sender);
  const sums = priced ? withGst(po.total) : null;
  const intro = reminder
    ? `A quick reminder about our purchase order ${po.number}, sent on ${formatDate(po.sentAt || po.createdAt)}. We have not had your answer yet.`
    : priced
      ? `Thank you for your quote${po.supplierQuoteRef ? ` ${po.supplierQuoteRef}` : ""}. Please find attached our purchase order ${po.number} for the items below, at the prices you quoted.`
      : `Please find attached our purchase order ${po.number}.`;

  const body = [
    `Hi ${po.supplier?.name || "there"},`,
    "",
    intro,
    "",
    "ORDER",
    `Order no: ${po.number}`,
    `Date: ${formatDate(po.sentAt || po.createdAt)}`,
    po.eta ? `Required by: ${formatDate(po.eta)}` : null,
    "",
    "ORDERED BY",
    COMPANY.legalName,
    `Trading as ${COMPANY.name}`,
    `ABN ${COMPANY.abn}`,
    COMPANY.address,
    "",
    "DELIVER TO",
    ...deliveryLines(po),
    "",
    "ITEMS",
    ...items,
    ...(sums ? ["", `Subtotal (ex GST): ${money(sums.subtotal)}`, `GST: ${money(sums.gst)}`, `Total (inc GST): ${money(sums.total)}`] : []),
    po.notes ? "" : null,
    po.notes ? "NOTES" : null,
    po.notes || null,
    "",
    "Please accept or reject this order here (you can add your delivery date):",
    link,
    "",
    "Best Regards,",
    ...contact,
    COMPANY.name,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return finish({ to: po.supplier?.email || "", subject: `${reminder ? "Reminder: purchase order" : "Purchase order"} ${po.number} from ${COMPANY.name}`, body });
}
