import type { IncomingMessage, ServerResponse } from 'http';
import { PLAGIARISM_SESSIONS } from './sessionStore';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const TAVILY_CACHE = new Map<string, { expiresAt: number; data: any }>();

function readJsonBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr;
}

/**
 * Vite connect middleware handling /api/tavily-search, /api/tavily-extract, and /api/plagiarism/download/:id/:type
 */
export function handlePlagiarismApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
  envVars: Record<string, string | undefined>
) {
  const url = req.url || '';

  // 1. Tavily Search Proxy (with 24h cache & 429/5xx retry)
  if (req.method === 'POST' && url.startsWith('/api/tavily-search')) {
    readJsonBody(req)
      .then(async (payload) => {
        const apiKey = payload.api_key || envVars.TAVILY_API_KEY || process.env.TAVILY_API_KEY;
        if (!apiKey) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              warning: 'TAVILY_API_KEY is not configured in .env or request.',
              results: [],
            })
          );
          return;
        }

        const cacheKey = `search:${payload.search_depth || 'advanced'}:${payload.max_results || 4}:${payload.query}`;
        const cached = TAVILY_CACHE.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(cached.data));
          return;
        }

        try {
          const tavilyRes = await fetchWithRetry('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: apiKey,
              query: payload.query,
              search_depth: payload.search_depth || 'advanced',
              include_raw_content: payload.include_raw_content ?? true,
              max_results: payload.max_results || 5,
            }),
          });

          const data = await tavilyRes.json();
          if (tavilyRes.ok) {
            TAVILY_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });
          }
          res.statusCode = tavilyRes.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        } catch (fetchErr: any) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Failed to contact Tavily API', details: fetchErr.message }));
        }
      })
      .catch((err) => {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Invalid JSON body', details: err.message }));
      });
    return;
  }

  // 2. Tavily Extract Fallback Proxy
  if (req.method === 'POST' && url.startsWith('/api/tavily-extract')) {
    readJsonBody(req)
      .then(async (payload) => {
        const apiKey = payload.api_key || envVars.TAVILY_API_KEY || process.env.TAVILY_API_KEY;
        const urls: string[] = Array.isArray(payload.urls) ? payload.urls : [];
        if (!apiKey || urls.length === 0) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ results: [] }));
          return;
        }

        const cacheKey = `extract:${urls.slice().sort().join('|')}`;
        const cached = TAVILY_CACHE.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(cached.data));
          return;
        }

        try {
          const extractRes = await fetchWithRetry('https://api.tavily.com/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: apiKey,
              urls: urls.slice(0, 10),
            }),
          });

          const data = await extractRes.json();
          if (extractRes.ok) {
            TAVILY_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });
          }
          res.statusCode = extractRes.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        } catch (err: any) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ results: [], error: err.message }));
        }
      })
      .catch((err) => {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Invalid JSON body', details: err.message }));
      });
    return;
  }

  // 3. Download endpoint: /api/plagiarism/download/:id/:type
  if (req.method === 'GET' && url.startsWith('/api/plagiarism/download/')) {
    const parts = url.split('/').filter(Boolean);
    if (parts.length >= 5) {
      const sessionId = parts[3];
      const type = parts[4].split('?')[0];

      const session = PLAGIARISM_SESSIONS.get(sessionId);
      if (!session) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Plagiarism session not found or expired' }));
        return;
      }

      let fileBytes: Uint8Array | undefined;
      let filenameSuffix = 'report';

      if (type === 'highlighted') {
        fileBytes = session.highlightedPdfBytes;
        filenameSuffix = 'highlighted';
      } else if (type === 'combined') {
        fileBytes = session.combinedPdfBytes;
        filenameSuffix = 'combined_audit';
      } else {
        fileBytes = session.reportPdfBytes;
        filenameSuffix = 'similarity_report';
      }

      const cleanFilename = (session.filename || 'document').replace(/\.[^/.]+$/, '');
      const downloadFilename = `${cleanFilename}_${filenameSuffix}.pdf`;

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(downloadFilename)}"`
      );
      res.setHeader('Content-Length', fileBytes.byteLength);
      res.end(Buffer.from(fileBytes));
      return;
    }
  }

  next();
}
