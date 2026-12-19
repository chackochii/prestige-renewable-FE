// The purchase order as a PDF for the supplier: who is ordering, who from,
// where it goes, and the list of items with quantities and costs (ex GST).
// jsPDF is imported when a PDF is asked for, so it stays out of the Inventory
// page's own chunk.

import { COMPANY } from "@/constants/proposalTerms";
import { formatDate } from "@/helpers/dateTimeHelpers";

const GST_RATE = 0.1;
const INK = [26, 33, 28];
const MUTED = [100, 110, 104];
const BRAND = [31, 107, 87];
const money = (n) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(Number(n) || 0);
const num = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

/** Builds the jsPDF document for one order (the shape Inventory's API returns). */
async function buildPurchaseOrderDoc(po) {
  const [pdfModule, tableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const jsPDF = pdfModule.jsPDF || pdfModule.default;
  const autoTable = tableModule.default || tableModule.autoTable;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Letterhead
  doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(...BRAND).text(COMPANY.wordmark, margin, 52);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  doc.text([COMPANY.legalName, `ABN ${COMPANY.abn}`, COMPANY.address], margin, 66);
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK).text("PURCHASE ORDER", width - margin, 52, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
  doc.text([`Order no. ${po.number}`, `Date ${formatDate(po.sentAt || po.createdAt)}`, po.eta ? `Required by ${formatDate(po.eta)}` : ""].filter(Boolean), width - margin, 68, { align: "right" });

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
        ? [to.warehouse.name, COMPANY.address]
        : [COMPANY.address],
    width / 2 + 10,
  );

  // Items
  const lines = po.lines ?? [];
  autoTable(doc, {
    startY: y + 70,
    margin: { left: margin, right: margin },
    head: [["#", "Item", "Code", "Qty", "Unit", "Unit cost", "Total"]],
    body: lines.map((l, i) => [i + 1, l.label || l.name, l.sku || "—", num(l.quantity), l.unit || "", money(l.unitCost), money(Number(l.quantity) * Number(l.unitCost || 0))]),
    styles: { font: "helvetica", fontSize: 9.5, textColor: INK, cellPadding: 6 },
    headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [244, 247, 245] },
    columnStyles: { 0: { cellWidth: 24 }, 3: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    didParseCell: (data) => {
      if (data.section === "head" && [3, 5, 6].includes(data.column.index)) data.cell.styles.halign = "right";
    },
  });

  // Totals (costs are ex GST)
  const subtotal = lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost || 0), 0);
  const gst = Math.round(subtotal * GST_RATE * 100) / 100;
  let ty = doc.lastAutoTable.finalY + 22;
  if (ty > doc.internal.pageSize.getHeight() - 120) {
    doc.addPage();
    ty = 60;
  }
  const right = width - margin;
  const total = (label, value, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 11.5 : 10).setTextColor(...INK);
    doc.text(label, right - 150, ty);
    doc.text(value, right, ty, { align: "right" });
    ty += bold ? 0 : 16;
  };
  total("Subtotal (ex GST)", money(subtotal));
  total("GST (10%)", money(gst));
  doc.setDrawColor(...MUTED).line(right - 160, ty - 6, right, ty - 6);
  ty += 8;
  total("Total (inc GST)", money(subtotal + gst), true);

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

export const purchaseOrderFileName = (po) => `${po.number}-${String(po.supplier?.name || "supplier").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}.pdf`;

/** A blob: URL of the order's PDF; the caller revokes it when the preview closes. */
export async function purchaseOrderPdfUrl(po) {
  return URL.createObjectURL((await buildPurchaseOrderDoc(po)).output("blob"));
}

export async function downloadPurchaseOrderPdf(po) {
  (await buildPurchaseOrderDoc(po)).save(purchaseOrderFileName(po));
}
