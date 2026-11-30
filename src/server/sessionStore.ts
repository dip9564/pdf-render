export interface StoredPlagiarismSession {
  filename: string;
  reportPdfBytes: Uint8Array;
  highlightedPdfBytes: Uint8Array;
  combinedPdfBytes: Uint8Array;
}

export const PLAGIARISM_SESSIONS = new Map<string, StoredPlagiarismSession>();
