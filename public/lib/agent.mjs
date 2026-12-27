// The agent. A planner picks tools based on what each observation contains.
// Every step is recorded so the UI can show the reasoning, not just the answer.

import {
  parseHtml, findDates, pickDeadline, detectDeliverables, detectFacts,
  findConflicts, buildChecklist, formatIST,
} from './extract.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const PORTAL_HOSTS = /(campuscode|devpost|devfolio|hackerearth|unstop\.com\/competitions\/\d+\/submission|forms\.gle|docs\.google\.com\/forms|typeform|airtable|jotform|lu\.ma)/i;

function short(s, n = 220) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '\u2026' : t;
}

// Evidence is shown to a person, so strip the markdown the renderer adds.
function cleanEvidence(s, n = 200) {
  const t = String(s || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s*--+\s*/g, ' ')
    .replace(/^[-\u2013\u2014|\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1) + '\u2026' : t;
}

async function fetchPage(url, fetchImpl) {
  const res = await fetchImpl(url, {
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });
  const html = await res.text();
  return { status: res.status, finalUrl: res.url || url, html, renderer: 'direct' };
}

// Some listings are client-rendered and serve an empty shell to a server-side fetch.
// The agent notices and re-reads through a text renderer instead of giving up.
async function fetchRendered(url, fetchImpl) {
  const res = await fetchImpl('https://r.jina.ai/' + url, {
    headers: { 'user-agent': UA, accept: 'text/plain' },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  return { status: res.status, finalUrl: url, html: text, renderer: 'renderer' };
}
export async function runAgent({ url, fetchImpl = fetch, now = new Date(), maxFollow = 2, rendererFirst = false } = {}) {
  if (!/^https?:\/\//i.test(String(url || ''))) {
    throw Object.assign(new Error('Give a full http(s) URL.'), { code: 'BAD_URL' });
  }

  const trace = [];
  const step = (tool, reasoning, args, observation, data) => {
    trace.push({ n: trace.length + 1, tool, reasoning, args, observation: short(observation, 260), data });
  };

  step('plan', 'Start from the listing URL. Read the page, pull every date and requirement, then decide whether to follow the submission portal.', { url }, 'Plan set: fetch -> extract -> cross-check -> follow links -> compose.');

  // 1. fetch
  let page;
  if (rendererFirst) {
    step('plan_static', 'This build runs in the browser, so it cannot fetch another origin directly. Go through the text renderer from the first step.', {}, 'Static mode: renderer first.');
    try {
      page = await fetchRendered(url, fetchImpl);
      step('fetch_rendered', 'Read the rendered text.', { renderer: 'text-renderer' }, `HTTP ${page.status}, ${page.html.length} characters`);
    } catch (err) {
      step('fetch_rendered', 'Read the rendered text.', {}, `Renderer failed: ${err.message}`);
      return { ok: false, error: `Could not read that page (${err.message}).`, url, trace };
    }
  } else {
    try {
      page = await fetchPage(url, fetchImpl);
    } catch (err) {
      step('fetch_page', 'Fetch the listing.', { url }, `Fetch failed: ${err.message}; trying the renderer.`);
      try {
        page = await fetchRendered(url, fetchImpl);
        step('fetch_rendered', 'Read the rendered text.', { renderer: 'text-renderer' }, `HTTP ${page.status}, ${page.html.length} characters`);
      } catch (err2) {
        return { ok: false, error: `Could not load that URL (${err2.message}). Some sites block server-side fetches; try the organiser page or a mirror.`, url, trace };
      }
    }
    step('fetch_page', 'Fetch the listing as a browser would.', { url }, `HTTP ${page.status}, ${page.html.length} bytes, landed on ${page.finalUrl}`,
      { status: page.status, bytes: page.html.length, finalUrl: page.finalUrl });
  }

  if (page.status >= 400) {
    step('plan_retry', 'The site refused the direct read. Try the renderer before giving up, because bot walls often only block plain server fetches.',
      { status: page.status }, `HTTP ${page.status}; retrying through the renderer.`);
    try {
      const rendered = await fetchRendered(url, fetchImpl);
      const renderedDoc = parseHtml(rendered.html, url);
      step('fetch_rendered', 'Read the rendered text.', { renderer: 'text-renderer' },
        `HTTP ${rendered.status}, ${renderedDoc.text.length} characters`, { title: renderedDoc.title });
      if (rendered.status < 400 && renderedDoc.text.length > 200) {
        page = { ...rendered, finalUrl: url };
        page.status = 200;
      }
    } catch (err) {
      step('fetch_rendered', 'Read the rendered text.', {}, `Renderer failed: ${err.message}`);
    }
    if (page.status >= 400) {
      return { ok: false, error: `The site refused the read (HTTP ${page.status}) and the renderer did not get through either. Try the organiser page or a mirror of the listing.`, url, trace };
    }
  }

  // 2. read
  let doc = parseHtml(page.html, page.finalUrl);
  step('read_page', 'Strip the markup and keep the words that carry dates and obligations.', { chars: page.html.length },
    `${doc.text.length} characters of text, ${doc.links.length} links${doc.embeddedChars ? `, ${doc.embeddedChars} chars recovered from embedded JSON` : ''}`,
    { title: doc.title, textPreview: short(doc.text, 400), links: doc.links.slice(0, 40) });

  if (doc.text.length < 400 && page.renderer !== 'renderer') {
    step('plan_fallback', 'The shell came back empty, so the listing renders in the browser only. Re-read it through a text renderer rather than reporting nothing.',
      { chars: doc.text.length }, 'Switching to a rendered read.');
    try {
      const rendered = await fetchRendered(url, fetchImpl);
      const renderedDoc = parseHtml(rendered.html, url);
      step('fetch_rendered', 'Read the rendered text.', { renderer: 'text-renderer' },
        `HTTP ${rendered.status}, ${renderedDoc.text.length} characters, ${renderedDoc.links.length} links`,
        { title: renderedDoc.title, textPreview: short(renderedDoc.text, 400) });
      if (renderedDoc.text.length > doc.text.length) { doc = renderedDoc; page.renderer = 'renderer'; }
    } catch (err) {
      step('fetch_rendered', 'Read the rendered text.', {}, `Renderer failed: ${err.message}`);
    }
  }

  if (doc.text.length < 200) {
    return { ok: false, error: 'The page came back nearly empty even after a rendered read, so there is nothing reliable to extract. Try the organiser page or a mirror of the listing.', url, trace };
  }

  // 3. dates
  const dates = findDates(doc.text, now);
  const picked = pickDeadline(dates, now);
  step('extract_dates', 'Find every date, resolve each to IST, and weight them by the words around them (deadline beats start date).',
    { found: dates.length },
    dates.length
      ? `${dates.length} dates; strongest: ${picked.primary ? `${formatIST(picked.primary.istMs)} (${picked.primary.kind})` : 'none'}`
      : 'No dates found on the page.',
    { dates: dates.slice(0, 25).map((d) => ({ raw: d.token, kind: d.kind, tz: d.tz, ist: formatIST(d.istMs), weight: d.weight, line: short(d.line, 120) })) });

  // 4. requirements + facts
  const deliverables = detectDeliverables(doc.text);
  const facts = detectFacts(doc.text);
  step('extract_requirements', 'Map the page language onto canonical deliverables (repo, deployment, video, deck) and read the fee, team and eligibility conditions.',
    {},
    `${deliverables.length} deliverables, team: ${facts.team || 'not stated'}, fee: ${facts.fee}`,
    { deliverables, facts });

  // 5. conflicts
  const conflicts = findConflicts({ text: doc.text, dates, primary: picked.primary, now });
  step('cross_check', 'Compare the dates against each other and against status badges on the same page. Contradictions are the point of this tool.',
    {},
    conflicts.length ? `${conflicts.length} contradiction(s) found` : 'No contradictions between the dates and the page text.',
    { conflicts });

  // 6. decide whether to follow links
  const portalLinks = [];
  for (const l of doc.links) {
    if (portalLinks.length >= maxFollow) break;
    if (!PORTAL_HOSTS.test(l.href)) continue;
    if (l.href.replace(/\/$/, '') === url.replace(/\/$/, '')) continue;
    if (portalLinks.some((p) => p.href === l.href)) continue;
    portalLinks.push(l);
  }

  let portal = null;
  if (portalLinks.length) {
    step('plan_followups', 'The page points at a submission portal. The listing is not where the work gets judged, so read that too.',
      { candidates: portalLinks.map((p) => p.href) },
      `Following ${portalLinks.length} portal link(s).`);
    for (const link of portalLinks) {
      try {
        const sub = await fetchPage(link.href, fetchImpl);
        const subDoc = parseHtml(sub.html, sub.finalUrl);
        const subDates = findDates(subDoc.text, now);
        const subDeliverables = detectDeliverables(subDoc.text);
        const subFacts = detectFacts(subDoc.text);
        portal = portal || { links: [], title: null, dates: [], deliverables: [], facts: {} };
        portal.links.push(link.href);
        portal.title = portal.title || subDoc.title;
        portal.dates.push(...subDates.slice(0, 12));
        for (const d of subDeliverables) if (!portal.deliverables.some((x) => x.key === d.key)) portal.deliverables.push(d);
        Object.assign(portal.facts, Object.fromEntries(Object.entries(subFacts).filter(([, v]) => v)));
        step('fetch_portal', `Follow the submission portal link "${short(link.text || link.href, 40)}".`, { href: link.href },
          `HTTP ${sub.status}, ${subDoc.text.length} chars, ${subDates.length} dates, ${subDeliverables.length} deliverables`,
          { title: subDoc.title, textPreview: short(subDoc.text, 300) });
      } catch (err) {
        step('fetch_portal', 'Follow the submission portal link.', { href: link.href }, `Failed: ${err.message}`);
      }
    }
  } else {
    step('plan_followups', 'Look for a submission portal that is not the listing itself.', {},
      'No external submission portal found; the listing appears to be the place to submit.');
  }

  // 7. merge and compose
  const allDeliverables = deliverables.slice();
  for (const d of (portal && portal.deliverables) || []) {
    if (!allDeliverables.some((x) => x.key === d.key)) allDeliverables.push(d);
  }
  const mergedFacts = { ...facts, ...Object.fromEntries(Object.entries((portal && portal.facts) || {}).filter(([, v]) => v)) };
  const checklist = buildChecklist({ title: doc.title, primary: picked.primary, deliverables: allDeliverables, facts: mergedFacts, conflicts });

  step('compose', 'Turn the evidence into an answer a person can act on, with the deadline first and every claim traceable.',
    {}, `${allDeliverables.length} requirements, ${conflicts.length} conflicts, ${checklist.length} checklist items.`);

  const confidence = conflicts.some((c) => c.severity === 'high') ? 'medium' : picked.confidence;
  const looksLikeIndex = doc.links.length > 60 || (!picked.primary && doc.links.length > 40);
  const weakOnIndex = looksLikeIndex && (!picked.primary || picked.primary.weight <= 1);

  return {
    ok: true,
    url,
    finalUrl: page.finalUrl,
    title: doc.title || page.finalUrl,
    generatedAt: new Date().toISOString(),
    deadline: picked.primary && !weakOnIndex
      ? {
        ist: formatIST(picked.primary.istMs),
        utc: new Date(picked.primary.utcMs).toISOString(),
        kind: picked.primary.kind,
        confidence,
        evidence: cleanEvidence(picked.primary.line) + (picked.primary.tz && !/^IST/.test(picked.primary.tz) ? `  (page time: ${picked.primary.tz}, converted to IST)` : ''),
        hoursLeft: Math.round(((picked.primary.utcMs - now.getTime()) / 3600000) * 10) / 10,
      }
      : { ist: null, confidence: 'none', note: looksLikeIndex
        ? 'This reads like a list of events rather than one listing. Give it a single event page and it can read the deadline and the deliverables.'
        : 'No deadline could be read from the page. Check the portal directly.' },
    otherDates: dates
      .filter((d) => d.weight > 0)
      .filter((d) => !picked.primary || d.utcMs !== picked.primary.utcMs)
      .slice(0, 12)
      .map((d) => ({ ist: formatIST(d.istMs), kind: d.kind, line: cleanEvidence(d.line, 140) })),
    facts: mergedFacts,
    requirements: allDeliverables,
    conflicts,
    checklist,
    portal: portal ? { title: portal.title, links: portal.links } : null,
    trace,
  };
}
