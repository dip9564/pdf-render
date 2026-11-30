import { A4_HEIGHT_MM, A4_WIDTH_MM, PaperSettings } from './types';

export const LOGICAL_DPI = 96;
export const MM_TO_PX = LOGICAL_DPI / 25.4;

export const A4_LOGICAL_WIDTH = Math.round(A4_WIDTH_MM * MM_TO_PX); // 794 px
export const A4_LOGICAL_HEIGHT = Math.round(A4_HEIGHT_MM * MM_TO_PX); // 1123 px

export function mmToLogicalPx(mm: number): number {
  return mm * MM_TO_PX;
}

// Cache paper background canvases by settings + target pixel size to avoid regenerating grain
const paperLayerCache = new Map<string, HTMLCanvasElement>();
const MAX_PAPER_CACHE_ENTRIES = 12;

function buildPaperCacheKey(settings: PaperSettings, widthPx: number, heightPx: number): string {
  return `${widthPx}x${heightPx}|${settings.style}|${settings.paperColor}|${settings.lineColor}|${settings.marginLineColor}|${settings.lineSpacingMm}|${settings.marginTopMm}|${settings.marginBottomMm}|${settings.marginLeftMm}|${settings.marginRightMm}|${settings.showMarginLine}|${settings.paperTexture}`;
}

function drawPaperTexture(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number) {
  // Subtle deterministic organic paper grain using a small tileable pattern
  const tileSize = 128;
  const tile = document.createElement('canvas');
  tile.width = tileSize;
  tile.height = tileSize;
  const tctx = tile.getContext('2d');
  if (!tctx) return;

  const imgData = tctx.createImageData(tileSize, tileSize);
  const data = imgData.data;
  let s = 1337;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = (s >>> 24) & 0xff;
    const isDarkSpeck = v < 18;
    const isLightSpeck = v > 238;
    if (isDarkSpeck) {
      data[i] = 120;
      data[i + 1] = 110;
      data[i + 2] = 95;
      data[i + 3] = 10;
    } else if (isLightSpeck) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 14;
    } else {
      data[i + 3] = 0;
    }
  }
  tctx.putImageData(imgData, 0, 0);

  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width / scale, height / scale);
    ctx.restore();
  }
}

export function renderPaperBackgroundToCanvas(
  settings: PaperSettings,
  targetDpi: number = LOGICAL_DPI
): HTMLCanvasElement {
  const scale = targetDpi / LOGICAL_DPI;
  const widthPx = Math.round(A4_LOGICAL_WIDTH * scale);
  const heightPx = Math.round(A4_LOGICAL_HEIGHT * scale);

  const key = buildPaperCacheKey(settings, widthPx, heightPx);
  const cached = paperLayerCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  ctx.save();
  ctx.scale(scale, scale);

  // Base paper fill
  ctx.fillStyle = settings.paperColor;
  ctx.fillRect(0, 0, A4_LOGICAL_WIDTH, A4_LOGICAL_HEIGHT);

  const topPx = mmToLogicalPx(settings.marginTopMm);
  const bottomLimitPx = A4_LOGICAL_HEIGHT - mmToLogicalPx(settings.marginBottomMm);
  const leftPx = mmToLogicalPx(settings.marginLeftMm);
  const rightLimitPx = A4_LOGICAL_WIDTH - mmToLogicalPx(settings.marginRightMm);
  const lineStepPx = mmToLogicalPx(settings.lineSpacingMm);

  ctx.lineWidth = 0.8;

  if (settings.style === 'ruled' || settings.style === 'notebook') {
    ctx.strokeStyle = settings.lineColor;

    // Notebook top double header rule
    if (settings.style === 'notebook') {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, topPx - 4);
      ctx.lineTo(A4_LOGICAL_WIDTH, topPx - 4);
      ctx.moveTo(0, topPx);
      ctx.lineTo(A4_LOGICAL_WIDTH, topPx);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    for (let y = topPx + lineStepPx; y <= bottomLimitPx + 1; y += lineStepPx) {
      ctx.moveTo(0, y);
      ctx.lineTo(A4_LOGICAL_WIDTH, y);
    }
    ctx.stroke();

    // Subtle 3-hole punch marks on notebook paper
    if (settings.style === 'notebook') {
      const holeX = mmToLogicalPx(8.5);
      const holeYs = [
        A4_LOGICAL_HEIGHT * 0.16,
        A4_LOGICAL_HEIGHT * 0.5,
        A4_LOGICAL_HEIGHT * 0.84,
      ];
      ctx.save();
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 0.7;
      for (const hy of holeYs) {
        ctx.beginPath();
        ctx.arc(holeX, hy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (settings.style === 'grid') {
    ctx.strokeStyle = settings.lineColor;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    for (let y = topPx; y <= bottomLimitPx + 1; y += lineStepPx) {
      ctx.moveTo(leftPx, y);
      ctx.lineTo(rightLimitPx, y);
    }
    for (let x = leftPx; x <= rightLimitPx + 1; x += lineStepPx) {
      ctx.moveTo(x, topPx);
      ctx.lineTo(x, bottomLimitPx);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else if (settings.style === 'dotted') {
    ctx.fillStyle = settings.lineColor;
    for (let y = topPx; y <= bottomLimitPx + 1; y += lineStepPx) {
      for (let x = leftPx; x <= rightLimitPx + 1; x += lineStepPx) {
        ctx.beginPath();
        ctx.arc(x, y, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Vertical margin line
  if (settings.showMarginLine && settings.style !== 'grid' && settings.style !== 'dotted') {
    const marginRuleX = Math.max(mmToLogicalPx(8), leftPx - mmToLogicalPx(3));
    ctx.strokeStyle = settings.marginLineColor;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(marginRuleX, 0);
    ctx.lineTo(marginRuleX, A4_LOGICAL_HEIGHT);
    ctx.stroke();
  }

  ctx.restore();

  if (settings.paperTexture) {
    drawPaperTexture(ctx, widthPx, heightPx, scale);
  }

  if (paperLayerCache.size >= MAX_PAPER_CACHE_ENTRIES) {
    const firstKey = paperLayerCache.keys().next().value;
    if (firstKey) paperLayerCache.delete(firstKey);
  }
  paperLayerCache.set(key, canvas);

  return canvas;
}
