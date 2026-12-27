// Serverless entry point (Vercel / Netlify-style). One function, one job.
import { runAgent } from '../public/lib/agent.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'POST only' });
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const result = await runAgent({ url: body.url });
    res.setHeader('cache-control', 'no-store');
    res.status(200).json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || 'Agent failed.' });
  }
}
