import { parseHtml, findDates, pickDeadline, formatIST } from '../public/lib/extract.mjs';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../public/fixtures/contradiction.html', import.meta.url), 'utf8');
const doc = parseHtml(html, 'http://x/');
const dates = findDates(doc.text);
for (const d of dates) console.log(d.kind, d.weight, formatIST(d.istMs), '|', JSON.stringify(d.line.slice(0, 90)));
console.log('picked:', JSON.stringify(pickDeadline(dates).primary && { k: pickDeadline(dates).primary.kind, ist: formatIST(pickDeadline(dates).primary.istMs) }));
