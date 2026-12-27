// Drives the live app and records it: landing, typing the URL, running the agent,
// then scrolling the answer. Frames are stitched with ffmpeg afterwards.
//
// usage: node tools/demo.mjs <baseUrl> <outDir> <targetUrl>
import puppeteer from 'puppeteer-core';
import { mkdir, rm } from 'node:fs/promises';

const base = process.argv[2] || 'https://rules-reader-ai.surge.sh/';
const outDir = process.argv[3] || '/tmp/demo';
const target = process.argv[4] || 'https://unstop.com/hackathons/ai-agent-hackathon-2026-cosmicraft-labs-1852831';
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

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 });
await wait(1800);

await page.click('#url');
await page.type('#url', target, { delay: 18 });
await wait(700);

await page.click('#run');
await wait(9000); // the agent run: fetch, fallback, extract, compose

await page.evaluate(() => window.scrollBy({ top: 520, behavior: 'smooth' }));
await wait(2200);
await page.evaluate(() => window.scrollBy({ top: 700, behavior: 'smooth' }));
await wait(2600);
await page.evaluate(() => window.scrollBy({ top: 900, behavior: 'smooth' }));
await wait(3200);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
await wait(1800);

recording = false;
await loop;
await browser.close();
console.log(JSON.stringify({ frames: n, outDir }));
