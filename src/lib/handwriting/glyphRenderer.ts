import { HandwritingSettings, HandwritingStyle } from './types';
import { CharVariation } from './variationEngine';

export interface StrokeCommand {
  cmd: 'M' | 'L' | 'Q' | 'C';
  pts: number[];
}

export interface GlyphDef {
  width: number; // Relative to fontSize (0.25 - 0.95)
  strokes: StrokeCommand[][];
  entry?: [number, number]; // Normalized [x, y] for cursive connector in
  exit?: [number, number]; // Normalized [x, y] for cursive connector out
  connectable?: boolean;
}

// Coordinate system:
// y = 0.14 (cap height / ascender), y = 0.36 (x-height), y = 0.72 (baseline), y = 0.95 (descender)
const BASE_GLYPHS: Record<string, GlyphDef> = {
  // Lowercase a-z
  a: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.54],
    exit: [0.88, 0.68],
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.42] },
        { cmd: 'C', pts: [0.56, 0.32, 0.18, 0.36, 0.16, 0.56] },
        { cmd: 'C', pts: [0.14, 0.73, 0.54, 0.76, 0.76, 0.58] },
        { cmd: 'L', pts: [0.78, 0.38] },
        { cmd: 'C', pts: [0.76, 0.54, 0.76, 0.66, 0.86, 0.71] },
      ],
    ],
  },
  b: {
    width: 0.56,
    connectable: true,
    entry: [0.08, 0.62],
    exit: [0.82, 0.62],
    strokes: [
      [
        { cmd: 'M', pts: [0.24, 0.12] },
        { cmd: 'C', pts: [0.22, 0.34, 0.22, 0.54, 0.22, 0.71] },
        { cmd: 'C', pts: [0.24, 0.44, 0.78, 0.36, 0.80, 0.56] },
        { cmd: 'C', pts: [0.82, 0.73, 0.34, 0.76, 0.22, 0.67] },
      ],
    ],
  },
  c: {
    width: 0.48,
    connectable: true,
    entry: [0.06, 0.55],
    exit: [0.86, 0.65],
    strokes: [
      [
        { cmd: 'M', pts: [0.80, 0.44] },
        { cmd: 'C', pts: [0.64, 0.32, 0.20, 0.35, 0.18, 0.56] },
        { cmd: 'C', pts: [0.16, 0.74, 0.62, 0.76, 0.84, 0.65] },
      ],
    ],
  },
  d: {
    width: 0.58,
    connectable: true,
    entry: [0.06, 0.55],
    exit: [0.90, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.74, 0.43] },
        { cmd: 'C', pts: [0.54, 0.32, 0.16, 0.37, 0.16, 0.56] },
        { cmd: 'C', pts: [0.16, 0.74, 0.56, 0.75, 0.74, 0.58] },
      ],
      [
        { cmd: 'M', pts: [0.76, 0.12] },
        { cmd: 'C', pts: [0.75, 0.36, 0.74, 0.58, 0.86, 0.71] },
      ],
    ],
  },
  e: {
    width: 0.50,
    connectable: true,
    entry: [0.06, 0.56],
    exit: [0.88, 0.64],
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.54] },
        { cmd: 'C', pts: [0.46, 0.53, 0.78, 0.51, 0.78, 0.43] },
        { cmd: 'C', pts: [0.78, 0.33, 0.22, 0.34, 0.18, 0.55] },
        { cmd: 'C', pts: [0.16, 0.73, 0.62, 0.76, 0.86, 0.64] },
      ],
    ],
  },
  f: {
    width: 0.40,
    connectable: true,
    entry: [0.08, 0.54],
    exit: [0.84, 0.52],
    strokes: [
      [
        { cmd: 'M', pts: [0.74, 0.16] },
        { cmd: 'C', pts: [0.60, 0.08, 0.40, 0.14, 0.42, 0.38] },
        { cmd: 'L', pts: [0.40, 0.76] },
        { cmd: 'C', pts: [0.39, 0.88, 0.30, 0.94, 0.20, 0.88] },
      ],
      [
        { cmd: 'M', pts: [0.18, 0.44] },
        { cmd: 'Q', pts: [0.46, 0.42, 0.78, 0.44] },
      ],
    ],
  },
  g: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.54],
    exit: [0.84, 0.68],
    strokes: [
      [
        { cmd: 'M', pts: [0.74, 0.43] },
        { cmd: 'C', pts: [0.54, 0.32, 0.18, 0.37, 0.18, 0.55] },
        { cmd: 'C', pts: [0.18, 0.72, 0.56, 0.74, 0.74, 0.57] },
        { cmd: 'L', pts: [0.76, 0.39] },
        { cmd: 'C', pts: [0.75, 0.64, 0.76, 0.88, 0.54, 0.95] },
        { cmd: 'C', pts: [0.34, 0.99, 0.20, 0.90, 0.28, 0.80] },
      ],
    ],
  },
  h: {
    width: 0.56,
    connectable: true,
    entry: [0.08, 0.62],
    exit: [0.90, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.12] },
        { cmd: 'C', pts: [0.21, 0.34, 0.20, 0.56, 0.20, 0.72] },
        { cmd: 'C', pts: [0.24, 0.45, 0.74, 0.34, 0.78, 0.54] },
        { cmd: 'C', pts: [0.80, 0.64, 0.78, 0.70, 0.88, 0.70] },
      ],
    ],
  },
  i: {
    width: 0.28,
    connectable: true,
    entry: [0.08, 0.58],
    exit: [0.86, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.44, 0.39] },
        { cmd: 'C', pts: [0.43, 0.53, 0.42, 0.68, 0.78, 0.70] },
      ],
      [
        { cmd: 'M', pts: [0.44, 0.23] },
        { cmd: 'L', pts: [0.47, 0.26] },
      ],
    ],
  },
  j: {
    width: 0.34,
    connectable: true,
    entry: [0.10, 0.58],
    exit: [0.80, 0.68],
    strokes: [
      [
        { cmd: 'M', pts: [0.56, 0.39] },
        { cmd: 'C', pts: [0.55, 0.62, 0.56, 0.86, 0.38, 0.94] },
        { cmd: 'C', pts: [0.24, 0.98, 0.14, 0.90, 0.22, 0.82] },
      ],
      [
        { cmd: 'M', pts: [0.56, 0.23] },
        { cmd: 'L', pts: [0.59, 0.26] },
      ],
    ],
  },
  k: {
    width: 0.52,
    connectable: true,
    entry: [0.08, 0.62],
    exit: [0.88, 0.70],
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.12] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.74, 0.39] },
        { cmd: 'Q', pts: [0.48, 0.52, 0.23, 0.57] },
        { cmd: 'C', pts: [0.46, 0.58, 0.66, 0.68, 0.86, 0.71] },
      ],
    ],
  },
  l: {
    width: 0.28,
    connectable: true,
    entry: [0.08, 0.60],
    exit: [0.86, 0.70],
    strokes: [
      [
        { cmd: 'M', pts: [0.42, 0.12] },
        { cmd: 'C', pts: [0.40, 0.36, 0.38, 0.68, 0.78, 0.70] },
      ],
    ],
  },
  m: {
    width: 0.80,
    connectable: true,
    entry: [0.06, 0.56],
    exit: [0.94, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.14, 0.40] },
        { cmd: 'L', pts: [0.13, 0.72] },
        { cmd: 'C', pts: [0.18, 0.42, 0.48, 0.36, 0.50, 0.54] },
        { cmd: 'L', pts: [0.49, 0.72] },
        { cmd: 'C', pts: [0.54, 0.42, 0.84, 0.36, 0.86, 0.56] },
        { cmd: 'C', pts: [0.87, 0.66, 0.88, 0.71, 0.94, 0.70] },
      ],
    ],
  },
  n: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.56],
    exit: [0.90, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.40] },
        { cmd: 'L', pts: [0.19, 0.72] },
        { cmd: 'C', pts: [0.24, 0.43, 0.74, 0.36, 0.78, 0.55] },
        { cmd: 'C', pts: [0.80, 0.65, 0.80, 0.71, 0.88, 0.70] },
      ],
    ],
  },
  o: {
    width: 0.54,
    connectable: true,
    entry: [0.06, 0.55],
    exit: [0.86, 0.55],
    strokes: [
      [
        { cmd: 'M', pts: [0.52, 0.38] },
        { cmd: 'C', pts: [0.20, 0.38, 0.16, 0.72, 0.50, 0.72] },
        { cmd: 'C', pts: [0.84, 0.72, 0.84, 0.38, 0.52, 0.38] },
      ],
    ],
  },
  p: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.58],
    exit: [0.84, 0.62],
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.39] },
        { cmd: 'L', pts: [0.20, 0.95] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.50] },
        { cmd: 'C', pts: [0.36, 0.34, 0.82, 0.38, 0.82, 0.56] },
        { cmd: 'C', pts: [0.82, 0.73, 0.36, 0.76, 0.21, 0.65] },
      ],
    ],
  },
  q: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.54],
    exit: [0.88, 0.70],
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.43] },
        { cmd: 'C', pts: [0.56, 0.32, 0.18, 0.37, 0.18, 0.55] },
        { cmd: 'C', pts: [0.18, 0.73, 0.56, 0.75, 0.76, 0.58] },
        { cmd: 'L', pts: [0.76, 0.39] },
        { cmd: 'L', pts: [0.74, 0.94] },
        { cmd: 'Q', pts: [0.82, 0.88, 0.90, 0.78] },
      ],
    ],
  },
  r: {
    width: 0.44,
    connectable: true,
    entry: [0.06, 0.58],
    exit: [0.86, 0.54],
    strokes: [
      [
        { cmd: 'M', pts: [0.24, 0.39] },
        { cmd: 'L', pts: [0.22, 0.72] },
        { cmd: 'C', pts: [0.26, 0.46, 0.58, 0.36, 0.82, 0.45] },
      ],
    ],
  },
  s: {
    width: 0.46,
    connectable: true,
    entry: [0.06, 0.62],
    exit: [0.84, 0.64],
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.43] },
        { cmd: 'C', pts: [0.58, 0.34, 0.24, 0.37, 0.24, 0.47] },
        { cmd: 'C', pts: [0.24, 0.57, 0.78, 0.54, 0.78, 0.65] },
        { cmd: 'C', pts: [0.78, 0.74, 0.36, 0.75, 0.18, 0.66] },
      ],
    ],
  },
  t: {
    width: 0.38,
    connectable: true,
    entry: [0.08, 0.56],
    exit: [0.86, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.44, 0.16] },
        { cmd: 'C', pts: [0.42, 0.42, 0.40, 0.72, 0.78, 0.69] },
      ],
      [
        { cmd: 'M', pts: [0.18, 0.39] },
        { cmd: 'Q', pts: [0.46, 0.38, 0.78, 0.39] },
      ],
    ],
  },
  u: {
    width: 0.56,
    connectable: true,
    entry: [0.06, 0.54],
    exit: [0.90, 0.69],
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.40] },
        { cmd: 'C', pts: [0.18, 0.68, 0.34, 0.74, 0.54, 0.70] },
        { cmd: 'C', pts: [0.68, 0.67, 0.76, 0.54, 0.78, 0.40] },
        { cmd: 'C', pts: [0.77, 0.55, 0.77, 0.69, 0.88, 0.70] },
      ],
    ],
  },
  v: {
    width: 0.50,
    connectable: true,
    entry: [0.06, 0.52],
    exit: [0.88, 0.46],
    strokes: [
      [
        { cmd: 'M', pts: [0.16, 0.40] },
        { cmd: 'C', pts: [0.28, 0.56, 0.40, 0.70, 0.48, 0.72] },
        { cmd: 'C', pts: [0.58, 0.66, 0.72, 0.52, 0.84, 0.40] },
      ],
    ],
  },
  w: {
    width: 0.74,
    connectable: true,
    entry: [0.06, 0.52],
    exit: [0.92, 0.46],
    strokes: [
      [
        { cmd: 'M', pts: [0.12, 0.40] },
        { cmd: 'C', pts: [0.20, 0.60, 0.28, 0.72, 0.34, 0.72] },
        { cmd: 'C', pts: [0.40, 0.66, 0.46, 0.54, 0.50, 0.43] },
        { cmd: 'C', pts: [0.54, 0.56, 0.62, 0.72, 0.68, 0.72] },
        { cmd: 'C', pts: [0.76, 0.66, 0.84, 0.52, 0.90, 0.40] },
      ],
    ],
  },
  x: {
    width: 0.48,
    connectable: false,
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.40] },
        { cmd: 'Q', pts: [0.48, 0.56, 0.80, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.80, 0.40] },
        { cmd: 'Q', pts: [0.48, 0.56, 0.18, 0.72] },
      ],
    ],
  },
  y: {
    width: 0.52,
    connectable: true,
    entry: [0.06, 0.52],
    exit: [0.78, 0.74],
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.40] },
        { cmd: 'C', pts: [0.22, 0.66, 0.44, 0.74, 0.76, 0.56] },
      ],
      [
        { cmd: 'M', pts: [0.78, 0.40] },
        { cmd: 'C', pts: [0.74, 0.66, 0.68, 0.88, 0.48, 0.95] },
        { cmd: 'C', pts: [0.32, 0.99, 0.20, 0.90, 0.28, 0.82] },
      ],
    ],
  },
  z: {
    width: 0.48,
    connectable: false,
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.40] },
        { cmd: 'Q', pts: [0.50, 0.39, 0.80, 0.40] },
        { cmd: 'Q', pts: [0.48, 0.56, 0.18, 0.72] },
        { cmd: 'Q', pts: [0.50, 0.72, 0.84, 0.71] },
      ],
    ],
  },

  // Uppercase A-Z
  A: {
    width: 0.66,
    strokes: [
      [
        { cmd: 'M', pts: [0.14, 0.72] },
        { cmd: 'Q', pts: [0.32, 0.40, 0.50, 0.14] },
        { cmd: 'Q', pts: [0.68, 0.42, 0.86, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.26, 0.50] },
        { cmd: 'Q', pts: [0.50, 0.49, 0.74, 0.50] },
      ],
    ],
  },
  B: {
    width: 0.62,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.15] },
        { cmd: 'C', pts: [0.76, 0.12, 0.78, 0.40, 0.22, 0.42] },
        { cmd: 'C', pts: [0.84, 0.42, 0.84, 0.74, 0.20, 0.72] },
      ],
    ],
  },
  C: {
    width: 0.60,
    strokes: [
      [
        { cmd: 'M', pts: [0.82, 0.22] },
        { cmd: 'C', pts: [0.64, 0.10, 0.18, 0.14, 0.18, 0.43] },
        { cmd: 'C', pts: [0.18, 0.72, 0.64, 0.75, 0.84, 0.64] },
      ],
    ],
  },
  D: {
    width: 0.64,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.15] },
        { cmd: 'C', pts: [0.88, 0.14, 0.88, 0.72, 0.20, 0.72] },
      ],
    ],
  },
  E: {
    width: 0.56,
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.15] },
        { cmd: 'Q', pts: [0.46, 0.14, 0.22, 0.15] },
        { cmd: 'L', pts: [0.20, 0.72] },
        { cmd: 'Q', pts: [0.48, 0.72, 0.78, 0.71] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.42] },
        { cmd: 'Q', pts: [0.46, 0.41, 0.68, 0.42] },
      ],
    ],
  },
  F: {
    width: 0.54,
    strokes: [
      [
        { cmd: 'M', pts: [0.78, 0.15] },
        { cmd: 'Q', pts: [0.48, 0.14, 0.22, 0.15] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.43] },
        { cmd: 'Q', pts: [0.46, 0.42, 0.68, 0.43] },
      ],
    ],
  },
  G: {
    width: 0.64,
    strokes: [
      [
        { cmd: 'M', pts: [0.80, 0.22] },
        { cmd: 'C', pts: [0.62, 0.10, 0.18, 0.14, 0.18, 0.43] },
        { cmd: 'C', pts: [0.18, 0.73, 0.68, 0.76, 0.80, 0.62] },
        { cmd: 'L', pts: [0.80, 0.46] },
        { cmd: 'L', pts: [0.54, 0.46] },
      ],
    ],
  },
  H: {
    width: 0.64,
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.14] },
        { cmd: 'L', pts: [0.18, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.80, 0.14] },
        { cmd: 'L', pts: [0.78, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.20, 0.42] },
        { cmd: 'Q', pts: [0.48, 0.41, 0.79, 0.42] },
      ],
    ],
  },
  I: {
    width: 0.36,
    strokes: [
      [
        { cmd: 'M', pts: [0.28, 0.15] },
        { cmd: 'L', pts: [0.72, 0.15] },
      ],
      [
        { cmd: 'M', pts: [0.50, 0.15] },
        { cmd: 'L', pts: [0.48, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.26, 0.72] },
        { cmd: 'L', pts: [0.74, 0.72] },
      ],
    ],
  },
  J: {
    width: 0.48,
    strokes: [
      [
        { cmd: 'M', pts: [0.68, 0.14] },
        { cmd: 'C', pts: [0.66, 0.46, 0.68, 0.74, 0.40, 0.73] },
        { cmd: 'C', pts: [0.24, 0.72, 0.18, 0.60, 0.22, 0.52] },
      ],
    ],
  },
  K: {
    width: 0.60,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.78, 0.14] },
        { cmd: 'Q', pts: [0.48, 0.34, 0.22, 0.45] },
        { cmd: 'Q', pts: [0.50, 0.56, 0.80, 0.72] },
      ],
    ],
  },
  L: {
    width: 0.54,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
        { cmd: 'Q', pts: [0.50, 0.73, 0.80, 0.71] },
      ],
    ],
  },
  M: {
    width: 0.78,
    strokes: [
      [
        { cmd: 'M', pts: [0.14, 0.72] },
        { cmd: 'L', pts: [0.18, 0.14] },
        { cmd: 'L', pts: [0.50, 0.56] },
        { cmd: 'L', pts: [0.80, 0.14] },
        { cmd: 'L', pts: [0.84, 0.72] },
      ],
    ],
  },
  N: {
    width: 0.64,
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.72] },
        { cmd: 'L', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.78, 0.72] },
        { cmd: 'L', pts: [0.80, 0.14] },
      ],
    ],
  },
  O: {
    width: 0.66,
    strokes: [
      [
        { cmd: 'M', pts: [0.50, 0.14] },
        { cmd: 'C', pts: [0.14, 0.14, 0.14, 0.73, 0.50, 0.73] },
        { cmd: 'C', pts: [0.86, 0.73, 0.86, 0.14, 0.50, 0.14] },
      ],
    ],
  },
  P: {
    width: 0.58,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.15] },
        { cmd: 'C', pts: [0.84, 0.12, 0.84, 0.45, 0.22, 0.45] },
      ],
    ],
  },
  Q: {
    width: 0.68,
    strokes: [
      [
        { cmd: 'M', pts: [0.50, 0.14] },
        { cmd: 'C', pts: [0.14, 0.14, 0.14, 0.72, 0.50, 0.72] },
        { cmd: 'C', pts: [0.86, 0.72, 0.86, 0.14, 0.50, 0.14] },
      ],
      [
        { cmd: 'M', pts: [0.54, 0.56] },
        { cmd: 'Q', pts: [0.70, 0.68, 0.86, 0.80] },
      ],
    ],
  },
  R: {
    width: 0.60,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.14] },
        { cmd: 'L', pts: [0.20, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.22, 0.15] },
        { cmd: 'C', pts: [0.82, 0.12, 0.82, 0.44, 0.22, 0.44] },
        { cmd: 'Q', pts: [0.52, 0.54, 0.80, 0.72] },
      ],
    ],
  },
  S: {
    width: 0.56,
    strokes: [
      [
        { cmd: 'M', pts: [0.78, 0.22] },
        { cmd: 'C', pts: [0.60, 0.10, 0.20, 0.14, 0.22, 0.30] },
        { cmd: 'C', pts: [0.24, 0.46, 0.80, 0.42, 0.80, 0.58] },
        { cmd: 'C', pts: [0.80, 0.74, 0.32, 0.75, 0.18, 0.64] },
      ],
    ],
  },
  T: {
    width: 0.58,
    strokes: [
      [
        { cmd: 'M', pts: [0.14, 0.15] },
        { cmd: 'Q', pts: [0.50, 0.14, 0.86, 0.15] },
      ],
      [
        { cmd: 'M', pts: [0.50, 0.15] },
        { cmd: 'L', pts: [0.48, 0.72] },
      ],
    ],
  },
  U: {
    width: 0.64,
    strokes: [
      [
        { cmd: 'M', pts: [0.20, 0.14] },
        { cmd: 'C', pts: [0.18, 0.68, 0.34, 0.74, 0.52, 0.73] },
        { cmd: 'C', pts: [0.70, 0.72, 0.80, 0.64, 0.80, 0.14] },
      ],
    ],
  },
  V: {
    width: 0.60,
    strokes: [
      [
        { cmd: 'M', pts: [0.16, 0.14] },
        { cmd: 'L', pts: [0.50, 0.72] },
        { cmd: 'L', pts: [0.84, 0.14] },
      ],
    ],
  },
  W: {
    width: 0.82,
    strokes: [
      [
        { cmd: 'M', pts: [0.10, 0.14] },
        { cmd: 'L', pts: [0.30, 0.72] },
        { cmd: 'L', pts: [0.50, 0.34] },
        { cmd: 'L', pts: [0.70, 0.72] },
        { cmd: 'L', pts: [0.90, 0.14] },
      ],
    ],
  },
  X: {
    width: 0.58,
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.14] },
        { cmd: 'L', pts: [0.82, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.82, 0.14] },
        { cmd: 'L', pts: [0.18, 0.72] },
      ],
    ],
  },
  Y: {
    width: 0.58,
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.14] },
        { cmd: 'L', pts: [0.50, 0.44] },
        { cmd: 'L', pts: [0.82, 0.14] },
      ],
      [
        { cmd: 'M', pts: [0.50, 0.44] },
        { cmd: 'L', pts: [0.48, 0.72] },
      ],
    ],
  },
  Z: {
    width: 0.56,
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.15] },
        { cmd: 'Q', pts: [0.50, 0.14, 0.82, 0.15] },
        { cmd: 'L', pts: [0.18, 0.72] },
        { cmd: 'Q', pts: [0.50, 0.73, 0.84, 0.71] },
      ],
    ],
  },

  // Digits 0-9
  '0': {
    width: 0.54,
    strokes: [
      [
        { cmd: 'M', pts: [0.50, 0.15] },
        { cmd: 'C', pts: [0.18, 0.15, 0.18, 0.72, 0.50, 0.72] },
        { cmd: 'C', pts: [0.82, 0.72, 0.82, 0.15, 0.50, 0.15] },
      ],
    ],
  },
  '1': {
    width: 0.40,
    strokes: [
      [
        { cmd: 'M', pts: [0.28, 0.28] },
        { cmd: 'L', pts: [0.52, 0.15] },
        { cmd: 'L', pts: [0.50, 0.72] },
      ],
      [
        { cmd: 'M', pts: [0.28, 0.72] },
        { cmd: 'L', pts: [0.74, 0.72] },
      ],
    ],
  },
  '2': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.26] },
        { cmd: 'C', pts: [0.34, 0.10, 0.78, 0.14, 0.78, 0.30] },
        { cmd: 'C', pts: [0.78, 0.46, 0.34, 0.58, 0.18, 0.72] },
        { cmd: 'Q', pts: [0.50, 0.73, 0.82, 0.71] },
      ],
    ],
  },
  '3': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.22, 0.22] },
        { cmd: 'C', pts: [0.48, 0.10, 0.80, 0.18, 0.76, 0.32] },
        { cmd: 'C', pts: [0.72, 0.42, 0.44, 0.43, 0.36, 0.43] },
        { cmd: 'C', pts: [0.78, 0.44, 0.84, 0.68, 0.48, 0.73] },
        { cmd: 'C', pts: [0.30, 0.74, 0.20, 0.68, 0.18, 0.64] },
      ],
    ],
  },
  '4': {
    width: 0.54,
    strokes: [
      [
        { cmd: 'M', pts: [0.64, 0.15] },
        { cmd: 'L', pts: [0.18, 0.54] },
        { cmd: 'L', pts: [0.84, 0.54] },
      ],
      [
        { cmd: 'M', pts: [0.64, 0.15] },
        { cmd: 'L', pts: [0.62, 0.72] },
      ],
    ],
  },
  '5': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.15] },
        { cmd: 'L', pts: [0.28, 0.16] },
        { cmd: 'L', pts: [0.24, 0.42] },
        { cmd: 'C', pts: [0.78, 0.36, 0.84, 0.68, 0.46, 0.73] },
        { cmd: 'C', pts: [0.30, 0.74, 0.20, 0.68, 0.18, 0.64] },
      ],
    ],
  },
  '6': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.72, 0.18] },
        { cmd: 'C', pts: [0.40, 0.14, 0.18, 0.38, 0.20, 0.58] },
        { cmd: 'C', pts: [0.22, 0.74, 0.76, 0.76, 0.78, 0.56] },
        { cmd: 'C', pts: [0.78, 0.42, 0.32, 0.40, 0.20, 0.54] },
      ],
    ],
  },
  '7': {
    width: 0.50,
    strokes: [
      [
        { cmd: 'M', pts: [0.18, 0.16] },
        { cmd: 'Q', pts: [0.50, 0.15, 0.80, 0.15] },
        { cmd: 'L', pts: [0.34, 0.72] },
      ],
    ],
  },
  '8': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.50, 0.42] },
        { cmd: 'C', pts: [0.20, 0.38, 0.22, 0.15, 0.50, 0.15] },
        { cmd: 'C', pts: [0.78, 0.15, 0.80, 0.38, 0.50, 0.42] },
        { cmd: 'C', pts: [0.16, 0.46, 0.16, 0.73, 0.50, 0.73] },
        { cmd: 'C', pts: [0.84, 0.73, 0.84, 0.46, 0.50, 0.42] },
      ],
    ],
  },
  '9': {
    width: 0.52,
    strokes: [
      [
        { cmd: 'M', pts: [0.76, 0.32] },
        { cmd: 'C', pts: [0.68, 0.12, 0.20, 0.14, 0.20, 0.32] },
        { cmd: 'C', pts: [0.20, 0.48, 0.66, 0.48, 0.76, 0.32] },
        { cmd: 'C', pts: [0.74, 0.54, 0.66, 0.72, 0.36, 0.73] },
      ],
    ],
  },

  // Punctuation & symbols
  '.': {
    width: 0.22,
    strokes: [[{ cmd: 'M', pts: [0.46, 0.68] }, { cmd: 'L', pts: [0.52, 0.72] }]],
  },
  ',': {
    width: 0.24,
    strokes: [[{ cmd: 'M', pts: [0.52, 0.67] }, { cmd: 'Q', pts: [0.50, 0.78, 0.34, 0.84] }]],
  },
  ':': {
    width: 0.24,
    strokes: [
      [{ cmd: 'M', pts: [0.48, 0.42] }, { cmd: 'L', pts: [0.52, 0.46] }],
      [{ cmd: 'M', pts: [0.48, 0.68] }, { cmd: 'L', pts: [0.52, 0.72] }],
    ],
  },
  ';': {
    width: 0.26,
    strokes: [
      [{ cmd: 'M', pts: [0.48, 0.42] }, { cmd: 'L', pts: [0.52, 0.46] }],
      [{ cmd: 'M', pts: [0.52, 0.67] }, { cmd: 'Q', pts: [0.50, 0.78, 0.34, 0.84] }],
    ],
  },
  '!': {
    width: 0.26,
    strokes: [
      [{ cmd: 'M', pts: [0.50, 0.15] }, { cmd: 'L', pts: [0.48, 0.56] }],
      [{ cmd: 'M', pts: [0.48, 0.68] }, { cmd: 'L', pts: [0.50, 0.72] }],
    ],
  },
  '?': {
    width: 0.46,
    strokes: [
      [
        { cmd: 'M', pts: [0.24, 0.24] },
        { cmd: 'C', pts: [0.30, 0.10, 0.76, 0.12, 0.74, 0.28] },
        { cmd: 'C', pts: [0.72, 0.42, 0.48, 0.44, 0.48, 0.56] },
      ],
      [{ cmd: 'M', pts: [0.48, 0.68] }, { cmd: 'L', pts: [0.50, 0.72] }],
    ],
  },
  '-': {
    width: 0.38,
    strokes: [[{ cmd: 'M', pts: [0.20, 0.50] }, { cmd: 'Q', pts: [0.50, 0.49, 0.80, 0.50] }]],
  },
  '–': {
    width: 0.46,
    strokes: [[{ cmd: 'M', pts: [0.14, 0.50] }, { cmd: 'Q', pts: [0.50, 0.49, 0.86, 0.50] }]],
  },
  '—': {
    width: 0.60,
    strokes: [[{ cmd: 'M', pts: [0.10, 0.50] }, { cmd: 'Q', pts: [0.50, 0.49, 0.90, 0.50] }]],
  },
  "'": {
    width: 0.22,
    strokes: [[{ cmd: 'M', pts: [0.52, 0.16] }, { cmd: 'Q', pts: [0.48, 0.24, 0.42, 0.30] }]],
  },
  '"': {
    width: 0.36,
    strokes: [
      [{ cmd: 'M', pts: [0.34, 0.16] }, { cmd: 'Q', pts: [0.30, 0.24, 0.26, 0.30] }],
      [{ cmd: 'M', pts: [0.66, 0.16] }, { cmd: 'Q', pts: [0.62, 0.24, 0.58, 0.30] }],
    ],
  },
  '(': {
    width: 0.34,
    strokes: [[{ cmd: 'M', pts: [0.68, 0.12] }, { cmd: 'C', pts: [0.28, 0.32, 0.28, 0.62, 0.68, 0.84] }]],
  },
  ')': {
    width: 0.34,
    strokes: [[{ cmd: 'M', pts: [0.32, 0.12] }, { cmd: 'C', pts: [0.72, 0.32, 0.72, 0.62, 0.32, 0.84] }]],
  },
  '/': {
    width: 0.40,
    strokes: [[{ cmd: 'M', pts: [0.76, 0.14] }, { cmd: 'L', pts: [0.24, 0.78] }]],
  },
  '+': {
    width: 0.52,
    strokes: [
      [{ cmd: 'M', pts: [0.18, 0.48] }, { cmd: 'L', pts: [0.82, 0.48] }],
      [{ cmd: 'M', pts: [0.50, 0.26] }, { cmd: 'L', pts: [0.50, 0.70] }],
    ],
  },
  '=': {
    width: 0.52,
    strokes: [
      [{ cmd: 'M', pts: [0.18, 0.40] }, { cmd: 'L', pts: [0.82, 0.40] }],
      [{ cmd: 'M', pts: [0.18, 0.56] }, { cmd: 'L', pts: [0.82, 0.56] }],
    ],
  },
  '•': {
    width: 0.34,
    strokes: [
      [
        { cmd: 'M', pts: [0.50, 0.44] },
        { cmd: 'C', pts: [0.36, 0.44, 0.36, 0.58, 0.50, 0.58] },
        { cmd: 'C', pts: [0.64, 0.58, 0.64, 0.44, 0.50, 0.44] },
      ],
    ],
  },
  '*': {
    width: 0.44,
    strokes: [
      [{ cmd: 'M', pts: [0.50, 0.22] }, { cmd: 'L', pts: [0.50, 0.54] }],
      [{ cmd: 'M', pts: [0.24, 0.30] }, { cmd: 'L', pts: [0.76, 0.46] }],
      [{ cmd: 'M', pts: [0.76, 0.30] }, { cmd: 'L', pts: [0.24, 0.46] }],
    ],
  },
  '[': {
    width: 0.34,
    strokes: [
      [
        { cmd: 'M', pts: [0.66, 0.14] },
        { cmd: 'L', pts: [0.36, 0.14] },
        { cmd: 'L', pts: [0.36, 0.80] },
        { cmd: 'L', pts: [0.66, 0.80] },
      ],
    ],
  },
  ']': {
    width: 0.34,
    strokes: [
      [
        { cmd: 'M', pts: [0.34, 0.14] },
        { cmd: 'L', pts: [0.64, 0.14] },
        { cmd: 'L', pts: [0.64, 0.80] },
        { cmd: 'L', pts: [0.34, 0.80] },
      ],
    ],
  },
  '%': {
    width: 0.68,
    strokes: [
      [
        { cmd: 'M', pts: [0.26, 0.20] },
        { cmd: 'C', pts: [0.14, 0.20, 0.14, 0.36, 0.26, 0.36] },
        { cmd: 'C', pts: [0.38, 0.36, 0.38, 0.20, 0.26, 0.20] },
      ],
      [{ cmd: 'M', pts: [0.78, 0.16] }, { cmd: 'L', pts: [0.22, 0.74] }],
      [
        { cmd: 'M', pts: [0.72, 0.54] },
        { cmd: 'C', pts: [0.60, 0.54, 0.60, 0.70, 0.72, 0.70] },
        { cmd: 'C', pts: [0.84, 0.70, 0.84, 0.54, 0.72, 0.54] },
      ],
    ],
  },
  '&': {
    width: 0.62,
    strokes: [
      [
        { cmd: 'M', pts: [0.74, 0.68] },
        { cmd: 'C', pts: [0.48, 0.44, 0.24, 0.34, 0.26, 0.22] },
        { cmd: 'C', pts: [0.28, 0.12, 0.56, 0.12, 0.54, 0.26] },
        { cmd: 'C', pts: [0.52, 0.40, 0.18, 0.48, 0.18, 0.62] },
        { cmd: 'C', pts: [0.18, 0.74, 0.52, 0.76, 0.78, 0.52] },
      ],
    ],
  },
};

export function getGlyphWidth(char: string, fontSize: number, style: HandwritingStyle): number {
  if (char === ' ') return fontSize * 0.32;
  const def = BASE_GLYPHS[char];
  const baseWidth = def ? def.width : 0.56;
  const styleWidthFactor =
    style === 'cursive' ? 0.94 : style === 'neat-script' ? 0.97 : style === 'school-print' ? 1.02 : 1.0;
  return baseWidth * fontSize * styleWidthFactor;
}

export function canConnectGlyphs(
  prevChar: string | null,
  currChar: string,
  style: HandwritingStyle
): boolean {
  if (style !== 'cursive' && style !== 'semi-cursive' && style !== 'neat-script') return false;
  if (!prevChar) return false;
  const prevDef = BASE_GLYPHS[prevChar];
  const currDef = BASE_GLYPHS[currChar];
  if (!prevDef?.connectable || !currDef?.connectable) return false;
  if (!prevDef.exit || !currDef.entry) return false;
  // Semi-cursive & neat-script connect selectively for natural flow
  if (style === 'semi-cursive') {
    return prevChar !== 's' && prevChar !== 'r' && prevChar !== 'o';
  }
  if (style === 'neat-script') {
    return prevChar !== 's' && prevChar !== 'b' && prevChar !== 'o' && prevChar !== 'v' && prevChar !== 'w';
  }
  return true;
}

function traceStrokeCommands(
  ctx: CanvasRenderingContext2D,
  commands: StrokeCommand[],
  originX: number,
  originY: number,
  boxW: number,
  boxH: number,
  slantRad: number
) {
  const tx = (nx: number, ny: number) => {
    const px = nx * boxW;
    const py = (ny - 0.72) * boxH; // Pivot slant around baseline (0.72)
    const shearedX = px - py * Math.tan(slantRad);
    return originX + shearedX;
  };
  const ty = (ny: number) => originY + (ny - 0.72) * boxH;

  ctx.beginPath();
  for (const seg of commands) {
    const p = seg.pts;
    if (seg.cmd === 'M') {
      ctx.moveTo(tx(p[0], p[1]), ty(p[1]));
    } else if (seg.cmd === 'L') {
      ctx.lineTo(tx(p[0], p[1]), ty(p[1]));
    } else if (seg.cmd === 'Q') {
      ctx.quadraticCurveTo(tx(p[0], p[1]), ty(p[1]), tx(p[2], p[3]), ty(p[3]));
    } else if (seg.cmd === 'C') {
      ctx.bezierCurveTo(
        tx(p[0], p[1]),
        ty(p[1]),
        tx(p[2], p[3]),
        ty(p[3]),
        tx(p[4], p[5]),
        ty(p[5])
      );
    }
  }
  ctx.stroke();
}

export interface RenderedGlyphResult {
  advanceX: number;
  exitPoint: [number, number] | null;
}

export function renderHandwrittenGlyph(
  ctx: CanvasRenderingContext2D,
  char: string,
  x: number,
  baselineY: number,
  settings: HandwritingSettings,
  variation: CharVariation,
  prevExitPoint: [number, number] | null,
  prevChar: string | null,
  isHeading = false
): RenderedGlyphResult {
  const fontSize = isHeading ? settings.fontSize * 1.24 : settings.fontSize;
  const def = BASE_GLYPHS[char];

  const boxW = (def ? def.width : 0.56) * fontSize * variation.scaleX;
  const boxH = fontSize * variation.scaleY;

  const drawX = x + variation.dx;
  const drawY = baselineY + variation.dy;

  const baseLineWidth = Math.max(0.7, fontSize * 0.068 * settings.strokeThickness * variation.strokeScale);
  const effectiveLineWidth = isHeading ? baseLineWidth * 1.25 : baseLineWidth;

  ctx.save();
  ctx.strokeStyle = settings.inkColor;
  ctx.fillStyle = settings.inkColor;
  ctx.lineWidth = effectiveLineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = variation.alpha;

  if (!def) {
    // Fallback for unsupported Unicode characters (accents, symbols, etc.)
    ctx.translate(drawX, drawY);
    ctx.transform(1, 0, -Math.tan(variation.slantRad), 1, 0, 0);
    ctx.font = `${isHeading ? '600' : '400'} ${Math.round(fontSize * 0.85)}px "Segoe Script", "Brush Script MT", cursive, sans-serif`;
    ctx.fillText(char, 0, 0);
    ctx.restore();
    return {
      advanceX: getGlyphWidth(char, fontSize, settings.style) + settings.letterSpacing,
      exitPoint: null,
    };
  }

  // Draw cursive/semi-cursive ligature connector from previous glyph's exit point
  if (prevExitPoint && def.entry && canConnectGlyphs(prevChar, char, settings.style)) {
    const entryX =
      drawX + def.entry[0] * boxW - (def.entry[1] - 0.72) * boxH * Math.tan(variation.slantRad);
    const entryY = drawY + (def.entry[1] - 0.72) * boxH;
    const midX = (prevExitPoint[0] + entryX) * 0.5;
    const midY = Math.max(prevExitPoint[1], entryY) + fontSize * 0.04;

    ctx.save();
    ctx.lineWidth = effectiveLineWidth * 0.78;
    ctx.globalAlpha = variation.alpha * 0.9;
    ctx.beginPath();
    ctx.moveTo(prevExitPoint[0], prevExitPoint[1]);
    ctx.quadraticCurveTo(midX, midY, entryX, entryY);
    ctx.stroke();
    ctx.restore();
  }

  for (const stroke of def.strokes) {
    traceStrokeCommands(ctx, stroke, drawX, drawY, boxW, boxH, variation.slantRad);
  }

  ctx.restore();

  let exitPoint: [number, number] | null = null;
  if (def.exit) {
    const ex =
      drawX + def.exit[0] * boxW - (def.exit[1] - 0.72) * boxH * Math.tan(variation.slantRad);
    const ey = drawY + (def.exit[1] - 0.72) * boxH;
    exitPoint = [ex, ey];
  }

  const advanceX = getGlyphWidth(char, fontSize, settings.style) + settings.letterSpacing;
  return { advanceX, exitPoint };
}
