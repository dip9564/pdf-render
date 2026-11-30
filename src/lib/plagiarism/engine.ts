import { extractDocumentContent } from './extractor';
import { verifySentencesAgainstSources } from './matcher';
import { generateCombinedPdf } from './merger';
import { generateHighlightedPdf } from './pdfHighlighter';
import { generatePlagiarismReportPdf } from './reportGenerator';
import { scoreAndClassifyPlagiarism } from './scorer';
import { searchWebConcurrently } from './tavily';
import { PlagiarismOptions, PlagiarismResults, ScanProgress } from './types';

import { PLAGIARISM_SESSIONS } from '../../server/sessionStore';
export { PLAGIARISM_SESSIONS };

/**
 * Master Plagiarism Checker Orchestrator (Steps 1–6)
 */
export async function runPlagiarismCheck(
  pdfBytes: ArrayBuffer | Uint8Array,
  filename: string,
  options: PlagiarismOptions,
  onProgress?: (progress: ScanProgress) => void
): Promise<PlagiarismResults> {
  const sessionId = `plag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const uint8 = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);

  // Step 1 & 2: Validation, Noise Filtering, Integrity Checks & Section Classification
  onProgress?.({
    stage: 'extracting',
    percent: 8,
    message: 'Validating PDF, filtering noise, and classifying academic sections...',
  });

  const extracted = await extractDocumentContent(uint8, filename, {
    enableOcr: options.enableOcr,
    sectionOverrides: options.sectionOverrides,
    onProgress: (pct, msg) => {
      onProgress?.({
        stage: 'extracting',
        percent: pct,
        message: msg,
      });
    },
  });

  // Step 3: Query Selection & Concurrent Web Discovery (+ Extract Fallback)
  onProgress?.({
    stage: 'searching',
    percent: 32,
    message: `Selecting representative main-content queries (${options.scanDepth.toUpperCase()} depth)...`,
  });

  const { candidates, coverage } = await searchWebConcurrently(
    extracted.sentences,
    options.scanDepth,
    {
      apiKey: options.apiKey,
      sections: extracted.sections,
      onProgress: (pct, msg) => {
        onProgress?.({
          stage: 'searching',
          percent: pct,
          message: msg,
        });
      },
    }
  );

  // Step 4 & 5: Multi-Signal Verification + Citation Analysis
  onProgress?.({
    stage: 'verifying',
    percent: 62,
    message: 'Verifying main-content & supporting sections against discovered sources...',
  });

  const { matches, activeSources } = await verifySentencesAgainstSources(
    extracted.sentences,
    candidates,
    options,
    (pct, msg) => {
      onProgress?.({
        stage: 'verifying',
        percent: pct,
        message: msg,
      });
    },
    extracted.sections
  );

  // Non-Overlapping Lexical Scoring & Dual Main/Full Scores
  onProgress?.({
    stage: 'scoring',
    percent: 86,
    message: 'Computing non-overlapping lexical & full-document similarity scores...',
  });

  const scored = scoreAndClassifyPlagiarism(
    matches,
    activeSources,
    extracted.totalWords,
    options,
    extracted.fullDocumentTotalWords
  );

  // Step 6: Highlighted PDF & Compact 3-4 Page Report Generation
  onProgress?.({
    stage: 'generating_pdf',
    percent: 91,
    message: 'Generating Highlighted PDF and Compact Academic Similarity Report...',
  });

  const initialResults: PlagiarismResults = {
    sessionId,
    appVersion: 'v1.3.3',
    filename,
    fileSizeBytes: extracted.fileSizeBytes,
    totalPages: extracted.totalPages,
    analyzedPages: extracted.analyzedPages,
    referencesStrippedFromPage: extracted.referencesStrippedFromPage,
    scanDepth: options.scanDepth,
    excludeQuotes: options.excludeQuotes,
    excludeCited: options.excludeCited,
    totalContentWords: extracted.totalWords,
    totalSentences: extracted.sentences.filter((s) => {
      const inc = extracted.sections.find((sec) => sec.id === s.sectionId);
      return !inc || inc.includedInMain;
    }).length,
    verbatimWords: scored.verbatimWords,
    paraphrasedWords: scored.paraphrasedWords,
    matchedWordsDeduplicated: scored.matchedWordsDeduplicated,
    verbatimPercentage: scored.verbatimPercentage,
    paraphrasedPercentage: scored.paraphrasedPercentage,
    similarityExact: scored.similarityExact,
    originalPercentage: scored.originalPercentage,
    fullDocumentSimilarity: scored.fullDocumentSimilarity,
    fullDocumentMatchedWords: scored.fullDocumentMatchedWords,
    fullDocumentTotalWords: extracted.fullDocumentTotalWords,
    semanticMatchedWords: scored.semanticMatchedWords,
    riskLevel: scored.riskLevel,
    sources: scored.sources,
    matchedPassages: scored.allMatches,
    sections: extracted.sections,
    noiseFilteredCount: extracted.noiseFilteredCount,
    searchCoverage: coverage,
    integrityFlags: extracted.integrityFlags,
    matchGroupsSummary: scored.matchGroupsSummary,
    citationSummary5: scored.citationSummary5,
    sourceCategoriesSummary: scored.sourceCategoriesSummary,
  };

  // Highlight only main-content lexical matches on the PDF
  const highlightableMatches = scored.allMatches.filter(
    (m) => !m.isExcluded && m.matchType !== 'semantic'
  );

  const [highlightedPdfBytes, reportPdfBytes] = await Promise.all([
    generateHighlightedPdf(uint8, highlightableMatches, scored.sources),
    generatePlagiarismReportPdf(initialResults),
  ]);

  const combinedPdfBytes = await generateCombinedPdf(
    reportPdfBytes,
    highlightedPdfBytes
  );

  PLAGIARISM_SESSIONS.set(sessionId, {
    filename,
    reportPdfBytes,
    highlightedPdfBytes,
    combinedPdfBytes,
  });

  let downloadUrls: { report: string; highlighted: string; combined: string } | undefined;
  if (typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
    downloadUrls = {
      report: URL.createObjectURL(
        new Blob([reportPdfBytes as BlobPart], { type: 'application/pdf' })
      ),
      highlighted: URL.createObjectURL(
        new Blob([highlightedPdfBytes as BlobPart], { type: 'application/pdf' })
      ),
      combined: URL.createObjectURL(
        new Blob([combinedPdfBytes as BlobPart], { type: 'application/pdf' })
      ),
    };
  }

  const finalResults: PlagiarismResults = {
    ...initialResults,
    downloadUrls,
  };

  onProgress?.({
    stage: 'complete',
    percent: 100,
    message: 'Plagiarism check and report generation complete!',
  });

  return finalResults;
}
