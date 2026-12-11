// 诊断：avatar 完全移出场景后 calls/tris 是否回落 —— 定位 +18 calls / +11.9k tris 归属
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto(`file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 30000 });
await new Promise(r => setTimeout(r, 3000));

const snap = () => page.evaluate(() => ({
  calls: window.__perf.sceneCalls, tris: window.__perf.triangles,
}));
console.log('with avatar (hidden):', JSON.stringify(await snap()));

await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  a.group.visible = false;
  window.__scene.scene.remove(a.group);
});
await new Promise(r => setTimeout(r, 500));
console.log('removed from scene  :', JSON.stringify(await snap()));

// 强制 mixer 停止，排除每帧 update 开销对 calls 的影响
await page.evaluate(() => { window.__scene.fp.avatar.mixer.stopAllAction(); });
await new Promise(r => setTimeout(r, 300));
console.log('mixer stopped       :', JSON.stringify(await snap()));

await browser.close();
