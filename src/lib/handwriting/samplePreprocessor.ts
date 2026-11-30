import { pdfjsLib } from '@/lib/pdfWorker';
import { generateId, readFileAsArrayBuffer } from '@/lib/utils';

export interface WritingBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PreprocessedSample {
  id: string;
  fileName: string;
  pageNumber: number;
  sourceType: 'image' | 'pdf';
  originalDataUrl: string;
  preprocessedDataUrl: string;
  width: number;
  height: number;
  skewAngleDeg: number;
  paperColor: string;
  inkColor: string;
  hasRuledLines: boolean;
  ruledLineSpacingPx: number | null;
  writingBounds: WritingBounds;
  /** Binary foreground ink mask (1 = ink, 0 = background) at processed resolution */
  inkMask: Uint8Array;
}

const MAX_PROCESS_WIDTH = 1000;

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function createScaledCanvasFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number
): HTMLCanvasElement {
  const scale = srcW > MAX_PROCESS_WIDTH ? MAX_PROCESS_WIDTH / srcW : 1;
  const w = Math.max(100, Math.round(srcW * scale));
  const h = Math.max(100, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

/**
 * Estimates skew angle in [-8, +8] degrees by maximizing horizontal row projection variance
 * on a downsampled ink map.
 */
function estimateSkewAngle(
  inkMask: Uint8Array,
  width: number,
  height: number
): number {
  const step = Math.max(2, Math.floor(width / 260));
  const sw = Math.floor(width / step);
  const sh = Math.floor(height / step);

  let bestAngle = 0;
  let bestScore = -1;

  for (let angleDeg = -8; angleDeg <= 8; angleDeg += 0.5) {
    const rad = (angleDeg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const cx = sw * 0.5;
    const cy = sh * 0.5;

    const rowCounts = new Float32Array(sh);
    for (let y = 0; y < sh; y++) {
      const origY = y * step;
      for (let x = 0; x < sw; x++) {
        const origX = x * step;
        if (inkMask[origY * width + origX] === 1) {
          const ry = Math.round((x - cx) * sinA + (y - cy) * cosA + cy);
          if (ry >= 0 && ry < sh) {
            rowCounts[ry] += 1;
          }
        }
      }
    }

    let score = 0;
    for (let y = 0; y < sh; y++) {
      score += rowCounts[y] * rowCounts[y];
    }

    if (score > bestScore) {
      bestScore = score;
      bestAngle = angleDeg;
    }
  }

  return Math.abs(bestAngle) < 0.5 ? 0 : -bestAngle;
}

/**
 * Detects dark outer borders (camera/scanner frame) and returns a tight paper crop box.
 */
function detectPaperBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number
): WritingBounds {
  const sampleRowBright = (y: number) => {
    let sum = 0;
    let count = 0;
    for (let x = Math.floor(width * 0.15); x < Math.floor(width * 0.85); x += 8) {
      const idx = (y * width + x) * 4;
      sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      count++;
    }
    return count > 0 ? sum / count : 255;
  };

  const sampleColBright = (x: number) => {
    let sum = 0;
    let count = 0;
    for (let y = Math.floor(height * 0.15); y < Math.floor(height * 0.85); y += 8) {
      const idx = (y * width + x) * 4;
      sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      count++;
    }
    return count > 0 ? sum / count : 255;
  };

  const centerBright = sampleRowBright(Math.floor(height * 0.5));
  const darkCutoff = Math.min(130, centerBright * 0.62);

  let minY = 0;
  while (minY < height * 0.15 && sampleRowBright(minY) < darkCutoff) minY += 2;
  let maxY = height - 1;
  while (maxY > height * 0.85 && sampleRowBright(maxY) < darkCutoff) maxY -= 2;

  let minX = 0;
  while (minX < width * 0.15 && sampleColBright(minX) < darkCutoff) minX += 2;
  let maxX = width - 1;
  while (maxX > width * 0.85 && sampleColBright(maxX) < darkCutoff) maxX -= 2;

  return { minX, minY, maxX, maxY };
}

function rotateCanvas(source: HTMLCanvasElement, angleDeg: number): HTMLCanvasElement {
  if (Math.abs(angleDeg) < 0.4) return source;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function processSampleCanvas(
  rawCanvas: HTMLCanvasElement,
  fileName: string,
  pageNumber: number,
  sourceType: 'image' | 'pdf'
): PreprocessedSample {
  const originalDataUrl = rawCanvas.toDataURL('image/png');
  const rawCtx = rawCanvas.getContext('2d')!;
  const rawImg = rawCtx.getImageData(0, 0, rawCanvas.width, rawCanvas.height);

  // 1. Paper bounds / border trim
  const paperBox = detectPaperBounds(rawImg.data, rawCanvas.width, rawCanvas.height);
  const cropW = Math.max(100, paperBox.maxX - paperBox.minX + 1);
  const cropH = Math.max(100, paperBox.maxY - paperBox.minY + 1);

  let workCanvas = document.createElement('canvas');
  workCanvas.width = cropW;
  workCanvas.height = cropH;
  const workCtx = workCanvas.getContext('2d')!;
  workCtx.drawImage(rawCanvas, paperBox.minX, paperBox.minY, cropW, cropH, 0, 0, cropW, cropH);

  // 2. Quick initial ink mask for skew estimation
  const initData = workCtx.getImageData(0, 0, cropW, cropH).data;
  const initMask = new Uint8Array(cropW * cropH);
  for (let i = 0; i < cropW * cropH; i++) {
    const idx = i * 4;
    const lum = 0.299 * initData[idx] + 0.587 * initData[idx + 1] + 0.114 * initData[idx + 2];
    if (lum < 175) initMask[i] = 1;
  }

  const skewAngleDeg = estimateSkewAngle(initMask, cropW, cropH);
  if (skewAngleDeg !== 0) {
    workCanvas = rotateCanvas(workCanvas, skewAngleDeg);
  }

  const w = workCanvas.width;
  const h = workCanvas.height;
  const ctx = workCanvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 3. Background illumination normalization (coarse 16x16 grid local max)
  const gridSize = 16;
  const gw = Math.ceil(w / gridSize);
  const gh = Math.ceil(h / gridSize);
  const localBg = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let maxLum = 160;
      const yEnd = Math.min(h, (gy + 1) * gridSize);
      const xEnd = Math.min(w, (gx + 1) * gridSize);
      for (let y = gy * gridSize; y < yEnd; y += 2) {
        for (let x = gx * gridSize; x < xEnd; x += 2) {
          const idx = (y * w + x) * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          if (lum > maxLum) maxLum = lum;
        }
      }
      localBg[gy * gw + gx] = maxLum;
    }
  }

  const normGray = new Uint8Array(w * h);
  const bgColorsR: number[] = [];
  const bgColorsG: number[] = [];
  const bgColorsB: number[] = [];

  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor(y / gridSize));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.floor(x / gridSize));
      const bg = localBg[gy * gw + gx];
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      // Normalize & stretch contrast
      const norm = Math.max(0, Math.min(255, Math.round((lum / Math.max(120, bg)) * 248)));
      normGray[y * w + x] = norm;

      if (norm > 228 && (x + y) % 19 === 0) {
        bgColorsR.push(data[idx]);
        bgColorsG.push(data[idx + 1]);
        bgColorsB.push(data[idx + 2]);
      }
    }
  }

  // 4. Adaptive ink threshold + 3x3 despeckle noise reduction
  const rawInkMask = new Uint8Array(w * h);
  const inkColorsR: number[] = [];
  const inkColorsG: number[] = [];
  const inkColorsB: number[] = [];

  for (let i = 0; i < w * h; i++) {
    if (normGray[i] < 192) {
      rawInkMask[i] = 1;
    }
  }

  const cleanMask = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      if (rawInkMask[pos] === 1) {
        const neighbors =
          rawInkMask[pos - 1] +
          rawInkMask[pos + 1] +
          rawInkMask[pos - w] +
          rawInkMask[pos + w];
        if (neighbors >= 1) {
          cleanMask[pos] = 1;
          if (normGray[pos] < 155 && (x + y) % 7 === 0) {
            const idx = pos * 4;
            inkColorsR.push(data[idx]);
            inkColorsG.push(data[idx + 1]);
            inkColorsB.push(data[idx + 2]);
          }
        }
      }
    }
  }

  // 5. Ruled-line detection (rows with >55% horizontal span of light/medium strokes)
  const rowCounts = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let c = 0;
    for (let x = 0; x < w; x++) {
      if (cleanMask[y * w + x] === 1) c++;
    }
    rowCounts[y] = c;
  }

  const ruledLineYs: number[] = [];
  const ruledThreshold = w * 0.52;
  for (let y = 4; y < h - 4; y++) {
    if (rowCounts[y] > ruledThreshold && rowCounts[y] >= rowCounts[y - 1] && rowCounts[y] >= rowCounts[y + 1]) {
      if (ruledLineYs.length === 0 || y - ruledLineYs[ruledLineYs.length - 1] > 12) {
        ruledLineYs.push(y);
      }
    }
  }

  const hasRuledLines = ruledLineYs.length >= 4;
  let ruledLineSpacingPx: number | null = null;
  if (hasRuledLines) {
    const diffs: number[] = [];
    for (let i = 1; i < ruledLineYs.length; i++) {
      diffs.push(ruledLineYs[i] - ruledLineYs[i - 1]);
    }
    diffs.sort((a, b) => a - b);
    ruledLineSpacingPx = diffs[Math.floor(diffs.length / 2)];
  }

  // 6. Render clean preprocessed preview canvas (normalized paper + crisp ink)
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const outData = outImg.data;

  for (let i = 0; i < w * h; i++) {
    const v = cleanMask[i] === 1 ? Math.min(180, normGray[i]) : 252;
    const idx = i * 4;
    outData[idx] = v;
    outData[idx + 1] = v;
    outData[idx + 2] = v;
    outData[idx + 3] = 255;
  }
  outCtx.putImageData(outImg, 0, 0);

  // 7. Writing region bounding box
  let wMinX = w;
  let wMinY = h;
  let wMaxX = 0;
  let wMaxY = 0;
  for (let y = Math.floor(h * 0.02); y < Math.floor(h * 0.98); y++) {
    for (let x = Math.floor(w * 0.02); x < Math.floor(w * 0.98); x++) {
      if (cleanMask[y * w + x] === 1) {
        if (x < wMinX) wMinX = x;
        if (x > wMaxX) wMaxX = x;
        if (y < wMinY) wMinY = y;
        if (y > wMaxY) wMaxY = y;
      }
    }
  }
  if (wMinX >= wMaxX || wMinY >= wMaxY) {
    wMinX = Math.round(w * 0.1);
    wMaxX = Math.round(w * 0.9);
    wMinY = Math.round(h * 0.1);
    wMaxY = Math.round(h * 0.9);
  }

  const median = (arr: number[], fallback: number) => {
    if (arr.length === 0) return fallback;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const paperColor = rgbToHex(
    median(bgColorsR, 255),
    median(bgColorsG, 253),
    median(bgColorsB, 248)
  );
  const inkColor = rgbToHex(
    median(inkColorsR, 30),
    median(inkColorsG, 58),
    median(inkColorsB, 138)
  );

  return {
    id: generateId(),
    fileName,
    pageNumber,
    sourceType,
    originalDataUrl,
    preprocessedDataUrl: outCanvas.toDataURL('image/png'),
    width: w,
    height: h,
    skewAngleDeg,
    paperColor,
    inkColor,
    hasRuledLines,
    ruledLineSpacingPx,
    writingBounds: { minX: wMinX, minY: wMinY, maxX: wMaxX, maxY: wMaxY },
    inkMask: cleanMask,
  };
}

export async function preprocessUploadedSamples(
  files: File[],
  onProgress?: (message: string) => void
): Promise<PreprocessedSample[]> {
  const results: PreprocessedSample[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';

    if (isPdf) {
      onProgress?.(`Rendering PDF pages from ${file.name}...`);
      const buffer = await readFileAsArrayBuffer(file);
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
      const pagesToProcess = Math.min(pdf.numPages, 8);

      for (let p = 1; p <= pagesToProcess; p++) {
        onProgress?.(`Preprocessing ${file.name} (page ${p}/${pagesToProcess})...`);
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d')!;
        await page.render({ canvasContext: ctx, viewport }).promise;

        const scaled = createScaledCanvasFromSource(canvas, canvas.width, canvas.height);
        results.push(processSampleCanvas(scaled, file.name, p, 'pdf'));
        await new Promise((r) => setTimeout(r, 0));
      }
      await pdf.destroy();
    } else {
      onProgress?.(`Preprocessing ${file.name}...`);
      const img = await loadImageElement(file);
      const scaled = createScaledCanvasFromSource(img, img.naturalWidth, img.naturalHeight);
      results.push(processSampleCanvas(scaled, file.name, 1, 'image'));
    }
  }

  return results;
}
