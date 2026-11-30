import {
  BoundingBox,
  DetectedSection,
  ExtractedSentence,
  SectionCategory,
} from './types';

export interface RawPageBlock {
  pageNumber: number;
  text: string;
  items: {
    str: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
  }[];
}

const IEEE_CITATION_REGEX = /\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\]/;
const APA_CITATION_REGEX =
  /\([A-Z][a-zA-Z\s.\-]+(?:,\s*(?:19|20)\d{2}[a-z]?|(?:\s+(?:et\s+al\.|and|&)\s+[A-Z][a-zA-Z\s.\-]+)?,\s*(?:19|20)\d{2}[a-z]?(?::\s*\d+(?:-\d+)?)?)\)/;
const MLA_CITATION_REGEX = /\([A-Z][a-zA-Z]+(?:\s+and\s+[A-Z][a-zA-Z]+)?\s+\d{1,4}(?:-\d{1,4})?\)/;
const NARRATIVE_CITATION_REGEX =
  /\b[A-Z][a-zA-Z]+(?:\s+(?:et\s+al\.|and)\s+[A-Z][a-zA-Z]+)?\s+\((?:19|20)\d{2}[a-z]?\)/;

const DOUBLE_QUOTE_REGEX = /(?:"|“)([^"”]{12,})(?:"|”)/;
const SINGLE_QUOTE_REGEX = /(?:'|‘)([^'’]{12,})(?:'|’)/;

const MAIN_CONTENT_KEYWORDS = [
  'abstract',
  'introduction',
  'background',
  'literature review',
  'literature survey',
  'related work',
  'problem statement',
  'objectives',
  'objective',
  'motivation',
  'methodology',
  'proposed system',
  'proposed methodology',
  'system design',
  'architecture',
  'system architecture',
  'implementation',
  'results',
  'results and discussion',
  'discussion',
  'analysis',
  'evaluation',
  'experiments',
  'experimental setup',
  'conclusion',
  'conclusions',
  'future scope',
  'future work',
  'summary',
  'overview',
  'tech stack',
  'technology stack',
  'features',
  'testing',
];

const SUPPORTING_KEYWORDS = [
  'certificate',
  'bonafide certificate',
  'certificate of approval',
  'acknowledgement',
  'acknowledgements',
  'acknowledgment',
  'acknowledgments',
  'declaration',
  'candidate declaration',
  'table of contents',
  'contents',
  'list of figures',
  'list of tables',
  'list of abbreviations',
  'list of symbols',
  'nomenclature',
  'dedication',
  'preface',
  'references',
  'bibliography',
  'works cited',
  'literature cited',
  'appendix',
  'appendices',
  'annexure',
];

const CHAPTER_PREFIX_REGEX =
  /^(?:chapter\s+\d+[\s:.-]*|\d+(?:\.\d+)*[\s.)-]+|[ivxlcdm]+\.\s+)/i;

/**
 * Check if a standalone short line is a section heading
 */
export function classifyHeadingLine(line: string): {
  isHeading: boolean;
  title: string;
  category: SectionCategory;
  uncertaintyReason?: string;
} | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 95) return null;

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 12) return null;

  // Ignore lines ending in sentence punctuation unless numbered like "1. Introduction"
  const endsWithSentencePunct = /[.?!]$/.test(trimmed);
  const isNumberedPrefix = CHAPTER_PREFIX_REGEX.test(trimmed);
  if (endsWithSentencePunct && !isNumberedPrefix) {
    return null;
  }

  // Collapse spaced-out kerning text for matching (e.g. "ACK N OWLEDGEME N T")
  const compactAlpha = trimmed.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const strippedNoNum = compactAlpha.replace(/^(?:chapter\s+\d+|[ivxlcdm]+|\d+(?:\.\d+)*)\s*/i, '').trim();
  const noSpaceLower = strippedNoNum.replace(/\s+/g, '');

  for (const kw of SUPPORTING_KEYWORDS) {
    if (strippedNoNum === kw || noSpaceLower === kw.replace(/\s+/g, '')) {
      return { isHeading: true, title: trimmed, category: 'supporting' };
    }
  }

  for (const kw of MAIN_CONTENT_KEYWORDS) {
    if (strippedNoNum === kw || noSpaceLower === kw.replace(/\s+/g, '')) {
      return { isHeading: true, title: trimmed, category: 'main_content' };
    }
  }

  // Numbered chapter or all-caps short standalone heading
  if (isNumberedPrefix && words.length <= 8 && /[a-zA-Z]{3,}/.test(trimmed)) {
    return { isHeading: true, title: trimmed, category: 'main_content' };
  }

  const isAllCaps = trimmed === trimmed.toUpperCase() && /[A-Z]{3,}/.test(trimmed) && words.length <= 6;
  if (isAllCaps) {
    return {
      isHeading: true,
      title: trimmed,
      category: 'uncertain',
      uncertaintyReason: 'Unrecognized all-caps heading; included for review',
    };
  }

  return null;
}

/**
 * Detect whether a page's raw text is front-matter cover/title boilerplate
 */
function isFrontMatterCoverBlock(text: string, pageNum: number): boolean {
  if (pageNum > 3) return false;
  const lower = text.toLowerCase();
  const coverSignals = [
    'submitted in partial fulfillment',
    'partial fulfillment of the requirements',
    'submitted by',
    'academic year',
    'roll no',
    'registration no',
    'affiliated to',
    'a mini project report',
    'mini project',
    'a project report submitted',
    'under the guidance of',
    'hereby declare that',
    'department of',
    'engineering college',
    'b.tech',
    'semester',
  ];
  let hits = 0;
  for (const s of coverSignals) {
    if (lower.includes(s)) hits++;
  }
  if (/\b\d{9,14}\b/.test(text)) hits++;
  return hits >= 2;
}

/**
 * Approximate text item bounding boxes for a sentence on its page
 */
function mapSentenceToBounds(
  sentence: string,
  items: RawPageBlock['items'],
  pageNumber: number
): BoundingBox[] {
  const normSentence = sentence.replace(/\s+/g, ' ').trim().toLowerCase();
  const matchedBoxes: BoundingBox[] = [];

  for (const item of items) {
    const itemStr = item.str.trim().toLowerCase();
    if (!itemStr || itemStr.length < 2) continue;
    if (normSentence.includes(itemStr) && item.width > 0 && item.height > 0) {
      matchedBoxes.push({
        x: Math.round(item.x * 10) / 10,
        y: Math.round(item.y * 10) / 10,
        width: Math.round(item.width * 10) / 10,
        height: Math.round(item.height * 10) / 10,
        pageNumber,
      });
    }
  }

  return matchedBoxes;
}

/**
 * Segment a section's text into clean sentences (>= 30 chars, >= 5 words, >= 50% alphabetic)
 */
function segmentSectionSentences(
  sectionText: string,
  pageNumber: number,
  pageItems: RawPageBlock['items'],
  section: DetectedSection
): ExtractedSentence[] {
  const normalized = sectionText.replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return [];

  const candidateRaw = normalized
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘\[])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const sentences: ExtractedSentence[] = [];

  for (let idx = 0; idx < candidateRaw.length; idx++) {
    const rawSentence = candidateRaw[idx];

    // Filter TOC dot-leaders and short lines
    if (/\.{4,}|\·{4,}|_{4,}/.test(rawSentence)) continue;
    if (rawSentence.length < 30) continue;

    const words = rawSentence
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    if (words.length < 5) continue;

    const letterCount = (rawSentence.match(/[A-Za-z\u0400-\u04FF\u0370-\u03FF]/g) || []).length;
    if (letterCount / rawSentence.length < 0.5) continue;

    let hasCitation = false;
    let citationType: 'ieee' | 'apa' | 'mla' | 'narrative' | undefined;
    if (IEEE_CITATION_REGEX.test(rawSentence)) {
      hasCitation = true;
      citationType = 'ieee';
    } else if (APA_CITATION_REGEX.test(rawSentence)) {
      hasCitation = true;
      citationType = 'apa';
    } else if (MLA_CITATION_REGEX.test(rawSentence)) {
      hasCitation = true;
      citationType = 'mla';
    } else if (NARRATIVE_CITATION_REGEX.test(rawSentence)) {
      hasCitation = true;
      citationType = 'narrative';
    }

    let hasQuotes = false;
    let quoteSnippet: string | undefined;
    const doubleMatch = rawSentence.match(DOUBLE_QUOTE_REGEX);
    if (doubleMatch && doubleMatch[1].trim().length >= 12) {
      hasQuotes = true;
      quoteSnippet = doubleMatch[1].trim();
    } else {
      const singleMatch = rawSentence.match(SINGLE_QUOTE_REGEX);
      if (singleMatch && singleMatch[1].trim().length >= 12) {
        hasQuotes = true;
        quoteSnippet = singleMatch[1].trim();
      }
    }

    sentences.push({
      id: `${section.id}-p${pageNumber}-s${idx + 1}`,
      text: rawSentence,
      cleanText: words.join(' '),
      pageNumber,
      wordCount: words.length,
      words,
      sectionId: section.id,
      sectionTitle: section.title,
      sectionCategory: section.category,
      hasCitation,
      citationType,
      hasQuotes,
      quoteSnippet,
      bounds: mapSentenceToBounds(rawSentence, pageItems, pageNumber),
    });
  }

  return sentences;
}

/**
 * Step 2: Detect & classify document sections into main_content, supporting, or uncertain
 */
export function detectAndClassifySections(
  cleanPages: RawPageBlock[],
  overrides?: Record<string, boolean>
): {
  sections: DetectedSection[];
  sentences: ExtractedSentence[];
  referencesStrippedFromPage: number | null;
} {
  const sections: DetectedSection[] = [];
  const allSentences: ExtractedSentence[] = [];
  let referencesStrippedFromPage: number | null = null;

  let currentSection: DetectedSection = {
    id: 'sec_1',
    title: 'Opening Section',
    category: 'uncertain',
    includedInMain: true,
    startPage: cleanPages[0]?.pageNumber || 1,
    endPage: cleanPages[0]?.pageNumber || 1,
    wordCount: 0,
    sentenceCount: 0,
    uncertaintyReason: 'Unsectioned opening prose',
  };

  let currentPageLines: string[] = [];

  const flushPageBuffer = (page: RawPageBlock) => {
    const text = currentPageLines.join('\n').trim();
    if (!text) return;

    // Check if opening unsectioned text on pages 1-3 is cover boilerplate
    if (
      currentSection.category === 'uncertain' &&
      isFrontMatterCoverBlock(text, page.pageNumber)
    ) {
      currentSection.category = 'supporting';
      currentSection.title = 'Cover / Front Matter';
      currentSection.includedInMain = false;
      currentSection.uncertaintyReason = undefined;
    }

    if (overrides && currentSection.id in overrides) {
      currentSection.includedInMain = overrides[currentSection.id];
    }

    const segs = segmentSectionSentences(text, page.pageNumber, page.items, currentSection);
    allSentences.push(...segs);
    const wordsAdded = segs.reduce((sum, s) => sum + s.wordCount, 0);
    currentSection.wordCount += wordsAdded;
    currentSection.sentenceCount += segs.length;
    currentSection.endPage = Math.max(currentSection.endPage, page.pageNumber);
    currentPageLines = [];
  };

  for (const page of cleanPages) {
    const lines = page.text.split(/\r?\n/);

    for (const line of lines) {
      // Once References/Bibliography is reached, all remaining content is supporting back-matter
      const heading = referencesStrippedFromPage !== null ? null : classifyHeadingLine(line);
      if (heading) {
        // Flush any accumulated content into previous section
        flushPageBuffer(page);
        if (currentSection.sentenceCount > 0 || currentSection.wordCount > 0 || sections.length > 0) {
          if (!sections.includes(currentSection)) {
            sections.push(currentSection);
          }
        }

        const nextIdx = sections.length + 1;
        const included =
          heading.category === 'supporting'
            ? false
            : true;

        const newSec: DetectedSection = {
          id: `sec_${nextIdx}`,
          title: heading.title,
          category: heading.category,
          includedInMain: included,
          startPage: page.pageNumber,
          endPage: page.pageNumber,
          wordCount: 0,
          sentenceCount: 0,
          uncertaintyReason: heading.uncertaintyReason,
        };

        if (overrides && newSec.id in overrides) {
          newSec.includedInMain = overrides[newSec.id];
        }

        const lowerTitle = heading.title.toLowerCase().replace(/\s+/g, '');
        if (
          referencesStrippedFromPage === null &&
          (lowerTitle.includes('references') ||
            lowerTitle.includes('bibliography') ||
            lowerTitle.includes('workscited') ||
            lowerTitle.includes('literaturecited'))
        ) {
          referencesStrippedFromPage = page.pageNumber;
        }

        currentSection = newSec;
        sections.push(currentSection);
      } else {
        currentPageLines.push(line);
      }
    }

    flushPageBuffer(page);
    if (!sections.includes(currentSection) && currentSection.sentenceCount > 0) {
      sections.push(currentSection);
    }
  }

  // Mark nextSentenceHasCitation for nearby citation detection (Step 5)
  for (let i = 0; i < allSentences.length - 1; i++) {
    allSentences[i].nextSentenceHasCitation = allSentences[i + 1].hasCitation;
  }

  return {
    sections: sections.filter((s) => s.sentenceCount > 0 || s.category === 'supporting'),
    sentences: allSentences,
    referencesStrippedFromPage,
  };
}
