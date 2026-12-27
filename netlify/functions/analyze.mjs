import { runAgent } from '../../public/lib/agent.mjs';

export const handler = async (event) => {
  try {
    const { url } = JSON.parse(event.body || '{}');
    const result = await runAgent({ url });
    return { statusCode: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(result) };
  } catch (err) {
    return { statusCode: 400, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ok: false, error: err.message }) };
  }
};
