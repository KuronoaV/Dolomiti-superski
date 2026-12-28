// Renders the app icon (docs/icons/icon.svg) to the sizes phones need. Run by hand: node scripts/build_icons.cjs
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const dir = path.join(__dirname, '..', 'docs', 'icons');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const jobs = [
  ['icon-180.png', 180], ['icon-192.png', 192], ['icon-512.png', 512],
  // Android may cut the icon to a circle, so this one keeps everything important inside the safe zone.
  ['icon-maskable.png', 512, '-170 -150 1364 1364'],
  // Browser tab: a closer crop stays readable at 32 pixels.
  ['favicon-32.png', 32, '30 60 880 880'],
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size, box] of jobs) {
    await page.setViewportSize({ width: size, height: size });
    const art = box ? svg.replace('viewBox="0 0 1024 1024"', `viewBox="${box}"`) : svg;
    await page.setContent(`<style>*{margin:0;padding:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
    await page.screenshot({ path: path.join(dir, name) });
  }
  await browser.close();
})();
