// 诊断：逐顶层对象隐藏，定位 +18 calls（对照 ambient13d 基线 90/88）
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
await new Promise(r => setTimeout(r, 3000));

const waitFrames = (n = 3) => page.evaluate(n => new Promise(res => {
  let k = 0;
  const tick = () => (++k >= n ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);
const read = () => page.evaluate(() => ({ c: window.__perf.sceneCalls, t: window.__perf.triangles }));

console.log('base:', JSON.stringify(await read()));
const ids = await page.evaluate(() => window.__scene.scene.children
  .map((ch, i) => ch.visible ? [i, ch.name || ch.type] : null).filter(Boolean));
for (const [i, name] of ids){
  await page.evaluate(i => { window.__scene.scene.children[i].visible = false; }, i);
  await waitFrames();
  const r = await read();
  await page.evaluate(i => { window.__scene.scene.children[i].visible = true; }, i);
  await waitFrames();
  console.log(`hide ${String(name).padEnd(24)}`, JSON.stringify(r));
}

// 阴影开关对照
await page.evaluate(() => {
  const r = window.__scene.renderer;
  r.shadowMap.enabled = false;
  window.__scene.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
});
await waitFrames();
console.log('no-shadow:', JSON.stringify(await read()));
await browser.close();
