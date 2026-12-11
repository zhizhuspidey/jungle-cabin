// 验证自适应分辨率是否真的介入，并记录稳定后的帧率
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }

console.log('时间   像素比   内部测速   实测帧率');
for (let t = 0; t < 5; t++) {
  await new Promise(r => setTimeout(r, 3000));
  const st = await page.evaluate(() => ({
    pr: window.__scene.renderer.getPixelRatio(),
    fps: window.__perf.fps,
  }));
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(n/1.5); };
    requestAnimationFrame(tick);
  }));
  console.log(`${String((t+1)*3).padStart(2)}s    ${st.pr.toFixed(2)}     ${String(st.fps).padStart(3)}        ${fps.toFixed(1)}`);
}
await browser.close();