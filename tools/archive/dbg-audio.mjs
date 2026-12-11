import puppeteer from 'puppeteer-core';
const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 300)));
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&rain=1&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__audio.unlock());
const dbg = () => page.evaluate(() => {
  const fs = window.__fireState, FP = window.__scene.fp, a = window.__audio;
  const prox = FP.on ? Math.max(0, 1 - Math.hypot(FP.pos.x - 2.0, FP.pos.z + .78) / 7) : .18;
  return { on: fs.on, level: +fs.level.toFixed(3), fuel: +fs.fuel.toFixed(3), FPon: FP.on,
           px: +FP.pos.x.toFixed(2), pz: +FP.pos.z.toFixed(2), prox: +prox.toFixed(3),
           gFire: +a.g.fire.toFixed(4), tFire: (fs.on ? fs.level * Math.min(1, fs.fuel / .18) * prox * .8 : 0).toFixed(3),
           frames: window.__perf ? 'n/a' : 'n/a' };
});
console.log('TP :', JSON.stringify(await dbg()));
await page.evaluate(() => {
  window.__scene.enterFP();
  window.__scene.fp.pos.set(1.2, 0, -0.5);
});
for (let i = 0; i < 4; i++){ await new Promise(r => setTimeout(r, 700)); console.log(`FP${i} :`, JSON.stringify(await dbg())); }
await browser.close();
