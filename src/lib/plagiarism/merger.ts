import { PDFDocument } from 'pdf-lib';

/**
 * Merge Turnitin-style Report PDF and the Highlighted PDF into a single Combined PDF
 */
export async function generateCombinedPdf(
  reportPdfBytes: ArrayBuffer | Uint8Array,
  highlightedPdfBytes: ArrayBuffer | Uint8Array
): Promise<Uint8Array> {
  const mergedPdf = await PDFDocument.create();

  // Load report and highlighted PDFs
  const reportDoc = await PDFDocument.load(reportPdfBytes);
  const highlightedDoc = await PDFDocument.load(highlightedPdfBytes);

  // Copy all pages from Report first
  const reportPages = await mergedPdf.copyPages(
    reportDoc,
    reportDoc.getPageIndices()
  );
  for (const page of reportPages) {
    mergedPdf.addPage(page);
  }

  // Copy all pages from Highlighted document second
  const highlightedPages = await mergedPdf.copyPages(
    highlightedDoc,
    highlightedDoc.getPageIndices()
  );
  for (const page of highlightedPages) {
    mergedPdf.addPage(page);
  }

  return await mergedPdf.save();
}
