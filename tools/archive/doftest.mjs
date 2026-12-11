// 拍两版：景深开 / 关（uAperture=0），用于比较锐度分布
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,300)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2500));

console.log('焦点距离 =', await page.evaluate(() => +window.__scene.dofPass.uniforms.uFocus.value.toFixed(2)), '米');

await page.screenshot({ path: 'D:/projects/jungle-cabin/shots/dof-on.png' });

await page.evaluate(() => { window.__scene.dofPass.enabled = false; });
await new Promise(r => setTimeout(r, 600));
await page.screenshot({ path: 'D:/projects/jungle-cabin/shots/dof-off.png' });

// 顺便测一下景深开销
const fps = async () => page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n/2); };
  requestAnimationFrame(tick);
}));
console.log('关景深 fps', (await fps()).toFixed(1));
await page.evaluate(() => { window.__scene.dofPass.enabled = true; });
console.log('开景深 fps', (await fps()).toFixed(1));

await browser.close();