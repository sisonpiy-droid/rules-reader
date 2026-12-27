import { runAgent } from '../public/lib/agent.mjs';

const url = process.argv[2] || 'http://localhost:3000/fixtures/contradiction.html';
const r = await runAgent({ url });
console.log(JSON.stringify({
  ok: r.ok,
  deadline: r.deadline,
  conflicts: (r.conflicts || []).map((c) => `${c.type} [${c.severity}] ${c.message} :: ${c.evidence}`),
  requirements: (r.requirements || []).map((x) => x.label),
  otherDates: r.otherDates,
}, null, 1));
