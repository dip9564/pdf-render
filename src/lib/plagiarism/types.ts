export type ScanDepthPreset = 'quick' | 'standard' | 'deep';

export type RiskLevel = 'High' | 'Moderate' | 'Low';

export type SourceCategory =
  | 'Academic / Publication'
  | 'Reference / Wiki'
  | 'Technical / Docs'
  | 'News / Media'
  | 'Internet';

export type SectionCategory = 'main_content' | 'supporting' | 'uncertain';

export type MatchGroup =
  | 'uncited_unquoted'
  | 'quoted_without_citation'
  | 'cited_without_quotes'
  | 'cited_and_quoted';

export type CitationState5 =
  | 'nearby_citation'
  | 'quoted_and_cited'
  | 'quoted_no_citation'
  | 'without_citation'
  | 'uncertain';

export type MatchType = 'verbatim' | 'paraphrased' | 'semantic' | 'none';

export type MatchClassification =
  | 'Exact Match'
  | 'Near-Exact Match'
  | 'Potential Semantic Match'
  | 'Supporting Section Only'
  | 'No Qualifying Match Detected';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  pageNumber: number;
}

export interface DocumentIntegrityFlags {
  flagsDetected: boolean;
  cyrillicCount: number;
  greekCount: number;
  zeroWidthCount?: number;
  mixedScriptWords: string[];
  hiddenTextCount: number;
  tinyTextCount: number;
}

export interface DetectedSection {
  id: string;
  title: string;
  category: SectionCategory;
  includedInMain: boolean;
  startPage: number;
  endPage: number;
  wordCount: number;
  sentenceCount: number;
  uncertaintyReason?: string;
}

export interface ExtractedSentence {
  id: string;
  text: string;
  cleanText: string;
  pageNumber: number;
  wordCount: number;
  words?: string[];
  sectionId?: string;
  sectionTitle?: string;
  sectionCategory?: SectionCategory;
  hasCitation: boolean;
  nextSentenceHasCitation?: boolean;
  citationType?: 'ieee' | 'apa' | 'mla' | 'narrative';
  hasQuotes: boolean;
  quoteSnippet?: string;
  bounds: BoundingBox[];
}

export interface PassageMatch {
  sentenceId: string;
  sentenceText: string;
  pageNumber: number;
  wordCount: number;
  sectionId?: string;
  sectionTitle?: string;
  sectionCategory?: SectionCategory;
  sourceIndex: number;
  sourceUrl: string;
  sourceTitle: string;
  sourceDomain: string;
  sourceCategory: SourceCategory;
  matchType: 'verbatim' | 'paraphrased' | 'semantic';
  confidence: number; // 0 to 100
  matchingRunLength: number;
  ngramScore: number;
  sequenceRatio: number;
  semanticScore: number;
  wordOverlap: number;
  sourceExcerpt: string;
  matchGroup: MatchGroup;
  citationState?: CitationState5;
  isExcluded: boolean;
  exclusionReason?: 'quotes' | 'citation' | 'supporting_section';
  bounds: BoundingBox[];
}

export type SourceVerificationStatus =
  | 'Verified'
  | 'Snippet Only'
  | 'Inaccessible'
  | 'Extraction Failed';

export interface VerifiedSource {
  sourceIndex: number;
  url: string;
  domain: string;
  title: string;
  category: SourceCategory;
  verificationStatus?: SourceVerificationStatus;
  matchClassification?: MatchClassification;
  color: string;
  colorRgb: [number, number, number];
  matchedSentenceCount: number;
  matchedWordCount: number;
  verbatimWordCount: number;
  paraphrasedWordCount: number;
  supportingWordCount?: number;
  semanticWordCount?: number;
  percentageOfDocument: number;
  matches: PassageMatch[];
}

export interface SearchCoverageStats {
  queriesAttempted: number;
  successfulQueries: number;
  uniqueSourcesDiscovered: number;
  fullPagesRetrieved: number;
  snippetOnlySources: number;
  failedSources: number;
  warning?: string;
}

export interface PlagiarismOptions {
  scanDepth: ScanDepthPreset;
  excludeQuotes: boolean;
  excludeCited: boolean;
  enableOcr: boolean;
  apiKey?: string;
  sectionOverrides?: Record<string, boolean>;
}

export interface MatchGroupsSummary {
  uncited_unquoted: { count: number; words: number };
  quoted_without_citation: { count: number; words: number };
  cited_without_quotes: { count: number; words: number };
  cited_and_quoted: { count: number; words: number };
}

export interface CitationSummary5 {
  nearby_citation: number;
  quoted_and_cited: number;
  quoted_no_citation: number;
  without_citation: number;
  uncertain: number;
}

export type SourceCategoriesSummary = Record<
  SourceCategory,
  { count: number; words: number; percentage: number }
>;

export interface PlagiarismResults {
  sessionId: string;
  appVersion?: string;
  filename: string;
  fileSizeBytes: number;
  totalPages: number;
  analyzedPages: number;
  referencesStrippedFromPage: number | null;
  scanDepth: ScanDepthPreset;
  excludeQuotes?: boolean;
  excludeCited?: boolean;
  totalContentWords: number;
  totalSentences: number;
  verbatimWords: number;
  paraphrasedWords: number;
  matchedWordsDeduplicated: number;
  verbatimPercentage: number;
  paraphrasedPercentage: number;
  similarityExact: number;
  originalPercentage: number;
  fullDocumentSimilarity?: number;
  fullDocumentMatchedWords?: number;
  fullDocumentTotalWords?: number;
  semanticMatchedWords?: number;
  riskLevel: RiskLevel;
  sources: VerifiedSource[];
  matchedPassages: PassageMatch[];
  sections?: DetectedSection[];
  noiseFilteredCount?: number;
  searchCoverage?: SearchCoverageStats;
  integrityFlags: DocumentIntegrityFlags;
  matchGroupsSummary: MatchGroupsSummary;
  citationSummary5?: CitationSummary5;
  sourceCategoriesSummary: SourceCategoriesSummary;
  downloadUrls?: {
    report: string;
    highlighted: string;
    combined: string;
  };
}

export interface ScanProgress {
  stage:
    | 'extracting'
    | 'ocr'
    | 'integrity_check'
    | 'querying'
    | 'searching'
    | 'verifying'
    | 'scoring'
    | 'generating_pdf'
    | 'complete'
    | 'error';
  percent: number;
  message: string;
}
