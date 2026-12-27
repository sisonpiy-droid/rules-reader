import puppeteer from 'puppeteer-core';
const t0 = Date.now();
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'], defaultViewport: { width: 1280, height: 800 } });
console.log('launch', Date.now() - t0);
const page = await browser.newPage();
await page.goto(process.argv[2] || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' }).catch((e) => console.log('goto err', e.message));
console.log('goto', Date.now() - t0);
for (let i = 0; i < 3; i += 1) {
  const s = Date.now();
  await page.screenshot({ path: `/tmp/probe${i}.jpg`, type: 'jpeg', quality: 80 });
  console.log('shot', i, Date.now() - s);
}
await browser.close();
console.log('done', Date.now() - t0);
