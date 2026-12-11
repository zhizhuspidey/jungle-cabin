// 诊断：avatar 加载链路（全局对象 / 控制台全量 / 手动 await initAvatar）
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 800, height: 600, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 300)));
page.on('console', m => console.log('CONSOLE[' + m.type() + ']:', m.text().slice(0, 300)));

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 30000 });

const st = await page.evaluate(() => ({
  hasEngine: !!window.NYC_AVATAR,
  hasAssets: !!window.AVATAR_ASSETS,
  hasTHREE: !!window.THREE,
  avatar: !!window.__scene.fp.avatar,
}));
console.log('state:', JSON.stringify(st));

const result = await page.evaluate(async () => {
  try { await window.__scene.initAvatar(); }
  catch (e) { return 'initAvatar threw: ' + String(e).slice(0, 300); }
  const a = window.__scene.fp.avatar;
  return a ? ('loaded, clips=' + a.clips.join(',')) : 'still null (check console.warn)';
});
console.log('manual init:', result);
await new Promise(r => setTimeout(r, 15000));
const st2 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  return a ? { clips: a.clips, state: a.state } : null;
});
console.log('after 15s:', JSON.stringify(st2));
await browser.close();
