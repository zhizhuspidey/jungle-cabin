// 后期链路归因：分别测 bloom / 调色 pass / 直接渲染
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

// 把 composer 暴露出来做实验
const ok = await page.evaluate(() => typeof window.__scene.composer !== 'undefined');
console.log('composer 可用:', ok);
if (!ok) { await browser.close(); process.exit(0); }

const measure = async (label, code) => {
  await page.evaluate(code);
  await new Promise(r => setTimeout(r, 300));
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n/2); };
    requestAnimationFrame(tick);
  }));
  console.log(`${label.padEnd(28)} ${fps.toFixed(1)} fps`);
};

await measure('基线', `(()=>{})()`);
await measure('关掉 Bloom', `window.__scene.bloom.enabled = false;`);
await measure('关 Bloom + 关调色', `window.__scene.gradePass.enabled = false;`);
await measure('完全不后期（直出）', `window.__composerOff = true;`);
await measure('恢复全部后期', `window.__scene.bloom.enabled = true; window.__scene.gradePass.enabled = true; window.__composerOff = false;`);

await browser.close();