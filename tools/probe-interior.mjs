// 屋内视角截图：走进屋内后回身拍壁炉与内饰
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除
await new Promise(r => setTimeout(r, 1000));
await page.evaluate(() => { window.__doorState.target = 1; });
await new Promise(r => setTimeout(r, 900));
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 3000));
await page.keyboard.up('KeyW');
// 转身面向壁炉（测试模式无指针锁，直接设 FP.yaw；updateFP 每帧按 yaw 重建朝向）
await page.evaluate(() => {
  const fp = window.__scene.fp;
  fp.yaw = -1.67; fp.pitch = -.02;   // 面向屋内壁炉方向
});
await new Promise(r => setTimeout(r, 1500));
const b64 = await page.screenshot({ encoding: 'base64' });
writeFileSync(`${ROOT}/shots/interior-view.png`, Buffer.from(b64, 'base64'));
console.log('saved shots/interior-view.png');
await browser.close();

