import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import { pdfjsLib } from '@/lib/pdfWorker';
import { readFileAsArrayBuffer } from '@/lib/utils';

export interface DocumentImportResult {
  text: string;
  sourceLabel: string;
  pageCount?: number;
}

export type ImportProgressCallback = (status: string, percent?: number) => void;

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'];

function isImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return file.type.startsWith('image/') || IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export async function extractTextFromUploadedFile(
  file: File,
  onProgress?: ImportProgressCallback
): Promise<DocumentImportResult> {
  const lower = file.name.toLowerCase();

  // 1. Plain text / Markdown
  if (
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    file.type === 'text/plain' ||
    file.type === 'text/markdown'
  ) {
    onProgress?.('Reading text file...', 40);
    const text = await file.text();
    onProgress?.('Done', 100);
    return { text: text.trim(), sourceLabel: 'TXT/MD' };
  }

  // 2. Word DOCX (via existing mammoth dependency)
  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    onProgress?.('Extracting text from Word document...', 35);
    const buffer = await readFileAsArrayBuffer(file);
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    onProgress?.('Done', 100);
    return {
      text: result.value.trim(),
      sourceLabel: 'DOCX',
    };
  }

  // 3. PDF (via existing pdfjsLib worker)
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    onProgress?.('Reading PDF document...', 10);
    const buffer = await readFileAsArrayBuffer(file);
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const pageTexts: string[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(`Extracting PDF page ${i} of ${pdf.numPages}...`, Math.round((i / pdf.numPages) * 85));
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();

      let lastY: number | null = null;
      let lineStrings: string[] = [];
      const lines: string[] = [];

      for (const item of content.items as any[]) {
        if (!('str' in item)) continue;
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 5) {
          lines.push(lineStrings.join(' '));
          lineStrings = [];
        }
        if (item.str.trim()) {
          lineStrings.push(item.str);
        }
        lastY = y;
      }
      if (lineStrings.length > 0) {
        lines.push(lineStrings.join(' '));
      }

      const pageStr = lines.join('\n').trim();
      if (pageStr) {
        pageTexts.push(pageStr);
      }
    }

    const totalPages = pdf.numPages;
    await pdf.destroy();
    onProgress?.('Done', 100);

    return {
      text: pageTexts.join('\n\n'),
      sourceLabel: 'PDF',
      pageCount: totalPages,
    };
  }

  // 4. Image OCR (via existing tesseract.js dependency)
  if (isImageFile(file)) {
    onProgress?.('Initializing OCR engine...', 10);
    const worker = await createWorker('eng', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress?.('Recognizing text from image...', Math.round(20 + m.progress * 75));
        }
      },
    });
    try {
      const {
        data: { text },
      } = await worker.recognize(file);
      onProgress?.('Done', 100);
      return {
        text: text.trim(),
        sourceLabel: 'Image OCR',
      };
    } finally {
      await worker.terminate();
    }
  }

  throw new Error(
    `Unsupported file format "${file.name}". Please upload TXT, MD, PDF, DOCX, or an image (PNG/JPG/WEBP).`
  );
}
