import {
  DEFAULT_HANDWRITING_SETTINGS,
  DEFAULT_PAPER_SETTINGS,
  HandwritingPreset,
  HandwritingPresetId,
  HandwritingSettings,
  PaperSettings,
} from './types';

export const HANDWRITING_PRESETS: readonly HandwritingPreset[] = [
  {
    id: 'neat',
    label: 'Neat',
    description: 'Balanced semi-cursive with clean spacing and high legibility',
    handwriting: {
      style: 'neat-script',
      fontSize: 18,
      slant: 3,
      letterSpacing: 0.6,
      wordSpacing: 7.5,
      lineSpacing: 1.45,
      strokeThickness: 1.05,
      variationIntensity: 0.22,
      baselineVariation: 0.16,
      readability: 0.9,
      inkColor: '#1e3a8a',
    },
    paper: {
      style: 'ruled',
      paperColor: '#FFFFFF',
      lineColor: '#BFDBFE',
      showMarginLine: true,
      paperTexture: false,
    },
  },
  {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed everyday handwriting with natural rhythm and drift',
    handwriting: {
      style: 'semi-cursive',
      fontSize: 19.5,
      slant: 5,
      letterSpacing: 0.3,
      wordSpacing: 8,
      lineSpacing: 1.5,
      strokeThickness: 1.15,
      variationIntensity: 0.52,
      baselineVariation: 0.44,
      readability: 0.72,
      inkColor: '#1f2937',
    },
    paper: {
      style: 'ruled',
      paperColor: '#FFFDF7',
      lineColor: '#CBD5E1',
      showMarginLine: false,
      paperTexture: true,
    },
  },
  {
    id: 'cursive',
    label: 'Cursive',
    description: 'Flowing connected script with expressive slant and ligatures',
    handwriting: {
      style: 'cursive',
      fontSize: 20,
      slant: 10,
      letterSpacing: -0.2,
      wordSpacing: 9,
      lineSpacing: 1.55,
      strokeThickness: 1.1,
      variationIntensity: 0.42,
      baselineVariation: 0.32,
      readability: 0.75,
      inkColor: '#1e40af',
    },
    paper: {
      style: 'plain',
      paperColor: '#FFFDF5',
      showMarginLine: false,
      paperTexture: true,
    },
  },
  {
    id: 'school-notebook',
    label: 'School Notebook',
    description: 'Classic ruled notebook look with blue ballpoint ink',
    handwriting: {
      style: 'school-print',
      fontSize: 18.5,
      slant: 2,
      letterSpacing: 0.5,
      wordSpacing: 7,
      lineSpacing: 1.4,
      strokeThickness: 1.0,
      variationIntensity: 0.34,
      baselineVariation: 0.25,
      readability: 0.84,
      inkColor: '#1d4ed8',
    },
    paper: {
      style: 'notebook',
      paperColor: '#FFFDF8',
      lineColor: '#93C5FD',
      marginLineColor: '#FB7185',
      lineSpacingMm: 8.5,
      marginTopMm: 24,
      marginLeftMm: 26,
      showMarginLine: true,
      paperTexture: true,
    },
  },
  {
    id: 'simple-print',
    label: 'Simple Print',
    description: 'Crisp, upright block-print letters for maximum clarity',
    handwriting: {
      style: 'print',
      fontSize: 17.5,
      slant: 0,
      letterSpacing: 1.0,
      wordSpacing: 8.5,
      lineSpacing: 1.45,
      strokeThickness: 1.05,
      variationIntensity: 0.18,
      baselineVariation: 0.14,
      readability: 0.95,
      inkColor: '#111827',
    },
    paper: {
      style: 'plain',
      paperColor: '#FFFFFF',
      showMarginLine: false,
      paperTexture: false,
    },
  },
];

export function applyHandwritingPreset(
  presetId: HandwritingPresetId,
  currentHw: HandwritingSettings,
  currentPaper: PaperSettings
): { handwriting: HandwritingSettings; paper: PaperSettings } {
  const preset = HANDWRITING_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return { handwriting: currentHw, paper: currentPaper };
  }
  return {
    handwriting: {
      ...DEFAULT_HANDWRITING_SETTINGS,
      ...currentHw,
      ...preset.handwriting,
    },
    paper: {
      ...DEFAULT_PAPER_SETTINGS,
      ...currentPaper,
      ...preset.paper,
    },
  };
}

export const INK_COLOR_SWATCHES = [
  { label: 'Ballpoint Blue', value: '#1e3a8a' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Gel Black', value: '#111827' },
  { label: 'Graphite', value: '#374151' },
  { label: 'Forest Green', value: '#14532d' },
  { label: 'Crimson Ink', value: '#881337' },
] as const;

export const PAPER_COLOR_SWATCHES = [
  { label: 'Pure White', value: '#FFFFFF' },
  { label: 'Warm Cream', value: '#FFFDF5' },
  { label: 'Ivory', value: '#FAF7F0' },
  { label: 'Cool Gray', value: '#F8FAFC' },
  { label: 'Legal Yellow', value: '#FEF9C3' },
] as const;
