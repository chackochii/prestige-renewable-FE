// The order as a PDF for the supplier: who is ordering, who from, where it
// goes, and the list of items with quantities. Two documents, by its stage:
//   - a REQUEST FOR QUOTE while the supplier's prices are awaited: blank price
//     columns for them to fill in;
//   - the PURCHASE ORDER once their quote is recorded: each item at the price
//     they quoted, subtotal, GST and total. An older order never priced from a
//     quote shows no prices (our costs are not the supplier's business).
// jsPDF is imported when a PDF is asked for, so it stays out of the Inventory
// page's own chunk.

import { COMPANY } from "@/constants/proposalTerms";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { formatCurrency } from "@/utils/formatCurrency";
import { documentKind, withGst } from "@/features/purchasing/quoteMath";

const INK = [26, 33, 28];
const MUTED = [100, 110, 104];
const BRAND = [31, 107, 87];
const num = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);
const money = (n) => formatCurrency(n, { withCents: true });

/** Builds the jsPDF document for one order (the shape Inventory's API returns). */
async function buildPurchaseOrderDoc(po) {
  const [pdfModule, tableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const jsPDF = pdfModule.jsPDF || pdfModule.default;
  const autoTable = tableModule.default || tableModule.autoTable;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const margin = 40;
  const asking = documentKind(po) === "quote_request";
  const priced = !asking && Boolean(po.priced);

  // Letterhead
  doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(...BRAND).text(COMPANY.wordmark, margin, 52);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  doc.text([COMPANY.legalName, `ABN ${COMPANY.abn}`, COMPANY.address], margin, 66);
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK).text(asking ? "REQUEST FOR QUOTE" : "PURCHASE ORDER", width - margin, 52, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
  doc.text(
    (asking
      ? [`Reference ${po.number}`, `Date ${formatDate(po.quoteRequestedAt || po.createdAt)}`, po.eta ? `Needed by ${formatDate(po.eta)}` : ""]
      : [`Order no. ${po.number}`, `Date ${formatDate(po.sentAt || po.createdAt)}`, po.eta ? `Required by ${formatDate(po.eta)}` : "", priced && po.supplierQuoteRef ? `Your quote ${po.supplierQuoteRef}` : ""]
    ).filter(Boolean),
    width - margin,
    68,
    { align: "right" },
  );

  // Supplier and delivery
  let y = 118;
  const block = (title, lines, x) => {
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text(title.toUpperCase(), x, y);
    doc.setFont("helvetica", "normal").setFontSize(10.5).setTextColor(...INK).text(lines.filter(Boolean), x, y + 15);
  };
  block("Supplier", [po.supplier?.name, po.supplier?.email, po.supplier?.phone], margin);
  const to = po.deliverTo;
  block(
    "Deliver to",
    to?.kind === "site"
      ? [`Site — ${to.job.number}`, to.address]
      : to?.kind === "warehouse"
        ? [to.warehouse.name, to.warehouse.address || COMPANY.address]
        : [COMPANY.address],
    width / 2 + 10,
  );

  // Items
  const lines = po.lines ?? [];
  const extras = po.extras ?? [];
  // The price columns: blank on a request for the supplier to fill in, their prices on a priced order.
  const withPrices = asking || priced;
  const priceCells = (item) => (priced ? [money(item.unitCost), money((Number(item.quantity) || 0) * (Number(item.unitCost) || 0))] : asking ? ["", ""] : []);
  autoTable(doc, {
    startY: y + 70,
    margin: { left: margin, right: margin },
    head: [["#", "Item", "Code", "Qty", "Unit", ...(withPrices ? ["Unit price (ex GST)", "Total (ex GST)"] : [])]],
    body: [
      ...lines.map((l, i) => [i + 1, l.label || l.name, l.sku || "—", num(l.quantity), l.unit || "", ...priceCells(l)]),
      // Additional items: not stocked products, so no code or unit.
      ...extras.map((x, i) => [lines.length + i + 1, x.description, "—", num(x.quantity), "", ...priceCells(x)]),
    ],
    styles: { font: "helvetica", fontSize: 9.5, textColor: INK, cellPadding: 6, minCellHeight: asking ? 22 : 0 },
    headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [244, 247, 245] },
    columnStyles: { 0: { cellWidth: 24 }, 3: { halign: "right" }, 5: { halign: "right", cellWidth: 82 }, 6: { halign: "right", cellWidth: 82 } },
    didParseCell: (data) => {
      if (data.section === "head" && [3, 5, 6].includes(data.column.index)) data.cell.styles.halign = "right";
    },
  });

  let ty = doc.lastAutoTable.finalY + 12;
  const right = width - margin;

  if (priced) {
    // Subtotal, GST and total, under the price columns.
    const sums = withGst(po.total);
    const rows = [
      ["Subtotal (ex GST)", money(sums.subtotal)],
      ["GST", money(sums.gst)],
      ["Total (inc GST)", money(sums.total)],
    ];
    rows.forEach(([label, value], i) => {
      const last = i === rows.length - 1;
      ty += 16;
      doc.setFont("helvetica", last ? "bold" : "normal").setFontSize(last ? 11 : 10).setTextColor(...INK);
      doc.text(label, right - 110, ty, { align: "right" });
      doc.text(value, right, ty, { align: "right" });
    });
  }
  if (asking) {
    ty += 22;
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK);
    doc.text(
      doc.splitTextToSize("Please send us your quote: the unit price of each item and the total, excluding GST, plus any freight and how soon you can deliver. This is not an order - we will send a purchase order once we have your prices.", width - margin * 2),
      margin,
      ty,
    );
    ty += 20;
  }

  if (po.notes) {
    ty += 34;
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("NOTES", margin, ty);
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK).text(doc.splitTextToSize(po.notes, width - margin * 2), margin, ty + 14);
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
    doc.text(`${COMPANY.name} · ${po.number}`, margin, doc.internal.pageSize.getHeight() - 24);
    doc.text(`Page ${p} of ${pages}`, right, doc.internal.pageSize.getHeight() - 24, { align: "right" });
  }
  return doc;
}

export const purchaseOrderFileName = (po) =>
  `${po.number}${documentKind(po) === "quote_request" ? "-quote-request" : ""}-${String(po.supplier?.name || "supplier").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}.pdf`;

/** A blob: URL of the order's PDF; the caller revokes it when the preview closes. */
export async function purchaseOrderPdfUrl(po) {
  return URL.createObjectURL((await buildPurchaseOrderDoc(po)).output("blob"));
}

export async function downloadPurchaseOrderPdf(po) {
  (await buildPurchaseOrderDoc(po)).save(purchaseOrderFileName(po));
}
