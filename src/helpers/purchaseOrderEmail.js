// The email to a supplier for a purchase order: who it goes to, the subject
// and a plain-text body with everything on the order - who is ordering, where
// it is delivered, every item (no prices) - and the link where the supplier
// accepts or rejects it. The same mail-app and Gmail hand-off as a proposal
// (helpers/proposals.js); the PDF is downloaded alongside for the sender to
// attach, as a mail link cannot carry a file.

import { COMPANY } from "@/constants/proposalTerms";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { gmailComposeUrl, mailtoUrl } from "@/helpers/proposals";

const num = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

/** Where the supplier opens and answers the order: the public page, from the order's short link token. */
export const purchaseOrderLink = (token) => `${window.location.origin}/purchase-order/${encodeURIComponent(token)}`;

const deliveryLines = (po) => {
  const to = po.deliverTo;
  if (to?.kind === "site") return [`Site ${to.job.number}`, to.address].filter(Boolean);
  if (to?.kind === "warehouse") return [to.warehouse.name, to.warehouse.address || COMPANY.address].filter(Boolean);
  return [COMPANY.address];
};

/** sender: the signed-in user - { name, email?, phone? } - named as the contact. link: purchaseOrderLink(po.linkToken). */
export function purchaseOrderEmail({ po, link, sender, reminder = false }) {
  const lines = po.lines ?? [];
  const extras = po.extras ?? [];
  const row = (name, l, i) => `${i + 1}. ${name} - ${num(l.quantity)}${l.unit ? ` ${l.unit}` : ""}`;
  const items = [
    ...lines.map((l, i) => row(`${l.label || l.name}${l.sku ? ` (${l.sku})` : ""}`, l, i)),
    ...extras.map((x, i) => row(x.description, x, lines.length + i)),
  ];
  const contact = [sender?.name, sender?.email, sender?.phone].filter(Boolean);

  const body = [
    `Hi ${po.supplier?.name || "there"},`,
    "",
    reminder ? `A quick reminder about our purchase order ${po.number}, sent on ${formatDate(po.sentAt || po.createdAt)}. We have not had your answer yet.` : `Please find attached our purchase order ${po.number}.`,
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

  const email = { to: po.supplier?.email || "", subject: `${reminder ? "Reminder: purchase order" : "Purchase order"} ${po.number} from ${COMPANY.name}`, body };
  return { ...email, mailUrl: mailtoUrl(email), gmailUrl: gmailComposeUrl(email) };
}
