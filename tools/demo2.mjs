// Full demo recording: the real listing, then the page that argues with itself.
// usage: node tools/demo2.mjs <baseUrl> <outDir>
import puppeteer from 'puppeteer-core';
import { mkdir, rm } from 'node:fs/promises';

const base = process.argv[2] || 'https://rules-reader-ai.surge.sh/';
const outDir = process.argv[3] || '/tmp/demo2';
const listing = 'https://unstop.com/hackathons/ai-agent-hackathon-2026-cosmicraft-labs-1852831';
const fixture = `${base.replace(/\/$/, '')}/fixtures/contradiction.html`;
const fps = 8;

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });

let n = 0;
let recording = true;
const shoot = async () => {
  while (recording) {
    const t = Date.now();
    try { await page.screenshot({ path: `${outDir}/frame${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 85 }); n += 1; } catch { /* mid navigation */ }
    const spent = Date.now() - t;
    if (spent < 1000 / fps) await new Promise((r) => setTimeout(r, 1000 / fps - spent));
  }
};
const loop = shoot();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const scroll = async (y, ms = 1400) => { await page.evaluate((v) => window.scrollBy({ top: v, behavior: 'smooth' }), y); await wait(ms); };

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 });
await wait(2500);

await page.click('#url');
await page.type('#url', listing, { delay: 12 });
await wait(600);
await page.click('#run');
await wait(9000);

await scroll(420, 2000);
await scroll(560, 2600);
await scroll(700, 2600);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
await wait(1800);

// second page: the contradiction
await page.goto(`${base.replace(/\/$/, '')}/?url=${encodeURIComponent(fixture)}&auto=1`, { waitUntil: 'domcontentloaded', timeout: 30000 });
await wait(8000);

await scroll(380, 2400);
await scroll(520, 2800);
await wait(1200);

recording = false;
await loop;
await browser.close();
console.log(JSON.stringify({ frames: n, outDir, fixture }));
