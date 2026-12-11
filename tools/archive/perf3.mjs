// 基准：空白页面的 rAF 上限（判断是否被环境限帧）
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('about:blank');
await new Promise(r => setTimeout(r, 500));

const measure = () => page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res({ fps: n / 3, frames: n }); };
  requestAnimationFrame(tick);
}));

for (let i = 0; i < 3; i++) {
  const r = await measure();
  console.log(`空白页 rAF: ${r.fps.toFixed(1)} fps（3 秒 ${r.frames} 帧）`);
}
await browser.close();