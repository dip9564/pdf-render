import * as pdfjsLib from 'pdfjs-dist';

if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
}
import {
  detectAndClassifySections,
  RawPageBlock,
} from './sectionDetector';
import {
  BoundingBox,
  DetectedSection,
  DocumentIntegrityFlags,
  ExtractedSentence,
} from './types';

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PAGE_COUNT = 200;

const SUPPORTING_HEADING_COMPACT_REGEX =
  /^(?:\d+[\.\s]*)?(?:acknowledgements?|acknowledgments?|certificate|bonafidecertificate|certificateofapproval|declaration|candidates?declaration|tableofcontents|contents|listoffigures|listoftables|listofabbreviations|listofsymbols|nomenclature|dedication|preface)(?:\s*[:\.]|$)/i;

const PAGE_NUMBER_LINE_REGEX =
  /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d{1,4}|[ivxlcdm]{1,6})$/i;

export interface ExtractedDocument {
  filename: string;
  fileSizeBytes: number;
  totalPages: number;
  analyzedPages: number;
  referencesStrippedFromPage: number | null;
  sections: DetectedSection[];
  sentences: ExtractedSentence[];
  totalWords: number; // Main-content words (included sections)
  fullDocumentTotalWords: number;
  noiseFilteredCount: number;
  integrityFlags: DocumentIntegrityFlags;
  pageTexts: { pageNumber: number; text: string; wordCount: number }[];
}

/**
 * Validate PDF bytes (size <= 25 MB and %PDF- magic bytes)
 */
export function validateUploadedPdfBytes(uint8Data: Uint8Array): void {
  if (uint8Data.byteLength > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File size exceeds 25 MB limit (${(uint8Data.byteLength / (1024 * 1024)).toFixed(1)} MB).`
    );
  }
  if (uint8Data.byteLength < 5) {
    throw new Error('Invalid or empty PDF file.');
  }
  const header = String.fromCharCode(
    uint8Data[0],
    uint8Data[1],
    uint8Data[2],
    uint8Data[3],
    uint8Data[4]
  );
  if (header !== '%PDF-') {
    throw new Error('Invalid PDF file: missing %PDF- magic header.');
  }
}

/**
 * Normalize Unicode NFC, de-hyphenate line-wrapped words, and collapse whitespace
 */
export function cleanAndNormalizeText(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .normalize('NFC')
    .replace(/([A-Za-z])-\s*\r?\n\s*([A-Za-z])/g, '$1$2')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Check if a word mixes Latin and Cyrillic/Greek characters
 */
export function isMixedScriptWord(word: string): boolean {
  const hasLatin = /[A-Za-z]/.test(word);
  const hasCyrillicOrGreek = /[\u0400-\u04FF\u0370-\u03FF]/.test(word);
  return hasLatin && hasCyrillicOrGreek;
}

/**
 * Detect whether a page is front-matter / supporting boilerplate
 */
export function isSupportingFrontMatterPage(pageText: string, pageNum: number): boolean {
  const lines = pageText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;

  for (let i = 0; i < Math.min(6, lines.length); i++) {
    const compact = lines[i].replace(/[^a-zA-Z0-9:.]/g, '').toLowerCase();
    if (SUPPORTING_HEADING_COMPACT_REGEX.test(compact)) {
      return true;
    }
  }

  if (pageNum <= 3) {
    const lower = pageText.toLowerCase();
    const coverSignals = [
      'submitted in partial fulfillment',
      'partial fulfillment of the requirements',
      'submitted by',
      'academic year',
      'roll no',
      'registration no',
      'affiliated to',
      'a mini project report',
      'a project report submitted',
      'under the guidance of',
      'certificate of approval',
      'hereby declare that',
    ];
    let hitCount = 0;
    for (const sig of coverSignals) {
      if (lower.includes(sig)) hitCount++;
    }
    if (hitCount >= 2) return true;
  }

  return false;
}

/**
 * Legacy single-page sentence extractor helper (preserved for unit tests)
 */
export function extractSentencesFromPageText(
  pageText: string,
  pageNumber: number,
  pageItems: { str: string; x: number; y: number; width: number; height: number; fontSize: number }[]
): ExtractedSentence[] {
  const cleanedText = cleanAndNormalizeText(pageText);
  if (!cleanedText) return [];
  const { sentences } = detectAndClassifySections([
    { pageNumber, text: cleanedText, items: pageItems },
  ]);
  return sentences;
}

/**
 * Filter repeated headers/footers (>= 3 pages and >= 50% of pages) and standalone page numbers
 */
function stripDocumentNoise(pages: RawPageBlock[]): {
  cleanPages: RawPageBlock[];
  noiseFilteredCount: number;
} {
  const totalPages = pages.length;
  let noiseFilteredCount = 0;

  // Count edge-line frequencies (top 3 and bottom 3 non-empty lines per page)
  const edgeLinePageCounts = new Map<string, Set<number>>();

  for (const p of pages) {
    const lines = p.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const edgeLines = [...lines.slice(0, 3), ...lines.slice(-3)];
    for (const el of edgeLines) {
      if (el.length <= 90) {
        const key = el.toLowerCase();
        if (!edgeLinePageCounts.has(key)) {
          edgeLinePageCounts.set(key, new Set());
        }
        edgeLinePageCounts.get(key)!.add(p.pageNumber);
      }
    }
  }

  const repeatedNoiseSet = new Set<string>();
  for (const [key, pageSet] of edgeLinePageCounts.entries()) {
    if (pageSet.size >= 3 && pageSet.size / Math.max(1, totalPages) >= 0.5) {
      repeatedNoiseSet.add(key);
    }
  }

  const cleanPages: RawPageBlock[] = [];

  for (const p of pages) {
    const lines = p.text.split(/\r?\n/).map((l) => l.trim());
    const nonEmptyCount = lines.filter(Boolean).length;
    if (nonEmptyCount === 0) {
      noiseFilteredCount++;
      continue;
    }

    const keptLines: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;

      const isEdge = i < 3 || i >= lines.length - 3;
      const lower = line.toLowerCase();

      if (isEdge && repeatedNoiseSet.has(lower)) {
        noiseFilteredCount++;
        continue;
      }
      if (isEdge && PAGE_NUMBER_LINE_REGEX.test(line)) {
        noiseFilteredCount++;
        continue;
      }

      keptLines.push(line);
    }

    const joined = keptLines.join('\n').trim();
    if (joined.length === 0) {
      noiseFilteredCount++;
      continue;
    }

    cleanPages.push({
      pageNumber: p.pageNumber,
      text: joined,
      items: p.items,
    });
  }

  return { cleanPages, noiseFilteredCount };
}

/**
 * Render PDF page to canvas and run Tesseract OCR for scanned pages
 */
async function runOcrFallbackOnPage(
  pdfDoc: any,
  pageNum: number
): Promise<string> {
  try {
    const { createWorker } = await import('tesseract.js');
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.0 });

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d')!;
      await page.render({ canvasContext: ctx, viewport }).promise;

      const worker = await createWorker('eng');
      const ret = await worker.recognize(canvas);
      await worker.terminate();
      return ret.data.text || '';
    }
    return '';
  } catch (err) {
    console.warn(`OCR fallback failed on page ${pageNum}:`, err);
    return '';
  }
}

/**
 * Step 1 + Step 2: PDF Extraction, Noise Filtering, Integrity Checks & Section Detection
 */
export async function extractDocumentContent(
  pdfBytes: ArrayBuffer | Uint8Array,
  filename: string,
  options: {
    enableOcr?: boolean;
    sectionOverrides?: Record<string, boolean>;
    onProgress?: (percent: number, message: string) => void;
  } = {}
): Promise<ExtractedDocument> {
  const uint8Data = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  validateUploadedPdfBytes(uint8Data);

  // Pass a copy (.slice()) so pdfjs-dist worker transfer does not detach caller's ArrayBuffer
  const pdfDoc = await pdfjsLib.getDocument({ data: uint8Data.slice() }).promise;
  const totalPages = pdfDoc.numPages;

  if (totalPages > MAX_PAGE_COUNT) {
    throw new Error(`PDF contains ${totalPages} pages, exceeding the 200 pages maximum limit.`);
  }

  let cyrillicCount = 0;
  let greekCount = 0;
  let zeroWidthCount = 0;
  const mixedScriptWordsSet = new Set<string>();
  let hiddenTextCount = 0;
  let tinyTextCount = 0;

  const rawPages: RawPageBlock[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    options.onProgress?.(
      Math.round((pageNum / totalPages) * 30),
      `Extracting text & integrity signals from page ${pageNum} of ${totalPages}...`
    );

    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageItems: RawPageBlock['items'] = [];

    let rawPageText = '';
    let prevX = 0;
    let prevY = 0;
    let prevWidth = 0;
    let hasPrev = false;

    for (const item of textContent.items as any[]) {
      if (!('str' in item)) continue;
      const str = item.str || '';

      const transform = item.transform || [1, 0, 0, 1, 0, 0];
      const fontSize = Math.abs(transform[0]) || Math.abs(transform[3]) || item.height || 10;
      const x = transform[4] || 0;
      const y = transform[5] || 0;
      const width = item.width || 0;
      const height = item.height || fontSize;

      if (hasPrev && str.length > 0) {
        const yDiff = Math.abs(y - prevY);
        if (yDiff > fontSize * 0.45) {
          if (!rawPageText.endsWith('\n')) rawPageText += '\n';
        } else {
          const xGap = x - (prevX + prevWidth);
          if (
            xGap > fontSize * 0.18 &&
            !rawPageText.endsWith(' ') &&
            !rawPageText.endsWith('\n') &&
            !str.startsWith(' ')
          ) {
            rawPageText += ' ';
          }
        }
      }

      rawPageText += str;
      if (item.hasEOL && !rawPageText.endsWith('\n')) {
        rawPageText += '\n';
      }

      if (str.length > 0) {
        prevX = x;
        prevY = y;
        prevWidth = width;
        hasPrev = true;
      }

      pageItems.push({ str, x, y, width, height, fontSize });

      // Integrity: Tiny font (< 2.5pt)
      if (fontSize < 2.5 && str.trim().length > 0) {
        tinyTextCount++;
      }

      // Integrity: Near-white hidden text (ignore page 1 cover dark-background white text)
      if (pageNum > 1 && item.color) {
        const c = item.color;
        if (Array.isArray(c) && c.length >= 3) {
          if (c[0] >= 248 && c[1] >= 248 && c[2] >= 248) {
            hiddenTextCount++;
          }
        }
      }

      // Integrity: Cyrillic, Greek, and Zero-Width characters
      for (const char of str) {
        const code = char.charCodeAt(0);
        if (code >= 0x0400 && code <= 0x04ff) cyrillicCount++;
        else if (code >= 0x0370 && code <= 0x03ff) greekCount++;
        else if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff) {
          zeroWidthCount++;
        }
      }

      // Integrity: Mixed-script homoglyph words
      const wordsInItem = str.split(/\s+/).filter(Boolean);
      for (const w of wordsInItem) {
        const cleanW = w.replace(/^[^\w]+|[^\w]+$/g, '');
        if (cleanW.length >= 3 && isMixedScriptWord(cleanW)) {
          mixedScriptWordsSet.add(cleanW);
        }
      }
    }

    // OCR Fallback check (< 30 selectable chars)
    const trimmedChars = rawPageText.replace(/\s+/g, '').length;
    if (trimmedChars < 30 && options.enableOcr) {
      options.onProgress?.(
        Math.round((pageNum / totalPages) * 30),
        `Running OCR on scanned page ${pageNum}...`
      );
      const ocrText = await runOcrFallbackOnPage(pdfDoc, pageNum);
      if (ocrText.trim().length > rawPageText.trim().length) {
        rawPageText = ocrText;
      }
    }

    rawPages.push({
      pageNumber: pageNum,
      text: cleanAndNormalizeText(rawPageText),
      items: pageItems,
    });
  }

  // Filter repeated headers/footers, page numbers, and empty pages
  const { cleanPages, noiseFilteredCount } = stripDocumentNoise(rawPages);

  // Step 2: Detect & classify sections
  const { sections, sentences, referencesStrippedFromPage } = detectAndClassifySections(
    cleanPages,
    options.sectionOverrides
  );

  // Compute main-content words vs full-document words
  const includedSectionIds = new Set(
    sections.filter((s) => s.includedInMain).map((s) => s.id)
  );
  const totalWords = sentences
    .filter((s) => !s.sectionId || includedSectionIds.has(s.sectionId))
    .reduce((sum, s) => sum + s.wordCount, 0);
  const fullDocumentTotalWords = sentences.reduce((sum, s) => sum + s.wordCount, 0);

  const pageTexts = cleanPages.map((p) => ({
    pageNumber: p.pageNumber,
    text: p.text,
    wordCount: p.text.split(/\s+/).filter(Boolean).length,
  }));

  const mixedScriptWords = Array.from(mixedScriptWordsSet).slice(0, 50);
  const flagsDetected =
    cyrillicCount > 10 ||
    greekCount > 10 ||
    zeroWidthCount > 5 ||
    mixedScriptWords.length > 0 ||
    hiddenTextCount > 0 ||
    tinyTextCount > 0;

  return {
    filename,
    fileSizeBytes: uint8Data.byteLength,
    totalPages,
    analyzedPages: cleanPages.length,
    referencesStrippedFromPage,
    sections,
    sentences,
    totalWords,
    fullDocumentTotalWords,
    noiseFilteredCount,
    integrityFlags: {
      flagsDetected,
      cyrillicCount,
      greekCount,
      zeroWidthCount,
      mixedScriptWords,
      hiddenTextCount,
      tinyTextCount,
    },
    pageTexts,
  };
}
