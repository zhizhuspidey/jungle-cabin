// 多次采样压噪声：每档各拍 3 张，比较前景大区域与主体区域的平均锐度
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil:'load', timeout:60000 });
for (let i=0;i<3;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 1500));

const shoot = async (tag) => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 400));
    await page.screenshot({ path: `D:/projects/jungle-cabin/shots/multi-${tag}-${i}.png` });
  }
};

await page.evaluate(() => { window.__scene.dofPass.enabled = true; });
await shoot('on');
await page.evaluate(() => { window.__scene.dofPass.enabled = false; });
await shoot('off');

console.log('采样完成');
await browser.close();