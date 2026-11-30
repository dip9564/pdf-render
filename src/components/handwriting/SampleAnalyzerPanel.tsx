import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Spinner } from '@/components/ui/spinner';
import { FileUploader } from '@/components/shared/FileUploader';
import {
  GenericStyleProfile,
  SampleAnalysisResult,
  analyzeHandwritingSamples,
  createStyleProfileFromAnalysis,
  mapStyleProfileToRendererSettings,
} from '@/lib/handwriting/sampleAnalyzer';
import {
  PreprocessedSample,
  preprocessUploadedSamples,
} from '@/lib/handwriting/samplePreprocessor';
import {
  HandwritingSettings,
  HandwritingStyle,
  PaperSettings,
  WritingAlignment,
} from '@/lib/handwriting/types';
import { cn } from '@/lib/utils';

interface SampleAnalyzerPanelProps {
  onApplyProfile: (
    handwritingPatch: Partial<HandwritingSettings>,
    paperPatch: Partial<PaperSettings>
  ) => void;
  onContinueEditing: () => void;
}

export function SampleAnalyzerPanel({
  onApplyProfile,
  onContinueEditing,
}: SampleAnalyzerPanelProps) {
  const [samples, setSamples] = useState<PreprocessedSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'preprocessed' | 'original'>('preprocessed');

  const [isPreprocessing, setIsPreprocessing] = useState(false);
  const [preprocessStatus, setPreprocessStatus] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');

  const [analysis, setAnalysis] = useState<SampleAnalysisResult | null>(null);
  const [baseProfile, setBaseProfile] = useState<GenericStyleProfile | null>(null);
  const [profile, setProfile] = useState<GenericStyleProfile | null>(null);
  const [hasApplied, setHasApplied] = useState(false);

  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingSampleId, setReplacingSampleId] = useState<string | null>(null);

  const activeSample = samples.find((s) => s.id === selectedSampleId) ?? samples[0] ?? null;

  const handleUploadSamples = async (files: File[]) => {
    if (files.length === 0) return;
    setIsPreprocessing(true);
    setPreprocessStatus('Preprocessing uploaded samples...');
    try {
      const processed = await preprocessUploadedSamples(files, (msg) => setPreprocessStatus(msg));
      if (processed.length > 0) {
        setSamples((prev) => [...prev, ...processed]);
        setSelectedSampleId((curr) => curr ?? processed[0].id);
        setAnalysis(null);
        setHasApplied(false);
        toast.success(`Preprocessed ${processed.length} sample page${processed.length > 1 ? 's' : ''}`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to preprocess sample files');
    } finally {
      setIsPreprocessing(false);
      setPreprocessStatus('');
    }
  };

  const handleRemoveSample = (id: string) => {
    setSamples((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSampleId === id) {
        setSelectedSampleId(next[0]?.id ?? null);
      }
      return next;
    });
    setAnalysis(null);
    setHasApplied(false);
  };

  const handleReplaceTrigger = (id: string) => {
    setReplacingSampleId(id);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingSampleId) return;
    e.target.value = '';

    setIsPreprocessing(true);
    setPreprocessStatus(`Replacing with ${file.name}...`);
    try {
      const processed = await preprocessUploadedSamples([file], (msg) => setPreprocessStatus(msg));
      if (processed.length > 0) {
        setSamples((prev) => {
          const idx = prev.findIndex((s) => s.id === replacingSampleId);
          if (idx === -1) return [...prev, ...processed];
          const next = [...prev];
          next.splice(idx, 1, ...processed);
          return next;
        });
        setSelectedSampleId(processed[0].id);
        setAnalysis(null);
        setHasApplied(false);
        toast.success(`Replaced sample with ${file.name}`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to replace sample');
    } finally {
      setIsPreprocessing(false);
      setPreprocessStatus('');
      setReplacingSampleId(null);
    }
  };

  const handleAnalyze = async () => {
    if (samples.length === 0) return;
    setIsAnalyzing(true);
    setAnalyzeStatus('Analyzing visual characteristics...');
    try {
      const result = await analyzeHandwritingSamples(samples, (msg) => setAnalyzeStatus(msg));
      const initialProfile = createStyleProfileFromAnalysis(result);
      setAnalysis(result);
      setBaseProfile(initialProfile);
      setProfile(initialProfile);
      setHasApplied(false);
      toast.success('Handwriting sample analysis complete');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to analyze handwriting samples');
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStatus('');
    }
  };

  const handleResetProfile = () => {
    if (!baseProfile) return;
    setProfile({ ...baseProfile, marginsMm: { ...baseProfile.marginsMm } });
    toast.info('Reset style profile to analyzed measurements');
  };

  const handleApplyToPreview = () => {
    if (!profile) return;
    const mapped = mapStyleProfileToRendererSettings(profile);
    onApplyProfile(mapped.handwriting, mapped.paper);
    setHasApplied(true);
    toast.success('Applied generic style profile to live A4 preview');
  };

  return (
    <div className="space-y-4">
      <input
        ref={replaceInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.pdf"
        onChange={handleReplaceFileChange}
        className="hidden"
      />

      {/* Step 1: Upload Sample Pages */}
      <Card className="shadow-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
            <Upload className="h-4 w-4 text-primary" />
            1. Upload Handwriting Samples
          </CardTitle>
          <CardDescription className="text-xs">
            Upload one or more sample pages (JPG, PNG, or PDF) to measure layout, spacing, ink, and slant.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <FileUploader
            accept=".jpg,.jpeg,.png,.pdf"
            multiple={true}
            maxFiles={10}
            maxSize={30 * 1024 * 1024}
            onFilesSelected={handleUploadSamples}
            label="Upload Sample Pages"
            description="Drop JPG, PNG, or PDF files here (multiple pages supported)"
            showFileList={false}
          />

          {isPreprocessing && (
            <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 rounded-lg px-3 py-2">
              <Spinner size="sm" />
              <span>{preprocessStatus || 'Preprocessing image...'}</span>
            </div>
          )}

          {/* Uploaded Sample Pages Strip & Preview */}
          {samples.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  {samples.length} sample page{samples.length !== 1 ? 's' : ''} ready
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant={previewMode === 'preprocessed' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setPreviewMode('preprocessed')}
                  >
                    Preprocessed
                  </Button>
                  <Button
                    type="button"
                    variant={previewMode === 'original' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setPreviewMode('original')}
                  >
                    Original
                  </Button>
                </div>
              </div>

              {/* Thumbnails */}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {samples.map((s) => {
                  const isSel = activeSample?.id === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedSampleId(s.id)}
                      className={cn(
                        'relative shrink-0 w-20 rounded-lg border p-1 cursor-pointer transition-all bg-surface-secondary',
                        isSel ? 'border-primary ring-2 ring-primary/20' : 'border-border hover:border-primary/40'
                      )}
                    >
                      <img
                        src={previewMode === 'preprocessed' ? s.preprocessedDataUrl : s.originalDataUrl}
                        alt={s.fileName}
                        className="w-full h-24 object-cover rounded"
                      />
                      <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
                        <span className="text-[10px] truncate text-muted-foreground">
                          p.{s.pageNumber}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplaceTrigger(s.id);
                            }}
                            title="Replace sample"
                            className="p-0.5 text-muted-foreground hover:text-primary"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSample(s.id);
                            }}
                            title="Remove sample"
                            className="p-0.5 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Active Sample Preview */}
              {activeSample && (
                <div className="rounded-xl border border-border bg-muted/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground truncate max-w-[200px]">
                      {activeSample.fileName} (Page {activeSample.pageNumber})
                    </span>
                    <div className="flex items-center gap-1.5">
                      {activeSample.skewAngleDeg !== 0 && (
                        <Badge variant="outline" className="text-[10px] py-0">
                          Deskew {activeSample.skewAngleDeg > 0 ? '+' : ''}
                          {activeSample.skewAngleDeg}°
                        </Badge>
                      )}
                      {activeSample.hasRuledLines && (
                        <Badge variant="outline" className="text-[10px] py-0">
                          Ruled
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="max-h-56 overflow-auto rounded-lg border border-border/70 bg-white flex justify-center">
                    <img
                      src={
                        previewMode === 'preprocessed'
                          ? activeSample.preprocessedDataUrl
                          : activeSample.originalDataUrl
                      }
                      alt="Sample preview"
                      className="max-w-full h-auto object-contain"
                    />
                  </div>
                </div>
              )}

              <Button
                type="button"
                className="w-full h-9 text-xs gap-1.5"
                disabled={isAnalyzing || isPreprocessing}
                onClick={handleAnalyze}
              >
                {isAnalyzing ? (
                  <>
                    <Spinner size="sm" className="text-primary-foreground" />
                    <span>{analyzeStatus || 'Analyzing...'}</span>
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" />
                    <span>Analyze Visual Characteristics</span>
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 2: Analysis Results */}
      {analysis && (
        <Card className="shadow-card">
          <CardHeader className="pb-2.5">
            <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-primary" />
              2. Estimated Visual Characteristics
            </CardTitle>
            <CardDescription className="text-xs">
              General layout and stroke measurements extracted from your sample.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Writing Size</div>
                <div className="font-semibold font-mono">{analysis.avgWritingSizePx} px</div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Line Spacing</div>
                <div className="font-semibold font-mono">{analysis.avgLineSpacingMm} mm</div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Text Slant</div>
                <div className="font-semibold font-mono">
                  {analysis.textSlantDeg > 0 ? '+' : ''}
                  {analysis.textSlantDeg}°
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Char / Word Gap</div>
                <div className="font-semibold font-mono">
                  {analysis.charSpacingPx} / {analysis.wordSpacingPx} px
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Stroke Appearance</div>
                <div className="font-semibold">
                  {analysis.strokeAppearance} ({analysis.strokeThickness}×)
                </div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Alignment</div>
                <div className="font-semibold capitalize">{analysis.alignment}</div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">Writing Density</div>
                <div className="font-semibold font-mono">{analysis.writingDensityPct}%</div>
              </div>
              <div className="rounded-lg border border-border/80 bg-surface-secondary/60 p-2">
                <div className="text-[11px] text-muted-foreground">OCR Readability</div>
                <div className="font-semibold font-mono">{analysis.ocrReadability}%</div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs rounded-lg border border-border/80 bg-surface-secondary/60 px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Detected Ink:</span>
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border border-border"
                  style={{ backgroundColor: analysis.inkColor }}
                />
                <span className="font-mono text-[11px]">{analysis.inkColor}</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Margins: {analysis.marginsMm.top}/{analysis.marginsMm.right}/{analysis.marginsMm.bottom}/{analysis.marginsMm.left} mm
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Generic Style Profile Editor */}
      {profile && (
        <Card className="shadow-card">
          <CardHeader className="pb-2.5">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                  <Wand2 className="h-4 w-4 text-primary" />
                  3. Generic Style Profile Editor
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Fine-tune generic parameters before applying to the synthetic renderer.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={handleResetProfile}
              >
                <RefreshCw className="h-3 w-3 mr-1" />
                Reset
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Generic Style</Label>
                <Select
                  value={profile.style}
                  onValueChange={(v) => setProfile({ ...profile, style: v as HandwritingStyle })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="semi-cursive">Semi-Cursive</SelectItem>
                    <SelectItem value="cursive">Cursive</SelectItem>
                    <SelectItem value="neat-script">Neat Script</SelectItem>
                    <SelectItem value="school-print">School Print</SelectItem>
                    <SelectItem value="print">Simple Print</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Alignment</Label>
                <Select
                  value={profile.alignment}
                  onValueChange={(v) =>
                    setProfile({ ...profile, alignment: v as WritingAlignment })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="left">Left</SelectItem>
                    <SelectItem value="center">Center</SelectItem>
                    <SelectItem value="right">Right</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Writing Size</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.writingSize.toFixed(1)} px
                </span>
              </div>
              <Slider
                value={[profile.writingSize]}
                min={14}
                max={28}
                step={0.5}
                onValueChange={([v]) => setProfile({ ...profile, writingSize: v })}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Slant</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.slant > 0 ? '+' : ''}
                  {profile.slant}°
                </span>
              </div>
              <Slider
                value={[profile.slant]}
                min={-15}
                max={20}
                step={1}
                onValueChange={([v]) => setProfile({ ...profile, slant: v })}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Character / Word Spacing</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.charSpacing.toFixed(1)} / {profile.wordSpacing.toFixed(1)} px
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Slider
                  value={[profile.charSpacing]}
                  min={-1.5}
                  max={6}
                  step={0.2}
                  onValueChange={([v]) => setProfile({ ...profile, charSpacing: v })}
                />
                <Slider
                  value={[profile.wordSpacing]}
                  min={3}
                  max={18}
                  step={0.5}
                  onValueChange={([v]) => setProfile({ ...profile, wordSpacing: v })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Line Spacing</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.lineSpacingMm.toFixed(1)} mm
                </span>
              </div>
              <Slider
                value={[profile.lineSpacingMm]}
                min={6}
                max={14}
                step={0.5}
                onValueChange={([v]) => setProfile({ ...profile, lineSpacingMm: v })}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Stroke Width</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.strokeWidth.toFixed(2)}×
                </span>
              </div>
              <Slider
                value={[profile.strokeWidth]}
                min={0.6}
                max={2.2}
                step={0.05}
                onValueChange={([v]) => setProfile({ ...profile, strokeWidth: v })}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label className="text-xs">Readability</Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {Math.round(profile.readability * 100)}%
                </span>
              </div>
              <Slider
                value={[profile.readability]}
                min={0.2}
                max={1}
                step={0.02}
                onValueChange={([v]) => setProfile({ ...profile, readability: v })}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <Label className="text-xs">Ink Color</Label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground">
                  {profile.inkColor}
                </span>
                <input
                  type="color"
                  aria-label="Profile ink color"
                  value={profile.inkColor}
                  onChange={(e) => setProfile({ ...profile, inkColor: e.target.value })}
                  className="h-6 w-8 rounded cursor-pointer border border-border bg-transparent p-0"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button
                type="button"
                className="flex-1 h-9 text-xs gap-1.5"
                onClick={handleApplyToPreview}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Apply Profile to Preview
              </Button>
              {hasApplied && (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-9 text-xs gap-1.5"
                  onClick={onContinueEditing}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Continue Editing &amp; Export
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
