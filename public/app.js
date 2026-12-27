const $ = (id) => document.getElementById(id);
const form = $('run-form');
const input = $('url');
const runBtn = $('run');

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => { input.value = chip.dataset.url; form.requestSubmit(); });
});

// ?url=...&auto=1 runs the agent immediately, which makes the page shareable and testable.
const params = new URLSearchParams(location.search);
if (params.get('url')) {
  input.value = params.get('url');
  if (params.get('auto')) setTimeout(() => form.requestSubmit(), 50);
}

function showTraceStep(step) {
  const li = document.createElement('li');
  li.innerHTML = `<b>${escapeHtml(step.tool)}</b> - ${escapeHtml(step.reason)}<br>${escapeHtml(step.observation)}`;
  $('trace-live').appendChild(li);
  li.scrollIntoView({ block: 'nearest' });
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = input.value.trim();
  if (!url) return;

  runBtn.disabled = true;
  $('result').hidden = true;
  $('error').hidden = true;
  $('status').hidden = false;
  $('trace-live').innerHTML = '';
  $('status-text').textContent = 'Reading the page';

  try {
    const res = await fetch('api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const type = res.headers.get('content-type') || '';
    let data;
    if (res.ok && type.includes('application/json')) {
      data = await res.json();
    } else {
      // Static hosting (GitHub Pages) has no function to call, so the same agent
      // runs in the page instead. The trace shows the difference.
      $('status-text').textContent = 'No server here, running the agent in the page';
      const { runAgent } = await import('./lib/agent.mjs');
      data = await runAgent({ url, rendererFirst: true });
    }
    if (!data.ok) throw new Error(data.error || `Request failed (${res.status})`);

    $('status-text').textContent = 'Agent finished';
    for (const step of data.trace) { showTraceStep(step); await sleep(220); }
    await sleep(200);
    render(data);
  } catch (err) {
    $('error').hidden = false;
    $('error').textContent = err.message;
  } finally {
    $('status').hidden = true;
    runBtn.disabled = false;
  }
});

function render(data) {
  $('result').hidden = false;

  const d = data.deadline || {};
  $('deadline').textContent = d.ist || 'No deadline found';
  $('deadline-evidence').textContent = d.evidence || d.note || '';
  const conf = $('confidence');
  conf.className = `badge ${d.confidence || 'none'}`;
  conf.textContent = d.confidence === 'none' ? 'no date read' : `${d.confidence} confidence`;

  const cd = $('countdown');
  if (typeof d.hoursLeft === 'number') {
    if (d.hoursLeft > 0) {
      const days = Math.floor(d.hoursLeft / 24);
      const hours = Math.round(d.hoursLeft % 24);
      cd.textContent = days >= 1 ? `${days}d ${hours}h left` : `${Math.max(1, Math.round(d.hoursLeft))}h left`;
      cd.style.color = d.hoursLeft < 24 ? 'var(--bad)' : 'var(--accent)';
    } else {
      cd.textContent = `passed ${Math.abs(Math.round(d.hoursLeft))}h ago`;
      cd.style.color = 'var(--bad)';
    }
  } else {
    cd.textContent = '';
  }

  const allConflicts = data.conflicts || [];
  const conflicts = allConflicts.filter((c) => c.severity !== 'low');
  const notes = allConflicts.filter((c) => c.severity === 'low');
  $('conflicts').hidden = conflicts.length === 0;
  $('conflict-list').innerHTML = conflicts.map((c) => `
    <div class="conflict">
      <p>${escapeHtml(c.message)}</p>
      ${c.evidence ? `<div class="ev">${escapeHtml(c.evidence)}</div>` : ''}
      ${c.advice ? `<div class="adv">${escapeHtml(c.advice)}</div>` : ''}
    </div>`).join('');
  $('notes').hidden = notes.length === 0;
  $('notes').textContent = notes.map((c) => c.message).join(' ');

  $('requirements').innerHTML = (data.requirements || []).map((r) => `
    <li>${escapeHtml(r.label)}${r.hint ? `<span class="hint">${escapeHtml(r.hint)}</span>` : ''}</li>`).join('')
    || '<li>No deliverables were stated on the page. That itself is worth checking on the portal.</li>';

  const facts = data.facts || {};
  const factRows = [
    ['Team', facts.team], ['Fee', facts.fee], ['Eligibility', facts.eligibility],
    ['Format', facts.mode], ['Prizes', facts.prizes], ['Community', facts.discord], ['Advancement', facts.shortlisting],
  ].filter(([, v]) => v);
  $('facts').innerHTML = factRows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')
    || '<dt>Nothing</dt><dd>No conditions found.</dd>';

  $('checklist').innerHTML = (data.checklist || []).map((c, i) => `
    <li>
      <input type="checkbox" id="chk${i}" />
      <label for="chk${i}">${escapeHtml(c.text)}${c.why ? `<span class="why">${escapeHtml(c.why)}</span>` : ''}</label>
    </li>`).join('');

  const others = data.otherDates || [];
  const kindLabel = { deadline: 'deadline', stage_end: 'round closes', end: 'ends', start: 'starts', registration_deadline: 'registration closes', mention: 'mentioned' };
  $('other-dates-card').hidden = others.length === 0;
  $('other-dates').innerHTML = others.map((o) => `
    <li><span class="kind">${escapeHtml(kindLabel[o.kind] || o.kind)}</span><span>${escapeHtml(o.ist)}</span></li>`).join('');

  $('trace-count').textContent = `${data.trace.length} steps`;
  $('trace').innerHTML = data.trace.map((s) => `
    <li>
      <div class="tool">${s.n}. ${escapeHtml(s.tool)}</div>
      <div class="reason">${escapeHtml(s.reason)}</div>
      <div class="obs">${escapeHtml(s.observation)}</div>
    </li>`).join('');

  const link = $('source-link');
  link.href = data.finalUrl || data.url;
  link.textContent = data.title || data.finalUrl || data.url;
  $('foot-note').textContent = `Read at ${new Date(data.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST. Every claim above is traceable to a line on the page.`;
}
