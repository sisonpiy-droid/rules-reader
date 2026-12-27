// Smoke tests: run the agent against real listings and print the shape of the answer.
// Usage: node test/smoke.mjs [url ...]
import { runAgent } from '../public/lib/agent.mjs';

const DEFAULT_URLS = [
  'https://unstop.com/hackathons/ai-agent-hackathon-2026-cosmicraft-labs-1852831',
  'https://unstop.com/hackathons/coding-in-christmas-unstop-igniters-club-srm-ap-1868053',
  'https://www.hackathonradar.com/database/hackathon/ai-agent-hackathon-2026-f5cf',
];

const urls = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_URLS;

for (const url of urls) {
  const started = Date.now();
  const r = await runAgent({ url });
  console.log('===', url);
  if (!r.ok) {
    console.log('FAILED:', r.error);
    console.log('steps:', r.trace.map((s) => `${s.n}:${s.tool}`).join(' -> '));
    continue;
  }
  console.log(JSON.stringify({
    title: r.title,
    deadline: r.deadline && { ist: r.deadline.ist, kind: r.deadline.kind, confidence: r.deadline.confidence, evidence: r.deadline.evidence, hoursLeft: r.deadline.hoursLeft },
    requirements: r.requirements.map((x) => x.label),
    facts: r.facts,
    conflicts: r.conflicts.map((c) => `${c.type}: ${c.message}`),
    otherDates: r.otherDates.length,
    steps: r.trace.map((s) => s.tool),
    ms: Date.now() - started,
  }, null, 1));
  console.log();
}
