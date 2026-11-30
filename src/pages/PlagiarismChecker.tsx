import React, { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSearch,
  FileText,
  Key,
  Layers,
  Quote,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { FileUploader } from '@/components/shared/FileUploader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatFileSize, readFileAsArrayBuffer } from '@/lib/utils';
import { runPlagiarismCheck } from '@/lib/plagiarism/engine';
import {
  PlagiarismOptions,
  PlagiarismResults,
  ScanDepthPreset,
  ScanProgress,
  VerifiedSource,
} from '@/lib/plagiarism/types';

export default function PlagiarismChecker() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [results, setResults] = useState<PlagiarismResults | null>(null);

  // Scan Options
  const [scanDepth, setScanDepth] = useState<ScanDepthPreset>('standard');
  const [excludeQuotes, setExcludeQuotes] = useState(false);
  const [excludeCited, setExcludeCited] = useState(true);
  const [enableOcr, setEnableOcr] = useState(false);
  const [customApiKey, setCustomApiKey] = useState('');
  const [showApiKeyInput, setShowApiKeyInput] = useState(false);

  // Expanded sources state for the accordion
  const [expandedSourceIndexes, setExpandedSourceIndexes] = useState<Set<number>>(
    new Set([1])
  );

  const toggleSourceExpand = useCallback((idx: number) => {
    setExpandedSourceIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  }, []);

  const handleFilesSelected = useCallback(async (files: File[]) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a valid PDF document (.pdf)');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error('PDF exceeds 25 MB size limit');
      return;
    }

    try {
      const buffer = await readFileAsArrayBuffer(file);
      setSelectedFile(file);
      setFileBytes(new Uint8Array(buffer));
      setResults(null);
      setProgress(null);
      toast.success(`Loaded "${file.name}" (${formatFileSize(file.size)})`);
    } catch (err: any) {
      toast.error('Failed to read PDF file: ' + err.message);
    }
  }, []);

  const handleRunCheck = useCallback(async () => {
    if (!fileBytes || !selectedFile) {
      toast.error('Please upload a PDF document first');
      return;
    }

    setIsProcessing(true);
    setProgress({
      stage: 'extracting',
      percent: 5,
      message: 'Preparing document extraction...',
    });

    try {
      const options: PlagiarismOptions = {
        scanDepth,
        excludeQuotes,
        excludeCited,
        enableOcr,
        apiKey: customApiKey.trim() || undefined,
      };

      const checkResults = await runPlagiarismCheck(
        fileBytes,
        selectedFile.name,
        options,
        (p) => setProgress(p)
      );

      setResults(checkResults);
      // Auto-expand first 2 sources
      setExpandedSourceIndexes(new Set([1, 2]));
      if (checkResults.searchCoverage?.warning) {
        toast.warning(checkResults.searchCoverage.warning);
      } else {
        toast.success('Plagiarism & similarity check completed successfully!');
      }
    } catch (err: any) {
      console.error('Plagiarism check error:', err);
      toast.error('Check failed: ' + (err.message || 'Unknown error'));
    } finally {
      setIsProcessing(false);
    }
  }, [fileBytes, selectedFile, scanDepth, excludeQuotes, excludeCited, enableOcr, customApiKey]);

  const handleReset = useCallback(() => {
    setSelectedFile(null);
    setFileBytes(null);
    setResults(null);
    setProgress(null);
  }, []);

  const handleDownload = useCallback((url?: string, filenameSuffix: string = 'report') => {
    if (!url || !selectedFile) return;
    const a = document.createElement('a');
    a.href = url;
    const cleanName = selectedFile.name.replace(/\.[^/.]+$/, '');
    a.download = `${cleanName}_${filenameSuffix}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success(`Downloading ${filenameSuffix.replace('_', ' ')}...`);
  }, [selectedFile]);

  // Risk badge styling
  const riskBadgeConfig = useMemo(() => {
    if (!results) return null;
    switch (results.riskLevel) {
      case 'High':
        return {
          label: 'High Similarity Risk (≥ 30%)',
          bg: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30',
          icon: ShieldAlert,
        };
      case 'Moderate':
        return {
          label: 'Moderate Similarity (15% – 29%)',
          bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
          icon: AlertTriangle,
        };
      case 'Low':
      default:
        return {
          label: 'Low Similarity (< 15%)',
          bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
          icon: ShieldCheck,
        };
    }
  }, [results]);

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-4 sm:space-y-6 overflow-x-hidden">
      {/* Hero Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-[11px] sm:text-xs font-semibold">
          <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          Turnitin-Style Verification Engine
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Web Plagiarism Checker
        </h1>
      </div>

      {/* Main Configuration Card (shown when no results or during scan) */}
      {!results && (
        <Card className="border border-border/80 shadow-md">
          <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4">
            <CardTitle className="text-lg sm:text-xl flex items-center gap-2">
              <FileSearch className="w-5 h-5 text-primary shrink-0" />
              Upload PDF & Configure Audit
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Upload your academic assignment, thesis, or article (up to 25 MB, 200 pages).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0 space-y-4 sm:space-y-6">
            {!selectedFile ? (
              <FileUploader
                accept=".pdf,application/pdf"
                multiple={false}
                maxSize={25 * 1024 * 1024}
                onFilesSelected={handleFilesSelected}
                label="Choose PDF to Audit"
                description="Drag & drop your PDF here, or click to browse (Max 25 MB)"
              />
            ) : (
              <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{selectedFile.name}</p>
                    <p className="text-xs text-muted-foreground">{formatFileSize(selectedFile.size)}</p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  disabled={isProcessing}
                  className="shrink-0 text-xs"
                >
                  Change PDF
                </Button>
              </div>
            )}

            {/* Scan Depth Presets */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold flex items-center gap-2">
                <Search className="w-4 h-4 text-primary" />
                Scan Depth Preset
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'quick',
                    title: 'Quick Scan',
                    queries: '6 queries',
                    desc: 'Fast preliminary check across key sections',
                  },
                  {
                    id: 'standard',
                    title: 'Standard (Recommended)',
                    queries: '10 queries',
                    desc: 'Balanced deep search with advanced ranking',
                  },
                  {
                    id: 'deep',
                    title: 'Deep Scan',
                    queries: '18 queries',
                    desc: 'Exhaustive verification across all pages',
                  },
                ].map((preset) => {
                  const isSelected = scanDepth === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => setScanDepth(preset.id as ScanDepthPreset)}
                      className={`p-3.5 rounded-xl border text-left transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/10 ring-1 ring-primary'
                          : 'border-border hover:border-primary/50 bg-card'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-sm">{preset.title}</span>
                        <Badge variant={isSelected ? 'default' : 'secondary'} className="text-[10px]">
                          {preset.queries}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{preset.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Exclusion and OCR Options */}
            <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Quote className="w-3.5 h-3.5" />
                Audit Filters & Exclusions
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border/50">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="opt-quotes">
                      Exclude Quoted Text
                    </Label>
                    <p className="text-[10px] text-muted-foreground">Skip passages in quotes</p>
                  </div>
                  <Switch
                    id="opt-quotes"
                    checked={excludeQuotes}
                    onCheckedChange={setExcludeQuotes}
                    disabled={isProcessing}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border/50">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="opt-cited">
                      Exclude Cited Text
                    </Label>
                    <p className="text-[10px] text-muted-foreground">Skip IEEE/APA references</p>
                  </div>
                  <Switch
                    id="opt-cited"
                    checked={excludeCited}
                    onCheckedChange={setExcludeCited}
                    disabled={isProcessing}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border/50">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="opt-ocr">
                      OCR Scanned Pages
                    </Label>
                    <p className="text-[10px] text-muted-foreground">For image-based PDFs</p>
                  </div>
                  <Switch
                    id="opt-ocr"
                    checked={enableOcr}
                    onCheckedChange={setEnableOcr}
                    disabled={isProcessing}
                  />
                </div>
              </div>
            </div>

            {/* Optional Custom Tavily API Key */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowApiKeyInput((prev) => !prev)}
                className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
              >
                <Key className="w-3 h-3" />
                {showApiKeyInput ? 'Hide Custom API Key' : 'Configure Custom Tavily API Key (Optional)'}
              </button>

              {showApiKeyInput && (
                <div className="mt-2 p-3 rounded-lg border border-border bg-card space-y-2">
                  <Label htmlFor="tavily-key" className="text-xs font-medium">
                    Tavily Search API Key
                  </Label>
                  <Input
                    id="tavily-key"
                    type="password"
                    placeholder="tvly-xxxxxxxxxxxxxxx (leave empty to use server .env)"
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    className="text-xs"
                    disabled={isProcessing}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    By default, the server reads <code>TAVILY_API_KEY</code> from <code>.env</code>. You can optionally override it here.
                  </p>
                </div>
              )}
            </div>

            {/* Progress indicator */}
            {isProcessing && progress && (
              <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-primary flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {progress.message}
                  </span>
                  <span className="font-bold text-primary">{progress.percent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-primary/20 overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-300 rounded-full"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Button */}
            <Button
              className="w-full h-auto py-3.5 sm:py-5 text-sm sm:text-base font-semibold shadow-lg"
              disabled={!selectedFile || isProcessing}
              onClick={handleRunCheck}
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  Running Plagiarism & Integrity Audit...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5 mr-2" />
                  Run Plagiarism Check
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Results View */}
      {results && (
        <div className="space-y-6">
          {/* Top Bar with Risk & Reset */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-6 h-6 text-primary" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-bold text-lg">{results.filename}</h2>
                  {riskBadgeConfig && (
                    <Badge className={`text-xs px-2.5 py-0.5 border ${riskBadgeConfig.bg}`}>
                      <riskBadgeConfig.icon className="w-3.5 h-3.5 mr-1 inline" />
                      {riskBadgeConfig.label}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {results.analyzedPages} of {results.totalPages} pages analyzed •{' '}
                  {results.totalContentWords.toLocaleString()} content words •{' '}
                  {results.sources.length} verified web sources
                  {results.referencesStrippedFromPage && (
                    <span className="ml-1 text-primary">
                      (References stripped from page {results.referencesStrippedFromPage})
                    </span>
                  )}
                </p>
              </div>
            </div>

            <Button variant="outline" size="sm" onClick={handleReset} className="text-xs gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Check Another Document
            </Button>
          </div>

          {/* 4-Metric Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Overall Similarity */}
            <Card className="border border-border/80 shadow-sm relative overflow-hidden">
              <div
                className={`absolute top-0 left-0 right-0 h-1.5 ${
                  results.riskLevel === 'High'
                    ? 'bg-red-500'
                    : results.riskLevel === 'Moderate'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
              />
              <CardContent className="pt-5 pb-4 px-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Overall Similarity
                </p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span
                    className={`text-3xl sm:text-4xl font-extrabold ${
                      results.riskLevel === 'High'
                        ? 'text-red-600 dark:text-red-400'
                        : results.riskLevel === 'Moderate'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {results.similarityExact}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {results.matchedWordsDeduplicated.toLocaleString()} matched words
                </p>
              </CardContent>
            </Card>

            {/* 2. Verbatim Matches */}
            <Card className="border border-border/80 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-red-500" />
              <CardContent className="pt-5 pb-4 px-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Verbatim Matches
                </p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl sm:text-4xl font-extrabold text-red-600 dark:text-red-400">
                    {results.verbatimPercentage}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {results.verbatimWords.toLocaleString()} identical words
                </p>
              </CardContent>
            </Card>

            {/* 3. Paraphrased */}
            <Card className="border border-border/80 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-amber-500" />
              <CardContent className="pt-5 pb-4 px-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Paraphrased Content
                </p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl sm:text-4xl font-extrabold text-amber-600 dark:text-amber-400">
                    {results.paraphrasedPercentage}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {results.paraphrasedWords.toLocaleString()} neural matched words
                </p>
              </CardContent>
            </Card>

            {/* 4. Original Content */}
            <Card className="border border-border/80 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-emerald-500" />
              <CardContent className="pt-5 pb-4 px-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Original Content
                </p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400">
                    {results.originalPercentage}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {(
                    Math.max(0, results.totalContentWords - results.matchedWordsDeduplicated)
                  ).toLocaleString()} unique words
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Stacked Progress Bar */}
          <div className="p-4 rounded-xl border border-border bg-card space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>Similarity Breakdown</span>
              <div className="flex items-center gap-4 text-xs font-medium">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" />
                  Verbatim ({results.verbatimPercentage}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  Paraphrased ({results.paraphrasedPercentage}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                  Original ({results.originalPercentage}%)
                </span>
              </div>
            </div>

            <div className="w-full h-3.5 rounded-full bg-muted overflow-hidden flex">
              <div
                className="bg-red-500 h-full transition-all duration-500"
                style={{ width: `${results.verbatimPercentage}%` }}
                title={`Verbatim: ${results.verbatimPercentage}%`}
              />
              <div
                className="bg-amber-500 h-full transition-all duration-500"
                style={{ width: `${results.paraphrasedPercentage}%` }}
                title={`Paraphrased: ${results.paraphrasedPercentage}%`}
              />
              <div
                className="bg-emerald-500 h-full transition-all duration-500"
                style={{ width: `${results.originalPercentage}%` }}
                title={`Original: ${results.originalPercentage}%`}
              />
            </div>

            {/* Secondary Full-Doc Score, Semantic Indicator & Section Coverage */}
            <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  <strong className="text-foreground">Full Document (Secondary):</strong>{' '}
                  {(results.fullDocumentSimilarity ?? results.similarityExact).toFixed(1)}% (
                  {(results.fullDocumentMatchedWords ?? results.matchedWordsDeduplicated).toLocaleString()} /{' '}
                  {(results.fullDocumentTotalWords ?? results.totalContentWords).toLocaleString()} words)
                </span>
                <span>•</span>
                <span>
                  <strong className="text-foreground">Potential Semantic:</strong>{' '}
                  {results.semanticMatchedWords || 0} words
                </span>
              </div>
              {results.sections && results.sections.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-[10px]">
                    {results.sections.filter((s) => s.includedInMain).length} Main Sections
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {results.sections.filter((s) => !s.includedInMain).length} Supporting Excluded
                  </Badge>
                  {(results.noiseFilteredCount || 0) > 0 && (
                    <Badge variant="outline" className="text-[10px]">
                      {results.noiseFilteredCount} Noise Filtered
                    </Badge>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 3 Download Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 w-full">
            <Button
              className="w-full h-auto py-3 sm:py-4 px-3 font-semibold text-xs sm:text-sm bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm"
              onClick={() => handleDownload(results.downloadUrls?.report, 'similarity_report')}
            >
              <Download className="w-4 h-4 mr-2 shrink-0" />
              <span className="truncate">Download Report PDF</span>
            </Button>

            <Button
              variant="outline"
              className="w-full h-auto py-3 sm:py-4 px-3 font-semibold text-xs sm:text-sm border-primary/30 hover:bg-primary/5"
              onClick={() => handleDownload(results.downloadUrls?.highlighted, 'highlighted_document')}
            >
              <Download className="w-4 h-4 mr-2 text-primary shrink-0" />
              <span className="truncate">Download Highlighted PDF</span>
            </Button>

            <Button
              variant="secondary"
              className="w-full h-auto py-3 sm:py-4 px-3 font-semibold text-xs sm:text-sm shadow-sm"
              onClick={() => handleDownload(results.downloadUrls?.combined, 'combined_audit')}
            >
              <Download className="w-4 h-4 mr-2 shrink-0" />
              <span className="truncate">Download Combined PDF</span>
            </Button>
          </div>

          {/* Document Integrity Audit Panel */}
          <Card
            className={`border shadow-sm ${
              results.integrityFlags.flagsDetected
                ? 'border-red-500/40 bg-red-500/5'
                : 'border-emerald-500/40 bg-emerald-500/5'
            }`}
          >
            <CardHeader className="py-3 px-4">
              <div className="flex items-start sm:items-center gap-2.5">
                {results.integrityFlags.flagsDetected ? (
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5 sm:mt-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                )}
                <div>
                  <CardTitle className="text-sm font-bold">
                    {results.integrityFlags.flagsDetected
                      ? 'Integrity Alert: Potential Evasion or Tampering Detected'
                      : 'Document Integrity Verified: No Evasion Artifacts Found'}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Automated scan for homoglyph character substitutions, mixed-script words, and microscopic hidden text.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0 pb-3 px-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/50">
                <div>
                  <span className="text-muted-foreground">Cyrillic Characters:</span>{' '}
                  <span className="font-semibold">{results.integrityFlags.cyrillicCount}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Greek Characters:</span>{' '}
                  <span className="font-semibold">{results.integrityFlags.greekCount}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Mixed-Script Words:</span>{' '}
                  <span className="font-semibold">{results.integrityFlags.mixedScriptWords.length}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Hidden/Tiny Text:</span>{' '}
                  <span className="font-semibold">
                    {results.integrityFlags.tinyTextCount + results.integrityFlags.hiddenTextCount}
                  </span>
                </div>
              </div>

              {results.integrityFlags.mixedScriptWords.length > 0 && (
                <div className="mt-2 text-xs text-red-600 dark:text-red-400 font-mono">
                  Mixed-script samples:{' '}
                  {results.integrityFlags.mixedScriptWords.slice(0, 5).join(', ')}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Match Groups & Source Categories Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Citation & Quotation Groups */}
            <Card className="border border-border/80 shadow-sm">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Quote className="w-4 h-4 text-primary" />
                  Citation & Quotation Groups
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0 pb-3 px-4 space-y-2 text-xs">
                {[
                  {
                    key: 'uncited_unquoted',
                    label: 'Uncited & Unquoted',
                    desc: 'Direct match with no citation or quotes',
                    tone: 'text-red-600 dark:text-red-400',
                  },
                  {
                    key: 'quoted_without_citation',
                    label: 'Quoted without Citation',
                    desc: 'Enclosed in quotation marks without formal citation',
                    tone: 'text-amber-600 dark:text-amber-400',
                  },
                  {
                    key: 'cited_without_quotes',
                    label: 'Cited without Quotes',
                    desc: 'Attributed with citation but missing quotation marks',
                    tone: 'text-blue-600 dark:text-blue-400',
                  },
                  {
                    key: 'cited_and_quoted',
                    label: 'Cited & Quoted',
                    desc: 'Properly quoted and cited',
                    tone: 'text-emerald-600 dark:text-emerald-400',
                  },
                ].map((item) => {
                  const data = results.matchGroupsSummary[item.key as keyof typeof results.matchGroupsSummary];
                  return (
                    <div key={item.key} className="flex items-center justify-between p-2 rounded-lg bg-muted/40">
                      <div>
                        <p className={`font-semibold ${item.tone}`}>{item.label}</p>
                        <p className="text-[10px] text-muted-foreground">{item.desc}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-sm">{data?.count || 0}</span>
                        <p className="text-[10px] text-muted-foreground">{data?.words || 0} words</p>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Source Categories Breakdown */}
            <Card className="border border-border/80 shadow-sm">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  Source Categories Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0 pb-3 px-4 space-y-2 text-xs">
                {Object.entries(results.sourceCategoriesSummary).map(([cat, data]) => (
                  <div key={cat} className="flex items-center justify-between p-2 rounded-lg bg-muted/40">
                    <div>
                      <p className="font-semibold">{cat}</p>
                      <p className="text-[10px] text-muted-foreground">{data.count} source(s)</p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-sm text-primary">{data.percentage}%</span>
                      <p className="text-[10px] text-muted-foreground">{data.words} words</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Expandable Top Verified Sources with Side-by-Side Comparison */}
          <Card className="border border-border/80 shadow-sm">
            <CardHeader className="py-4 px-4 sm:px-6">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Layers className="w-5 h-5 text-primary" />
                Top Verified Web Sources & Passage Evidence
              </CardTitle>
              <CardDescription className="text-xs">
                Detailed side-by-side comparison between your submitted document passages and verified source excerpts.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
              {results.sources.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  ✓ No matching web sources detected. Your document shows 100% original content.
                </div>
              ) : (
                results.sources.map((src: VerifiedSource) => {
                  const isExpanded = expandedSourceIndexes.has(src.sourceIndex);
                  const srcMatches = results.matchedPassages.filter(
                    (m) => m.sourceUrl === src.url && !m.isExcluded
                  );

                  return (
                    <div
                      key={src.url}
                      className="border border-border rounded-xl overflow-hidden transition-all bg-card"
                    >
                      {/* Source Header Accordion Bar */}
                      <button
                        type="button"
                        onClick={() => toggleSourceExpand(src.sourceIndex)}
                        className="w-full flex items-center justify-between p-3.5 hover:bg-muted/40 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Number Badge [1] */}
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-sm"
                            style={{ backgroundColor: src.color }}
                          >
                            {src.sourceIndex}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm truncate">{src.domain}</span>
                              <Badge variant="outline" className="text-[10px] py-0">
                                {src.category}
                              </Badge>
                            </div>
                            <span className="text-xs text-muted-foreground truncate block max-w-md sm:max-w-xl">
                              {src.title || src.url}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 ml-2">
                          <div className="text-right">
                            <span className="font-extrabold text-sm" style={{ color: src.color }}>
                              {src.percentageOfDocument}%
                            </span>
                            <p className="text-[10px] text-muted-foreground">{src.matchedWordCount} words</p>
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          )}
                        </div>
                      </button>

                      {/* Expanded Matched Passages List */}
                      {isExpanded && (
                        <div className="p-4 bg-muted/20 border-t border-border space-y-3">
                          <div className="flex items-center justify-between text-xs text-muted-foreground pb-1">
                            <span>
                              {srcMatches.length} matched passage{srcMatches.length === 1 ? '' : 's'} verified
                            </span>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline inline-flex items-center gap-1"
                            >
                              Open Web Source <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>

                          {srcMatches.map((m, mIdx) => {
                            const isVerbatim = m.matchType === 'verbatim';
                            return (
                              <div
                                key={mIdx}
                                className="p-3.5 rounded-xl border border-border/80 bg-card space-y-2.5 shadow-xs"
                              >
                                <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      className={`text-[10px] font-bold ${
                                        isVerbatim
                                          ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                      }`}
                                    >
                                      {isVerbatim ? 'VERBATIM' : 'PARAPHRASED'}
                                    </Badge>
                                    <span className="text-muted-foreground">
                                      Page {m.pageNumber} • {m.wordCount} words
                                    </span>
                                  </div>
                                  <span className="font-semibold text-xs text-muted-foreground">
                                    Confidence: {m.confidence}%
                                  </span>
                                </div>

                                {/* Side-by-side or stacked passage comparison */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
                                  {/* Submitted Document */}
                                  <div className="p-2.5 rounded-lg border border-border/60 bg-muted/30 space-y-1">
                                    <span className="font-bold text-[10px] text-muted-foreground uppercase tracking-wider block">
                                      Your Document Passage:
                                    </span>
                                    <p className="italic text-foreground/90">"{m.sentenceText}"</p>
                                  </div>

                                  {/* Web Source Excerpt */}
                                  <div className="p-2.5 rounded-lg border border-border/60 bg-primary/5 space-y-1">
                                    <span className="font-bold text-[10px] text-primary uppercase tracking-wider block">
                                      Web Source Excerpt:
                                    </span>
                                    <p className="italic text-foreground/90">
                                      "{m.sourceExcerpt || 'Web passage matching this section.'}"
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
