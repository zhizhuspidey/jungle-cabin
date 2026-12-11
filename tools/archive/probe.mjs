// 探针：多角度拍小屋，重点检查屋顶坡向
import puppeteer from 'puppeteer-core';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PAGE = 'file:///D:/projects/jungle-cabin/index.html';

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 800, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)));
await page.goto(PAGE + '?day=1&fog=0&nolock=1', { waitUntil: 'load', timeout: 90000 });
let ok = false;
for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
  try {
    await page.waitForFunction('window.__READY === true', { timeout: 25000 });
    ok = true;
  } catch {
    const st = await page.evaluate(() => ({
      ready: !!window.__READY, scene: !!window.__scene,
      boot: document.getElementById('boot')?.className, dpr: devicePixelRatio
    })).catch(() => ({ err: 'evaluate failed' }));
    console.log(`尝试 ${attempt} 未就绪:`, JSON.stringify(st));
    if (attempt === 3) { console.log('放弃'); await browser.close(); process.exit(1); }
  }
}
await new Promise(r => setTimeout(r, 1200));

const views = {
  roof:  'c.position.set(9.5, 9.0, 11.0); c.lookAt(0, 3.6, 0);',
  eave:  'c.position.set(1.5, 3.4, 10.0); c.lookAt(0, 4.4, 1.0);',
  front: 'c.position.set(0, 2.0, 11.5); c.lookAt(0, 2.4, 3.0);',
  side:  'c.position.set(11.0, 3.2, 1.0); c.lookAt(2.0, 2.4, 0);',
};

for (const [name, code] of Object.entries(views)) {
  const js = '(()=>{ window.__lockCam = true; const s = window.__scene;'
    + ' s.orbit.enabled = false; const c = s.camera; ' + code + ' c.updateMatrixWorld(); })()';
  await page.evaluate(js);
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: `D:/projects/jungle-cabin/shots/probe-${name}.png` });
  console.log('shot', name);
}
await browser.close();