// A tax invoice as a PDF: who it is from and to, what is being charged (the
// stage, then any variations), the GST inside the total, and how to pay.
// jsPDF is imported when a PDF is asked for, so it stays out of the page's chunk.
// `invoice` is what features/invoicing/invoiceData.js builds.

import { formatDate } from "@/helpers/dateTimeHelpers";
import { money } from "@/helpers/invoicing";

const INK = [26, 33, 28];
const MUTED = [100, 110, 104];
const BRAND = [31, 107, 87];

async function buildTaxInvoiceDoc(invoice) {
  const [pdfModule, tableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const jsPDF = pdfModule.jsPDF || pdfModule.default;
  const autoTable = tableModule.default || tableModule.autoTable;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const margin = 40;
  const right = width - margin;
  const { business, customer } = invoice;

  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(...BRAND).text(doc.splitTextToSize(business.name, 280), margin, 52);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  doc.text(doc.splitTextToSize([business.legalName, business.abn ? `ABN ${business.abn}` : "", business.address].filter(Boolean).join("\n"), 280), margin, 70);
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK).text("TAX INVOICE", right, 52, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
  doc.text(
    [`Invoice no. ${invoice.number}`, `Date ${formatDate(invoice.date)}`, invoice.dueAt ? `Due ${formatDate(invoice.dueAt)}` : "", `Job ${invoice.jobNumber}`].filter(Boolean),
    right,
    70,
    { align: "right" },
  );

  const y = 138;
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("BILL TO", margin, y);
  doc.setFont("helvetica", "normal").setFontSize(10.5).setTextColor(...INK);
  const billTo = doc.splitTextToSize([customer.name, customer.address, customer.email, customer.phone].filter(Boolean).join("\n"), 300);
  doc.text(billTo, margin, y + 15);

  autoTable(doc, {
    startY: y + 30 + billTo.length * 13,
    margin: { left: margin, right: margin },
    head: [["Description", "Amount (inc GST)"]],
    body: invoice.lines.map((line) => [line.description, money(line.amount)]),
    styles: { font: "helvetica", fontSize: 10, textColor: INK, cellPadding: 7 },
    headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [244, 247, 245] },
    columnStyles: { 1: { halign: "right", cellWidth: 130 } },
    didParseCell: (data) => {
      if (data.section === "head" && data.column.index === 1) data.cell.styles.halign = "right";
    },
  });

  let ty = doc.lastAutoTable.finalY + 22;
  const total = (label, value, strong = false) => {
    doc.setFont("helvetica", strong ? "bold" : "normal").setFontSize(strong ? 12 : 10).setTextColor(...(strong ? INK : MUTED));
    doc.text(label, right - 130, ty, { align: "right" });
    doc.text(value, right - 7, ty, { align: "right" });
    ty += strong ? 20 : 15;
  };
  if (invoice.gstAmount > 0) {
    total("Excluding GST", money(invoice.amountInc - invoice.gstAmount));
    total(`GST ${invoice.gstRatePct}%`, money(invoice.gstAmount));
  }
  total("Invoice total", money(invoice.amountInc), true);
  if (invoice.received > 0) {
    total("Received", money(invoice.received));
    total("Balance due", money(invoice.balance), true);
  }

  if (invoice.paymentDetails) {
    ty += 18;
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("HOW TO PAY", margin, ty);
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK);
    const lines = doc.splitTextToSize(`${invoice.paymentDetails}\nReference: ${invoice.number}`, width - margin * 2);
    doc.text(lines, margin, ty + 15);
  }
  return doc;
}

const fileName = (invoice) => `${String(invoice.number).replace(/[^\w.-]+/g, "-")}.pdf`;

export async function downloadTaxInvoicePdf(invoice) {
  (await buildTaxInvoiceDoc(invoice)).save(fileName(invoice));
}
