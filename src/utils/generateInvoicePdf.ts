import { jsPDF } from 'jspdf';
import { formatTzs } from '../i18n/translations';

export interface WhiteLabelInvoiceData {
  invoiceNumber: string;
  orderNumber: string;
  issueDate: string;
  status: 'paid' | 'unpaid' | 'void';
  brandName: string;
  brandEmail: string;
  brandPhone: string;
  primaryHex?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  itemSummary: string;
  amountTzs: number;
  transactionRef?: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [30, 181, 58]; // #1EB53A
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

export function generateWhiteLabelInvoicePdf(data: WhiteLabelInvoiceData): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const [pr, pg, pb] = hexToRgb(data.primaryHex || '#1EB53A');

  // Header
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 114, 'F');

  // Tanzanian-inspired accent bar
  doc.setFillColor(pr, pg, pb);
  doc.rect(0, 114, pageWidth * 0.42, 5, 'F');
  doc.setFillColor(252, 209, 22); // #FCD116
  doc.rect(pageWidth * 0.42, 114, pageWidth * 0.16, 5, 'F');
  doc.setFillColor(0, 163, 221); // #00A3DD
  doc.rect(pageWidth * 0.58, 114, pageWidth * 0.42, 5, 'F');

  // Vector Isometric Cube Logo Mark (matches ResellertzLogo)
  // Top face (#1EB53A)
  doc.setFillColor(pr, pg, pb);
  doc.triangle(margin + 17, 31, margin + 32, 39.5, margin + 17, 48, 'F');
  doc.triangle(margin + 17, 31, margin + 2, 39.5, margin + 17, 48, 'F');

  // Left face (Dark Slate + Gold stripe)
  doc.setFillColor(30, 41, 59);
  doc.triangle(margin + 2, 39.5, margin + 17, 48, margin + 17, 65, 'F');
  doc.triangle(margin + 2, 39.5, margin + 2, 56.5, margin + 17, 65, 'F');
  doc.setFillColor(252, 209, 22);
  doc.triangle(margin + 2, 47.5, margin + 17, 56, margin + 17, 59, 'F');
  doc.triangle(margin + 2, 47.5, margin + 2, 50.5, margin + 17, 59, 'F');

  // Right face (Tanzanian Blue #00A3DD)
  doc.setFillColor(0, 163, 221);
  doc.triangle(margin + 32, 39.5, margin + 17, 48, margin + 17, 65, 'F');
  doc.triangle(margin + 32, 39.5, margin + 32, 56.5, margin + 17, 65, 'F');

  // Center node
  doc.setFillColor(255, 255, 255);
  doc.circle(margin + 17, 48, 2.8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(data.brandName, margin + 44, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const contactLine = data.brandPhone ? `${data.brandEmail}  •  ${data.brandPhone}` : data.brandEmail;
  doc.text(contactLine, margin + 44, 66);

  // Invoice Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('INVOICE', pageWidth - margin, 48, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Invoice #: ${data.invoiceNumber}`, pageWidth - margin, 68, { align: 'right' });
  doc.text(`Order #: ${data.orderNumber}`, pageWidth - margin, 83, { align: 'right' });
  doc.text(`Date: ${data.issueDate}`, pageWidth - margin, 98, { align: 'right' });

  // Status Pill
  const isPaid = data.status === 'paid';
  doc.setFillColor(isPaid ? 30 : 217, isPaid ? 181 : 119, isPaid ? 58 : 6);
  doc.roundedRect(pageWidth - margin - 68, 134, 68, 22, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(data.status.toUpperCase(), pageWidth - margin - 34, 148, { align: 'center' });

  // Customer Details
  let y = 148;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('BILLED TO', margin, y);

  y += 16;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(data.customerName, margin, y);

  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(data.customerEmail, margin, y);

  y += 14;
  doc.text(data.customerPhone, margin, y);

  if (data.transactionRef) {
    y += 16;
    doc.text(`Payment Ref: ${data.transactionRef}`, margin, y);
  }

  // Table
  y += 32;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 13, contentWidth, 26, 'F');
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SERVICE DESCRIPTION', margin + 10, y + 3);
  doc.text('CURRENCY', margin + contentWidth * 0.65, y + 3, { align: 'right' });
  doc.text('AMOUNT', pageWidth - margin - 10, y + 3, { align: 'right' });

  y += 32;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(data.itemSummary, margin + 10, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('TZS', margin + contentWidth * 0.65, y, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatTzs(data.amountTzs), pageWidth - margin - 10, y, { align: 'right' });

  y += 24;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);

  // Total Box
  y += 22;
  const boxW = 220;
  const boxX = pageWidth - margin - boxW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(boxX, y, boxW, 52, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Total (TZS)', boxX + 14, y + 30);
  doc.text(formatTzs(data.amountTzs), pageWidth - margin - 14, y + 30, { align: 'right' });

  // Footer
  const footerY = pageHeight - 44;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerY - 16, pageWidth - margin, footerY - 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Issued by ${data.brandName} • ${data.brandEmail}`,
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );

  doc.save(`${data.invoiceNumber}.pdf`);
}
