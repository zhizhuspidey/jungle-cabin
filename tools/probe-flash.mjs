// 临时探针：确认 verify.mjs 截图时刻的 U.time 与 uFlash
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const q = process.argv[2] || 'day=1&fog=0&rain=1&flashat=10';
const settle = +(process.argv[3] || 7000);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR ' + String(e).slice(0, 300)));
await page.goto(`file:///${ROOT}/index.html?${q}&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
let ready = false;
for (let i = 0; i < 3 && !ready; i++) {
  try { await page.waitForFunction('window.__READY === true', { timeout: 20000 }); ready = true; } catch {}
}
console.log('ready at t =', await page.evaluate(() => window.__scene ? +window.__scene.S ? 'x' : 0 : 0).catch(() => '?'), ready);
const t0 = await page.evaluate(() => ({ t: performance.now(), uT: window.__scene ? window.__scene.skyUniforms ? 'has' : '?' : '?' }));
await new Promise(r => setTimeout(r, settle));
const mid = await page.evaluate(() => ({
  uT: window.__scene.skyUniforms.uTime.value.toFixed(2),
  flash: window.__scene.skyUniforms.uFlash.value.toFixed(3),
}));
await new Promise(r => setTimeout(r, 2000));
const end = await page.evaluate(() => ({
  uT: window.__scene.skyUniforms.uTime.value.toFixed(2),
  flash: window.__scene.skyUniforms.uFlash.value.toFixed(3),
  peak: window.__flashPeak !== undefined ? window.__flashPeak : 'n/a',
}));
console.log('after settle :', JSON.stringify(mid));
console.log('after fps 2s :', JSON.stringify(end));
await browser.close();
