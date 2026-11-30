import { CandidateSourceDocument } from './tavily';
import {
  CitationSummary5,
  MatchClassification,
  MatchGroupsSummary,
  PassageMatch,
  PlagiarismOptions,
  RiskLevel,
  SourceCategoriesSummary,
  SourceCategory,
  SourceVerificationStatus,
  VerifiedSource,
} from './types';

export const SOURCE_PALETTE: { color: string; rgb: [number, number, number] }[] = [
  { color: '#EF4444', rgb: [0.937, 0.267, 0.267] },
  { color: '#3B82F6', rgb: [0.231, 0.51, 0.965] },
  { color: '#8B5CF6', rgb: [0.545, 0.361, 0.965] },
  { color: '#F59E0B', rgb: [0.961, 0.62, 0.043] },
  { color: '#10B981', rgb: [0.063, 0.725, 0.506] },
  { color: '#06B6D4', rgb: [0.024, 0.714, 0.831] },
  { color: '#F43F5E', rgb: [0.957, 0.247, 0.369] },
  { color: '#6366F1', rgb: [0.388, 0.4, 0.945] },
  { color: '#D946EF', rgb: [0.851, 0.275, 0.937] },
  { color: '#84CC16', rgb: [0.518, 0.8, 0.086] },
  { color: '#0EA5E9', rgb: [0.055, 0.647, 0.914] },
  { color: '#F97316', rgb: [0.976, 0.451, 0.086] },
];

export interface ScoredPlagiarismData {
  sources: VerifiedSource[];
  deduplicatedMatches: PassageMatch[];
  allMatches: PassageMatch[];
  verbatimWords: number;
  paraphrasedWords: number;
  matchedWordsDeduplicated: number;
  semanticMatchedWords: number;
  verbatimPercentage: number;
  paraphrasedPercentage: number;
  similarityExact: number;
  originalPercentage: number;
  fullDocumentSimilarity: number;
  fullDocumentMatchedWords: number;
  riskLevel: RiskLevel;
  matchGroupsSummary: MatchGroupsSummary;
  citationSummary5: CitationSummary5;
  sourceCategoriesSummary: SourceCategoriesSummary;
}

function matchTypePriority(t: PassageMatch['matchType']): number {
  if (t === 'verbatim') return 3;
  if (t === 'paraphrased') return 2;
  return 1; // semantic
}

/**
 * Step 4 + Step 5: Non-Overlapping Lexical Scoring, Dual Main/Full Scores & Source Evidence Classification
 */
export function scoreAndClassifyPlagiarism(
  allMatches: PassageMatch[],
  activeSources: CandidateSourceDocument[],
  totalContentWords: number,
  _options: PlagiarismOptions,
  fullDocumentTotalWords?: number
): ScoredPlagiarismData {
  const sourceMatchesMap = new Map<string, PassageMatch[]>();
  for (const match of allMatches) {
    if (!sourceMatchesMap.has(match.sourceUrl)) {
      sourceMatchesMap.set(match.sourceUrl, []);
    }
    sourceMatchesMap.get(match.sourceUrl)!.push(match);
  }

  const tempSources: {
    url: string;
    title: string;
    domain: string;
    category: SourceCategory;
    verificationStatus: SourceVerificationStatus;
    matchClassification: MatchClassification;
    matches: PassageMatch[];
    matchedWordCount: number;
    verbatimWordCount: number;
    paraphrasedWordCount: number;
    supportingWordCount: number;
    semanticWordCount: number;
  }[] = [];

  for (const srcDoc of activeSources) {
    const matches = sourceMatchesMap.get(srcDoc.url) || [];
    if (matches.length === 0) continue;

    const firstMatch = matches[0];
    const uniqueSentenceMap = new Map<string, PassageMatch>();
    for (const m of matches) {
      const prev = uniqueSentenceMap.get(m.sentenceId);
      if (
        !prev ||
        matchTypePriority(m.matchType) > matchTypePriority(prev.matchType) ||
        (m.matchType === prev.matchType && m.confidence > prev.confidence)
      ) {
        uniqueSentenceMap.set(m.sentenceId, m);
      }
    }

    let verbatimWords = 0;
    let paraphrasedWords = 0;
    let supportingWords = 0;
    let semanticWords = 0;

    for (const m of uniqueSentenceMap.values()) {
      if (m.exclusionReason === 'supporting_section') {
        if (m.matchType === 'verbatim' || m.matchType === 'paraphrased') {
          supportingWords += m.wordCount;
        }
        continue;
      }
      if (m.isExcluded) continue;

      if (m.matchType === 'verbatim') {
        verbatimWords += m.wordCount;
      } else if (m.matchType === 'paraphrased') {
        paraphrasedWords += m.wordCount;
      } else if (m.matchType === 'semantic') {
        semanticWords += m.wordCount;
      }
    }

    const lexicalMainWords = verbatimWords + paraphrasedWords;
    let matchClassification: MatchClassification = 'No Qualifying Match Detected';
    if (verbatimWords > 0) {
      matchClassification = 'Exact Match';
    } else if (paraphrasedWords > 0) {
      matchClassification = 'Near-Exact Match';
    } else if (semanticWords > 0) {
      matchClassification = 'Potential Semantic Match';
    } else if (supportingWords > 0) {
      matchClassification = 'Supporting Section Only';
    }

    tempSources.push({
      url: srcDoc.url,
      title: srcDoc.title || firstMatch.sourceTitle,
      domain: firstMatch.sourceDomain,
      category: firstMatch.sourceCategory,
      verificationStatus: srcDoc.verificationStatus || 'Verified',
      matchClassification,
      matches,
      matchedWordCount: lexicalMainWords,
      verbatimWordCount: verbatimWords,
      paraphrasedWordCount: paraphrasedWords,
      supportingWordCount: supportingWords,
      semanticWordCount: semanticWords,
    });
  }

  // Sort by main lexical matched words, then supporting, then semantic
  tempSources.sort((a, b) => {
    if (b.matchedWordCount !== a.matchedWordCount) {
      return b.matchedWordCount - a.matchedWordCount;
    }
    if (b.supportingWordCount !== a.supportingWordCount) {
      return b.supportingWordCount - a.supportingWordCount;
    }
    return b.semanticWordCount - a.semanticWordCount;
  });

  const urlToSourceIndex = new Map<string, number>();
  const sources: VerifiedSource[] = tempSources.map((s, idx) => {
    const sourceIndex = idx + 1;
    urlToSourceIndex.set(s.url, sourceIndex);
    const paletteEntry = SOURCE_PALETTE[idx % SOURCE_PALETTE.length];
    const pct =
      totalContentWords > 0
        ? Math.round((s.matchedWordCount / totalContentWords) * 1000) / 10
        : 0;

    return {
      sourceIndex,
      url: s.url,
      domain: s.domain,
      title: s.title,
      category: s.category,
      verificationStatus: s.verificationStatus,
      matchClassification: s.matchClassification,
      color: paletteEntry.color,
      colorRgb: paletteEntry.rgb,
      matchedSentenceCount: s.matches.length,
      matchedWordCount: s.matchedWordCount,
      verbatimWordCount: s.verbatimWordCount,
      paraphrasedWordCount: s.paraphrasedWordCount,
      supportingWordCount: s.supportingWordCount,
      semanticWordCount: s.semanticWordCount,
      percentageOfDocument: pct,
      matches: s.matches,
    };
  });

  for (const m of allMatches) {
    const idx = urlToSourceIndex.get(m.sourceUrl);
    if (idx !== undefined) {
      m.sourceIndex = idx;
    }
  }

  // Deduplicate main-content matches (prefer Exact > Near-Exact > Semantic)
  const mainBestMap = new Map<string, PassageMatch>();
  const fullDocBestMap = new Map<string, PassageMatch>();

  for (const m of allMatches) {
    // Full document deduplication (includes supporting sections, excludes quote/citation exclusions)
    if (m.matchType !== 'semantic' && m.exclusionReason !== 'quotes' && m.exclusionReason !== 'citation') {
      const prevFull = fullDocBestMap.get(m.sentenceId);
      if (
        !prevFull ||
        matchTypePriority(m.matchType) > matchTypePriority(prevFull.matchType) ||
        (m.matchType === prevFull.matchType && m.confidence > prevFull.confidence)
      ) {
        fullDocBestMap.set(m.sentenceId, m);
      }
    }

    if (m.isExcluded) continue;

    const existing = mainBestMap.get(m.sentenceId);
    if (
      !existing ||
      matchTypePriority(m.matchType) > matchTypePriority(existing.matchType) ||
      (m.matchType === existing.matchType && m.confidence > existing.confidence)
    ) {
      mainBestMap.set(m.sentenceId, m);
    }
  }

  const deduplicatedMatches = Array.from(mainBestMap.values());

  let verbatimWords = 0;
  let paraphrasedWords = 0;
  let semanticMatchedWords = 0;

  for (const m of deduplicatedMatches) {
    if (m.matchType === 'verbatim') {
      verbatimWords += m.wordCount;
    } else if (m.matchType === 'paraphrased') {
      paraphrasedWords += m.wordCount;
    } else if (m.matchType === 'semantic') {
      semanticMatchedWords += m.wordCount;
    }
  }

  // Semantic matches are reported separately and NEVER added to lexical %
  const matchedWordsDeduplicated = verbatimWords + paraphrasedWords;

  const verbatimPercentage =
    totalContentWords > 0
      ? Math.round((verbatimWords / totalContentWords) * 1000) / 10
      : 0;
  const paraphrasedPercentage =
    totalContentWords > 0
      ? Math.round((paraphrasedWords / totalContentWords) * 1000) / 10
      : 0;

  const similarityExact = Math.min(
    100,
    Math.round((verbatimPercentage + paraphrasedPercentage) * 10) / 10
  );
  const originalPercentage = Math.max(
    0,
    Math.round((100 - similarityExact) * 10) / 10
  );

  // Full Document Similarity (Secondary)
  const fullMatchedWords = Array.from(fullDocBestMap.values()).reduce(
    (sum, m) => sum + m.wordCount,
    0
  );
  const effectiveFullTotal =
    fullDocumentTotalWords && fullDocumentTotalWords >= totalContentWords
      ? fullDocumentTotalWords
      : totalContentWords;
  const fullDocumentSimilarity =
    effectiveFullTotal > 0
      ? Math.min(100, Math.round((fullMatchedWords / effectiveFullTotal) * 1000) / 10)
      : similarityExact;

  let riskLevel: RiskLevel = 'Low';
  if (similarityExact >= 30) riskLevel = 'High';
  else if (similarityExact >= 15) riskLevel = 'Moderate';

  // Match Groups & 5-State Citation Summary
  const matchGroupsSummary: MatchGroupsSummary = {
    uncited_unquoted: { count: 0, words: 0 },
    quoted_without_citation: { count: 0, words: 0 },
    cited_without_quotes: { count: 0, words: 0 },
    cited_and_quoted: { count: 0, words: 0 },
  };
  const citationSummary5: CitationSummary5 = {
    nearby_citation: 0,
    quoted_and_cited: 0,
    quoted_no_citation: 0,
    without_citation: 0,
    uncertain: 0,
  };

  for (const m of deduplicatedMatches) {
    if (m.matchType === 'semantic') continue;
    const g = m.matchGroup;
    if (matchGroupsSummary[g]) {
      matchGroupsSummary[g].count++;
      matchGroupsSummary[g].words += m.wordCount;
    }
    const cs = m.citationState || 'uncertain';
    if (cs in citationSummary5) {
      citationSummary5[cs]++;
    }
  }

  const categoriesList: SourceCategory[] = [
    'Academic / Publication',
    'Reference / Wiki',
    'Technical / Docs',
    'News / Media',
    'Internet',
  ];
  const sourceCategoriesSummary = {} as SourceCategoriesSummary;
  for (const cat of categoriesList) {
    sourceCategoriesSummary[cat] = { count: 0, words: 0, percentage: 0 };
  }
  for (const src of sources) {
    const entry = sourceCategoriesSummary[src.category];
    if (entry) {
      entry.count++;
      entry.words += src.matchedWordCount;
    }
  }
  for (const cat of categoriesList) {
    const entry = sourceCategoriesSummary[cat];
    entry.percentage =
      totalContentWords > 0
        ? Math.round((entry.words / totalContentWords) * 1000) / 10
        : 0;
  }

  return {
    sources,
    deduplicatedMatches,
    allMatches,
    verbatimWords,
    paraphrasedWords,
    matchedWordsDeduplicated,
    semanticMatchedWords,
    verbatimPercentage,
    paraphrasedPercentage,
    similarityExact,
    originalPercentage,
    fullDocumentSimilarity,
    fullDocumentMatchedWords: fullMatchedWords,
    riskLevel,
    matchGroupsSummary,
    citationSummary5,
    sourceCategoriesSummary,
  };
}
