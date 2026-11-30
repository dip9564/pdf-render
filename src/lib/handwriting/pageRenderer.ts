import { renderHandwrittenGlyph } from './glyphRenderer';
import {
  A4_LOGICAL_HEIGHT,
  A4_LOGICAL_WIDTH,
  LOGICAL_DPI,
  renderPaperBackgroundToCanvas,
} from './paperRenderer';
import { PageLayout } from './textLayoutEngine';
import { HandwritingSettings, PaperSettings } from './types';
import { VariationEngine } from './variationEngine';

export interface RenderPageOptions {
  page: PageLayout;
  handwriting: HandwritingSettings;
  paper: PaperSettings;
  dpi?: number;
  targetCanvas?: HTMLCanvasElement;
}

export function renderHandwrittenPage({
  page,
  handwriting,
  paper,
  dpi = LOGICAL_DPI,
  targetCanvas,
}: RenderPageOptions): HTMLCanvasElement {
  const scale = dpi / LOGICAL_DPI;
  const widthPx = Math.round(A4_LOGICAL_WIDTH * scale);
  const heightPx = Math.round(A4_LOGICAL_HEIGHT * scale);

  const canvas = targetCanvas ?? document.createElement('canvas');
  if (canvas.width !== widthPx) canvas.width = widthPx;
  if (canvas.height !== heightPx) canvas.height = heightPx;

  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, widthPx, heightPx);

  // 1. Draw cached paper layer
  const paperCanvas = renderPaperBackgroundToCanvas(paper, dpi);
  ctx.drawImage(paperCanvas, 0, 0);

  // 2. Render handwriting strokes in logical coordinate space
  ctx.save();
  ctx.scale(scale, scale);

  const variationEngine = new VariationEngine(handwriting);
  let charGlobalIndex = 0;

  for (const line of page.lines) {
    for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
      const word = line.words[wIdx];
      const wordVar = variationEngine.getWordVariation(page.pageIndex, line.lineIndex, wIdx);

      let cursorX = word.x;
      let prevExit: [number, number] | null = null;
      let prevChar: string | null = null;

      for (let cIdx = 0; cIdx < word.text.length; cIdx++) {
        const ch = word.text[cIdx];
        const xRatio = Math.min(1, Math.max(0, cursorX / A4_LOGICAL_WIDTH));
        const lineDrift = variationEngine.getLineBaselineDrift(
          page.pageIndex,
          line.lineIndex,
          xRatio
        );

        const charVar = variationEngine.getCharVariation(
          page.pageIndex,
          line.lineIndex,
          charGlobalIndex++,
          handwriting.fontSize
        );

        const baselineY = line.y + wordVar.dy + lineDrift;

        const res = renderHandwrittenGlyph(
          ctx,
          ch,
          cursorX,
          baselineY,
          handwriting,
          charVar,
          prevExit,
          prevChar,
          line.isHeading
        );

        cursorX += res.advanceX;
        prevExit = res.exitPoint;
        prevChar = ch;
      }
    }
  }

  ctx.restore();
  return canvas;
}
