import {
  PDFArray,
  PDFDocument,
  PDFImage,
  PDFName,
  PDFPage,
  PDFString,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { PlagiarismResults, SourceVerificationStatus } from './types';

// A4 dimensions in points
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2; // 507.28pt
const CONTENT_TOP = PAGE_HEIGHT - 58;
const CONTENT_BOTTOM = 52;

// Design System Colors
const C_NAVY = rgb(23 / 255, 37 / 255, 84 / 255); // #172554
const C_BLUE = rgb(37 / 255, 99 / 255, 235 / 255); // #2563EB
const C_RED = rgb(220 / 255, 38 / 255, 38 / 255); // #DC2626
const C_RED_BG = rgb(254 / 255, 242 / 255, 242 / 255); // #FEF2F2
const C_ORANGE = rgb(234 / 255, 88 / 255, 12 / 255); // #EA580C
const C_ORANGE_BG = rgb(255 / 255, 247 / 255, 237 / 255); // #FFF7ED
const C_GREEN = rgb(21 / 255, 128 / 255, 61 / 255); // #15803D
const C_GREEN_BG = rgb(240 / 255, 253 / 255, 244 / 255); // #F0FDF4
const C_AMBER = rgb(180 / 255, 83 / 255, 9 / 255); // #B45309
const C_AMBER_BG = rgb(254 / 255, 243 / 255, 199 / 255); // #FEF3C7
const C_INFO_BG = rgb(239 / 255, 246 / 255, 255 / 255); // #EFF6FF
const C_INFO_BORDER = rgb(191 / 255, 219 / 255, 254 / 255); // #BFDBFE
const C_WHITE = rgb(1, 1, 1); // #FFFFFF
const C_SEC_BG = rgb(248 / 255, 250 / 255, 252 / 255); // #F8FAFC
const C_BORDER = rgb(226 / 255, 232 / 255, 240 / 255); // #E2E8F0
const C_BODY = rgb(51 / 255, 65 / 255, 85 / 255); // #334155
const C_MUTED = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B

function sanitizeWinAnsi(text: string): string {
  if (!text) return '';
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(
  text: string,
  maxWidth: number,
  font: any,
  fontSize: number
): string[] {
  if (!text) return [];
  const clean = sanitizeWinAnsi(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const rawWords = clean.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of rawWords) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(testLine, fontSize) <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          const testChunk = chunk + ch;
          if (font.widthOfTextAtSize(testChunk, fontSize) <= maxWidth) {
            chunk = testChunk;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        currentLine = chunk;
      } else {
        currentLine = word;
      }
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

function addLinkAnnotation(
  pdfDoc: PDFDocument,
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  url: string
) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  try {
    const linkAnnot = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, y, x + width, y + height],
        Border: [0, 0, 0],
        A: {
          Type: 'Action',
          S: 'URI',
          URI: PDFString.of(url),
        },
      })
    );
    let annots = page.node.lookup(PDFName.of('Annots'));
    if (!annots || !(annots instanceof PDFArray)) {
      annots = pdfDoc.context.obj([]);
      page.node.set(PDFName.of('Annots'), annots);
    }
    (annots as PDFArray).push(linkAnnot);
  } catch {
    // Ignore invalid URL annotations
  }
}

function normToken(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getSharedWordSet(textA: string, textB: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was',
    'were', 'been', 'have', 'has', 'had', 'not', 'but', 'can', 'will',
    'its', 'into', 'also', 'than', 'then', 'they', 'their', 'which',
  ]);
  const wordsA = new Set(
    sanitizeWinAnsi(textA)
      .split(/\s+/)
      .map(normToken)
      .filter((w) => w.length >= 3 && !stopWords.has(w))
  );
  const shared = new Set<string>();
  for (const raw of sanitizeWinAnsi(textB).split(/\s+/)) {
    const t = normToken(raw);
    if (t.length >= 3 && wordsA.has(t)) {
      shared.add(t);
    }
  }
  return shared;
}

function drawHighlightedLines(
  page: PDFPage,
  lines: string[],
  startX: number,
  startY: number,
  lineHeight: number,
  font: any,
  fontSize: number,
  textColor: any,
  sharedWords: Set<string>,
  highlightColor: any,
  highlightOpacity: number
) {
  let y = startY;
  const spaceW = font.widthOfTextAtSize(' ', fontSize);

  for (const line of lines) {
    const tokens = line.split(' ');
    let x = startX;

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const tokenW = font.widthOfTextAtSize(token, fontSize);
      const norm = normToken(token);

      if (norm && sharedWords.has(norm)) {
        page.drawRectangle({
          x: x - 1,
          y: y - 2,
          width: tokenW + 2,
          height: fontSize + 2.5,
          color: highlightColor,
          opacity: highlightOpacity,
        });
      }

      page.drawText(token, {
        x,
        y,
        size: fontSize,
        font,
        color: textColor,
      });

      x += tokenW + spaceW;
    }

    y -= lineHeight;
  }
}

function drawRightAligned(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: any,
  color: any
) {
  const safe = sanitizeWinAnsi(text);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - w,
    y,
    size,
    font,
    color,
  });
}

/**
 * Load official PDF Render PNG logo bytes in either browser or Node environment
 */
async function embedOfficialLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/pdf-render-icon-128.png');
      if (res.ok) {
        const buf = await res.arrayBuffer();
        return await pdfDoc.embedPng(buf);
      }
    } else {
      const fs = await import('fs');
      const path = await import('path');
      const logoPath = path.resolve(process.cwd(), 'public/pdf-render-icon-128.png');
      if (fs.existsSync(logoPath)) {
        const bytes = fs.readFileSync(logoPath);
        return await pdfDoc.embedPng(bytes);
      }
    }
  } catch {
    // Fallback handled by caller
  }
  return null;
}

/**
 * Generate Compact, Professional 3-4 Page Academic Similarity Report PDF
 */
export async function generatePlagiarismReportPdf(
  results: PlagiarismResults
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const officialLogo = await embedOfficialLogo(pdfDoc);

  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const appVersion = results.appVersion || 'v1.3.3';
  const safeFilename = sanitizeWinAnsi(results.filename || 'document.pdf');
  const riskColor =
    results.riskLevel === 'High'
      ? C_RED
      : results.riskLevel === 'Moderate'
      ? C_ORANGE
      : C_GREEN;

  // =========================================================================
  // PAGE 1: COMPACT COVER + PRIMARY RESULT OVERVIEW (ASSIGNMENT CHECK STYLE)
  // =========================================================================
  const p1 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  // Top navy bar
  p1.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 10,
    width: PAGE_WIDTH,
    height: 10,
    color: C_NAVY,
  });

  let y = PAGE_HEIGHT - 64;

  // Official App Logo + Brand Title
  if (officialLogo) {
    p1.drawImage(officialLogo, {
      x: MARGIN,
      y: y - 24,
      width: 32,
      height: 32,
    });
  } else {
    p1.drawRectangle({
      x: MARGIN,
      y: y - 24,
      width: 32,
      height: 32,
      color: C_NAVY,
    });
    p1.drawText('PR', {
      x: MARGIN + 7,
      y: y - 13,
      size: 12,
      font: fontBold,
      color: C_WHITE,
    });
  }

  p1.drawText('PDF RENDER', {
    x: MARGIN + 42,
    y: y - 4,
    size: 11.5,
    font: fontBold,
    color: C_NAVY,
  });
  p1.drawText('AI-Assisted Academic Similarity & Originality Analysis', {
    x: MARGIN + 42,
    y: y - 17,
    size: 8.5,
    font: fontRegular,
    color: C_BLUE,
  });

  y -= 52;

  // Main Report Title
  p1.drawText('ACADEMIC SIMILARITY ANALYSIS REPORT', {
    x: MARGIN,
    y,
    size: 19.5,
    font: fontBold,
    color: C_NAVY,
  });

  y -= 22;

  // Compact Metadata Box
  const docNameLines = wrapText(`Document: ${safeFilename}`, CONTENT_WIDTH - 24, fontBold, 8.5);
  const metaH = 44 + docNameLines.length * 12;
  p1.drawRectangle({
    x: MARGIN,
    y: y - metaH,
    width: CONTENT_WIDTH,
    height: metaH,
    color: C_SEC_BG,
    borderColor: C_BORDER,
    borderWidth: 0.75,
  });

  let my = y - 15;
  for (const dl of docNameLines) {
    p1.drawText(dl, { x: MARGIN + 12, y: my, size: 8.5, font: fontBold, color: C_BODY });
    my -= 12;
  }
  p1.drawLine({
    start: { x: MARGIN + 12, y: my + 5 },
    end: { x: PAGE_WIDTH - MARGIN - 12, y: my + 5 },
    thickness: 0.5,
    color: C_BORDER,
  });
  my -= 7;
  p1.drawText(`Generated: ${generatedAt}`, {
    x: MARGIN + 12,
    y: my,
    size: 8,
    font: fontRegular,
    color: C_BODY,
  });
  drawRightAligned(
    p1,
    `Analysis Status: Completed (${results.scanDepth.toUpperCase()})`,
    PAGE_WIDTH - MARGIN - 12,
    my,
    8,
    fontBold,
    C_NAVY
  );
  my -= 14;
  p1.drawText(`Report ID: ${sanitizeWinAnsi(results.sessionId)}`, {
    x: MARGIN + 12,
    y: my,
    size: 7.5,
    font: fontRegular,
    color: C_MUTED,
  });
  drawRightAligned(p1, `App Version: PDF Render ${appVersion}`, PAGE_WIDTH - MARGIN - 12, my, 7.5, fontRegular, C_MUTED);

  y -= metaH + 14;

  // PRIMARY RESULT BOX (Clean 2-column summary, no bulky charts)
  const primaryH = 104;
  p1.drawRectangle({
    x: MARGIN,
    y: y - primaryH,
    width: CONTENT_WIDTH,
    height: primaryH,
    color: C_WHITE,
    borderColor: C_NAVY,
    borderWidth: 1,
  });

  // Left: Primary Similarity %
  p1.drawText('PRIMARY RESULT - MAIN CONTENT SIMILARITY', {
    x: MARGIN + 14,
    y: y - 20,
    size: 8,
    font: fontBold,
    color: C_BLUE,
  });
  p1.drawText(`${results.similarityExact.toFixed(2)}%`, {
    x: MARGIN + 14,
    y: y - 54,
    size: 28,
    font: fontBold,
    color: results.similarityExact > 0 ? riskColor : C_NAVY,
  });
  const wordSummary = `${results.matchedWordsDeduplicated.toLocaleString()} unique matched words / ${results.totalContentWords.toLocaleString()} analyzed words`;
  const wsLines = wrapText(wordSummary, 235, fontRegular, 8);
  let wsy = y - 72;
  for (const wl of wsLines) {
    p1.drawText(wl, { x: MARGIN + 14, y: wsy, size: 8, font: fontRegular, color: C_BODY });
    wsy -= 11;
  }

  // Vertical divider
  const midX = MARGIN + 266;
  p1.drawLine({
    start: { x: midX, y: y - 12 },
    end: { x: midX, y: y - primaryH + 12 },
    thickness: 0.75,
    color: C_BORDER,
  });

  // Right: Compact breakdown legend
  const semWords = results.semanticMatchedWords || 0;
  const legItems = [
    {
      label: `Exact Match: ${results.verbatimPercentage.toFixed(2)}% (${results.verbatimWords.toLocaleString()} w)`,
      color: C_RED,
    },
    {
      label: `Near-Exact Match: ${results.paraphrasedPercentage.toFixed(2)}% (${results.paraphrasedWords.toLocaleString()} w)`,
      color: C_ORANGE,
    },
    {
      label: `Unmatched Content: ${results.originalPercentage.toFixed(2)}%`,
      color: C_GREEN,
    },
    {
      label: `Potential Semantic Match: ${semWords.toLocaleString()} words`,
      color: C_BLUE,
    },
  ];
  let ly = y - 22;
  for (const li of legItems) {
    p1.drawRectangle({ x: midX + 14, y: ly - 1, width: 7, height: 7, color: li.color });
    p1.drawText(li.label, {
      x: midX + 27,
      y: ly,
      size: 8.2,
      font: fontBold,
      color: C_BODY,
    });
    ly -= 20;
  }

  y -= primaryH + 12;

  // Coverage & Result Note
  const noteText =
    results.matchedWordsDeduplicated === 0
      ? 'Result Summary: No qualifying lexical matches were detected across the analyzed web sources.'
      : `Result Summary: ${results.matchedWordsDeduplicated.toLocaleString()} unique lexical words matched across ${results.sources.length} verified web ${results.sources.length === 1 ? 'source' : 'sources'} (${results.verbatimWords.toLocaleString()} exact, ${results.paraphrasedWords.toLocaleString()} near-exact).`;
  const noteLines = wrapText(noteText, CONTENT_WIDTH - 24, fontRegular, 8);
  const noteH = 16 + noteLines.length * 11;
  p1.drawRectangle({
    x: MARGIN,
    y: y - noteH,
    width: CONTENT_WIDTH,
    height: noteH,
    color: C_INFO_BG,
    borderColor: C_INFO_BORDER,
    borderWidth: 0.75,
  });
  let ny = y - 14;
  for (const nl of noteLines) {
    p1.drawText(nl, { x: MARGIN + 12, y: ny, size: 8, font: fontRegular, color: C_BODY });
    ny -= 11;
  }

  y -= noteH + 10;

  // Full Document Similarity (Secondary) + Document Analysis Overview Box
  const secs = results.sections || [];
  const mainSecCount = secs.filter((s) => s.category === 'main_content' || (s.category === 'uncertain' && s.includedInMain)).length;
  const suppSecCount = secs.filter((s) => !s.includedInMain).length;
  const uncSecCount = secs.filter((s) => s.category === 'uncertain').length;
  const noiseCount = results.noiseFilteredCount || 0;
  const fullSim = results.fullDocumentSimilarity ?? results.similarityExact;
  const fullMatched = results.fullDocumentMatchedWords ?? results.matchedWordsDeduplicated;
  const fullTotal = results.fullDocumentTotalWords ?? results.totalContentWords;

  const ovH = 92;
  p1.drawRectangle({
    x: MARGIN,
    y: y - ovH,
    width: CONTENT_WIDTH,
    height: ovH,
    color: C_SEC_BG,
    borderColor: C_BORDER,
    borderWidth: 0.75,
  });

  p1.drawText(
    `Full Document Similarity (Secondary): ${fullSim.toFixed(2)}% (${fullMatched.toLocaleString()} / ${fullTotal.toLocaleString()} words, including supporting sections)`,
    {
      x: MARGIN + 12,
      y: y - 15,
      size: 8.2,
      font: fontBold,
      color: C_NAVY,
    }
  );
  p1.drawLine({
    start: { x: MARGIN + 12, y: y - 22 },
    end: { x: PAGE_WIDTH - MARGIN - 12, y: y - 22 },
    thickness: 0.5,
    color: C_BORDER,
  });

  p1.drawText('Document Analysis Overview', {
    x: MARGIN + 12,
    y: y - 35,
    size: 8.2,
    font: fontBold,
    color: C_NAVY,
  });

  const leftBullets =
    secs.length > 0
      ? [
          `- Total detected sections: ${secs.length}`,
          `- Main academic sections included: ${mainSecCount}`,
        ]
      : [
          `- Total pages in PDF: ${results.totalPages}`,
          `- Main pages analyzed: ${results.analyzedPages}`,
        ];
  const rightBullets =
    secs.length > 0
      ? [
          `- Supporting sections excluded: ${suppSecCount}`,
          `- Uncertain sections: ${uncSecCount}  |  Noise filtered: ${noiseCount} items`,
        ]
      : [
          `- Bibliography filter: ${results.referencesStrippedFromPage ? `Page ${results.referencesStrippedFromPage}` : 'None'}`,
          `- Integrity check: ${results.integrityFlags.flagsDetected ? 'Alert' : 'No anomaly detected'}`,
        ];

  let by = y - 51;
  for (let i = 0; i < 2; i++) {
    p1.drawText(leftBullets[i], { x: MARGIN + 14, y: by, size: 8, font: fontRegular, color: C_BODY });
    p1.drawText(rightBullets[i], { x: MARGIN + 240, y: by, size: 8, font: fontRegular, color: C_BODY });
    by -= 15;
  }

  // =========================================================================
  // PAGE 2: SOURCE-WISE ANALYSIS + SEARCH & COVERAGE SUMMARY
  // =========================================================================
  let p2 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  y = CONTENT_TOP;

  p2.drawText('Source-Wise Analysis', {
    x: MARGIN,
    y,
    size: 14,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 15;
  p2.drawText(
    'Matched words and percentages per verified web source. Source-specific contributions may overlap.',
    {
      x: MARGIN,
      y,
      size: 8,
      font: fontRegular,
      color: C_MUTED,
    }
  );
  y -= 16;

  // 7-column table (No., Source Title, Source URL, Match Class., Lexical Words, Semantic, Status)
  const cols = {
    no: 24,
    title: 118,
    url: 124,
    classification: 76,
    lexical: 56,
    semantic: 50,
    status: 59.28,
  };

  function drawSourceHeader(page: PDFPage, topY: number): number {
    const hh = 26;
    page.drawRectangle({
      x: MARGIN,
      y: topY - hh,
      width: CONTENT_WIDTH,
      height: hh,
      color: C_NAVY,
    });
    let cx = MARGIN;
    page.drawText('No.', { x: cx + 5, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.no;
    page.drawText('Source Title', { x: cx + 4, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.title;
    page.drawText('Source URL', { x: cx + 4, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.url;
    page.drawText('Match Class.', { x: cx + 4, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.classification;
    page.drawText('Lexical', { x: cx + 4, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.lexical;
    page.drawText('Semantic', { x: cx + 4, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    cx += cols.semantic;
    page.drawText('Status', { x: cx + 5, y: topY - 16, size: 7.2, font: fontBold, color: C_WHITE });
    return topY - hh;
  }

  if (results.sources.length === 0) {
    p2.drawRectangle({
      x: MARGIN,
      y: y - 42,
      width: CONTENT_WIDTH,
      height: 42,
      color: C_SEC_BG,
      borderColor: C_BORDER,
      borderWidth: 0.75,
    });
    p2.drawText('No external web sources matched the analyzed document content.', {
      x: MARGIN + 14,
      y: y - 24,
      size: 8.5,
      font: fontBold,
      color: C_GREEN,
    });
    y -= 56;
  } else {
    y = drawSourceHeader(p2, y);

    for (let i = 0; i < results.sources.length; i++) {
      const src = results.sources[i];
      const titleLines = wrapText(src.title || src.domain, cols.title - 8, fontBold, 7.4).slice(0, 3);
      const urlLines = wrapText(src.url, cols.url - 8, fontRegular, 6.6).slice(0, 3);
      const classLabel = src.matchClassification || (src.verbatimWordCount > 0 ? 'Exact Match' : 'Near-Exact Match');
      const classLines = wrapText(classLabel, cols.classification - 6, fontRegular, 7).slice(0, 2);

      const maxLines = Math.max(titleLines.length, urlLines.length, classLines.length, 2);
      const rowH = Math.max(32, maxLines * 10 + 12);

      if (y - rowH < CONTENT_BOTTOM) {
        p2 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        y = CONTENT_TOP;
        p2.drawText('Source-Wise Analysis (Continued)', {
          x: MARGIN,
          y,
          size: 13,
          font: fontBold,
          color: C_NAVY,
        });
        y -= 18;
        y = drawSourceHeader(p2, y);
      }

      p2.drawRectangle({
        x: MARGIN,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: i % 2 === 1 ? C_SEC_BG : C_WHITE,
        borderColor: C_BORDER,
        borderWidth: 0.6,
      });

      // No.
      const [sr, sg, sb] = src.colorRgb;
      p2.drawRectangle({
        x: MARGIN + 4,
        y: y - 20,
        width: 15,
        height: 13,
        color: rgb(sr, sg, sb),
      });
      const idxStr = String(src.sourceIndex);
      p2.drawText(idxStr, {
        x: MARGIN + 4 + (15 - fontBold.widthOfTextAtSize(idxStr, 7.2)) / 2,
        y: y - 16.5,
        size: 7.2,
        font: fontBold,
        color: C_WHITE,
      });

      // Title
      const titleX = MARGIN + cols.no + 4;
      let ty = y - 14;
      for (const tl of titleLines) {
        p2.drawText(tl, { x: titleX, y: ty, size: 7.4, font: fontBold, color: C_NAVY });
        ty -= 10;
      }

      // Clickable URL
      const urlX = titleX + cols.title;
      let uy = y - 14;
      for (const ul of urlLines) {
        p2.drawText(ul, { x: urlX, y: uy, size: 6.6, font: fontRegular, color: C_BLUE });
        uy -= 9.5;
      }
      addLinkAnnotation(pdfDoc, p2, urlX, uy + 5, cols.url - 8, urlLines.length * 9.5 + 4, src.url);

      // Match Classification
      const classX = urlX + cols.url;
      let cty = y - 14;
      for (const cl of classLines) {
        p2.drawText(cl, { x: classX, y: cty, size: 7, font: fontRegular, color: C_BODY });
        cty -= 9.5;
      }

      // Lexical Matched Words
      const lexX = classX + cols.classification;
      if (src.matchedWordCount > 0) {
        p2.drawText(`${src.matchedWordCount} w`, {
          x: lexX + 4,
          y: y - 14,
          size: 7.5,
          font: fontBold,
          color: rgb(sr, sg, sb),
        });
        p2.drawText(`${src.percentageOfDocument.toFixed(1)}%`, {
          x: lexX + 4,
          y: y - 24,
          size: 6.8,
          font: fontRegular,
          color: C_MUTED,
        });
      } else if ((src.supportingWordCount || 0) > 0) {
        p2.drawText('N/A', { x: lexX + 4, y: y - 14, size: 7.2, font: fontRegular, color: C_MUTED });
        p2.drawText(`(${src.supportingWordCount} supp.)`, { x: lexX + 4, y: y - 24, size: 6.4, font: fontRegular, color: C_MUTED });
      } else {
        p2.drawText('0 w', { x: lexX + 4, y: y - 14, size: 7.2, font: fontRegular, color: C_MUTED });
      }

      // Semantic Indicator
      const semX = lexX + cols.lexical;
      const semW = src.semanticWordCount || 0;
      p2.drawText(semW > 0 ? `${semW} w` : 'N/A', {
        x: semX + 4,
        y: y - 14,
        size: 7.2,
        font: semW > 0 ? fontBold : fontRegular,
        color: semW > 0 ? C_BLUE : C_MUTED,
      });

      // Status pill
      const stX = semX + cols.semantic + 3;
      const status: SourceVerificationStatus = src.verificationStatus || 'Verified';
      const stColor =
        status === 'Verified'
          ? { bg: C_GREEN_BG, fg: C_GREEN }
          : status === 'Snippet Only'
          ? { bg: C_AMBER_BG, fg: C_AMBER }
          : { bg: C_RED_BG, fg: C_RED };

      p2.drawRectangle({
        x: stX,
        y: y - 21,
        width: cols.status - 6,
        height: 13,
        color: stColor.bg,
        borderColor: stColor.fg,
        borderWidth: 0.4,
      });
      p2.drawText(status, {
        x: stX + 3,
        y: y - 17,
        size: 6.2,
        font: fontBold,
        color: stColor.fg,
      });

      y -= rowH;
    }
    y -= 16;
  }

  // Compact Search & Source Coverage Box
  const cov = results.searchCoverage;
  const verifiedFull = cov
    ? cov.fullPagesRetrieved
    : results.sources.filter((s) => (s.verificationStatus || 'Verified') === 'Verified').length;
  const snippetOnly = cov
    ? cov.snippetOnlySources
    : results.sources.filter((s) => s.verificationStatus === 'Snippet Only').length;
  const inaccessible = cov
    ? cov.failedSources
    : results.sources.filter(
        (s) => s.verificationStatus === 'Inaccessible' || s.verificationStatus === 'Extraction Failed'
      ).length;

  const covH = 74;
  if (y - covH < CONTENT_BOTTOM) {
    p2 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = CONTENT_TOP;
  }

  p2.drawText('SEARCH AND SOURCE COVERAGE', {
    x: MARGIN,
    y,
    size: 9.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 8;

  p2.drawRectangle({
    x: MARGIN,
    y: y - covH,
    width: CONTENT_WIDTH,
    height: covH,
    color: C_SEC_BG,
    borderColor: C_BORDER,
    borderWidth: 0.75,
  });

  const covLeft = [
    `- Search queries attempted: ${cov ? cov.queriesAttempted : results.scanDepth.toUpperCase()}`,
    `- Successful queries: ${cov ? cov.successfulQueries : '-'}`,
    `- Unique sources discovered: ${cov ? cov.uniqueSourcesDiscovered : results.sources.length}`,
    `- Full source pages retrieved: ${verifiedFull}`,
  ];
  const covRight = [
    `- Snippet-only sources: ${snippetOnly}`,
    `- Failed or inaccessible sources: ${inaccessible}`,
    `- Sources with qualifying matches: ${results.sources.length}`,
    `- Main-content words analyzed: ${results.totalContentWords.toLocaleString()}`,
  ];

  let cvy = y - 16;
  for (let i = 0; i < 4; i++) {
    p2.drawText(covLeft[i], { x: MARGIN + 12, y: cvy, size: 7.8, font: fontRegular, color: C_BODY });
    p2.drawText(covRight[i], { x: MARGIN + 255, y: cvy, size: 7.8, font: fontRegular, color: C_BODY });
    cvy -= 14;
  }

  // =========================================================================
  // PAGE 3+: MATCHED PASSAGE EVIDENCE + ANALYSIS DETAILS & LIMITATIONS
  // =========================================================================
  let p3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  y = CONTENT_TOP;

  p3.drawText('Matched Passage Evidence (Main Academic Content)', {
    x: MARGIN,
    y,
    size: 14,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 18;

  const activeMatches = results.matchedPassages.filter(
    (m) => !m.isExcluded && m.matchType !== 'semantic'
  );
  const supportingMatches = results.matchedPassages.filter(
    (m) => m.exclusionReason === 'supporting_section' && m.matchType !== 'semantic'
  );

  if (activeMatches.length === 0) {
    p3.drawText('No matched lexical passages were detected in the main academic content.', {
      x: MARGIN,
      y,
      size: 8.5,
      font: fontRegular,
      color: C_BODY,
    });
    y -= 24;
  } else {
    const colW = (CONTENT_WIDTH - 24) / 2;
    const lineH = 10.5;
    const headerH = 26;

    for (const match of activeMatches) {
      const isExact = match.matchType === 'verbatim';
      const matchColor = isExact ? C_RED : C_ORANGE;
      const matchLabel = isExact ? 'Exact match' : 'Near-exact match';

      const docLines = wrapText(match.sentenceText, colW - 8, fontRegular, 7.8);
      const srcText = match.sourceExcerpt || 'Matched excerpt retrieved from source.';
      const srcLines = wrapText(srcText, colW - 8, fontRegular, 7.8);
      const sharedWords = getSharedWordSet(match.sentenceText, srcText);

      let lineCursor = 0;
      const totalLines = Math.max(docLines.length, srcLines.length);
      let isCont = false;

      while (lineCursor < totalLines) {
        const minCardH = headerH + 20 + 2 * lineH + 10;
        if (y - minCardH < CONTENT_BOTTOM) {
          p3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
          y = CONTENT_TOP;
          p3.drawText('Matched Passage Evidence (Continued)', {
            x: MARGIN,
            y,
            size: 13,
            font: fontBold,
            color: C_NAVY,
          });
          y -= 18;
        }

        const maxLinesHere = Math.max(
          2,
          Math.floor((y - CONTENT_BOTTOM - headerH - 26) / lineH)
        );
        const linesThisChunk = Math.min(totalLines - lineCursor, maxLinesHere);
        const docChunk = docLines.slice(lineCursor, lineCursor + linesThisChunk);
        const srcChunk = srcLines.slice(lineCursor, lineCursor + linesThisChunk);

        const cardH = headerH + 20 + linesThisChunk * lineH + 10;

        p3.drawRectangle({
          x: MARGIN,
          y: y - cardH,
          width: CONTENT_WIDTH,
          height: cardH,
          color: C_WHITE,
          borderColor: C_BORDER,
          borderWidth: 0.75,
        });

        p3.drawRectangle({
          x: MARGIN,
          y: y - headerH,
          width: CONTENT_WIDTH,
          height: headerH,
          color: C_SEC_BG,
        });
        p3.drawLine({
          start: { x: MARGIN, y: y - headerH },
          end: { x: PAGE_WIDTH - MARGIN, y: y - headerH },
          thickness: 0.5,
          color: C_BORDER,
        });

        // Compact single-line header
        p3.drawRectangle({
          x: MARGIN + 8,
          y: y - 18,
          width: 14,
          height: 12,
          color: matchColor,
        });
        const sIdxStr = String(match.sourceIndex);
        p3.drawText(sIdxStr, {
          x: MARGIN + 8 + (14 - fontBold.widthOfTextAtSize(sIdxStr, 7)) / 2,
          y: y - 15,
          size: 7,
          font: fontBold,
          color: C_WHITE,
        });

        const hdrText = `${matchLabel} (${match.wordCount} words, ${match.confidence}%)  |  Page ${match.pageNumber}  |  ${match.sourceDomain}${isCont ? ' (cont.)' : ''}`;
        p3.drawText(hdrText, {
          x: MARGIN + 28,
          y: y - 15,
          size: 7.5,
          font: fontBold,
          color: C_NAVY,
        });

        const shortUrl =
          match.sourceUrl.length > 42 ? match.sourceUrl.slice(0, 39) + '...' : match.sourceUrl;
        drawRightAligned(p3, shortUrl, PAGE_WIDTH - MARGIN - 8, y - 15, 6.8, fontRegular, C_BLUE);
        const urlW = fontRegular.widthOfTextAtSize(shortUrl, 6.8);
        addLinkAnnotation(pdfDoc, p3, PAGE_WIDTH - MARGIN - 8 - urlW, y - 18, urlW, 10, match.sourceUrl);

        const leftX = MARGIN + 10;
        const rightX = MARGIN + 14 + colW + 8;
        const bodyTopY = y - headerH - 12;

        p3.drawText('SUBMITTED TEXT', { x: leftX, y: bodyTopY, size: 6.8, font: fontBold, color: C_MUTED });
        p3.drawText('SOURCE EXCERPT', { x: rightX, y: bodyTopY, size: 6.8, font: fontBold, color: C_BLUE });

        p3.drawLine({
          start: { x: MARGIN + CONTENT_WIDTH / 2, y: y - headerH - 4 },
          end: { x: MARGIN + CONTENT_WIDTH / 2, y: y - cardH + 4 },
          thickness: 0.5,
          color: C_BORDER,
        });

        drawHighlightedLines(
          p3,
          docChunk,
          leftX,
          bodyTopY - 11,
          lineH,
          fontRegular,
          7.8,
          C_BODY,
          sharedWords,
          matchColor,
          0.15
        );
        drawHighlightedLines(
          p3,
          srcChunk,
          rightX,
          bodyTopY - 11,
          lineH,
          fontRegular,
          7.8,
          C_BODY,
          sharedWords,
          matchColor,
          0.15
        );

        y -= cardH + 10;
        lineCursor += linesThisChunk;
        isCont = true;
      }
    }
    y -= 6;
  }

  // Supporting-Section Observations (Excluded from Main Score)
  if (supportingMatches.length > 0) {
    if (y - 70 < CONTENT_BOTTOM) {
      p3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = CONTENT_TOP;
    }
    p3.drawText('Supporting-Section Observations (Excluded from Main Score)', {
      x: MARGIN,
      y,
      size: 10.5,
      font: fontBold,
      color: C_NAVY,
    });
    y -= 15;

    for (const sm of supportingMatches.slice(0, 6)) {
      const secTag = (sm.sectionTitle || 'SUPPORTING').toUpperCase().slice(0, 18);
      const kind = sm.matchType === 'verbatim' ? 'Exact match' : 'Near-exact match';
      const lineText = `- [${secTag}, p.${sm.pageNumber}] ${kind} (${sm.wordCount} words): "${sm.sentenceText.slice(0, 120)}${sm.sentenceText.length > 120 ? '...' : ''}" (${sm.sourceDomain})`;
      const wrapped = wrapText(lineText, CONTENT_WIDTH - 8, fontRegular, 7.5);
      if (y - wrapped.length * 10 < CONTENT_BOTTOM) {
        p3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        y = CONTENT_TOP;
      }
      for (const wl of wrapped) {
        p3.drawText(wl, { x: MARGIN + 4, y, size: 7.5, font: fontRegular, color: C_BODY });
        y -= 10;
      }
      y -= 3;
    }
    y -= 6;
  }

  // Audit Summary & Integrity Details (keep together cleanly)
  const detailsNeededH = 165;
  if (y - detailsNeededH < CONTENT_BOTTOM) {
    p3 = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = CONTENT_TOP;
  } else {
    p3.drawLine({
      start: { x: MARGIN, y: y + 6 },
      end: { x: PAGE_WIDTH - MARGIN, y: y + 6 },
      thickness: 0.75,
      color: C_BORDER,
    });
    y -= 10;
  }

  p3.drawText('Audit Summary & Integrity Details', {
    x: MARGIN,
    y,
    size: 13.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 20;

  // 1. Citation Analysis (5-state compact dot breakdown)
  p3.drawText('1. Citation Analysis', { x: MARGIN, y, size: 9, font: fontBold, color: C_NAVY });
  y -= 14;
  const cs5 = results.citationSummary5;
  const mg = results.matchGroupsSummary;
  const citItems = cs5
    ? [
        { label: `Nearby citation: ${cs5.nearby_citation}`, color: C_GREEN },
        { label: `Quoted & cited: ${cs5.quoted_and_cited}`, color: C_GREEN },
        { label: `Quoted, no citation: ${cs5.quoted_no_citation}`, color: C_ORANGE },
        { label: `Without citation: ${cs5.without_citation}`, color: C_RED },
        { label: `Uncertain: ${cs5.uncertain}`, color: C_BLUE },
      ]
    : [
        { label: `Uncited & unquoted: ${mg.uncited_unquoted.count}`, color: C_RED },
        { label: `Quoted, no citation: ${mg.quoted_without_citation.count}`, color: C_ORANGE },
        { label: `Cited, no quotes: ${mg.cited_without_quotes.count}`, color: C_BLUE },
        { label: `Cited & quoted: ${mg.cited_and_quoted.count}`, color: C_GREEN },
      ];
  let cx = MARGIN;
  for (const ci of citItems) {
    p3.drawRectangle({ x: cx, y: y - 0.5, width: 6, height: 6, color: ci.color });
    p3.drawText(ci.label, { x: cx + 9, y, size: 7.5, font: fontRegular, color: C_BODY });
    cx += fontRegular.widthOfTextAtSize(ci.label, 7.5) + 16;
  }
  y -= 18;

  // 2. Document Integrity Summary
  p3.drawText('2. Document Integrity Summary', { x: MARGIN, y, size: 9, font: fontBold, color: C_NAVY });
  y -= 14;
  const flags = results.integrityFlags;
  const hasAlert = flags.flagsDetected;
  p3.drawRectangle({
    x: MARGIN,
    y: y - 0.5,
    width: 6,
    height: 6,
    color: hasAlert ? C_RED : C_GREEN,
  });
  p3.drawText(
    `Overall Integrity Status: ${hasAlert ? 'Anomaly detected (Review recommended)' : 'No anomaly detected'}`,
    {
      x: MARGIN + 10,
      y,
      size: 8,
      font: fontBold,
      color: hasAlert ? C_RED : C_NAVY,
    }
  );
  y -= 12;
  p3.drawText(
    `Cyrillic: ${flags.cyrillicCount}  |  Greek: ${flags.greekCount}  |  Zero-width: ${flags.zeroWidthCount || 0}  |  Mixed-script: ${flags.mixedScriptWords.length}  |  Tiny/Hidden (<2.5pt): ${flags.hiddenTextCount + flags.tinyTextCount}`,
    {
      x: MARGIN,
      y,
      size: 7.6,
      font: fontRegular,
      color: C_MUTED,
    }
  );
  y -= 18;

  // 3. Document Section Summary
  p3.drawText('3. Document Section Summary', { x: MARGIN, y, size: 9, font: fontBold, color: C_NAVY });
  y -= 13;
  p3.drawText(
    `Total detected sections: ${secs.length}  |  Main academic sections included: ${mainSecCount}  |  Supporting sections excluded: ${suppSecCount}`,
    { x: MARGIN, y, size: 7.8, font: fontRegular, color: C_BODY }
  );
  y -= 11;
  p3.drawText(
    `Uncertain sections: ${uncSecCount}  |  Document noise items filtered: ${noiseCount} (headers, footers, page numbers)`,
    { x: MARGIN, y, size: 7.8, font: fontRegular, color: C_MUTED }
  );

  // =========================================================================
  // GLOBAL HEADER & FOOTER PASS (CLEAN ALIGNMENT + PAGE X OF Y)
  // =========================================================================
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;

  for (let i = 0; i < totalPages; i++) {
    const p = allPages[i];
    const pageStr = `Page ${i + 1} of ${totalPages}`;
    const footerDoc =
      safeFilename.length > 48 ? safeFilename.slice(0, 45) + '...' : safeFilename;

    if (i > 0) {
      // Compact top header on pages 2+
      p.drawText('ACADEMIC SIMILARITY ANALYSIS REPORT', {
        x: MARGIN,
        y: PAGE_HEIGHT - 26,
        size: 8,
        font: fontBold,
        color: C_NAVY,
      });
      drawRightAligned(p, footerDoc, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 26, 7.5, fontRegular, C_MUTED);
      p.drawLine({
        start: { x: MARGIN, y: PAGE_HEIGHT - 36 },
        end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 36 },
        thickness: 0.6,
        color: C_BORDER,
      });
    }

    // Identical footer across all pages
    p.drawLine({
      start: { x: MARGIN, y: 38 },
      end: { x: PAGE_WIDTH - MARGIN, y: 38 },
      thickness: 0.6,
      color: C_BORDER,
    });
    p.drawText(`${footerDoc}  |  Ref: ${sanitizeWinAnsi(results.sessionId)}`, {
      x: MARGIN,
      y: 24,
      size: 7.5,
      font: fontRegular,
      color: C_MUTED,
    });
    drawRightAligned(p, pageStr, PAGE_WIDTH - MARGIN, 24, 7.5, fontBold, C_NAVY);
  }

  return await pdfDoc.save();
}
