import {
  DetectedSection,
  ExtractedSentence,
  ScanDepthPreset,
  SearchCoverageStats,
  SourceVerificationStatus,
} from './types';

export interface TavilySearchResultItem {
  title: string;
  url: string;
  content: string;
  raw_content?: string | null;
  score?: number;
}

export interface CandidateSourceDocument {
  url: string;
  title: string;
  snippet: string;
  fullContent: string;
  verificationStatus?: SourceVerificationStatus;
}

export const SCAN_PRESET_CONFIG: Record<
  ScanDepthPreset,
  { queryCount: number; searchDepth: 'basic' | 'advanced'; maxResults: number }
> = {
  quick: { queryCount: 6, searchDepth: 'basic', maxResults: 3 },
  standard: { queryCount: 10, searchDepth: 'advanced', maxResults: 4 },
  deep: { queryCount: 18, searchDepth: 'advanced', maxResults: 5 },
};

const GENERIC_BOILERPLATE_REGEX =
  /^(?:in this (?:project|paper|report|study|section)|as shown in (?:figure|table)|the following table|figure \d+ shows|this chapter (?:presents|discusses|introduces))/i;

/**
 * Remove citations, quotes, and punctuation to form a clean search query of 10-14 words
 */
export function cleanSentenceForSearchQuery(text: string): string {
  const clean = text
    .replace(/\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\]/g, ' ')
    .replace(/\([A-Z][^)]*(?:19|20)\d{2}[^)]*\)/g, ' ')
    .replace(/["“”'‘’]/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = clean.split(' ').filter((w) => w.length > 2);
  return words.slice(0, 13).join(' ');
}

/**
 * Select distinctive sentences (>= 8 words, skipping boilerplate) evenly across all pages
 * of included main-content sections.
 */
export function selectRepresentativeSentences(
  sentences: ExtractedSentence[],
  maxQueries: number,
  sections?: DetectedSection[]
): ExtractedSentence[] {
  const includedIds = sections
    ? new Set(sections.filter((s) => s.includedInMain).map((s) => s.id))
    : null;

  const eligible = sentences.filter((s) => {
    if (includedIds && s.sectionId && !includedIds.has(s.sectionId)) return false;
    if (s.wordCount < 8) return false;
    if (GENERIC_BOILERPLATE_REGEX.test(s.text.trim())) return false;
    return true;
  });

  if (eligible.length <= maxQueries) {
    return eligible;
  }

  const pageMap = new Map<number, ExtractedSentence[]>();
  for (const s of eligible) {
    if (!pageMap.has(s.pageNumber)) {
      pageMap.set(s.pageNumber, []);
    }
    pageMap.get(s.pageNumber)!.push(s);
  }

  const pages = Array.from(pageMap.keys()).sort((a, b) => a - b);
  const selected: ExtractedSentence[] = [];
  const selectedIds = new Set<string>();
  const queriesPerPage = Math.max(1, Math.floor(maxQueries / Math.max(1, pages.length)));

  for (const pageNum of pages) {
    const pageSentences = pageMap.get(pageNum)!;
    const prioritized = [...pageSentences].sort((a, b) => {
      const aScore = (a.hasCitation ? 10 : 0) + (a.hasQuotes ? 5 : 0) + Math.abs(a.wordCount - 16);
      const bScore = (b.hasCitation ? 10 : 0) + (b.hasQuotes ? 5 : 0) + Math.abs(b.wordCount - 16);
      return aScore - bScore;
    });

    let taken = 0;
    for (const cand of prioritized) {
      if (taken >= queriesPerPage) break;
      if (!selectedIds.has(cand.id)) {
        selected.push(cand);
        selectedIds.add(cand.id);
        taken++;
      }
    }
    if (selected.length >= maxQueries) break;
  }

  if (selected.length < maxQueries) {
    const remaining = eligible.filter((s) => !selectedIds.has(s.id));
    const step = Math.max(1, Math.floor(remaining.length / (maxQueries - selected.length)));
    for (let i = 0; i < remaining.length && selected.length < maxQueries; i += step) {
      selected.push(remaining[i]);
      selectedIds.add(remaining[i].id);
    }
  }

  return selected.slice(0, maxQueries);
}

/**
 * Clean HTML markup and normalize whitespace
 */
export function stripHtmlToText(rawHtml: string): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

async function executeTavilyQuery(
  query: string,
  searchDepth: 'basic' | 'advanced',
  maxResults: number,
  apiKey?: string
): Promise<{ ok: boolean; results: TavilySearchResultItem[]; warning?: string }> {
  const payload = {
    query,
    search_depth: searchDepth,
    include_raw_content: true,
    max_results: maxResults,
    api_key: apiKey || undefined,
  };

  try {
    const response = await fetch('/api/tavily-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = await response.json();
      return {
        ok: !data.warning,
        results: (data.results || []) as TavilySearchResultItem[],
        warning: data.warning,
      };
    }

    if (apiKey) {
      const directResponse = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: searchDepth,
          include_raw_content: true,
          max_results: maxResults,
        }),
      });
      if (directResponse.ok) {
        const data = await directResponse.json();
        return { ok: true, results: (data.results || []) as TavilySearchResultItem[] };
      }
    }
  } catch (err) {
    console.warn(`Search failed for query "${query}":`, err);
  }

  return { ok: false, results: [] };
}

async function executeTavilyExtractFallback(
  urls: string[],
  apiKey?: string
): Promise<Map<string, string>> {
  const extractedMap = new Map<string, string>();
  if (urls.length === 0) return extractedMap;

  try {
    const res = await fetch('/api/tavily-extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: urls.slice(0, 10), api_key: apiKey || undefined }),
    });
    if (res.ok) {
      const data = await res.json();
      for (const item of data.results || []) {
        if (item.url && item.raw_content) {
          const clean = stripHtmlToText(item.raw_content);
          if (clean.length >= 200) {
            extractedMap.set(item.url, clean);
          }
        }
      }
    }
  } catch {
    // Fallback extract is best-effort
  }

  return extractedMap;
}

/**
 * Step 3: Concurrent Web Search + Tavily Extract Fallback + Coverage Telemetry
 */
export async function searchWebConcurrently(
  sentences: ExtractedSentence[],
  preset: ScanDepthPreset,
  options: {
    apiKey?: string;
    sections?: DetectedSection[];
    onProgress?: (percent: number, message: string) => void;
  } = {}
): Promise<{ candidates: CandidateSourceDocument[]; coverage: SearchCoverageStats }> {
  const config = SCAN_PRESET_CONFIG[preset];
  const querySentences = selectRepresentativeSentences(
    sentences,
    config.queryCount,
    options.sections
  );

  // Deduplicate queries
  const queries = Array.from(
    new Set(querySentences.map((s) => cleanSentenceForSearchQuery(s.text)).filter(Boolean))
  );

  const candidateMap = new Map<string, CandidateSourceDocument>();
  let successfulQueries = 0;
  let searchWarning: string | undefined;

  if (queries.length > 0) {
    const CONCURRENCY_LIMIT = 4;
    let completed = 0;

    for (let i = 0; i < queries.length; i += CONCURRENCY_LIMIT) {
      const batch = queries.slice(i, i + CONCURRENCY_LIMIT);
      await Promise.all(
        batch.map(async (q) => {
          const { ok, results, warning } = await executeTavilyQuery(
            q,
            config.searchDepth,
            config.maxResults,
            options.apiKey
          );
          if (warning && !searchWarning) searchWarning = warning;
          if (ok) successfulQueries++;

          for (const item of results) {
            if (!item.url || candidateMap.has(item.url)) continue;

            let full = '';
            let verificationStatus: SourceVerificationStatus = 'Extraction Failed';
            if (item.raw_content && item.raw_content.length > 200) {
              full = stripHtmlToText(item.raw_content);
              if (full.length >= 200) {
                verificationStatus = 'Verified';
              }
            }
            if (!full || full.length < 200) {
              full = item.content || '';
              if (full.length > 0) {
                verificationStatus = 'Snippet Only';
              }
            }

            candidateMap.set(item.url, {
              url: item.url,
              title: item.title || item.url,
              snippet: item.content || '',
              fullContent: full,
              verificationStatus,
            });
          }

          completed++;
          const currentPercent = 32 + Math.round((completed / queries.length) * 24);
          options.onProgress?.(
            currentPercent,
            `Searching web sources (${completed}/${queries.length} queries completed)...`
          );
        })
      );
    }
  }

  // Tavily Extract fallback for top candidates with < 200 chars fullContent
  const shortSnippetUrls = Array.from(candidateMap.values())
    .filter((c) => c.verificationStatus === 'Snippet Only' || c.fullContent.length < 200)
    .map((c) => c.url)
    .slice(0, 10);

  if (shortSnippetUrls.length > 0) {
    options.onProgress?.(58, `Fetching full page text for ${shortSnippetUrls.length} snippet-only URLs...`);
    const extracted = await executeTavilyExtractFallback(shortSnippetUrls, options.apiKey);
    for (const [url, fullText] of extracted.entries()) {
      const cand = candidateMap.get(url);
      if (cand) {
        cand.fullContent = fullText;
        cand.verificationStatus = 'Verified';
      }
    }
  }

  const candidates = Array.from(candidateMap.values());
  const fullPagesRetrieved = candidates.filter((c) => c.verificationStatus === 'Verified').length;
  const snippetOnlySources = candidates.filter((c) => c.verificationStatus === 'Snippet Only').length;
  const failedSources = candidates.filter(
    (c) => c.verificationStatus === 'Extraction Failed' || c.verificationStatus === 'Inaccessible'
  ).length;

  return {
    candidates,
    coverage: {
      queriesAttempted: queries.length,
      successfulQueries,
      uniqueSourcesDiscovered: candidates.length,
      fullPagesRetrieved,
      snippetOnlySources,
      failedSources,
      warning: searchWarning,
    },
  };
}
