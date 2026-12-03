// Renders every 3D mark in both finishes to transparent PNGs: node logo/render-pngs.js [size]
// Needs Playwright with Chromium. Output: logo/png/<concept>-<finish>.png
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

(async () => {
  const size = +process.argv[2] || 2048;
  const out = path.join(__dirname, 'png');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, 'index.html'));
  await page.waitForFunction(() => window.vibe, null, { timeout: 30000 });
  for (const id of ['loop', 'sheets', 'quilt']) {
    for (const fin of ['pearl', 'satin']) {
      const url = await page.evaluate(([i, f, s]) => window.vibe.png(i, f, s), [id, fin, size]);
      fs.writeFileSync(path.join(out, `${id}-${fin}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
  if (errors.length) console.error('Page errors:', errors);
  if (process.env.SHOT) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: process.env.SHOT, fullPage: true });
  }
  await browser.close();
  console.log('Wrote PNGs to', out);
})();
