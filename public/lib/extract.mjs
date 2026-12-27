// Extraction layer: HTML -> text, dates -> IST, requirements -> canonical items.
// No dependencies. Deliberately conservative: when unsure, say so.

const MONTHS = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11 };
const TZ_OFFSET = { IST:330, EST:-300, EDT:-240, CST:-360, CDT:-300, MST:-420, MDT:-360, PST:-480, PDT:-420, UTC:0, GMT:0, BST:60, CET:60, CEST:120, AEST:600, SGT:480 };

export function decodeEntities(s) {
  return String(s)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)));
}

function cleanText(s) {
  return decodeEntities(s)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function harvestEmbeddedJson(html) {
  const out = [];
  const scripts = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const s of scripts) {
    if (s.length < 200) continue;
    if (!/(deadline|closes|closing|submission|team size|prize|round|eligib)/i.test(s)) continue;
    const strings = s.match(/"(?:[^"\\]|\\.){3,400}"/g) || [];
    for (const str of strings) {
      const val = str.slice(1, -1);
      if (!/[a-z]/i.test(val)) continue;
      if (!/(deadline|close|closing|submit|submission|round|team|eligib|prize|fee|free|github|video|deploy|participat)/i.test(val)) continue;
      out.push(val.replace(/\\n/g, ' ').replace(/\\"/g, '"'));
      if (out.length > 400) break;
    }
    if (out.length > 400) break;
  }
  return out.join('\n');
}

export function parseHtml(html, baseUrl) {
  const titleTag = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const og = (html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)/i) || [])[1] || '';
  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';

  const links = [];
  for (const m of html.matchAll(/\[([^\]\n]{2,90})\]\((https?:\/\/[^)\s]+)\)/g)) {
    links.push({ href: m[2], text: m[1].trim() });
  }
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = cleanText(m[2].replace(/<[^>]+>/g, ' '));
    let href = m[1];
    try { href = new URL(href, baseUrl || 'https://example.invalid').href; } catch { /* keep raw */ }
    if (/^(javascript:|#|mailto:)/i.test(href)) continue;
    links.push({ href, text });
  }

  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  body = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|table|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  let text = cleanText(body);

  let embedded = '';
  if (text.length < 1200) {
    embedded = cleanText(harvestEmbeddedJson(html));
    if (embedded) text = text + '\n' + embedded;
  }

  return {
    title: (cleanText(og || h1 || titleTag).replace(/\s*[|\u2013-]\s*Unstop.*$/i, '').trim()
      || (text.match(/^Title:\s*(.+)$/m) || [])[1]
      || titleTag).trim(),
    text,
    links,
    embeddedChars: embedded.length,
  };
}

// ---- dates -------------------------------------------------------------

const DATE_RE = /(\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s*\d{0,4}\b)|(\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s*\d{0,4}\b)|(\b\d{4}-\d{2}-\d{2}\b)/gi;

function parseDateToken(token, window, nowYear) {
  let day, mon, year;
  const iso = token.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    year = Number(iso[1]); mon = Number(iso[2]) - 1; day = Number(iso[3]);
  } else {
    const dmy = token.match(/^(\d{1,2})\s+([a-z]+)\.?,?\s*(\d{2,4})?$/i);
    const mdy = token.match(/^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{2,4})?$/i);
    if (dmy) {
      day = Number(dmy[1]); mon = MONTHS[dmy[2].slice(0, 4).toLowerCase()] ?? MONTHS[dmy[2].slice(0, 3).toLowerCase()];
      year = dmy[3] ? Number(dmy[3]) : undefined;
    } else if (mdy) {
      mon = MONTHS[mdy[1].slice(0, 4).toLowerCase()] ?? MONTHS[mdy[1].slice(0, 3).toLowerCase()];
      day = Number(mdy[2]);
      year = mdy[3] ? Number(mdy[3]) : undefined;
    }
  }
  if (mon === undefined || !day) return null;
  if (year !== undefined && year < 100) year += 2000;
  if (!year) year = nowYear;

  let hour = null, minute = 0;
  const t12 = window.match(/\b(\d{1,2}):(\d{2})\s*([ap])\.?m\.?\b/i) || window.match(/\b(\d{1,2}):(\d{2})\b/);
  if (t12) {
    hour = Number(t12[1]); minute = Number(t12[2]);
    if (t12[3]) {
      const pm = /p/i.test(t12[3]);
      if (pm && hour < 12) hour += 12;
      if (!pm && hour === 12) hour = 0;
    }
  } else {
    const tShort = window.match(/\b(\d{1,2})\s*([ap])\.?m\.?\b/i);
    if (tShort) {
      hour = Number(tShort[1]) % 12;
      if (/p/i.test(tShort[2])) hour += 12;
    }
  }
  const tzMatch = window.match(/\b(IST|EST|EDT|CST|CDT|MST|MDT|PST|PDT|UTC|GMT|BST|CET|CEST|AEST|SGT)\b/);
  const tz = tzMatch ? tzMatch[1].toUpperCase() : null;
  const offset = tz && TZ_OFFSET[tz] !== undefined ? TZ_OFFSET[tz] : 330; // default: read as IST

  const hasTime = hour !== null;
  const h = hasTime ? hour : 23;
  const m = hasTime ? minute : 59;

  const utcMs = Date.UTC(year, mon, day, h, m) - offset * 60000;
  return {
    token, year, mon, day,
    hasTime,
    tz: tz || 'IST (assumed)',
    tzAssumed: !tz,
    utcMs,
    istMs: utcMs + 330 * 60000,
  };
}

export function formatIST(ms) {
  const d = new Date(ms);
  const day = d.getUTCDate();
  const mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()];
  let h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${day} ${mon} ${d.getUTCFullYear()}, ${h}:${m} ${ap} IST`;
}

function contextFor(text, index, span = 110) {
  return text.slice(Math.max(0, index - span), Math.min(text.length, index + span)).replace(/\s+/g, ' ');
}

const KIND_RULES = [
  { kind: 'registration_deadline', re: /registration deadline|registrations? (close|closed|end)|last date to register/i, weight: 3 },
  { kind: 'deadline', re: /submission (deadline|close|closes|ends)|deadline|last date|due (by|on)|\bclos(e|es|ed)\b|apply by|submit by/i, weight: 6 },
  { kind: 'stage_end', re: /-->|\u2192|to\s*$/i, weight: 5 },
  { kind: 'end', re: /hackathon ends|event ends|ends? (on|at)|concludes/i, weight: 5 },
  { kind: 'start', re: /starts?|begins?|opens?|from/i, weight: 1 },
];

export function findDates(text, now = new Date()) {
  const nowYear = now.getUTCFullYear();
  const found = [];
  const lines = text.split('\n');
  let cursor = 0;
  for (const line of lines) {
    const lineStart = cursor;
    cursor += line.length + 1;
    const matches = [...line.matchAll(DATE_RE)];
    if (!matches.length) continue;
    for (const m of matches) {
      // Read the clause the date sits in, so a neighbouring sentence does not
      // decide what this date means.
      const left = Math.max(line.lastIndexOf('. ', m.index), line.lastIndexOf('; ', m.index), line.lastIndexOf('|', m.index), -1);
      const rightCandidates = [line.indexOf('. ', m.index + m[0].length), line.indexOf('; ', m.index + m[0].length), line.indexOf('|', m.index + m[0].length)].filter((i) => i > -1);
      const right = rightCandidates.length ? Math.min(...rightCandidates) : line.length;
      const clause = line.slice(left + 1, right).trim() || line;
      const window = line.slice(Math.max(0, m.index - 34), Math.min(line.length, m.index + m[0].length + 34));
      const localRules = KIND_RULES.filter((r) => r.re.test(clause));
      const lineRules = KIND_RULES.filter((r) => r.re.test(line));
      let weightRule;
      if (/registration/i.test(clause)) weightRule = KIND_RULES[0];
      else weightRule = (localRules.length ? localRules : lineRules).sort((a, b) => b.weight - a.weight)[0] || null;
      const parsed = parseDateToken(m[0], window, nowYear);
      if (!parsed) continue;
      found.push({
        ...parsed,
        line: line.trim().slice(0, 240),
        kind: weightRule ? weightRule.kind : 'mention',
        weight: weightRule ? weightRule.weight : 0,
        context: contextFor(text, lineStart + m.index),
      });
    }
  }
  // de-duplicate identical instants with identical kind
  const seen = new Set();
  return found.filter((d) => {
    const key = `${d.utcMs}|${d.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pickDeadline(dates, now = new Date()) {
  if (!dates.length) return { primary: null, confidence: 'none' };
  const nowMs = now.getTime() - 30 * 60 * 1000; // half an hour of grace for "closes tonight"
  const future = dates.filter((d) => d.utcMs > nowMs);

  // The deadline that matters is the next one the person has to act on,
  // not the last date mentioned anywhere on the page.
  const futureStrong = future.filter((d) => d.weight >= 5).sort((a, b) => a.utcMs - b.utcMs);
  const futureAny = future.filter((d) => d.weight > 0).sort((a, b) => a.utcMs - b.utcMs);
  const pastStrong = dates.filter((d) => d.weight >= 5).sort((a, b) => b.utcMs - a.utcMs);

  const primary = futureStrong[0] || futureAny[0] || pastStrong[0] || dates.slice().sort((a, b) => b.utcMs - a.utcMs)[0];
  const distinct = new Set(futureStrong.map((d) => d.utcMs));

  let confidence = 'low';
  if (primary.weight >= 6) confidence = 'high';
  else if (primary.weight >= 5) confidence = distinct.size <= 1 ? 'high' : 'medium';
  else if (primary.weight >= 3) confidence = 'medium';

  return { primary, confidence, distinctStrongCount: distinct.size };
}

// ---- facts -------------------------------------------------------------

const DELIVERABLES = [
  { key: 'quiz', label: 'Opening quiz round', re: /quiz/i, hint: 'Points usually carry into the final score.' },
  { key: 'repo', label: 'Public GitHub repository (source code + README)', re: /github|public repo|repository/i, hint: 'Must be public at judging time.' },
  { key: 'deploy', label: 'Live deployment link', re: /deploy(ment)?|live (link|demo|project)|working link|hosted|url of the (app|project)/i, hint: 'Must open without a login.' },
  { key: 'video', label: 'Demo video', re: /demo video|video|walkthrough|screen recording/i, hint: 'Usually a link, not an upload.' },
  { key: 'deck', label: 'Deck / PDF / presentation', re: /\bppt\b|presentation|deck|slides|pitch|pdf/i, hint: '' },
  { key: 'prototype', label: 'Working prototype', re: /prototype/i, hint: '' },
  { key: 'form', label: 'External form (Google Form / portal)', re: /google form|forms\.gle|portal|submit .* on|submissions? (are|must be) made/i, hint: 'Submissions may not live on the listing page.' },
];

export function detectDeliverables(text) {
  const out = [];
  for (const d of DELIVERABLES) {
    const m = text.match(d.re);
    if (!m) continue;
    const idx = text.search(d.re);
    const context = contextFor(text, idx, 120);
    let label = d.label;
    if (d.key === 'video') {
      const dur = context.match(/(\d+)\s*(?:-|\s)?\s*(?:min|minute)/i);
      if (dur) label = `Demo video (max ${dur[1]} min)`;
    }
    out.push({ key: d.key, label, hint: d.hint, evidence: context.slice(0, 220) });
  }
  return out;
}

export function detectFacts(text) {
  const facts = {};

  const team = text.match(/team size[^0-9\n]{0,20}(\d+)\s*[-\u2013to]+\s*(\d+)/i);
  if (team) facts.team = `Teams of ${team[1]}-${team[2]}`;
  else if (/individual participation/i.test(text)) facts.team = 'Individual participation only';
  else if (/team of (\d)/i.test(text)) facts.team = `Team of ${text.match(/team of (\d)/i)[1]}`;

  const free = /(no\s+(registration\s+|entry\s+)?fee|free to (enter|participate|register)|registration is free|100%\s*free)/i.test(text);
  const price = text.match(/(?:\u20b9|rs\.?|inr|\$)\s?([\d,]{2,7})/i);
  if (free) facts.fee = 'Free to enter (stated on the page)';
  else if (price && /fee|charge|paid|entry/i.test(contextFor(text, text.indexOf(price[0]), 80))) facts.fee = `Possible fee: ${price[0]}`;
  else facts.fee = 'No fee stated';

  const eligLine = text.split('\n').find((l) => /eligibility/i.test(l) && l.trim().length > 12);
  if (eligLine) facts.eligibility = eligLine.trim().slice(0, 200);
  else {
    const elig = text.match(/open to ([\w\s,]+)/i);
    if (elig) facts.eligibility = elig[0].slice(0, 200);
  }

  const prize = text.match(/prizes? worth[^\n]{0,40}?((?:\u20b9|rs\.?|inr|\$)\s?[\d,]{2,9})/i) || text.match(/((?:\u20b9|\$)\s?[\d,]{3,9})\s*(?:prize|pool)/i);
  if (prize) facts.prizes = prize[1].trim();
  if (/\bonline\b/i.test(text) && !/offline|in person/i.test(text)) facts.mode = 'Online';

  if (/join (our|the) (official )?discord|discord\.gg/i.test(text)) facts.discord = 'Discord community required (per the page)';
  if (/shortlist/i.test(text)) facts.shortlisting = 'Only shortlisted teams advance between rounds';

  return facts;
}

export function findConflicts({ text, dates, primary, now = new Date() }) {
  const conflicts = [];
  const futureish = primary && primary.utcMs > now.getTime();

  if (futureish && /round expired|expired|closed|no longer (accepting|open)|you just missed|registration closed/i.test(text)) {
    const line = text.split('\n').find((l) => /expired|closed|no longer (accepting|open)|you just missed/i.test(l));
    conflicts.push({
      type: 'expired_vs_open',
      severity: 'high',
      message: 'The page shows an expiry or closure badge while also showing a date still in the future.',
      evidence: (line || '').trim().slice(0, 220),
      advice: 'Trust the organiser\u2019s written dates over status widgets, then confirm on the submission portal.',
    });
  }

  const strong = dates.filter((d) => d.weight >= 5 && d.hasTime && d.utcMs > now.getTime());
  const byInstant = new Map();
  for (const d of strong) if (!byInstant.has(d.utcMs)) byInstant.set(d.utcMs, d);
  const ordered = [...byInstant.values()].sort((a, b) => a.utcMs - b.utcMs);
  // Close times far apart are usually different rounds, not a contradiction.
  const cluster = ordered.length ? ordered.filter((d) => d.utcMs - ordered[0].utcMs <= 36 * 3600 * 1000) : [];
  if (cluster.length > 1) {
    conflicts.push({
      type: 'multiple_close_times',
      severity: 'medium',
      message: `The page gives ${cluster.length} different close times for the same window: ${cluster.map((d) => formatIST(d.istMs)).join(' vs ')}.`,
      evidence: cluster.map((d) => d.line).slice(0, 3).join(' | ').slice(0, 300),
      advice: 'Assume the earliest one that is described as the submission deadline, and confirm on the portal.',
    });
  }

  const tzSet = new Set(dates.filter((d) => d.hasTime).map((d) => d.tz));
  const anyAssumed = dates.some((d) => d.tzAssumed);
  if (anyAssumed && tzSet.size > 0) {
    const withTz = dates.filter((d) => !d.tzAssumed && d.hasTime);
    if (withTz.length) {
      conflicts.push({
        type: 'timezone_gap',
        severity: 'low',
        message: 'Some dates carry no timezone on the page, so they were read as IST. Others are explicit.',
        evidence: withTz.slice(0, 2).map((d) => d.line).join(' | ').slice(0, 240),
        advice: 'Treat times without a zone as local organiser time and double-check the portal clock.',
      });
    }
  }

  return conflicts;
}

export function buildChecklist({ title, primary, deliverables, facts, conflicts }) {
  const items = [];
  const push = (text, why, key) => items.push({ key: key || String(items.length + 1), text, why: why || '' });

  push('Confirm you are registered and on the right team', 'A registration gap is the most common way an entry never reaches judging.', 'reg');
  for (const d of deliverables.filter((x) => x.key !== 'quiz')) push(`Produce: ${d.label}`, d.hint, d.key);
  if (deliverables.some((d) => d.key === 'repo')) push('Make the repository public and add a README that states the problem, the approach and how to run it', 'Private repos score zero.', 'repo_public');
  if (deliverables.some((d) => d.key === 'deploy')) push('Open the deployment link in a logged-out browser and check it loads', 'Judges rarely log in for you.', 'deploy_check');
  if (deliverables.some((d) => d.key === 'video')) push('Host the video publicly (YouTube or Drive link that anyone can open)', 'The form usually wants a link, not a file.', 'video_host');
  if (facts.discord) push('Join the organiser community if the page requires it', 'Announcements, quizzes and mentor slots often live there.', 'discord');
  if (conflicts.some((c) => c.severity === 'high')) push('Resolve the contradiction on the submission portal before relying on any date', 'A status widget and the written schedule can disagree.', 'conflict');
  if (primary) push(`Submit by ${formatIST(primary.istMs)}`, 'Submit a working version early; late edits are often refused.', 'submit');

  return items;
}
