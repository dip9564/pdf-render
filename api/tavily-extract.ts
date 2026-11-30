import type { IncomingMessage, ServerResponse } from 'http';

export default async function handler(
  req: IncomingMessage & { body?: any },
  res: ServerResponse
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
  const urls: string[] = Array.isArray(payload.urls) ? payload.urls : [];

  if (!apiKey || urls.length === 0) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ results: [] }));
    return;
  }

  try {
    const extractRes = await fetch('https://api.tavily.com/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        urls: urls.slice(0, 10),
      }),
    });

    const data = await extractRes.json();
    res.statusCode = extractRes.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  } catch (err: any) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ results: [], error: err?.message }));
  }
}
