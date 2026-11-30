import { HandwritingSettings } from './types';

export interface CharVariation {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  slantRad: number;
  strokeScale: number;
  alpha: number;
}

export interface WordVariation {
  dy: number;
  spacingScale: number;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible handwriting across previews and exports.
 */
export function createSeededRng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = Math.imul(a ^ (a >>> 15), a | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic hash returning [-1, 1] for integer coordinates.
 */
function hash1D(n: number, seed: number): number {
  let x = (n * 374761393 + seed * 668265263) | 0;
  x = (x ^ (x >> 13)) * 1274126177;
  x = x ^ (x >> 16);
  return ((x & 0x7fffffff) / 0x3fffffff) - 1.0;
}

/**
 * Smooth 1D value noise in [-1, 1] for organic local drift across neighboring glyphs.
 */
function smoothNoise1D(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i, seed);
  const b = hash1D(i + 1, seed);
  return a + (b - a) * u;
}

export class VariationEngine {
  private readonly seed: number;
  private readonly intensity: number;
  private readonly baselineVar: number;
  private readonly legibilityFactor: number;
  private readonly baseSlantRad: number;

  constructor(settings: HandwritingSettings) {
    this.seed = settings.seed;
    // Readability constrains excessive variation so text always remains legible
    this.legibilityFactor = 1.0 - settings.readability * 0.68;
    this.intensity = settings.variationIntensity * (0.35 + 0.65 * this.legibilityFactor);
    this.baselineVar = settings.baselineVariation * (0.3 + 0.7 * this.legibilityFactor);
    this.baseSlantRad = (settings.slant * Math.PI) / 180;
  }

  public getWordVariation(pageIndex: number, lineIndex: number, wordIndex: number): WordVariation {
    const key = pageIndex * 10000 + lineIndex * 200 + wordIndex;
    const wave = smoothNoise1D(key * 0.45, this.seed + 17);
    const dy = wave * this.baselineVar * 1.6;
    const spacingScale = 1 + hash1D(key, this.seed + 31) * this.intensity * 0.14;
    return { dy, spacingScale };
  }

  public getCharVariation(
    pageIndex: number,
    lineIndex: number,
    charGlobalIndex: number,
    fontSize: number
  ): CharVariation {
    const coord = pageIndex * 50000 + lineIndex * 500 + charGlobalIndex;
    const localWave = smoothNoise1D(coord * 0.35, this.seed + 101);
    const microA = hash1D(coord, this.seed + 211);
    const microB = hash1D(coord, this.seed + 307);
    const microC = hash1D(coord, this.seed + 409);
    const microD = hash1D(coord, this.seed + 503);

    const dx = (localWave * 0.45 + microA * 0.55) * this.intensity * (fontSize * 0.045);
    const dy =
      (localWave * 0.65 + microB * 0.35) * this.baselineVar * (fontSize * 0.085);

    const scaleX = 1 + (localWave * 0.3 + microC * 0.7) * this.intensity * 0.09;
    const scaleY = 1 + (localWave * 0.25 + microD * 0.75) * this.intensity * 0.08;

    const slantJitterDeg = (localWave * 0.6 + microA * 0.4) * this.intensity * 4.5;
    const slantRad = this.baseSlantRad + (slantJitterDeg * Math.PI) / 180;

    const strokeScale = 1 + (localWave * 0.5 + microC * 0.5) * this.intensity * 0.18;
    const alpha = Math.max(0.82, Math.min(1, 0.94 + microD * this.intensity * 0.06));

    return {
      dx,
      dy,
      scaleX,
      scaleY,
      slantRad,
      strokeScale,
      alpha,
    };
  }

  public getLineBaselineDrift(pageIndex: number, lineIndex: number, xRatio: number): number {
    // Subtle hand-arc across a line of writing
    const lineSeed = this.seed + pageIndex * 97 + lineIndex * 31;
    const slope = hash1D(lineIndex, lineSeed) * this.baselineVar * 1.8;
    const arc = Math.sin(xRatio * Math.PI) * hash1D(lineIndex + 5, lineSeed) * this.baselineVar * 1.4;
    return slope * xRatio + arc;
  }
}
