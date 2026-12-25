// Draws every player's portrait into web/src/players. Run it again after changing
// how players look (src/stage/figure.js or look.js), so pictures and 3D figures match.
//   cd web && npx vite --port 5199      (in one terminal)
//   node tools/portraits.mjs            (in another; needs Playwright)
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = new URL('../src/players/', import.meta.url);
const LINEUP = { 'Ishaan Patil': 'bat', 'Senthil Raj': 'bowl', 'Nikhil Joshi': 'bat', 'Harish Srinivasan': 'bowl', 'Surya Iyer': 'bat' };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (err) => console.error(err.message));
await page.goto('http://localhost:5199/tools/portraits.html');
await page.waitForFunction('window.teams');
for (const { code, players } of await page.evaluate('teams')) {
  for (const name of players) {
    for (const kind of ['face', 'cheer', LINEUP[name]].filter(Boolean)) {
      const url = await page.evaluate((args) => window.portrait(...args), [name, code, kind]);
      await writeFile(new URL(`${name.toLowerCase().replaceAll(' ', '-')}-${kind}.webp`, OUT), Buffer.from(url.split(',')[1], 'base64'));
    }
  }
}
await browser.close();
