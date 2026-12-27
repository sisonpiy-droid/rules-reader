# Rules Reader

An agent that reads a competition, hackathon or job listing and tells you three things the page does not make obvious:

1. **The deadline that actually matters**, converted to IST, with the line it came from.
2. **What actually has to exist** at judging time (repo, live link, video, deck), pulled out of prose and stage tables.
3. **Where the page contradicts itself**: expired badges against open rounds, two different close times, times with no timezone.

**Live:** https://rules-reader-ai.surge.sh  ·  paste any listing URL and it reads it in the page.

## Why this exists

On 26 December we read a listing whose stage widget said one round had "expired" and another was a thirty-minute window at 9 AM. The organiser's own prose on the same page said that round ran for three days. Acting on the widget would have meant missing a live deadline; acting on the prose meant there was still a night to submit.

Listings lie in small, specific ways: status badges that point at the last round, times shown in the viewer's timezone, a registration deadline that is past while the real submission deadline is still ahead, submission requirements that live on a portal the listing only links to. Rules Reader reads all of that and shows its work.

## How the agent works

The agent is a planner plus a small set of tools. Each step is recorded in a trace the interface renders, so the reasoning is inspectable rather than hidden.

| Step | Tool | What it does |
| --- | --- | --- |
| 1 | `plan` | Decides the run order from the URL alone |
| 2 | `fetch_page` | Fetches the listing as a browser would |
| 3 | `read_page` | Strips markup, keeps words, collects links |
| 4 | `plan_fallback` / `fetch_rendered` | If the page is client-rendered and comes back as an empty shell, re-reads it through a text renderer instead of giving up |
| 5 | `extract_dates` | Finds every date, reads the clause around it to decide what it means (deadline / round close / start / registration), resolves it to IST |
| 6 | `extract_requirements` | Maps prose onto canonical deliverables, plus fee, team, eligibility, format, prizes |
| 7 | `cross_check` | Compares the dates against each other and against status badges |
| 8 | `plan_followups` / `fetch_portal` | If the page points at a submission portal (CampusCode, Devpost, Google Form), follows it and merges what it finds |
| 9 | `compose` | Builds the answer and the checklist |

Two decisions are made at run time rather than hardcoded: whether to fall back to a renderer, and whether to follow a portal link. Both appear in the trace with the observation that triggered them.

The deadline choice is "the next date you have to act on", not "the last date on the page": among dates described as a close or a deadline, the earliest one still in the future wins. Confidence drops when the page gives conflicting strong dates or no time at all.

No model call is involved. Extraction is deterministic, which is deliberate: the same URL always produces the same answer, every claim carries the line it came from, and the whole thing runs with no API key.

## Run it

```bash
npm start          # http://localhost:3000
node test/smoke.mjs            # agent against three real listings
node test/fixture.mjs          # the contradiction fixture
```

Requires Node 20+. No dependencies.

## Deploy

Two shapes, both already wired:

- **Static (GitHub Pages, S3, any bucket).** Serve `public/`. The page posts to `api/analyze`; when that 404s, it imports the same agent module and runs it in the browser, reading pages through a text renderer. The trace shows `plan_static` instead of `fetch_page`, so you can tell which mode ran.
- **One serverless function (Vercel, Netlify).** `api/analyze.js` and `netlify/functions/analyze.mjs` are both ready. Server-side mode fetches the page directly, so it is faster and not bound by the renderer's rate limit.

## Layout

```
public/
  index.html  styles.css  app.js      the interface
  lib/agent.mjs                       planner, tools, trace
  lib/extract.mjs                     HTML to text, dates to IST, requirements, conflicts
  fixtures/contradiction.html         a page that argues with itself
api/analyze.js                        serverless entry point
server.mjs                            local server, zero dependencies
test/                                 smoke, fixture and date tests
```

## Known limits

- Date parsing is heuristic. Every date is shown with the clause it came from, and confidence is stated, so a wrong read is visible rather than silent.
- Pages behind a login cannot be read.
- The browser-side mode depends on a public text renderer (rate limited to about 20 reads a minute per IP). The serverless mode does not.
- It reads; it does not submit. That is deliberate: the last step belongs to a person.
