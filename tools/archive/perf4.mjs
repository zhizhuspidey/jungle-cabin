// 逐层定位：天空 / 地面 / 全部场景，看谁吃掉帧时间
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }

await page.evaluate(() => {
  const { scene } = window.__scene;
  window.__sky = null; window.__ter = null;
  scene.traverse(o => {
    if (!o.isMesh) return;
    const t = o.geometry?.type || '';
    const p = o.geometry?.parameters || {};
    if (t === 'SphereGeometry' && (p.radius || 0) > 40) window.__sky = o;
    if (t === 'PlaneGeometry' && (p.width || 0) > 200) window.__ter = o;
  });
  window.__all = scene.children.slice();
});

const measure = async (label, code) => {
  await page.evaluate(code);
  await new Promise(r => setTimeout(r, 250));
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n/2); };
    requestAnimationFrame(tick);
  }));
  console.log(`${label.padEnd(24)} ${fps.toFixed(1)} fps`);
};

const found = await page.evaluate(() => ({
  sky: !!window.__sky, terrain: !!window.__ter, children: window.__all.length
}));
console.log('识别到:', JSON.stringify(found), '\n');

await measure('基线', `(()=>{})()`);
await measure('隐藏天空穹顶', `window.__sky.visible = false;`);
await measure('再隐藏地面', `window.__ter.visible = false;`);
await measure('全场景隐藏', `window.__all.forEach(c=>c.visible=false);`);
await measure('恢复全场景', `window.__all.forEach(c=>c.visible=true); window.__sky.visible=true; window.__ter.visible=true;`);

await browser.close();