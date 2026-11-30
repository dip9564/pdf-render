import assert from 'assert';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import {
  cleanAndNormalizeText,
  isMixedScriptWord,
  isSupportingFrontMatterPage,
  extractSentencesFromPageText,
} from '../src/lib/plagiarism/extractor.ts';
import {
  findLongestContiguousWordRun,
  compute4GramContainment,
  computeSequenceSimilarityRatio,
  computeWordOverlap,
  classifyDomainCategory,
} from '../src/lib/plagiarism/matcher.ts';
import {
  scoreAndClassifyPlagiarism,
} from '../src/lib/plagiarism/scorer.ts';
import {
  computeEmbedding,
  computeCosineSimilarity,
} from '../src/lib/plagiarism/embeddings.ts';
import { generatePlagiarismReportPdf } from '../src/lib/plagiarism/reportGenerator.ts';
import { generateHighlightedPdf } from '../src/lib/plagiarism/pdfHighlighter.ts';
import { generateCombinedPdf } from '../src/lib/plagiarism/merger.ts';

console.log('=== RUNNING PLAGIARISM CHECKER VERIFICATION SUITE ===\n');

// 1. Test Text Cleaning & De-hyphenation
console.log('Test 1: De-hyphenation & Whitespace Normalization');
const rawHyphenated = 'This is an excep-\n tional docu-\r\n  ment with   irregular   spaces.';
const cleaned = cleanAndNormalizeText(rawHyphenated);
assert.strictEqual(cleaned, 'This is an exceptional document with irregular spaces.');
console.log('✓ De-hyphenation works as specified: ([A-Za-z])-\\s*\\n\\s*([A-Za-z]) -> $1$2\n');

// 2. Test Anti-Tampering & Mixed-Script Homoglyph Detection
console.log('Test 2: Anti-Tampering & Mixed-Script Homoglyph Detection');
// "раper" with Cyrillic 'р' (U+0440) and 'а' (U+0430) mixed with Latin 'p', 'e', 'r'
const normalWord = 'paper';
const mixedWord = '\u0440\u0430per'; // Cyrillic р, а + Latin p, e, r
assert.strictEqual(isMixedScriptWord(normalWord), false);
assert.strictEqual(isMixedScriptWord(mixedWord), true);
console.log('✓ Mixed-script homoglyphs detected correctly.\n');

// 3. Test Sentence Extraction & Filters
console.log('Test 3: Sentence Extraction & TOC Noise Filtering');
const sampleText =
  'Table of Contents .................. 14\n' +
  'Short text.\n' +
  'Deep learning algorithms have significantly revolutionized natural language processing and artificial intelligence research across multiple modern domains.';
const sentences = extractSentencesFromPageText(sampleText, 1, []);
assert.strictEqual(sentences.length, 1);
assert.ok(sentences[0].text.startsWith('Deep learning algorithms'));
assert.strictEqual(sentences[0].wordCount >= 7, true);
console.log('✓ TOC dot-leaders and short text filtered out correctly.\n');

// 4. Test Multi-Signal Verbatim Verification
console.log('Test 4: Verbatim Matching (Contiguous Runs, 4-grams, Sequence Ratio)');
const docWords = 'deep learning algorithms have revolutionized natural language processing in modern applications'.split(' ');
const srcWords = 'recent advances show deep learning algorithms have revolutionized natural language processing in modern applications today'.split(' ');

const contiguous = findLongestContiguousWordRun(docWords, srcWords);
assert.ok(contiguous.length >= 7, `Expected contiguous run >= 7, got ${contiguous.length}`);

const fourGram = compute4GramContainment(docWords, srcWords);
assert.ok(fourGram >= 0.45, `Expected 4-gram >= 0.45, got ${fourGram}`);

const seqRatio = computeSequenceSimilarityRatio(docWords, srcWords);
assert.ok(seqRatio >= 0.72, `Expected sequence ratio >= 0.72, got ${seqRatio}`);
console.log(`✓ Verbatim multi-signals passed: run=${contiguous.length}, 4gram=${fourGram.toFixed(2)}, ratio=${seqRatio.toFixed(2)}\n`);

// 5. Test Neural Paraphrase Embeddings & Cosine Similarity
console.log('Test 5: Neural Paraphrase Embeddings (all-MiniLM-L6-v2)');
const sentenceA = 'Artificial intelligence is rapidly transforming modern healthcare and medicine.';
const sentenceB = 'Artificial intelligence technologies are quickly altering modern healthcare and medical treatments.';
const sentenceC = 'The recipe for chocolate cake requires flour, sugar, eggs, and cocoa powder.';

const embA = await computeEmbedding(sentenceA);
const embB = await computeEmbedding(sentenceB);
const embC = await computeEmbedding(sentenceC);

const simAB = computeCosineSimilarity(embA, embB);
const simAC = computeCosineSimilarity(embA, embC);

console.log(`  Similarity (Paraphrase A vs B): ${simAB.toFixed(3)}`);
console.log(`  Similarity (Unrelated A vs C): ${simAC.toFixed(3)}`);
assert.ok(simAB >= 0.80, `Paraphrase similarity ${simAB} should be >= 0.80`);
assert.ok(simAC < 0.35, `Unrelated similarity ${simAC} should be < 0.35`);
console.log('✓ Neural paraphrase cosine similarity verified with offline Xenova/all-MiniLM-L6-v2.\n');

// 6. Test Deduplicated Turnitin-Style Scoring & Formulas
console.log('Test 6: Scoring, Deduplication & Risk Level');
const testMatches = [
  {
    sentenceId: 's1',
    sentenceText: sentenceA,
    pageNumber: 1,
    wordCount: 10,
    sourceIndex: 1,
    sourceUrl: 'https://arxiv.org/abs/2301.12345',
    sourceTitle: 'AI in Healthcare Survey',
    sourceDomain: 'arxiv.org',
    sourceCategory: 'Academic / Publication',
    matchType: 'verbatim',
    confidence: 96,
    matchingRunLength: 8,
    ngramScore: 0.8,
    sequenceRatio: 0.9,
    semanticScore: 0.95,
    wordOverlap: 0.8,
    sourceExcerpt: 'Artificial intelligence is rapidly transforming global industry.',
    matchGroup: 'uncited_unquoted',
    isExcluded: false,
    bounds: [{ x: 50, y: 700, width: 300, height: 12, pageNumber: 1 }],
  },
  {
    sentenceId: 's2',
    sentenceText: sentenceB,
    pageNumber: 1,
    wordCount: 10,
    sourceIndex: 2,
    sourceUrl: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
    sourceTitle: 'Artificial Intelligence - Wikipedia',
    sourceDomain: 'wikipedia.org',
    sourceCategory: 'Reference / Wiki',
    matchType: 'paraphrased',
    confidence: 82,
    matchingRunLength: 3,
    ngramScore: 0.2,
    sequenceRatio: 0.5,
    semanticScore: 0.85,
    wordOverlap: 0.4,
    sourceExcerpt: 'Machine learning is altering worldwide business.',
    matchGroup: 'quoted_without_citation',
    isExcluded: false,
    bounds: [{ x: 50, y: 650, width: 300, height: 12, pageNumber: 1 }],
  },
];

const totalWords = 50; // 10 verbatim + 10 paraphrased = 20 matched / 50 total = 40%
const scored = scoreAndClassifyPlagiarism(
  testMatches,
  [
    { url: 'https://arxiv.org/abs/2301.12345', title: 'AI in Healthcare', snippet: '', fullContent: '' },
    { url: 'https://en.wikipedia.org/wiki/Artificial_intelligence', title: 'Wikipedia AI', snippet: '', fullContent: '' },
  ],
  totalWords,
  { scanDepth: 'standard', excludeQuotes: false, excludeCited: false, enableOcr: false }
);

assert.strictEqual(scored.verbatimPercentage, 20);
assert.strictEqual(scored.paraphrasedPercentage, 20);
assert.strictEqual(scored.similarityExact, 40);
assert.strictEqual(scored.originalPercentage, 60);
assert.strictEqual(scored.riskLevel, 'High'); // >= 30% is High
console.log('✓ Scoring formulas verified: verbatim=20%, paraphrased=20%, exact=40%, original=60%, risk=High.\n');

// 7. Test PDF Generation (Highlighted, Report, Combined)
console.log('Test 7: PDF Generation (Highlighted, Report, Combined)');

// Create dummy 1-page PDF
const dummyPdf = await PDFDocument.create();
const page = dummyPdf.addPage([595.28, 841.89]);
const font = await dummyPdf.embedFont(StandardFonts.Helvetica);
page.drawText(sentenceA, { x: 50, y: 700, size: 12, font });
page.drawText(sentenceB, { x: 50, y: 650, size: 12, font });
const dummyBytes = await dummyPdf.save();

// Generate Highlighted PDF
const highlightedBytes = await generateHighlightedPdf(dummyBytes, scored.allMatches, scored.sources);
assert.ok(highlightedBytes.byteLength > dummyBytes.byteLength, 'Highlighted PDF should contain highlight annotations');

// Generate Report PDF
const reportResults = {
  sessionId: 'test_session_123',
  filename: 'test_research_paper.pdf',
  fileSizeBytes: dummyBytes.byteLength,
  totalPages: 1,
  analyzedPages: 1,
  referencesStrippedFromPage: null,
  scanDepth: 'standard',
  totalContentWords: totalWords,
  totalSentences: 2,
  verbatimWords: scored.verbatimWords,
  paraphrasedWords: scored.paraphrasedWords,
  matchedWordsDeduplicated: scored.matchedWordsDeduplicated,
  verbatimPercentage: scored.verbatimPercentage,
  paraphrasedPercentage: scored.paraphrasedPercentage,
  similarityExact: scored.similarityExact,
  originalPercentage: scored.originalPercentage,
  riskLevel: scored.riskLevel,
  sources: scored.sources,
  matchedPassages: scored.allMatches,
  integrityFlags: {
    flagsDetected: false,
    cyrillicCount: 0,
    greekCount: 0,
    mixedScriptWords: [],
    hiddenTextCount: 0,
    tinyTextCount: 0,
  },
  matchGroupsSummary: scored.matchGroupsSummary,
  sourceCategoriesSummary: scored.sourceCategoriesSummary,
};

const reportBytes = await generatePlagiarismReportPdf(reportResults);
assert.ok(reportBytes.byteLength > 1000, 'Report PDF should be generated');

// Generate Combined PDF
const combinedBytes = await generateCombinedPdf(reportBytes, highlightedBytes);
const combinedDoc = await PDFDocument.load(combinedBytes);
const reportDoc = await PDFDocument.load(reportBytes);
const highDoc = await PDFDocument.load(highlightedBytes);
assert.strictEqual(
  combinedDoc.getPageCount(),
  reportDoc.getPageCount() + highDoc.getPageCount(),
  'Combined PDF should contain pages of both Report and Highlighted PDFs'
);

console.log(`✓ Highlighted PDF (${highlightedBytes.byteLength} bytes)`);
console.log(`✓ Turnitin-style Report PDF (${reportBytes.byteLength} bytes, ${reportDoc.getPageCount()} pages)`);
console.log(`✓ Combined PDF (${combinedBytes.byteLength} bytes, ${combinedDoc.getPageCount()} pages)\n`);

// 8. Test extractDocumentContent with PDF.js and References Stripping
console.log('Test 8: Full extractDocumentContent with PDF.js & References Truncation');
import { extractDocumentContent } from '../src/lib/plagiarism/extractor.ts';

const multiPageDoc = await PDFDocument.create();
const p1 = multiPageDoc.addPage([595.28, 841.89]);
const p2 = multiPageDoc.addPage([595.28, 841.89]);
const f = await multiPageDoc.embedFont(StandardFonts.Helvetica);

p1.drawText(
  'Artificial intelligence has revolutionized modern diagnostic systems according to recent studies [1].',
  { x: 50, y: 750, size: 12, font: f }
);
p1.drawText('This comprehensive document examines medical neural networks and clinical datasets.', { x: 50, y: 700, size: 12, font: f });

p2.drawText('References', { x: 50, y: 800, size: 16, font: f });
p2.drawText('[1] Smith et al., Diagnostic Neural Models, 2024.', { x: 50, y: 760, size: 11, font: f });

const multiBytes = await multiPageDoc.save();

const extractedDoc = await extractDocumentContent(multiBytes, 'sample_study.pdf');
assert.strictEqual(extractedDoc.totalPages, 2);
assert.strictEqual(extractedDoc.referencesStrippedFromPage, 2);
const refSection = extractedDoc.sections.find((s) => s.title.toLowerCase().includes('references'));
assert.ok(refSection && refSection.category === 'supporting' && !refSection.includedInMain);
assert.ok(extractedDoc.sentences.length >= 1);
assert.strictEqual(extractedDoc.sentences[0].hasCitation, true);
assert.strictEqual(extractedDoc.sentences[0].citationType, 'ieee');

console.log('✓ Full PDF.js extraction & section classification passed: IEEE citation detected, References classified as supporting (excluded).\n');

// 9. Test Supporting Front-Matter Filtering
console.log('Test 9: Supporting Front-Matter & Boilerplate Filtering');
assert.strictEqual(
  isSupportingFrontMatterPage('ACK N OWLEDGEME N T\nWe express our sincere gratitude...', 3),
  true,
  'Spaced ACKNOWLEDGEMENT page should be skipped'
);
assert.strictEqual(
  isSupportingFrontMatterPage('C E R T I F I C A T E\nThis is to certify that...', 2),
  true,
  'Spaced CERTIFICATE page should be skipped'
);
assert.strictEqual(
  isSupportingFrontMatterPage(
    'KALYANI GOVERNMENT ENGINEERING COLLEGE\nAffiliated to MAKAUT\nSubmitted in partial fulfillment of the requirements\nRoll No: 10200124063\nAcademic Year 2026-2027',
    1
  ),
  true,
  'Cover / Title page should be skipped'
);
assert.strictEqual(
  isSupportingFrontMatterPage(
    '1. INTRODUCTION\nDeep learning has transformed clinical diagnostics across radiology and pathology.',
    4
  ),
  false,
  'Valid academic body page should NOT be skipped'
);
console.log('✓ Supporting front-matter pages (Cover, Certificate, Acknowledgement) filtered out while keeping academic body content.\n');

console.log('=== ALL TESTS PASSED SUCCESSFULLY! ===');
