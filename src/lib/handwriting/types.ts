export type HandwritingStyle =
  | 'print'
  | 'semi-cursive'
  | 'cursive'
  | 'school-print'
  | 'neat-script';

export type WritingAlignment = 'left' | 'center' | 'right';

export type PaperStyle = 'plain' | 'ruled' | 'grid' | 'dotted' | 'notebook';

export type HandwritingPresetId =
  | 'neat'
  | 'casual'
  | 'cursive'
  | 'school-notebook'
  | 'simple-print';

export interface HandwritingSettings {
  style: HandwritingStyle;
  inkColor: string;
  fontSize: number; // Logical px at 96 DPI (14 - 30)
  slant: number; // Degrees (-15 to +20)
  letterSpacing: number; // Extra px between characters (-2 to +8)
  wordSpacing: number; // Extra px between words (2 to 22)
  lineSpacing: number; // Multiplier (1.15 to 2.4)
  strokeThickness: number; // Multiplier (0.6 to 2.4)
  variationIntensity: number; // 0 to 1
  baselineVariation: number; // 0 to 1
  readability: number; // 0 to 1 (1 = highest legibility)
  alignment: WritingAlignment;
  seed: number;
}

export interface PaperSettings {
  style: PaperStyle;
  paperColor: string;
  lineColor: string;
  marginLineColor: string;
  lineSpacingMm: number; // 6 to 15 mm
  marginTopMm: number; // 10 to 40 mm
  marginBottomMm: number; // 10 to 40 mm
  marginLeftMm: number; // 10 to 45 mm
  marginRightMm: number; // 10 to 40 mm
  showMarginLine: boolean;
  paperTexture: boolean;
}

export interface HandwritingPreset {
  id: HandwritingPresetId;
  label: string;
  description: string;
  handwriting: Partial<HandwritingSettings>;
  paper: Partial<PaperSettings>;
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

export const DEFAULT_HANDWRITING_SETTINGS: HandwritingSettings = {
  style: 'semi-cursive',
  inkColor: '#1e3a8a',
  fontSize: 19,
  slant: 4,
  letterSpacing: 0.4,
  wordSpacing: 7,
  lineSpacing: 1.45,
  strokeThickness: 1.1,
  variationIntensity: 0.35,
  baselineVariation: 0.28,
  readability: 0.8,
  alignment: 'left',
  seed: 4219,
};

export const DEFAULT_PAPER_SETTINGS: PaperSettings = {
  style: 'ruled',
  paperColor: '#FFFDF8',
  lineColor: '#93C5FD',
  marginLineColor: '#FDA4AF',
  lineSpacingMm: 8.5,
  marginTopMm: 22,
  marginBottomMm: 18,
  marginLeftMm: 24,
  marginRightMm: 16,
  showMarginLine: true,
  paperTexture: true,
};
