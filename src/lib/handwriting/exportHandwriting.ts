import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { createPdfBlob, downloadBlob } from '@/lib/utils';
import { renderHandwrittenPage } from './pageRenderer';
import { PageLayout } from './textLayoutEngine';
import { A4_HEIGHT_PT, A4_WIDTH_PT, HandwritingSettings, PaperSettings } from './types';

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas page as PNG'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/png',
      1.0
    );
  });
}

export async function exportHandwritingToPdf(
  pages: PageLayout[],
  handwriting: HandwritingSettings,
  paper: PaperSettings,
  options?: {
    dpi?: number;
    filename?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<Uint8Array> {
  const dpi = options?.dpi ?? 210;
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Handwritten Document');
  pdfDoc.setCreator('PDF Render — Handwriting Generator');

  for (let i = 0; i < pages.length; i++) {
    options?.onProgress?.(i + 1, pages.length);
    const canvas = renderHandwrittenPage({
      page: pages[i],
      handwriting,
      paper,
      dpi,
    });
    const pngBytes = await canvasToPngBytes(canvas);
    const embeddedPng = await pdfDoc.embedPng(pngBytes);

    const pdfPage = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    pdfPage.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: A4_WIDTH_PT,
      height: A4_HEIGHT_PT,
    });

    // Yield to keep UI responsive during multi-page exports
    await new Promise((r) => setTimeout(r, 0));
  }

  const pdfBytes = await pdfDoc.save();
  if (options?.filename !== '') {
    const filename = options?.filename ?? 'handwritten-document.pdf';
    downloadBlob(createPdfBlob(pdfBytes), filename);
  }
  return pdfBytes;
}

export async function exportSinglePageAsPng(
  page: PageLayout,
  handwriting: HandwritingSettings,
  paper: PaperSettings,
  options?: {
    dpi?: number;
    filename?: string;
  }
): Promise<void> {
  const dpi = options?.dpi ?? 210;
  const canvas = renderHandwrittenPage({
    page,
    handwriting,
    paper,
    dpi,
  });
  const pngBytes = await canvasToPngBytes(canvas);
  const blob = new Blob([pngBytes as unknown as BlobPart], { type: 'image/png' });
  const filename = options?.filename ?? `handwritten-page-${page.pageIndex + 1}.png`;
  downloadBlob(blob, filename);
}

export async function exportAllPagesAsPngZip(
  pages: PageLayout[],
  handwriting: HandwritingSettings,
  paper: PaperSettings,
  options?: {
    dpi?: number;
    filename?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<void> {
  const dpi = options?.dpi ?? 200;
  const zip = new JSZip();

  for (let i = 0; i < pages.length; i++) {
    options?.onProgress?.(i + 1, pages.length);
    const canvas = renderHandwrittenPage({
      page: pages[i],
      handwriting,
      paper,
      dpi,
    });
    const pngBytes = await canvasToPngBytes(canvas);
    const pageNum = String(i + 1).padStart(2, '0');
    zip.file(`handwritten-page-${pageNum}.png`, pngBytes);
    await new Promise((r) => setTimeout(r, 0));
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipBlob, options?.filename ?? 'handwritten-pages.zip');
}
