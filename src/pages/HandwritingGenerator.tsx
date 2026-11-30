import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  PenTool,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { FileUploader } from '@/components/shared/FileUploader';
import { HandwritingControls } from '@/components/handwriting/HandwritingControls';
import { HandwritingPreview } from '@/components/handwriting/HandwritingPreview';
import { SampleAnalyzerPanel } from '@/components/handwriting/SampleAnalyzerPanel';
import { extractTextFromUploadedFile } from '@/lib/handwriting/documentImport';
import {
  exportAllPagesAsPngZip,
  exportHandwritingToPdf,
  exportSinglePageAsPng,
} from '@/lib/handwriting/exportHandwriting';
import { applyHandwritingPreset } from '@/lib/handwriting/presets';
import { paginateHandwritingDocument } from '@/lib/handwriting/textLayoutEngine';
import {
  DEFAULT_HANDWRITING_SETTINGS,
  DEFAULT_PAPER_SETTINGS,
  HandwritingPresetId,
  HandwritingSettings,
  PaperSettings,
} from '@/lib/handwriting/types';

const SAMPLE_HANDWRITING_TEXT = `# Synthetic Handwriting Notes

Good handwriting is a balance of rhythm, spacing, and consistent slant. This generator renders each letter with procedural vector strokes and smooth local variation so every page looks natural and legible.

Key features supported on A4 paper:
- Multiple handwriting styles: print, semi-cursive, cursive, and neat script
- Ruled, notebook, grid, dotted, and plain A4 paper layouts
- Automatic multi-page pagination with margin protection
- Direct import from TXT, PDF, DOCX, and Image OCR

You can edit this text directly, paste your own notes, or upload a document to convert it into handwritten A4 pages and export as PDF or PNG.`;

export default function HandwritingGenerator() {
  const [text, setText] = useState<string>(SAMPLE_HANDWRITING_TEXT);
  const [debouncedText, setDebouncedText] = useState<string>(SAMPLE_HANDWRITING_TEXT);

  const [handwriting, setHandwriting] = useState<HandwritingSettings>(
    DEFAULT_HANDWRITING_SETTINGS
  );
  const [paper, setPaper] = useState<PaperSettings>(DEFAULT_PAPER_SETTINGS);
  const [activePreset, setActivePreset] = useState<HandwritingPresetId | null>('school-notebook');

  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [showUploader, setShowUploader] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importStatus, setImportStatus] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgressLabel, setExportProgressLabel] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [workspaceTab, setWorkspaceTab] = useState<'compose' | 'analyzer'>('compose');

  const debounceRef = useRef<number | null>(null);

  // Debounce text input for smooth typing on long documents
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      setDebouncedText(text);
    }, 120);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [text]);

  const paginated = useMemo(
    () => paginateHandwritingDocument(debouncedText, handwriting, paper),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [debouncedText, handwriting, paper, refreshNonce]
  );

  // Clamp currentPageIndex if document shrinks
  useEffect(() => {
    if (currentPageIndex >= paginated.pages.length) {
      setCurrentPageIndex(Math.max(0, paginated.pages.length - 1));
    }
  }, [paginated.pages.length, currentPageIndex]);

  const handleSelectPreset = useCallback(
    (presetId: HandwritingPresetId) => {
      const next = applyHandwritingPreset(presetId, handwriting, paper);
      setHandwriting(next.handwriting);
      setPaper(next.paper);
      setActivePreset(presetId);
    },
    [handwriting, paper]
  );

  const handleChangeHandwriting = useCallback((patch: Partial<HandwritingSettings>) => {
    setActivePreset(null);
    setHandwriting((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangePaper = useCallback((patch: Partial<PaperSettings>) => {
    setActivePreset(null);
    setPaper((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleApplyAnalyzedProfile = useCallback(
    (hwPatch: Partial<HandwritingSettings>, paperPatch: Partial<PaperSettings>) => {
      setActivePreset(null);
      setHandwriting((prev) => ({ ...prev, ...hwPatch }));
      setPaper((prev) => ({ ...prev, ...paperPatch }));
    },
    []
  );

  const handleResetDefaults = useCallback(() => {
    setHandwriting(DEFAULT_HANDWRITING_SETTINGS);
    setPaper(DEFAULT_PAPER_SETTINGS);
    setActivePreset('school-notebook');
    toast.success('Reset handwriting and paper settings to defaults');
  }, []);

  const handleFilesSelected = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const file = files[0];
    setIsImporting(true);
    setImportStatus('Preparing file...');
    try {
      const result = await extractTextFromUploadedFile(file, (status, percent) => {
        setImportStatus(percent !== undefined ? `${status} (${percent}%)` : status);
      });
      if (!result.text) {
        toast.warning(`No readable text found in ${file.name}`);
      } else {
        setText(result.text);
        setDebouncedText(result.text);
        setCurrentPageIndex(0);
        setShowUploader(false);
        toast.success(
          `Imported ${result.sourceLabel} content from "${file.name}"`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to import document');
    } finally {
      setIsImporting(false);
      setImportStatus('');
    }
  }, []);

  const handleExportPdf = useCallback(async () => {
    setIsExporting(true);
    setExportProgressLabel('Preparing PDF...');
    try {
      await exportHandwritingToPdf(paginated.pages, handwriting, paper, {
        dpi: 210,
        filename: 'handwritten-document.pdf',
        onProgress: (curr, total) => {
          setExportProgressLabel(`Page ${curr}/${total}`);
        },
      });
      toast.success(`Downloaded ${paginated.pages.length}-page handwritten A4 PDF!`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export PDF');
    } finally {
      setIsExporting(false);
      setExportProgressLabel(null);
    }
  }, [paginated.pages, handwriting, paper]);

  const handleExportCurrentPng = useCallback(async () => {
    const page = paginated.pages[currentPageIndex] ?? paginated.pages[0];
    if (!page) return;
    setIsExporting(true);
    setExportProgressLabel('Rendering PNG...');
    try {
      await exportSinglePageAsPng(page, handwriting, paper, { dpi: 210 });
      toast.success(`Exported page ${page.pageIndex + 1} as PNG`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export PNG');
    } finally {
      setIsExporting(false);
      setExportProgressLabel(null);
    }
  }, [paginated.pages, currentPageIndex, handwriting, paper]);

  const handleExportAllPngZip = useCallback(async () => {
    setIsExporting(true);
    setExportProgressLabel('Archiving PNGs...');
    try {
      await exportAllPagesAsPngZip(paginated.pages, handwriting, paper, {
        dpi: 200,
        onProgress: (curr, total) => {
          setExportProgressLabel(`PNG ${curr}/${total}`);
        },
      });
      toast.success(`Downloaded ZIP with ${paginated.pages.length} PNG pages`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export PNG archive');
    } finally {
      setIsExporting(false);
      setExportProgressLabel(null);
    }
  }, [paginated.pages, handwriting, paper]);

  return (
    <div className="container mx-auto px-3.5 sm:px-6 py-6 sm:py-8 max-w-7xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <PenTool className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Handwriting Generator
              </h1>
              <Badge variant="secondary" className="text-[11px]">
                A4 Synthetic Engine
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Convert text, PDFs, Word docs, or OCR images into realistic multi-page handwritten A4 sheets.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="font-mono">
            {paginated.pages.length} {paginated.pages.length === 1 ? 'Page' : 'Pages'}
          </Badge>
          <Badge variant="outline" className="font-mono">
            {paginated.totalWords} Words
          </Badge>
        </div>
      </div>

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Compose & Style OR Sample Analyzer */}
        <div className="lg:col-span-5 space-y-4">
          <Tabs
            value={workspaceTab}
            onValueChange={(v) => setWorkspaceTab(v as 'compose' | 'analyzer')}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2 h-10">
              <TabsTrigger value="compose" className="text-xs gap-1.5">
                <PenTool className="h-3.5 w-3.5" />
                Compose &amp; Style
              </TabsTrigger>
              <TabsTrigger value="analyzer" className="text-xs gap-1.5">
                <ScanSearch className="h-3.5 w-3.5" />
                Sample Analyzer
              </TabsTrigger>
            </TabsList>

            <TabsContent value="compose" className="space-y-5 pt-3">
              {/* Document Input Card */}
              <Card className="shadow-card">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                        <FileText className="h-4 w-4 text-primary" />
                        Document Content
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        Type, paste, or import TXT, PDF, DOCX, or Image (OCR)
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant={showUploader ? 'secondary' : 'outline'}
                        size="sm"
                        className="h-7 px-2.5 text-xs gap-1"
                        onClick={() => setShowUploader((v) => !v)}
                      >
                        <Upload className="h-3 w-3" />
                        Import
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setText(SAMPLE_HANDWRITING_TEXT)}
                        title="Load sample text"
                      >
                        <Sparkles className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => setText('')}
                        title="Clear text"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {showUploader && (
                    <div className="space-y-2">
                      <FileUploader
                        accept=".txt,.md,.pdf,.docx,.png,.jpg,.jpeg,.webp"
                        multiple={false}
                        maxFiles={1}
                        maxSize={30 * 1024 * 1024}
                        onFilesSelected={handleFilesSelected}
                        label="Import Document or Image"
                        description="Supports TXT, MD, PDF, DOCX, and PNG/JPG (with OCR)"
                        showFileList={false}
                      />
                      {isImporting && (
                        <div className="flex items-center gap-2 text-xs text-primary bg-primary/10 rounded-lg px-3 py-2">
                          <Spinner size="sm" />
                          <span>{importStatus || 'Processing document...'}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <Textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Type or paste your text here... Use '# Heading' for headings and '- item' for bullet lists."
                    className="min-h-[190px] text-xs sm:text-sm leading-relaxed resize-y font-sans"
                  />
                </CardContent>
              </Card>

              {/* Handwriting & Paper Settings Card */}
              <Card className="shadow-card">
                <CardContent className="pt-5">
                  <HandwritingControls
                    handwriting={handwriting}
                    paper={paper}
                    activePreset={activePreset}
                    onSelectPreset={handleSelectPreset}
                    onChangeHandwriting={handleChangeHandwriting}
                    onChangePaper={handleChangePaper}
                    onResetDefaults={handleResetDefaults}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="analyzer" className="pt-3">
              <SampleAnalyzerPanel
                onApplyProfile={handleApplyAnalyzedProfile}
                onContinueEditing={() => setWorkspaceTab('compose')}
              />
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Column: Live Multi-Page A4 Preview */}
        <div className="lg:col-span-7 lg:sticky lg:top-20">
          <HandwritingPreview
            pages={paginated.pages}
            currentPageIndex={currentPageIndex}
            onPageChange={setCurrentPageIndex}
            handwriting={handwriting}
            paper={paper}
            onRefresh={() => setRefreshNonce((n) => n + 1)}
            onExportPdf={handleExportPdf}
            onExportCurrentPng={handleExportCurrentPng}
            onExportAllPngZip={handleExportAllPngZip}
            isExporting={isExporting}
            exportProgressLabel={exportProgressLabel}
          />
        </div>
      </div>
    </div>
  );
}
