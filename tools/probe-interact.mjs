// 交互探针：坐凳/起身/壁炉点火断言（退出码 0=全过）
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除
await new Promise(r => setTimeout(r, 1000));

// 进屋
await page.evaluate(() => { window.__doorState.target = 1; });
await new Promise(r => setTimeout(r, 900));
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 3200));
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 600));
console.log('[0] inside pos:', await page.evaluate(() => JSON.stringify(window.__scene.camera.position)));

// 1) 后退半步拉开距离，面向板凳 A，投影点击 → 坐下
const clickAt = (wx, wy, wz) => page.evaluate(([wx, wy, wz]) => {
  const v = new window.__scene.THREE.Vector3(wx, wy, wz).project(window.__scene.camera);
  return { x: Math.round((v.x * .5 + .5) * innerWidth), y: Math.round((-v.y * .5 + .5) * innerHeight) };
}, [wx, wy, wz]);
await page.keyboard.down('KeyS');
await new Promise(r => setTimeout(r, 500));
await page.keyboard.up('KeyS');
await page.evaluate(() => { window.__scene.fp.yaw = .513; window.__scene.fp.pitch = -.42; });
await new Promise(r => setTimeout(r, 500));
const s1 = await clickAt(-.85, .82, -.2);
await page.mouse.click(s1.x, s1.y);
await new Promise(r => setTimeout(r, 1500));
console.log('[1] click seat   screen=', JSON.stringify(s1));
// SEAT 未直接暴露 → 通过相机高度断言（坐姿视高 1.6）
const c1 = await page.evaluate(() => JSON.stringify(window.__scene.camera.position));
console.log('    cam after click:', c1);

// 2) 坐着按 W → 起身（复位俯仰到自然视角，肩后相机站姿高度 ≈ 地板 .55 + 头锚 1.58 + 抬升）
await page.evaluate(() => { window.__scene.fp.pitch = -.03; });
await new Promise(r => setTimeout(r, 200));
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 300));
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 1200));
const c2 = await page.evaluate(() => JSON.stringify(window.__scene.camera.position));
console.log('[2] stand up     cam:', c2);

// 3) 站到屋子中心面向壁炉点击 → 熄火（level→0）
await page.evaluate(() => {
  window.__scene.fp.pos.set(0, 0, 0);
  window.__scene.fp.yaw = -1.944;
  window.__scene.fp.pitch = -.15;
});
await new Promise(r => setTimeout(r, 600));
const s3 = await clickAt(2.0, 1.0, -.78);
await page.mouse.click(s3.x, s3.y);
await new Promise(r => setTimeout(r, 2200));
const fireOn0 = await page.evaluate(() => window.__fireState.on);
const fireLevel = await page.evaluate(() => window.__fireState.level);
console.log('[3] fire off     on=', fireOn0, 'level=', fireLevel);

// 4) 再点一次 → 点燃
const s4 = await clickAt(2.0, 1.0, -.78);
await page.mouse.click(s4.x, s4.y);
await new Promise(r => setTimeout(r, 300));
const on4 = await page.evaluate(() => window.__fireState.on);
await new Promise(r => setTimeout(r, 1900));
const fireOn = await page.evaluate(() => window.__fireState.level);
console.log('[4] fire re-light screen=', JSON.stringify(s4), 'on@300ms=', on4, 'level=', fireOn);

await browser.close();
let fail = 0;
const j = s => JSON.parse(s);
const p1 = j(c1), p2 = j(c2);
if (!(p1.y > 1.4 && p1.y < 1.8)) { console.log('FAIL: 没有坐下（坐姿视高 1.6）'); fail++; }
// 肩后相机：起身回站姿（屋内地面 .55 + 头锚 1.58 + 抬升 ≈ 2.4；旧眼高是 2.21）
if (!(p2.y > 2.0 && p2.y < 2.7)) { console.log('FAIL: 没有起身（站姿肩后视高 ≈2.43）'); fail++; }
if (!(fireLevel < .15)) { console.log('FAIL: 熄火未生效'); fail++; }
if (!(fireOn > .85)) { console.log('FAIL: 点火未生效'); fail++; }
if (errors.length) { console.log('PAGE ERRORS:', errors.slice(0, 5)); fail++; }
console.log(fail === 0 ? 'INTERACT PROBE: ALL PASS' : `INTERACT PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
