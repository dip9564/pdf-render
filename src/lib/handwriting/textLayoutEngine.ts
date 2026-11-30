import { getGlyphWidth } from './glyphRenderer';
import { A4_LOGICAL_HEIGHT, A4_LOGICAL_WIDTH, mmToLogicalPx } from './paperRenderer';
import { HandwritingSettings, PaperSettings } from './types';

export interface PlacedWord {
  text: string;
  x: number;
  width: number;
}

export interface PageLine {
  lineIndex: number;
  y: number; // Baseline Y in logical 96-DPI px
  x: number;
  words: PlacedWord[];
  isHeading: boolean;
  isListItem: boolean;
}

export interface PageLayout {
  pageIndex: number;
  lines: PageLine[];
}

export interface PaginatedDocument {
  pages: PageLayout[];
  totalLines: number;
  totalWords: number;
}

interface ParsedBlock {
  type: 'heading' | 'list' | 'paragraph' | 'blank';
  text: string;
}

function parseDocumentBlocks(rawText: string): ParsedBlock[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\t/g, '  ');
  const rawLines = normalized.split('\n');
  const blocks: ParsedBlock[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push({ type: 'blank', text: '' });
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push({
        type: 'heading',
        text: trimmed.replace(/^#{1,3}\s+/, '').trim(),
      });
      continue;
    }

    if (/^([-*•]|\d+[.)])\s+/.test(trimmed)) {
      const normalizedList = trimmed.replace(/^[-*]\s+/, '• ');
      blocks.push({
        type: 'list',
        text: normalizedList,
      });
      continue;
    }

    blocks.push({
      type: 'paragraph',
      text: trimmed,
    });
  }

  return blocks;
}

function measureWordWidth(
  word: string,
  fontSize: number,
  settings: HandwritingSettings
): number {
  let width = 0;
  for (let i = 0; i < word.length; i++) {
    width += getGlyphWidth(word[i], fontSize, settings.style);
    if (i < word.length - 1) {
      width += settings.letterSpacing;
    }
  }
  return width;
}

/**
 * Splits a single overly long word into chunks that fit within maxWidth.
 */
function splitLongWord(
  word: string,
  fontSize: number,
  settings: HandwritingSettings,
  maxWidth: number
): string[] {
  const chunks: string[] = [];
  let current = '';
  let currentW = 0;

  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const chW = getGlyphWidth(ch, fontSize, settings.style) + settings.letterSpacing;
    if (current.length > 0 && currentW + chW > maxWidth) {
      chunks.push(current);
      current = ch;
      currentW = chW;
    } else {
      current += ch;
      currentW += chW;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function paginateHandwritingDocument(
  text: string,
  hwSettings: HandwritingSettings,
  paperSettings: PaperSettings
): PaginatedDocument {
  const leftMarginPx = mmToLogicalPx(paperSettings.marginLeftMm);
  const rightMarginPx = mmToLogicalPx(paperSettings.marginRightMm);
  const topMarginPx = mmToLogicalPx(paperSettings.marginTopMm);
  const bottomMarginPx = mmToLogicalPx(paperSettings.marginBottomMm);

  const printableWidth = Math.max(120, A4_LOGICAL_WIDTH - leftMarginPx - rightMarginPx);
  const bottomLimitY = A4_LOGICAL_HEIGHT - bottomMarginPx;

  const isRuledLike =
    paperSettings.style === 'ruled' || paperSettings.style === 'notebook';
  const ruledStepPx = mmToLogicalPx(paperSettings.lineSpacingMm);

  const baseLineHeight = isRuledLike
    ? ruledStepPx
    : Math.max(hwSettings.fontSize * hwSettings.lineSpacing, 18);

  const firstBaselineY = isRuledLike
    ? topMarginPx + ruledStepPx
    : topMarginPx + hwSettings.fontSize * 0.9;

  const blocks = parseDocumentBlocks(text);
  const pages: PageLayout[] = [{ pageIndex: 0, lines: [] }];

  let currentPageIdx = 0;
  let cursorY = firstBaselineY;
  let globalLineIdx = 0;
  let totalWords = 0;

  const advanceLine = (step: number) => {
    cursorY += step;
    if (cursorY > bottomLimitY) {
      currentPageIdx += 1;
      pages.push({ pageIndex: currentPageIdx, lines: [] });
      cursorY = firstBaselineY;
    }
  };

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];

    if (block.type === 'blank') {
      // Avoid leading blank lines at the very top of a page
      if (pages[currentPageIdx].lines.length > 0) {
        advanceLine(baseLineHeight * 0.75);
      }
      continue;
    }

    const isHeading = block.type === 'heading';
    const isListItem = block.type === 'list';
    const fontSize = isHeading ? hwSettings.fontSize * 1.24 : hwSettings.fontSize;
    const indentPx = isListItem ? Math.min(20, printableWidth * 0.08) : 0;
    const lineStartX = leftMarginPx + indentPx;
    const maxLineWidth = printableWidth - indentPx;

    // Add slight breathing room before headings if not at top of page
    if (isHeading && pages[currentPageIdx].lines.length > 0) {
      advanceLine(baseLineHeight * 0.35);
    }

    const rawWords = block.text.split(/\s+/).filter(Boolean);
    const words: string[] = [];
    for (const rw of rawWords) {
      const w = measureWordWidth(rw, fontSize, hwSettings);
      if (w > maxLineWidth) {
        words.push(...splitLongWord(rw, fontSize, hwSettings, maxLineWidth));
      } else {
        words.push(rw);
      }
    }

    let currentLineWords: PlacedWord[] = [];
    let currentX = lineStartX;

    const flushLine = () => {
      if (currentLineWords.length === 0) return;
      if (cursorY > bottomLimitY) {
        currentPageIdx += 1;
        pages.push({ pageIndex: currentPageIdx, lines: [] });
        cursorY = firstBaselineY;
      }

      // Apply horizontal writing alignment within printable area
      let alignedWords = currentLineWords;
      let alignedLineX = lineStartX;
      if (hwSettings.alignment !== 'left') {
        const lastWord = currentLineWords[currentLineWords.length - 1];
        const lineUsedWidth = lastWord.x + lastWord.width - lineStartX;
        const extraSpace = Math.max(0, maxLineWidth - lineUsedWidth);
        const shiftX = hwSettings.alignment === 'center' ? extraSpace * 0.5 : extraSpace;
        if (shiftX > 0) {
          alignedLineX = lineStartX + shiftX;
          alignedWords = currentLineWords.map((w) => ({
            ...w,
            x: w.x + shiftX,
          }));
        }
      }

      pages[currentPageIdx].lines.push({
        lineIndex: globalLineIdx++,
        y: cursorY,
        x: alignedLineX,
        words: alignedWords,
        isHeading,
        isListItem,
      });
      currentLineWords = [];
      currentX = lineStartX;
      advanceLine(isHeading ? baseLineHeight * 1.15 : baseLineHeight);
    };

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const wordW = measureWordWidth(word, fontSize, hwSettings);
      const spaceW = currentLineWords.length > 0 ? hwSettings.wordSpacing : 0;

      if (currentLineWords.length > 0 && currentX + spaceW + wordW > lineStartX + maxLineWidth) {
        flushLine();
      }

      const placedX = currentLineWords.length > 0 ? currentX + hwSettings.wordSpacing : lineStartX;
      currentLineWords.push({
        text: word,
        x: placedX,
        width: wordW,
      });
      currentX = placedX + wordW;
      totalWords += 1;
    }

    flushLine();

    // Paragraph spacing after non-list blocks
    if (block.type === 'paragraph' && bIdx < blocks.length - 1 && blocks[bIdx + 1].type !== 'blank') {
      if (pages[currentPageIdx].lines.length > 0) {
        advanceLine(baseLineHeight * 0.2);
      }
    }
  }

  return {
    pages,
    totalLines: globalLineIdx,
    totalWords,
  };
}
