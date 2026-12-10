// Screenshots of the SIMULATED demo for the README and the DEV post.
// Needs a running `npm run demo` and playwright-core (not a dependency of the
// game: install it on the side, or point NODE_PATH at a copy).
//   node scripts/screenshots.js [outDir]
// Uses the demo-only URL options warmup= and flight= to reach later screens
// faster; the real game always settles for 30 s and flies for 120 s.
'use strict';

const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const BASE = process.env.KITE_URL || 'http://127.0.0.1:4860/';
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'docs', 'screens'));
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function shoot(browser, size, name, query, steps) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  const url = BASE + '?voice=off&seed=11' + (query || '');
  for (let tries = 0; ; tries++) {
    try { await page.goto(url, { waitUntil: 'domcontentloaded' }); break; } catch (e) { if (tries >= 2) throw e; }
  }
  await page.waitForTimeout(400);
  for (const s of steps || []) {
    if (s.key) await page.keyboard.press(s.key);
    if (s.wait) await page.waitForTimeout(s.wait);
    if (s.until) await page.waitForFunction((ph) => document.querySelector(`.steps li[data-step="${ph}"]`).classList.contains('now'), s.until, { timeout: 150000 });
  }
  const file = path.join(OUT, `${name}-${size.width}.png`);
  await page.screenshot({ path: file, fullPage: size.width < 600 });
  const said = await page.textContent('#say');
  await page.close();
  return { file, said, errors };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
  const phaseIs = (p) => p;
  const plans = [
    ['01-intro', '', []],
    ['02-consent', '', [{ key: 'Space', wait: 300 }]],
    ['03-framing', '', [{ key: 'Space' }, { key: 'y', wait: 2600 }]],
    ['04-settle', '&warmup=30', [{ key: 'Space' }, { key: 'y', until: phaseIs('warmup') }, { wait: 9000 }]],
    ['05-flight', '&warmup=4&flight=90', [{ key: 'Space' }, { key: 'y', until: phaseIs('flight') }, { wait: 22000 }]],
    ['06-landed', '&warmup=4&flight=40', [{ key: 'Space' }, { key: 'y', until: phaseIs('summary') }, { wait: 600 }]],
  ];
  const report = [];
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    for (const [name, query, steps] of plans) {
      if (process.env.ONLY && !name.startsWith(process.env.ONLY)) continue;
      const r = await shoot(browser, size, name, query, steps);
      report.push(r);
      console.log(path.basename(r.file), '|', (r.said || '').slice(0, 90), r.errors.length ? `| ERRORS ${r.errors.join(' ; ')}` : '');
    }
  }
  // Cover image for the DEV post, 1000x420, drawn by docs/cover.html (no faces, no photos).
  const cover = await browser.newPage({ viewport: { width: 1000, height: 420 }, deviceScaleFactor: 1 });
  await cover.goto('file:///' + path.join(__dirname, '..', 'docs', 'cover.html').replace(/\\/g, '/'));
  await cover.waitForTimeout(500);
  await cover.screenshot({ path: path.join(OUT, '..', 'cover.png') });
  console.log('cover.png');
  await browser.close();
  if (report.some((r) => r.errors.length)) process.exitCode = 1;
})();
