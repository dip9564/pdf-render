import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  Image as ImageIcon,
  Maximize2,
  MoveHorizontal,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { A4_LOGICAL_HEIGHT, A4_LOGICAL_WIDTH } from '@/lib/handwriting/paperRenderer';
import { renderHandwrittenPage } from '@/lib/handwriting/pageRenderer';
import { PageLayout } from '@/lib/handwriting/textLayoutEngine';
import { HandwritingSettings, PaperSettings } from '@/lib/handwriting/types';

type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

interface HandwritingPreviewProps {
  pages: PageLayout[];
  currentPageIndex: number;
  onPageChange: (idx: number) => void;
  handwriting: HandwritingSettings;
  paper: PaperSettings;
  onRefresh: () => void;
  onExportPdf: () => void;
  onExportCurrentPng: () => void;
  onExportAllPngZip: () => void;
  isExporting: boolean;
  exportProgressLabel?: string | null;
}

export function HandwritingPreview({
  pages,
  currentPageIndex,
  onPageChange,
  handwriting,
  paper,
  onRefresh,
  onExportPdf,
  onExportCurrentPng,
  onExportAllPngZip,
  isExporting,
  exportProgressLabel,
}: HandwritingPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [customScale, setCustomScale] = useState<number>(0.85);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: 760,
  });
  const [isRendering, setIsRendering] = useState(false);

  // Track viewport container dimensions for Fit to Width / Fit to Page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activePage = pages[currentPageIndex] ?? pages[0];

  // Render active page onto the preview canvas
  useEffect(() => {
    if (!canvasRef.current || !activePage) return;
    setIsRendering(true);
    const frameId = requestAnimationFrame(() => {
      try {
        if (canvasRef.current) {
          renderHandwrittenPage({
            page: activePage,
            handwriting,
            paper,
            dpi: 120, // Crisp preview resolution
            targetCanvas: canvasRef.current,
          });
        }
      } finally {
        setIsRendering(false);
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [activePage, handwriting, paper]);

  const computedScale = (() => {
    const availW = Math.max(240, containerSize.width - 40);
    const availH = Math.max(320, containerSize.height - 40);
    if (zoomMode === 'fit-width') {
      return Math.min(1.4, availW / A4_LOGICAL_WIDTH);
    }
    if (zoomMode === 'fit-page') {
      return Math.min(availW / A4_LOGICAL_WIDTH, availH / A4_LOGICAL_HEIGHT);
    }
    return customScale;
  })();

  const displayWidth = Math.round(A4_LOGICAL_WIDTH * computedScale);
  const displayHeight = Math.round(A4_LOGICAL_HEIGHT * computedScale);

  const handleZoomIn = () => {
    const next = Math.min(1.8, Number((computedScale + 0.15).toFixed(2)));
    setCustomScale(next);
    setZoomMode('custom');
  };

  const handleZoomOut = () => {
    const next = Math.max(0.35, Number((computedScale - 0.15).toFixed(2)));
    setCustomScale(next);
    setZoomMode('custom');
  };

  return (
    <div className="flex flex-col h-full rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      {/* Top Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-border bg-surface-secondary/70">
        {/* Left: Page Navigation */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPageIndex <= 0}
            onClick={() => onPageChange(currentPageIndex - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs font-medium px-2 tabular-nums">
            Page {currentPageIndex + 1} of {pages.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPageIndex >= pages.length - 1}
            onClick={() => onPageChange(currentPageIndex + 1)}
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Badge variant="secondary" className="hidden sm:inline-flex text-[11px] ml-1">
            A4 · 210×297 mm
          </Badge>
        </div>

        {/* Center: Zoom & Fit Controls */}
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={handleZoomOut}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs font-mono w-11 text-center tabular-nums text-muted-foreground">
            {Math.round(computedScale * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={handleZoomIn}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant={zoomMode === 'fit-width' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-8 px-2 text-xs gap-1"
            onClick={() => setZoomMode('fit-width')}
            title="Fit to width"
          >
            <MoveHorizontal className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Width</span>
          </Button>
          <Button
            type="button"
            variant={zoomMode === 'fit-page' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-8 px-2 text-xs gap-1"
            onClick={() => setZoomMode('fit-page')}
            title="Fit to page"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Page</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={onRefresh}
            title="Refresh preview"
          >
            <RefreshCw className={isRendering ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
          </Button>
        </div>

        {/* Right: Export Actions */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            disabled={isExporting}
            onClick={onExportCurrentPng}
            title="Export current page as PNG"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </Button>
          {pages.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              disabled={isExporting}
              onClick={onExportAllPngZip}
              title="Export all pages as PNG (ZIP)"
            >
              <FileArchive className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">All PNGs</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs gap-1.5"
            disabled={isExporting}
            onClick={onExportPdf}
          >
            {isExporting ? (
              <>
                <Spinner size="sm" className="text-primary-foreground" />
                <span>{exportProgressLabel || 'Exporting...'}</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto bg-muted/60 dark:bg-[#0E111D] p-5 flex items-start justify-center min-h-[540px]"
      >
        <div
          className="relative rounded-sm shadow-[0_10px_35px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.55)] ring-1 ring-black/10 transition-[width,height] duration-150"
          style={{ width: displayWidth, height: displayHeight }}
        >
          <canvas
            ref={canvasRef}
            style={{ width: displayWidth, height: displayHeight }}
            className="block rounded-sm"
          />
        </div>
      </div>

      {/* Multi-page Quick Jump Strip (when > 1 page) */}
      {pages.length > 1 && (
        <div className="flex items-center gap-1.5 px-3.5 py-2 border-t border-border bg-surface-secondary/60 overflow-x-auto">
          <span className="text-[11px] font-medium text-muted-foreground mr-1 shrink-0">
            Pages:
          </span>
          {pages.map((p, idx) => (
            <button
              key={p.pageIndex}
              type="button"
              onClick={() => onPageChange(idx)}
              className={
                idx === currentPageIndex
                  ? 'h-6 min-w-[26px] px-2 rounded-md text-xs font-semibold bg-primary text-primary-foreground'
                  : 'h-6 min-w-[26px] px-2 rounded-md text-xs font-medium bg-card border border-border text-muted-foreground hover:text-foreground'
              }
            >
              {idx + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
