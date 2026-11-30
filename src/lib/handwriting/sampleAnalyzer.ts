import { createWorker } from 'tesseract.js';
import { PreprocessedSample } from './samplePreprocessor';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  HandwritingSettings,
  HandwritingStyle,
  PaperSettings,
  WritingAlignment,
} from './types';

export interface SampleAnalysisResult {
  avgWritingSizePx: number;
  avgLineSpacingMm: number;
  textSlantDeg: number;
  charSpacingPx: number;
  wordSpacingPx: number;
  alignment: WritingAlignment;
  strokeAppearance: 'Fine' | 'Medium' | 'Bold';
  strokeThickness: number;
  inkColor: string;
  paperColor: string;
  hasRuledLines: boolean;
  marginsMm: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  writingDensityPct: number;
  ocrReadability: number; // 0-100
  ocrSampleSnippet: string;
  suggestedStyle: HandwritingStyle;
}

export interface GenericStyleProfile {
  style: HandwritingStyle;
  writingSize: number;
  slant: number;
  charSpacing: number;
  wordSpacing: number;
  lineSpacingMm: number;
  strokeWidth: number;
  inkColor: string;
  paperColor: string;
  useRuledPaper: boolean;
  alignment: WritingAlignment;
  readability: number; // 0 to 1
  marginsMm: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

interface DetectedLineBand {
  yStart: number;
  yEnd: number;
  xStart: number;
  xEnd: number;
}

function detectTextLineBands(sample: PreprocessedSample): DetectedLineBand[] {
  const { width, height, inkMask, writingBounds } = sample;
  const rowCounts = new Int32Array(height);

  for (let y = writingBounds.minY; y <= writingBounds.maxY; y++) {
    let count = 0;
    for (let x = writingBounds.minX; x <= writingBounds.maxX; x++) {
      if (inkMask[y * width + x] === 1) count++;
    }
    rowCounts[y] = count;
  }

  const activeThreshold = Math.max(4, Math.round((writingBounds.maxX - writingBounds.minX) * 0.012));
  const bands: DetectedLineBand[] = [];
  let inBand = false;
  let yStart = 0;

  for (let y = writingBounds.minY; y <= writingBounds.maxY; y++) {
    const isLine = rowCounts[y] >= activeThreshold;
    if (isLine && !inBand) {
      inBand = true;
      yStart = y;
    } else if (!isLine && inBand) {
      inBand = false;
      if (y - yStart >= 6) {
        bands.push({ yStart, yEnd: y - 1, xStart: width, xEnd: 0 });
      }
    }
  }
  if (inBand && writingBounds.maxY - yStart >= 6) {
    bands.push({ yStart, yEnd: writingBounds.maxY, xStart: width, xEnd: 0 });
  }

  // Compute xStart/xEnd per band
  for (const band of bands) {
    for (let y = band.yStart; y <= band.yEnd; y++) {
      for (let x = writingBounds.minX; x <= writingBounds.maxX; x++) {
        if (inkMask[y * width + x] === 1) {
          if (x < band.xStart) band.xStart = x;
          if (x > band.xEnd) band.xEnd = x;
        }
      }
    }
  }

  return bands.filter((b) => b.xEnd > b.xStart);
}

function estimateSlantAngle(sample: PreprocessedSample, bands: DetectedLineBand[]): number {
  const { width, inkMask } = sample;
  let bestAngle = 0;
  let bestScore = -1;

  for (let deg = -14; deg <= 18; deg += 2) {
    const tanA = Math.tan((deg * Math.PI) / 180);
    let score = 0;

    for (let bIdx = 0; bIdx < Math.min(bands.length, 10); bIdx++) {
      const band = bands[bIdx];
      const h = band.yEnd - band.yStart + 1;
      const colProj = new Float32Array(band.xEnd - band.xStart + 20);

      for (let y = band.yStart; y <= band.yEnd; y++) {
        const dy = y - band.yStart;
        const shift = Math.round((h - dy) * tanA);
        for (let x = band.xStart; x <= band.xEnd; x += 2) {
          if (inkMask[y * width + x] === 1) {
            const sx = x - band.xStart + shift + 10;
            if (sx >= 0 && sx < colProj.length) colProj[sx] += 1;
          }
        }
      }
      for (let i = 0; i < colProj.length; i++) {
        score += colProj[i] * colProj[i];
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestAngle = deg;
    }
  }

  return bestAngle;
}

function estimateSpacingsAndStroke(
  sample: PreprocessedSample,
  bands: DetectedLineBand[]
): { charSpacingPx: number; wordSpacingPx: number; avgRunWidth: number } {
  const { width, inkMask } = sample;
  const gapLengths: number[] = [];
  const runLengths: number[] = [];

  for (let bIdx = 0; bIdx < Math.min(bands.length, 12); bIdx++) {
    const band = bands[bIdx];
    const midY = Math.round((band.yStart + band.yEnd) * 0.5);
    let inInk = false;
    let runStart = band.xStart;
    let gapStart = band.xStart;

    for (let x = band.xStart; x <= band.xEnd; x++) {
      const hasInk =
        inkMask[midY * width + x] === 1 ||
        inkMask[(midY - 2) * width + x] === 1 ||
        inkMask[(midY + 2) * width + x] === 1;

      if (hasInk && !inInk) {
        inInk = true;
        const gap = x - gapStart;
        if (gap >= 2 && gap < 80) gapLengths.push(gap);
        runStart = x;
      } else if (!hasInk && inInk) {
        inInk = false;
        const run = x - runStart;
        if (run >= 1 && run < 20) runLengths.push(run);
        gapStart = x;
      }
    }
  }

  const sortedGaps = [...gapLengths].sort((a, b) => a - b);
  const smallGaps = sortedGaps.filter((g) => g <= 9);
  const wordGaps = sortedGaps.filter((g) => g > 9);

  const avgSmall =
    smallGaps.length > 0
      ? smallGaps.reduce((a, b) => a + b, 0) / smallGaps.length
      : 3.5;
  const avgWord =
    wordGaps.length > 0
      ? wordGaps.reduce((a, b) => a + b, 0) / wordGaps.length
      : 14;
  const avgRun =
    runLengths.length > 0
      ? runLengths.reduce((a, b) => a + b, 0) / runLengths.length
      : 2.6;

  return {
    charSpacingPx: Math.max(-0.5, Math.min(4.5, Number(((avgSmall - 3) * 0.45).toFixed(1)))),
    wordSpacingPx: Math.max(5, Math.min(16, Number((avgWord * 0.55).toFixed(1)))),
    avgRunWidth: avgRun,
  };
}

function estimateAlignment(
  bands: DetectedLineBand[],
  pageWidth: number
): WritingAlignment {
  if (bands.length < 2) return 'left';
  const lefts = bands.map((b) => b.xStart);
  const centers = bands.map((b) => (b.xStart + b.xEnd) * 0.5);
  const rights = bands.map((b) => b.xEnd);

  const variance = (arr: number[]) => {
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    return arr.reduce((sum, v) => sum + (v - mean) ** 2, 0) / arr.length;
  };

  const varLeft = variance(lefts);
  const varCenter = variance(centers);
  const varRight = variance(rights);

  if (varCenter < varLeft * 0.55 && varCenter < varRight * 0.55) {
    const meanCenter = centers.reduce((a, b) => a + b, 0) / centers.length;
    if (Math.abs(meanCenter - pageWidth * 0.5) < pageWidth * 0.12) {
      return 'center';
    }
  }
  if (varRight < varLeft * 0.45) {
    return 'right';
  }
  return 'left';
}

export async function analyzeHandwritingSamples(
  samples: PreprocessedSample[],
  onProgress?: (status: string) => void
): Promise<SampleAnalysisResult> {
  if (samples.length === 0) {
    throw new Error('Please upload at least one handwriting sample page.');
  }

  onProgress?.('Measuring line geometry, slant, and spacing...');

  let totalBandHeight = 0;
  let totalBandCount = 0;
  const lineSpacingsMm: number[] = [];
  const slantAngles: number[] = [];
  const charSpacings: number[] = [];
  const wordSpacings: number[] = [];
  const runWidths: number[] = [];
  const alignments: WritingAlignment[] = [];
  const densities: number[] = [];
  const marginsTop: number[] = [];
  const marginsBottom: number[] = [];
  const marginsLeft: number[] = [];
  const marginsRight: number[] = [];

  for (const sample of samples) {
    const bands = detectTextLineBands(sample);
    for (const b of bands) {
      totalBandHeight += b.yEnd - b.yStart + 1;
      totalBandCount++;
    }

    if (sample.ruledLineSpacingPx) {
      lineSpacingsMm.push((sample.ruledLineSpacingPx / sample.height) * A4_HEIGHT_MM);
    } else if (bands.length >= 2) {
      for (let i = 1; i < bands.length; i++) {
        const centerDist =
          (bands[i].yStart + bands[i].yEnd) * 0.5 -
          (bands[i - 1].yStart + bands[i - 1].yEnd) * 0.5;
        if (centerDist > 10 && centerDist < 120) {
          lineSpacingsMm.push((centerDist / sample.height) * A4_HEIGHT_MM);
        }
      }
    }

    slantAngles.push(estimateSlantAngle(sample, bands));
    const sp = estimateSpacingsAndStroke(sample, bands);
    charSpacings.push(sp.charSpacingPx);
    wordSpacings.push(sp.wordSpacingPx);
    runWidths.push(sp.avgRunWidth);
    alignments.push(estimateAlignment(bands, sample.width));

    // Density within writing bounds
    let inkCount = 0;
    const wb = sample.writingBounds;
    const area = Math.max(1, (wb.maxX - wb.minX + 1) * (wb.maxY - wb.minY + 1));
    for (let y = wb.minY; y <= wb.maxY; y++) {
      for (let x = wb.minX; x <= wb.maxX; x++) {
        if (sample.inkMask[y * sample.width + x] === 1) inkCount++;
      }
    }
    densities.push((inkCount / area) * 100);

    marginsTop.push(Math.max(10, Math.min(40, (wb.minY / sample.height) * A4_HEIGHT_MM)));
    marginsBottom.push(
      Math.max(10, Math.min(40, ((sample.height - wb.maxY) / sample.height) * A4_HEIGHT_MM))
    );
    marginsLeft.push(Math.max(10, Math.min(45, (wb.minX / sample.width) * A4_WIDTH_MM)));
    marginsRight.push(
      Math.max(10, Math.min(40, ((sample.width - wb.maxX) / sample.width) * A4_WIDTH_MM))
    );
  }

  const avg = (arr: number[], fallback: number) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : fallback;

  const avgBandPx = totalBandCount > 0 ? totalBandHeight / totalBandCount : 24;
  const normalizedFontSize = Math.max(
    14.5,
    Math.min(26, Number((avgBandPx * 0.78).toFixed(1)))
  );

  const avgLineSpacingMm = Math.max(
    6.5,
    Math.min(13.5, Number(avg(lineSpacingsMm, 8.5).toFixed(1)))
  );
  const textSlantDeg = Math.round(avg(slantAngles, 4));
  const charSpacingPx = Number(avg(charSpacings, 0.4).toFixed(1));
  const wordSpacingPx = Number(avg(wordSpacings, 7.5).toFixed(1));
  const avgRun = avg(runWidths, 2.6);

  const strokeThickness = Math.max(0.7, Math.min(2.0, Number((avgRun / 2.4).toFixed(2))));
  const strokeAppearance: 'Fine' | 'Medium' | 'Bold' =
    strokeThickness < 0.95 ? 'Fine' : strokeThickness > 1.3 ? 'Bold' : 'Medium';

  const primary = samples[0];
  const hasRuledLines = samples.some((s) => s.hasRuledLines);

  // Suggest generic style from slant + spacing
  let suggestedStyle: HandwritingStyle = 'semi-cursive';
  if (Math.abs(textSlantDeg) <= 2 && charSpacingPx >= 0.8) {
    suggestedStyle = hasRuledLines ? 'school-print' : 'print';
  } else if (textSlantDeg >= 9) {
    suggestedStyle = 'cursive';
  } else if (strokeAppearance === 'Fine' && charSpacingPx >= 0.4) {
    suggestedStyle = 'neat-script';
  }

  // OCR readability check using existing tesseract.js dependency
  onProgress?.('Evaluating OCR readability...');
  let ocrReadability = 78;
  let ocrSampleSnippet = '';
  try {
    const worker = await createWorker('eng');
    try {
      const { data } = await worker.recognize(primary.preprocessedDataUrl);
      ocrReadability = Math.max(15, Math.min(99, Math.round(data.confidence || 75)));
      ocrSampleSnippet = (data.text || '').trim().slice(0, 140);
    } finally {
      await worker.terminate();
    }
  } catch {
    ocrReadability = 75;
  }

  return {
    avgWritingSizePx: normalizedFontSize,
    avgLineSpacingMm,
    textSlantDeg,
    charSpacingPx,
    wordSpacingPx,
    alignment: alignments[0] ?? 'left',
    strokeAppearance,
    strokeThickness,
    inkColor: primary.inkColor,
    paperColor: primary.paperColor,
    hasRuledLines,
    marginsMm: {
      top: Math.round(avg(marginsTop, 20)),
      bottom: Math.round(avg(marginsBottom, 18)),
      left: Math.round(avg(marginsLeft, 22)),
      right: Math.round(avg(marginsRight, 16)),
    },
    writingDensityPct: Number(avg(densities, 8.5).toFixed(1)),
    ocrReadability,
    ocrSampleSnippet,
    suggestedStyle,
  };
}

export function createStyleProfileFromAnalysis(
  analysis: SampleAnalysisResult
): GenericStyleProfile {
  return {
    style: analysis.suggestedStyle,
    writingSize: analysis.avgWritingSizePx,
    slant: analysis.textSlantDeg,
    charSpacing: analysis.charSpacingPx,
    wordSpacing: analysis.wordSpacingPx,
    lineSpacingMm: analysis.avgLineSpacingMm,
    strokeWidth: analysis.strokeThickness,
    inkColor: analysis.inkColor,
    paperColor: analysis.paperColor,
    useRuledPaper: analysis.hasRuledLines,
    alignment: analysis.alignment,
    readability: Math.max(0.55, Math.min(0.95, Number((analysis.ocrReadability / 100).toFixed(2)))),
    marginsMm: { ...analysis.marginsMm },
  };
}

export function mapStyleProfileToRendererSettings(profile: GenericStyleProfile): {
  handwriting: Partial<HandwritingSettings>;
  paper: Partial<PaperSettings>;
} {
  return {
    handwriting: {
      style: profile.style,
      fontSize: profile.writingSize,
      slant: profile.slant,
      letterSpacing: profile.charSpacing,
      wordSpacing: profile.wordSpacing,
      lineSpacing: Math.max(1.2, Math.min(2.2, Number((profile.lineSpacingMm / 6.0).toFixed(2)))),
      strokeThickness: profile.strokeWidth,
      inkColor: profile.inkColor,
      alignment: profile.alignment,
      readability: profile.readability,
    },
    paper: {
      style: profile.useRuledPaper ? 'ruled' : 'plain',
      paperColor: profile.paperColor,
      lineSpacingMm: profile.lineSpacingMm,
      marginTopMm: profile.marginsMm.top,
      marginBottomMm: profile.marginsMm.bottom,
      marginLeftMm: profile.marginsMm.left,
      marginRightMm: profile.marginsMm.right,
    },
  };
}
