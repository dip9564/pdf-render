import React from 'react';
import { RefreshCw, Sparkles, Sliders, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  HANDWRITING_PRESETS,
  INK_COLOR_SWATCHES,
  PAPER_COLOR_SWATCHES,
} from '@/lib/handwriting/presets';
import {
  HandwritingPresetId,
  HandwritingSettings,
  HandwritingStyle,
  PaperSettings,
  PaperStyle,
  WritingAlignment,
} from '@/lib/handwriting/types';
import { cn } from '@/lib/utils';

interface HandwritingControlsProps {
  handwriting: HandwritingSettings;
  paper: PaperSettings;
  activePreset: HandwritingPresetId | null;
  onSelectPreset: (presetId: HandwritingPresetId) => void;
  onChangeHandwriting: (patch: Partial<HandwritingSettings>) => void;
  onChangePaper: (patch: Partial<PaperSettings>) => void;
  onResetDefaults: () => void;
}

interface SliderRowProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  valueLabel,
  value,
  min,
  max,
  step,
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <Label className="text-xs font-medium text-foreground/90">{label}</Label>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {valueLabel}
        </span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
      />
    </div>
  );
}

export function HandwritingControls({
  handwriting,
  paper,
  activePreset,
  onSelectPreset,
  onChangeHandwriting,
  onChangePaper,
  onResetDefaults,
}: HandwritingControlsProps) {
  return (
    <div className="space-y-4">
      {/* Presets Strip */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Quick Presets
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetDefaults}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className="h-3 w-3 mr-1" />
            Reset
          </Button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {HANDWRITING_PRESETS.map((preset) => {
            const isActive = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                title={preset.description}
                className={cn(
                  'px-2.5 py-2 rounded-lg border text-left transition-all text-xs font-medium',
                  isActive
                    ? 'border-primary bg-primary/10 text-primary shadow-sm'
                    : 'border-border bg-surface-secondary/60 text-foreground/85 hover:border-primary/45 hover:bg-accent/70'
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pen vs Paper Settings Tabs */}
      <Tabs defaultValue="pen" className="w-full">
        <TabsList className="grid w-full grid-cols-2 h-9">
          <TabsTrigger value="pen" className="text-xs gap-1.5">
            <Sliders className="h-3.5 w-3.5" />
            Pen &amp; Style
          </TabsTrigger>
          <TabsTrigger value="paper" className="text-xs gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Paper &amp; Margins
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pen" className="space-y-4 pt-3">
          {/* Style & Alignment Select */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Handwriting Style</Label>
              <Select
                value={handwriting.style}
                onValueChange={(v) => onChangeHandwriting({ style: v as HandwritingStyle })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="semi-cursive">Semi-Cursive (Natural)</SelectItem>
                  <SelectItem value="cursive">Cursive (Connected)</SelectItem>
                  <SelectItem value="neat-script">Neat Script</SelectItem>
                  <SelectItem value="school-print">School Notebook Print</SelectItem>
                  <SelectItem value="print">Simple Print</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Writing Alignment</Label>
              <Select
                value={handwriting.alignment}
                onValueChange={(v) => onChangeHandwriting({ alignment: v as WritingAlignment })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">Left Aligned</SelectItem>
                  <SelectItem value="center">Centered</SelectItem>
                  <SelectItem value="right">Right Aligned</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Ink Color Swatches */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Ink Color</Label>
              <input
                type="color"
                aria-label="Custom ink color"
                value={handwriting.inkColor}
                onChange={(e) => onChangeHandwriting({ inkColor: e.target.value })}
                className="h-6 w-8 rounded cursor-pointer border border-border bg-transparent p-0"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {INK_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  onClick={() => onChangeHandwriting({ inkColor: swatch.value })}
                  className={cn(
                    'h-6 w-6 rounded-full border-2 transition-transform',
                    handwriting.inkColor.toLowerCase() === swatch.value.toLowerCase()
                      ? 'border-primary scale-110 ring-2 ring-primary/25'
                      : 'border-border hover:scale-105'
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 pt-1">
            <SliderRow
              label="Writing Size"
              valueLabel={`${handwriting.fontSize.toFixed(1)} px`}
              value={handwriting.fontSize}
              min={14}
              max={28}
              step={0.5}
              onChange={(v) => onChangeHandwriting({ fontSize: v })}
            />
            <SliderRow
              label="Slant Angle"
              valueLabel={`${handwriting.slant > 0 ? '+' : ''}${handwriting.slant}°`}
              value={handwriting.slant}
              min={-15}
              max={20}
              step={1}
              onChange={(v) => onChangeHandwriting({ slant: v })}
            />
            <SliderRow
              label="Stroke Thickness"
              valueLabel={`${handwriting.strokeThickness.toFixed(2)}×`}
              value={handwriting.strokeThickness}
              min={0.6}
              max={2.2}
              step={0.05}
              onChange={(v) => onChangeHandwriting({ strokeThickness: v })}
            />
            <SliderRow
              label="Character Spacing"
              valueLabel={`${handwriting.letterSpacing.toFixed(1)} px`}
              value={handwriting.letterSpacing}
              min={-1.5}
              max={6}
              step={0.2}
              onChange={(v) => onChangeHandwriting({ letterSpacing: v })}
            />
            <SliderRow
              label="Word Spacing"
              valueLabel={`${handwriting.wordSpacing.toFixed(1)} px`}
              value={handwriting.wordSpacing}
              min={3}
              max={18}
              step={0.5}
              onChange={(v) => onChangeHandwriting({ wordSpacing: v })}
            />
            <SliderRow
              label="Line Spacing (Plain/Grid)"
              valueLabel={`${handwriting.lineSpacing.toFixed(2)}×`}
              value={handwriting.lineSpacing}
              min={1.15}
              max={2.3}
              step={0.05}
              onChange={(v) => onChangeHandwriting({ lineSpacing: v })}
            />
            <SliderRow
              label="Variation Intensity"
              valueLabel={`${Math.round(handwriting.variationIntensity * 100)}%`}
              value={handwriting.variationIntensity}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onChangeHandwriting({ variationIntensity: v })}
            />
            <SliderRow
              label="Baseline Variation"
              valueLabel={`${Math.round(handwriting.baselineVariation * 100)}%`}
              value={handwriting.baselineVariation}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onChangeHandwriting({ baselineVariation: v })}
            />
            <SliderRow
              label="Readability Guard"
              valueLabel={`${Math.round(handwriting.readability * 100)}%`}
              value={handwriting.readability}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => onChangeHandwriting({ readability: v })}
            />
          </div>

          {/* Deterministic Seed */}
          <div className="flex items-center justify-between pt-1 border-t border-border/70">
            <div className="text-xs">
              <span className="font-medium text-foreground">Writing Seed:</span>{' '}
              <span className="font-mono text-muted-foreground">#{handwriting.seed}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() =>
                onChangeHandwriting({ seed: Math.floor(1000 + Math.random() * 9000) })
              }
            >
              <RefreshCw className="h-3 w-3 mr-1.5" />
              New Seed
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="paper" className="space-y-4 pt-3">
          {/* Paper Style */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">A4 Paper Style</Label>
            <Select
              value={paper.style}
              onValueChange={(v) => onChangePaper({ style: v as PaperStyle })}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ruled">Ruled Paper</SelectItem>
                <SelectItem value="notebook">Notebook (Ruled + Margin + Holes)</SelectItem>
                <SelectItem value="plain">Plain Paper</SelectItem>
                <SelectItem value="grid">Grid Paper</SelectItem>
                <SelectItem value="dotted">Dotted Paper</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Paper Color */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Paper Color</Label>
              <input
                type="color"
                aria-label="Custom paper color"
                value={paper.paperColor}
                onChange={(e) => onChangePaper({ paperColor: e.target.value })}
                className="h-6 w-8 rounded cursor-pointer border border-border bg-transparent p-0"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {PAPER_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  onClick={() => onChangePaper({ paperColor: swatch.value })}
                  className={cn(
                    'h-6 w-6 rounded-full border-2 transition-transform',
                    paper.paperColor.toLowerCase() === swatch.value.toLowerCase()
                      ? 'border-primary scale-110 ring-2 ring-primary/25'
                      : 'border-border hover:scale-105'
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              ))}
            </div>
          </div>

          {/* Line Color */}
          {paper.style !== 'plain' && (
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Rule / Grid Line Color</Label>
              <input
                type="color"
                aria-label="Rule line color"
                value={paper.lineColor}
                onChange={(e) => onChangePaper({ lineColor: e.target.value })}
                className="h-6 w-8 rounded cursor-pointer border border-border bg-transparent p-0"
              />
            </div>
          )}

          {/* Toggles */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="hw-margin-line" className="text-xs font-medium cursor-pointer">
                Vertical Margin Line
              </Label>
              <Switch
                id="hw-margin-line"
                checked={paper.showMarginLine}
                onCheckedChange={(checked) => onChangePaper({ showMarginLine: checked })}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="hw-paper-texture" className="text-xs font-medium cursor-pointer">
                Subtle Paper Grain Texture
              </Label>
              <Switch
                id="hw-paper-texture"
                checked={paper.paperTexture}
                onCheckedChange={(checked) => onChangePaper({ paperTexture: checked })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1">
            {paper.style !== 'plain' && (
              <SliderRow
                label="Rule / Grid Spacing"
                valueLabel={`${paper.lineSpacingMm.toFixed(1)} mm`}
                value={paper.lineSpacingMm}
                min={6}
                max={14}
                step={0.5}
                onChange={(v) => onChangePaper({ lineSpacingMm: v })}
              />
            )}
            <SliderRow
              label="Top Margin"
              valueLabel={`${paper.marginTopMm} mm`}
              value={paper.marginTopMm}
              min={10}
              max={40}
              step={1}
              onChange={(v) => onChangePaper({ marginTopMm: v })}
            />
            <SliderRow
              label="Bottom Margin"
              valueLabel={`${paper.marginBottomMm} mm`}
              value={paper.marginBottomMm}
              min={10}
              max={40}
              step={1}
              onChange={(v) => onChangePaper({ marginBottomMm: v })}
            />
            <SliderRow
              label="Left Margin"
              valueLabel={`${paper.marginLeftMm} mm`}
              value={paper.marginLeftMm}
              min={10}
              max={45}
              step={1}
              onChange={(v) => onChangePaper({ marginLeftMm: v })}
            />
            <SliderRow
              label="Right Margin"
              valueLabel={`${paper.marginRightMm} mm`}
              value={paper.marginRightMm}
              min={10}
              max={40}
              step={1}
              onChange={(v) => onChangePaper({ marginRightMm: v })}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
