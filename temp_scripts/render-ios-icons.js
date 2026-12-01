const { chromium } = require('playwright');
const fs = require('fs');

const JOBS = [
  { svg: 'assets/yala-rider-icon.svg',
    out: 'rider-app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    extra: ['rider-app/store-assets/app-store-icon.png'] },
  { svg: 'assets/yala-driver-icon.svg',
    out: 'driver-app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    extra: ['driver-app/store-assets/app-store-icon.png'] },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  for (const j of JOBS) {
    // full-bleed background: Apple applies its own rounded mask; no transparent corners
    const svg = fs.readFileSync(j.svg, 'utf8').replace('<rect width="1024" height="1024" rx="214"', '<rect width="1024" height="1024" rx="0"');
    await page.setContent(`<body style="margin:0">${svg}</body>`);
    await page.locator('svg').screenshot({ path: j.out });
    for (const e of j.extra) fs.copyFileSync(j.out, e);
    console.log('wrote', j.out, j.extra.length ? '(+store-assets copy)' : '');
  }
  await browser.close();
})();
