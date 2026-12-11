// 细节取证探针：贴近拍门廊/落水管/道具/积水洼等修复点（供视觉评审）
// 用法：node tools/probe-detail.mjs   → shots/detail-*.png
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
mkdirSync(resolve(ROOT, 'shots'), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

const errors = [];
async function shot(page, name, query, cam, target, settle = 2600){
  await page.goto(`file:///${ROOT}/index.html?${query}&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, settle));
  await page.evaluate(([cx, cy, cz, tx, ty, tz]) => {
    const s = window.__scene;
    s.orbit.minDistance = .1;            // 解除最小距离，允许真正的特写
    s.orbit.maxDistance = 80;
    s.orbit.target.set(tx, ty, tz);
    s.camera.position.set(cx, cy, cz);
    s.orbit.update();
  }, [cam, target].flat());
  await new Promise(r => setTimeout(r, 500));
  const b64 = await page.screenshot({ encoding: 'base64' });
  (await import('node:fs')).writeFileSync(resolve(ROOT, 'shots', `${name}.png`), Buffer.from(b64, 'base64'));
  console.log(`✓ ${name}`);
}

const page = await browser.newPage();
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

// 门廊正面：台阶/栏杆/脚垫/门槛/门
await shot(page, 'detail-porch',   'day=1&fog=0', [4.8, 2.9, 9.8], [0, 1.1, 4.9]);
// 门廊西侧：木桶/柴堆/栏杆收边
await shot(page, 'detail-west',    'day=1&fog=0', [-7.6, 2.6, 8.6], [-3.6, .9, 5.0]);
// 东侧落水管上段（天沟端部衔接）
await shot(page, 'detail-pipe-e',  'day=1&fog=0', [5.35, 3.3, 5.35], [4.3, 3.1, 4.4]);
// 东侧落水管下段（管脚/弯头/地面水花区）
await shot(page, 'detail-pipe-g',  'day=1&fog=0', [5.3, 1.3, 5.3], [4.3, .8, 4.4]);
// 屋内：置物架小物（近距特写）
await shot(page, 'detail-shelf',   'day=1&fog=0', [-.95, 2.05, -2.15], [-.05, 2.14, -3.2]);
// 雨天·管口滴水+水花（前右管脚，特写）
await shot(page, 'detail-drip',    'day=1&fog=0&rain=1', [5.3, 1.3, 5.3], [4.3, .6, 4.4]);
// 雨天·台阶旁积水洼
await shot(page, 'detail-puddle',  'day=1&fog=0&rain=1', [3.9, 2.0, 9.2], [2.5, .15, 6.9]);
// 雨天·雨棚前缘滴水（远景，门廊正面）
await shot(page, 'detail-awnrain', 'day=1&fog=0&rain=1', [4.8, 2.9, 9.8], [0, 1.4, 5.2]);

await browser.close();
if (errors.length){ console.log('PAGE ERRORS:', errors.slice(0, 5)); process.exit(1); }
console.log('DETAIL SHOTS: ALL DONE, 0 ERRORS');
