import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { PassageMatch, VerifiedSource } from './types';

/**
 * Highlights matched plagiarism passages on the original PDF pages with translucent color overlays
 * and Turnitin-style numbered margin badges [1], [2], etc.
 */
export async function generateHighlightedPdf(
  originalPdfBytes: ArrayBuffer | Uint8Array,
  matches: PassageMatch[],
  sources: VerifiedSource[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalPdfBytes);
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const totalPages = pdfDoc.getPageCount();

  // Create lookup for source color
  const sourceColorMap = new Map<number, [number, number, number]>();
  for (const src of sources) {
    sourceColorMap.set(src.sourceIndex, src.colorRgb);
  }

  // Group active matches by page number
  const pageMatchesMap = new Map<number, PassageMatch[]>();
  for (const m of matches) {
    if (m.isExcluded) continue;
    if (!pageMatchesMap.has(m.pageNumber)) {
      pageMatchesMap.set(m.pageNumber, []);
    }
    pageMatchesMap.get(m.pageNumber)!.push(m);
  }

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const pageMatches = pageMatchesMap.get(pageNum);
    if (!pageMatches || pageMatches.length === 0) continue;

    const page = pdfDoc.getPage(pageNum - 1);
    const { width: pageWidth, height: pageHeight } = page.getSize();

    for (const match of pageMatches) {
      const colorRgb = sourceColorMap.get(match.sourceIndex) || [0.9, 0.2, 0.2];
      const [r, g, b] = colorRgb;

      // Draw translucent highlight boxes on each word/line bound
      for (const box of match.bounds) {
        // Guard against inverted or out-of-bound coords
        const clampedX = Math.max(0, Math.min(box.x, pageWidth - 10));
        const clampedY = Math.max(0, Math.min(box.y, pageHeight - 10));
        const clampedW = Math.min(box.width, pageWidth - clampedX);
        const clampedH = Math.max(box.height, 10);

        // Highlight rectangle
        page.drawRectangle({
          x: clampedX,
          y: clampedY - 1,
          width: clampedW,
          height: clampedH + 2,
          color: rgb(r, g, b),
          opacity: 0.28,
        });
      }

      // Draw numbered source badge [1] at start of passage
      if (match.bounds.length > 0) {
        const firstBox = match.bounds[0];
        const badgeText = `${match.sourceIndex}`;
        const textWidth = helveticaFont.widthOfTextAtSize(badgeText, 7);
        const badgeW = Math.max(14, textWidth + 6);
        const badgeH = 11;

        let badgeX = firstBox.x - badgeW - 3;
        if (badgeX < 12) {
          badgeX = Math.min(pageWidth - badgeW - 12, firstBox.x);
        }
        const badgeY = Math.min(pageHeight - badgeH - 5, firstBox.y + firstBox.height - 2);

        // Badge background
        page.drawRectangle({
          x: badgeX,
          y: badgeY,
          width: badgeW,
          height: badgeH,
          color: rgb(r, g, b),
          opacity: 0.95,
        });

        // Badge number text
        page.drawText(badgeText, {
          x: badgeX + (badgeW - textWidth) / 2,
          y: badgeY + 2.5,
          size: 7,
          font: helveticaFont,
          color: rgb(1, 1, 1),
        });
      }
    }
  }

  return await pdfDoc.save();
}
