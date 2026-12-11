// 精确对比：把前景叶片投影到屏幕坐标，只在这些位置比较锐度
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2000));

// 前景卡位置 + 小屋中心，投影成屏幕像素坐标
const pts = await page.evaluate(() => {
  const { camera, THREE } = window.__scene;
  const cards = [[10.2,1.5,7.9],[5.6,1.1,11.7],[9.4,2.9,8.6],[4.6,2.6,10.8]];
  const proj = ([x,y,z]) => {
    const v = new THREE.Vector3(x,y,z).project(camera);
    return [Math.round((v.x*.5+.5)*innerWidth), Math.round((-v.y*.5+.5)*innerHeight)];
  };
  return {
    cards: cards.map(proj),
    cabin: proj([0, 3.0, 3.6]),
    size: [innerWidth, innerHeight],
  };
});
console.log('屏幕坐标:', JSON.stringify(pts));

const shot = async (name) => {
  await new Promise(r => setTimeout(r, 700));
  await page.screenshot({ path: `D:/projects/jungle-cabin/shots/${name}.png` });
};
await shot('dofx-off-base');
await page.evaluate(() => { window.__scene.dofPass.enabled = false; });
await shot('dofx-off');
await page.evaluate(() => { window.__scene.dofPass.enabled = true; });
await shot('dofx-on');

writeFileSync('D:/projects/jungle-cabin/shots/dofx-pts.json', JSON.stringify(pts));
await browser.close();