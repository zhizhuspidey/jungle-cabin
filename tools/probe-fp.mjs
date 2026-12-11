// FP 行走探针：验证碰撞/台阶/门交互（断言式，退出码 0=全过）
// 相机是肩后跟随（人物模板），玩家位置断言读 fp.pos，相机只做高度/跟随 sanity
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

const state = () => page.evaluate(() => {
  const p = window.__scene.fp.pos, c = window.__scene.camera.position, a = window.__scene.fp.avatar;
  return {
    p: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) },
    cam: { y: +c.y.toFixed(3), z: +c.z.toFixed(3) },
    camD: +window.__scene.fp.camD.toFixed(2),
    avatarVis: a ? a.group.visible : null,
  };
});

await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除，直接调用页面内函数
await new Promise(r => setTimeout(r, 1200));

// 1) 朝小屋直走 4s：应爬上台阶/门廊并被关着的墙挡住（玩家停在墙外表面 4.07）
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 4000));
await page.keyboard.up('KeyW');
const s1 = await state();
const onDeck = s1.p.z > 3.7 && s1.p.z < 6.5 && Math.abs(s1.p.x) < 1.2 &&
               s1.cam.y > 1.9 && s1.cam.y < 2.75;                      // 地台 .55 + 头锚 1.58 + 抬升
const outside = s1.p.z > 3.32;
console.log(`[1] walk-to-wall  ${JSON.stringify(s1)} onDeck=${onDeck} outside=${outside}`);

// 2) 后退 1.2s 露出门，把门中心 (0,1.7,3.6) 投影到屏幕后真实点击
await page.keyboard.down('KeyS');
await new Promise(r => setTimeout(r, 1200));
await page.keyboard.up('KeyS');
await new Promise(r => setTimeout(r, 400));
const sx = await page.evaluate(() => {
  const v = new window.__scene.THREE.Vector3(0, 1.7, 3.6).project(window.__scene.camera);
  return { x: Math.round((v.x * .5 + .5) * innerWidth), y: Math.round((-v.y * .5 + .5) * innerHeight) };
});
await page.mouse.click(sx.x, sx.y);
await new Promise(r => setTimeout(r, 900));
const doorOpen = await page.evaluate(() => window.__doorState.open);
console.log(`[2] click door    screen=${JSON.stringify(sx)} doorOpen=${doorOpen.toFixed(2)}`);

// 3) 继续直走 3.5s：应穿过门洞进屋（玩家 z < 3.2，屋内肩后相机仍在屋内且高度正确）
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 3500));
await page.keyboard.up('KeyW');
const s3 = await state();
const inside = Math.abs(s3.p.z) < 3.25 && Math.abs(s3.p.x) < 3.25;
const floorOk = s3.cam.y > 1.9 && s3.cam.y < 2.75;
console.log(`[3] walk-inside   ${JSON.stringify(s3)} inside=${inside} floorOk=${floorOk}`);

// 4) 关门：直接置 target=0，确认状态回 0
await page.evaluate(() => { window.__doorState.target = 0; });
await new Promise(r => setTimeout(r, 900));
const doorClosed = await page.evaluate(() => window.__doorState.open);
console.log(`[4] close door    doorOpen=${doorClosed.toFixed(2)}`);

await browser.close();
let fail = 0;
if (!onDeck) { console.log('FAIL: 没有走上台阶/门廊'); fail++; }
if (!outside) { console.log('FAIL: 关门时穿进了屋'); fail++; }
if (!(doorOpen > .5)) { console.log('FAIL: 点击门未打开'); fail++; }
if (!inside) { console.log('FAIL: 开门后没有进屋'); fail++; }
if (!floorOk) { console.log('FAIL: 屋内地板高度不对'); fail++; }
if (!(doorClosed < .1)) { console.log('FAIL: 关门失败'); fail++; }
if (errors.length) { console.log('PAGE ERRORS:', errors.slice(0, 5)); fail++; }
console.log(fail === 0 ? 'FP PROBE: ALL PASS' : `FP PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
