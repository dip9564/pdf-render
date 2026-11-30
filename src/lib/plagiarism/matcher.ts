import {
  computeCosineSimilarity,
  computeEmbedding,
} from './embeddings';
import { CandidateSourceDocument } from './tavily';
import {
  CitationState5,
  DetectedSection,
  ExtractedSentence,
  MatchGroup,
  PassageMatch,
  PlagiarismOptions,
  SourceCategory,
} from './types';

const STOP_AND_GENERIC_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
  'been', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'its', 'into',
  'also', 'than', 'then', 'they', 'their', 'which', 'what', 'when', 'where',
  'how', 'all', 'any', 'both', 'each', 'more', 'most', 'other', 'some', 'such',
  'only', 'own', 'same', 'very', 'just', 'about', 'above', 'after', 'again',
  'between', 'through', 'during', 'before', 'under', 'over', 'using', 'used',
  'based', 'system', 'project', 'paper', 'report', 'study', 'research', 'work',
  'section', 'chapter', 'figure', 'table', 'university', 'college', 'department',
  'institute', 'engineering', 'technology', 'student', 'students',
]);

const BOILERPLATE_SENTENCE_REGEX =
  /(?:submitted in partial fulfillment|partial fulfillment of the requirements|express our sincere gratitude|bonafide certificate|hereby declare that|roll\s*no|registration\s*no|affiliated to)/i;

/**
 * Tokenize text into lower-case alphanumeric word tokens
 */
export function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Count substantive (non-stopword, non-generic-academic) shared words
 */
function countSubstantiveSharedWords(docWords: string[], srcWordSet: Set<string>): number {
  const seen = new Set<string>();
  let count = 0;
  for (const w of docWords) {
    if (w.length >= 3 && !STOP_AND_GENERIC_WORDS.has(w) && srcWordSet.has(w) && !seen.has(w)) {
      seen.add(w);
      count++;
    }
  }
  return count;
}

/**
 * Find the length of the longest contiguous common sequence of words
 */
export function findLongestContiguousWordRun(
  docWords: string[],
  sourceWords: string[]
): { length: number; startDocIdx: number; startSrcIdx: number } {
  if (docWords.length === 0 || sourceWords.length === 0) {
    return { length: 0, startDocIdx: 0, startSrcIdx: 0 };
  }

  let maxLength = 0;
  let bestDocIdx = 0;
  let bestSrcIdx = 0;

  const srcWordPositions = new Map<string, number[]>();
  for (let j = 0; j < sourceWords.length; j++) {
    const w = sourceWords[j];
    if (!srcWordPositions.has(w)) {
      srcWordPositions.set(w, []);
    }
    srcWordPositions.get(w)!.push(j);
  }

  for (let i = 0; i < docWords.length; i++) {
    if (docWords.length - i <= maxLength) break;
    const candidatePositions = srcWordPositions.get(docWords[i]);
    if (!candidatePositions) continue;

    for (const j of candidatePositions) {
      let run = 0;
      while (
        i + run < docWords.length &&
        j + run < sourceWords.length &&
        docWords[i + run] === sourceWords[j + run]
      ) {
        run++;
      }
      if (run > maxLength) {
        maxLength = run;
        bestDocIdx = i;
        bestSrcIdx = j;
      }
    }
  }

  return { length: maxLength, startDocIdx: bestDocIdx, startSrcIdx: bestSrcIdx };
}

/**
 * Compute n-gram containment: |doc_ngrams ∩ src_ngrams| / |doc_ngrams|
 */
export function computeNGramContainment(
  docWords: string[],
  sourceWords: string[],
  n: number
): number {
  if (docWords.length < n || sourceWords.length < n) return 0;

  const docGrams = new Set<string>();
  for (let i = 0; i <= docWords.length - n; i++) {
    docGrams.add(docWords.slice(i, i + n).join(' '));
  }
  if (docGrams.size === 0) return 0;

  const srcGrams = new Set<string>();
  for (let j = 0; j <= sourceWords.length - n; j++) {
    srcGrams.add(sourceWords.slice(j, j + n).join(' '));
  }

  let intersectionCount = 0;
  for (const gram of docGrams) {
    if (srcGrams.has(gram)) intersectionCount++;
  }
  return intersectionCount / docGrams.size;
}

export function compute4GramContainment(docWords: string[], sourceWords: string[]): number {
  return computeNGramContainment(docWords, sourceWords, 4);
}

/**
 * Compute sequence similarity ratio between word lists (with asymmetric containment support)
 */
export function computeSequenceSimilarityRatio(
  wordsA: string[],
  wordsB: string[]
): number {
  if (wordsA.length === 0 || wordsB.length === 0) return 0;

  function matchingBlocks(
    a: string[],
    b: string[],
    aStart: number,
    aEnd: number,
    bStart: number,
    bEnd: number
  ): number {
    let maxMatch = 0;
    let bestA = 0;
    let bestB = 0;

    for (let i = aStart; i < aEnd; i++) {
      for (let j = bStart; j < bEnd; j++) {
        let k = 0;
        while (i + k < aEnd && j + k < bEnd && a[i + k] === b[j + k]) {
          k++;
        }
        if (k > maxMatch) {
          maxMatch = k;
          bestA = i;
          bestB = j;
        }
      }
    }

    if (maxMatch === 0) return 0;

    return (
      maxMatch +
      matchingBlocks(a, b, aStart, bestA, bStart, bestB) +
      matchingBlocks(a, b, bestA + maxMatch, aEnd, bestB + maxMatch, bEnd)
    );
  }

  const windowSize = Math.min(wordsB.length, Math.max(wordsA.length * 2, 40));
  let maxRatio = 0;

  for (let offset = 0; offset <= wordsB.length - windowSize; offset += Math.floor(windowSize / 2)) {
    const subB = wordsB.slice(offset, offset + windowSize);
    const matches = matchingBlocks(wordsA, subB, 0, wordsA.length, 0, subB.length);
    const symRatio = (2 * matches) / (wordsA.length + subB.length);
    // Asymmetric containment when a short sentence is embedded inside a longer source sentence
    const asymRatio = wordsB.length <= wordsA.length * 2.5 ? matches / wordsA.length : 0;
    const ratio = Math.max(symRatio, asymRatio * 0.85);
    if (ratio > maxRatio) maxRatio = ratio;
    if (maxRatio >= 0.9) break;
  }

  if (wordsB.length <= windowSize) {
    const matches = matchingBlocks(wordsA, wordsB, 0, wordsA.length, 0, wordsB.length);
    const symRatio = (2 * matches) / (wordsA.length + wordsB.length);
    const asymRatio = wordsB.length <= wordsA.length * 2.5 ? matches / wordsA.length : 0;
    const ratio = Math.max(symRatio, asymRatio * 0.85);
    if (ratio > maxRatio) maxRatio = ratio;
  }

  return maxRatio;
}

export function computeWordOverlap(docWords: string[], sourceWords: string[]): number {
  if (docWords.length === 0 || sourceWords.length === 0) return 0;
  const docSet = new Set(docWords);
  const srcSet = new Set(sourceWords);
  let overlap = 0;
  for (const w of docSet) {
    if (srcSet.has(w)) overlap++;
  }
  return overlap / docSet.size;
}

export function classifyDomainCategory(domain: string): SourceCategory {
  const d = domain.toLowerCase();
  if (
    d.endsWith('.edu') ||
    d.endsWith('.ac.uk') ||
    d.endsWith('.ac.in') ||
    d.includes('arxiv.org') ||
    d.includes('ieee.org') ||
    d.includes('acm.org') ||
    d.includes('springer.com') ||
    d.includes('sciencedirect.com') ||
    d.includes('nature.com') ||
    d.includes('nih.gov') ||
    d.includes('pubmed') ||
    d.includes('jstor.org') ||
    d.includes('researchgate.net')
  ) {
    return 'Academic / Publication';
  }
  if (
    d.includes('wikipedia.org') ||
    d.includes('wikimedia.org') ||
    d.includes('britannica.com') ||
    d.includes('wiktionary.org')
  ) {
    return 'Reference / Wiki';
  }
  if (
    d.includes('github.com') ||
    d.includes('stackoverflow.com') ||
    d.includes('developer.mozilla.org') ||
    d.includes('w3schools.com') ||
    d.includes('docs.') ||
    d.includes('geeksforgeeks.org') ||
    d.includes('medium.com') ||
    d.includes('dev.to')
  ) {
    return 'Technical / Docs';
  }
  if (
    d.includes('bbc.com') ||
    d.includes('reuters.com') ||
    d.includes('nytimes.com') ||
    d.includes('theguardian.com') ||
    d.includes('cnn.com') ||
    d.includes('forbes.com')
  ) {
    return 'News / Media';
  }
  return 'Internet';
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return rawUrl.split('/')[0] || rawUrl;
  }
}

/**
 * Split source text on newlines first (preventing list/heading merges), then on sentence boundaries
 */
export function splitSourceSentences(text: string): string[] {
  const lines = text.split(/\n+/);
  const out: string[] = [];
  for (const line of lines) {
    const parts = line
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 25);
    out.push(...parts);
  }
  return out;
}

/**
 * Step 4 + Step 5: Multi-Signal Verification (Exact, Near-Exact, Separate Semantic, Citation Analysis)
 */
export async function verifySentencesAgainstSources(
  sentences: ExtractedSentence[],
  sources: CandidateSourceDocument[],
  options: PlagiarismOptions,
  onProgress?: (percent: number, message: string) => void,
  sections?: DetectedSection[]
): Promise<{ matches: PassageMatch[]; activeSources: CandidateSourceDocument[] }> {
  const verifiedMatches: PassageMatch[] = [];
  const sourceMatchesCount = new Map<string, number>();

  const includedSectionIds = sections
    ? new Set(sections.filter((s) => s.includedInMain).map((s) => s.id))
    : null;

  // Scan ONLY included main-content sections (never scan supporting front/back matter)
  const eligibleSentences = sentences.filter((s) => {
    if (includedSectionIds && s.sectionId && !includedSectionIds.has(s.sectionId)) return false;
    if (s.wordCount < 7) return false;
    if (BOILERPLATE_SENTENCE_REGEX.test(s.text)) return false;
    return true;
  });

  const docTokens = eligibleSentences.map((s) => {
    const words = s.words && s.words.length > 0 ? s.words : tokenizeWords(s.text);
    const wordSet = new Set(words);
    const cleanHash = words.join(' ');
    const fourGrams: string[] = [];
    for (let i = 0; i <= words.length - 4; i++) {
      fourGrams.push(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`);
    }
    const threeGrams: string[] = [];
    for (let i = 0; i <= words.length - 3; i++) {
      threeGrams.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    }
    return {
      sentence: s,
      words,
      wordSet,
      cleanHash,
      fourGrams,
      threeGrams,
    };
  });

  const docEmbeddings = new Map<string, Float32Array>();
  const srcEmbeddings = new Map<string, Float32Array>();

  for (let sIdx = 0; sIdx < sources.length; sIdx++) {
    const srcDoc = sources[sIdx];
    const srcDomain = extractDomainFromUrl(srcDoc.url);
    const srcCategory = classifyDomainCategory(srcDomain);

    onProgress?.(
      62 + Math.round((sIdx / Math.max(1, sources.length)) * 22),
      `Verifying passages against source ${sIdx + 1} of ${sources.length} (${srcDomain})...`
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    const srcWords = tokenizeWords(srcDoc.fullContent).slice(0, 12000);
    if (srcWords.length < 15) continue;

    const srcWordSet = new Set(srcWords);
    const src4GramSet = new Set<string>();
    for (let j = 0; j <= srcWords.length - 4; j++) {
      src4GramSet.add(`${srcWords[j]} ${srcWords[j + 1]} ${srcWords[j + 2]} ${srcWords[j + 3]}`);
    }
    const src3GramSet = new Set<string>();
    for (let j = 0; j <= srcWords.length - 3; j++) {
      src3GramSet.add(`${srcWords[j]} ${srcWords[j + 1]} ${srcWords[j + 2]}`);
    }

    const srcSentenceTokens = splitSourceSentences(srcDoc.fullContent)
      .slice(0, 450)
      .map((text) => {
        const sw = tokenizeWords(text);
        return { text, words: sw, wordSet: new Set(sw), cleanHash: sw.join(' ') };
      })
      .filter((st) => st.words.length >= 5);

    for (const { sentence, words: docWords, wordSet: docWordSet, cleanHash, fourGrams, threeGrams } of docTokens) {
      // Substantive shared words gate (>= 4 non-stopword, non-generic shared words)
      if (countSubstantiveSharedWords(docWords, srcWordSet) < 4) {
        continue;
      }

      // Find best matching candidate sentence in source
      let bestSentenceOverlap = 0;
      let candidateSrcSentence = '';
      let candidateSrcWords: string[] = [];
      let exactHashMatch = false;

      for (const srcSent of srcSentenceTokens) {
        if (srcSent.cleanHash === cleanHash) {
          exactHashMatch = true;
          bestSentenceOverlap = 1;
          candidateSrcSentence = srcSent.text;
          candidateSrcWords = srcSent.words;
          break;
        }
        let hits = 0;
        for (const w of docWordSet) {
          if (srcSent.wordSet.has(w)) hits++;
        }
        const ov = docWordSet.size > 0 ? hits / docWordSet.size : 0;
        if (ov > bestSentenceOverlap) {
          bestSentenceOverlap = ov;
          candidateSrcSentence = srcSent.text;
          candidateSrcWords = srcSent.words;
        }
      }

      // 4-gram and 3-gram containment
      let fourHits = 0;
      for (const g of fourGrams) {
        if (src4GramSet.has(g)) fourHits++;
      }
      const ngram4Containment = fourGrams.length > 0 ? fourHits / fourGrams.length : 0;

      let threeHits = 0;
      for (const g of threeGrams) {
        if (src3GramSet.has(g)) threeHits++;
      }
      const ngram3Containment = threeGrams.length > 0 ? threeHits / threeGrams.length : 0;

      const contiguousRun =
        ngram3Containment > 0 || bestSentenceOverlap >= 0.35
          ? findLongestContiguousWordRun(
              docWords,
              candidateSrcWords.length > 0 ? candidateSrcWords : srcWords
            )
          : { length: 0, startDocIdx: 0, startSrcIdx: 0 };

      const sequenceRatio =
        candidateSrcWords.length > 0 && bestSentenceOverlap >= 0.35
          ? computeSequenceSimilarityRatio(docWords, candidateSrcWords)
          : 0;

      // Exact Match rules (Step 4)
      const isExact =
        exactHashMatch ||
        (contiguousRun.length >= 7 &&
          (contiguousRun.length / docWords.length >= 0.25 || contiguousRun.length >= 10)) ||
        ngram4Containment >= 0.45 ||
        sequenceRatio >= 0.75;

      // Near-Exact Match rules (Step 4)
      const isNearExact =
        !isExact &&
        ((bestSentenceOverlap >= 0.55 && sequenceRatio >= 0.48) ||
          ngram3Containment >= 0.35 ||
          (contiguousRun.length >= 5 && contiguousRun.length / docWords.length >= 0.22));

      // Potential Semantic Similarity (Optional & Separate, Step 4)
      let isSemanticOnly = false;
      let semanticScore = 0;
      if (!isExact && !isNearExact && bestSentenceOverlap >= 0.15 && candidateSrcSentence) {
        try {
          if (!docEmbeddings.has(sentence.id)) {
            docEmbeddings.set(sentence.id, await computeEmbedding(sentence.text));
          }
          const docEmb = docEmbeddings.get(sentence.id)!;
          let srcEmb = srcEmbeddings.get(candidateSrcSentence);
          if (!srcEmb) {
            srcEmb = await computeEmbedding(candidateSrcSentence);
            srcEmbeddings.set(candidateSrcSentence, srcEmb);
          }
          semanticScore = computeCosineSimilarity(docEmb, srcEmb);
          if (semanticScore >= 0.78) {
            isSemanticOnly = true;
          }
        } catch {
          // Graceful fallback if embeddings fail
        }
      }

      if (!isExact && !isNearExact && !isSemanticOnly) continue;

      const matchType: 'verbatim' | 'paraphrased' | 'semantic' = isExact
        ? 'verbatim'
        : isNearExact
        ? 'paraphrased'
        : 'semantic';

      const confidence = isExact
        ? Math.min(
            100,
            Math.round(
              Math.max(
                exactHashMatch ? 100 : 0,
                sequenceRatio * 100,
                ngram4Containment * 100,
                (contiguousRun.length / docWords.length) * 100
              )
            )
          )
        : isNearExact
        ? Math.min(
            100,
            Math.round(Math.max(sequenceRatio * 100, ngram3Containment * 100, bestSentenceOverlap * 100))
          )
        : Math.min(100, Math.round(semanticScore * 100));

      if (confidence < 25) continue;

      // Citation groups & 5-state citation analysis (Step 5)
      const cited = Boolean(sentence.hasCitation || sentence.nextSentenceHasCitation);
      let matchGroup: MatchGroup = 'uncited_unquoted';
      let citationState: CitationState5 = 'without_citation';

      if (sentence.hasQuotes && cited) {
        matchGroup = 'cited_and_quoted';
        citationState = 'quoted_and_cited';
      } else if (sentence.hasQuotes && !cited) {
        matchGroup = 'quoted_without_citation';
        citationState = 'quoted_no_citation';
      } else if (!sentence.hasQuotes && cited) {
        matchGroup = 'cited_without_quotes';
        citationState = 'nearby_citation';
      } else {
        matchGroup = 'uncited_unquoted';
        citationState = 'without_citation';
      }

      // Exclusion check (Supporting section OR quote/citation exclusion)
      const isSupporting =
        includedSectionIds !== null &&
        sentence.sectionId !== undefined &&
        !includedSectionIds.has(sentence.sectionId);

      let isExcluded = false;
      let exclusionReason: 'quotes' | 'citation' | 'supporting_section' | undefined;
      if (isSupporting) {
        isExcluded = true;
        exclusionReason = 'supporting_section';
      } else if (options.excludeQuotes && sentence.hasQuotes) {
        isExcluded = true;
        exclusionReason = 'quotes';
      } else if (options.excludeCited && sentence.hasCitation) {
        isExcluded = true;
        exclusionReason = 'citation';
      }

      verifiedMatches.push({
        sentenceId: sentence.id,
        sentenceText: sentence.text,
        pageNumber: sentence.pageNumber,
        wordCount: sentence.wordCount,
        sectionId: sentence.sectionId,
        sectionTitle: sentence.sectionTitle,
        sectionCategory: sentence.sectionCategory,
        sourceIndex: sIdx + 1,
        sourceUrl: srcDoc.url,
        sourceTitle: srcDoc.title,
        sourceDomain: srcDomain,
        sourceCategory: srcCategory,
        matchType,
        confidence,
        matchingRunLength: contiguousRun.length,
        ngramScore: ngram4Containment,
        sequenceRatio,
        semanticScore,
        wordOverlap: bestSentenceOverlap,
        sourceExcerpt: (candidateSrcSentence || srcDoc.snippet || '').slice(0, 300),
        matchGroup,
        citationState,
        isExcluded,
        exclusionReason,
        bounds: sentence.bounds,
      });

      sourceMatchesCount.set(srcDoc.url, (sourceMatchesCount.get(srcDoc.url) || 0) + 1);
    }
  }

  const activeSources = sources.filter(
    (src) => (sourceMatchesCount.get(src.url) || 0) > 0
  );

  return { matches: verifiedMatches, activeSources };
}
