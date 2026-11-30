import type { IncomingMessage, ServerResponse } from 'http';

export default async function handler(
  req: IncomingMessage & { body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => void }
) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  let payload = req.body;
  if (!payload || typeof payload === 'string') {
    try {
      const raw =
        typeof payload === 'string'
          ? payload
          : await new Promise<string>((resolve, reject) => {
              let data = '';
              req.on('data', (chunk) => (data += chunk));
              req.on('end', () => resolve(data));
              req.on('error', reject);
            });
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
      return;
    }
  }

  const apiKey = payload.api_key || process.env.TAVILY_API_KEY;
  if (!apiKey) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        warning: 'TAVILY_API_KEY is not configured in Vercel Environment Variables.',
        results: [],
      })
    );
    return;
  }

  try {
    const tavilyRes = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query: payload.query,
        search_depth: payload.search_depth || 'advanced',
        include_raw_content: payload.include_raw_content ?? true,
        max_results: payload.max_results || 4,
      }),
    });

    const data = await tavilyRes.json();
    res.statusCode = tavilyRes.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  } catch (err: any) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Failed to contact Tavily API', details: err?.message }));
  }
}
