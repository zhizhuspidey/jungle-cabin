// 钓鱼玩法探针：抛竿→浮漂→咬钩→张力对抗→钓获入库→图鉴（断言式，退出码 0=全过）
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
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => localStorage.removeItem('jc-fishing-v1'));
await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除
await new Promise(r => setTimeout(r, 900));

const st = () => page.evaluate(() => {
  const F = window.__fishingState;
  return { s: F.state, t: +F.t.toFixed(2), reel: +F.reel.toFixed(2), ten: +F.tension.toFixed(2),
    bob: window.__scene.scene.children.some(o => o === undefined) ? null : undefined,
    lineVisible: !!document.querySelector('#fishui') && F.state, };
});

// 1) 站到 0 号钓位（旗杆），面向河心，按 E 抛竿
await page.evaluate(() => {
  const s = window.__fishSpots[0];
  window.__scene.fp.pos.set(s.x, 0, s.z);
  window.__scene.fp.yaw = s.yaw;
  window.__scene.fp.pitch = -.10;
});
await new Promise(r => setTimeout(r, 500));
await page.keyboard.press('KeyE');
await new Promise(r => setTimeout(r, 300));
let f = await st();
console.log(`[1] cast        state=${f.s}`);
await new Promise(r => setTimeout(r, 900));
f = await st();
console.log(`[2] float       state=${f.s}`);
const bobberOk = await page.evaluate(() => {
  // 浮漂在湖面上方（世界坐标经 __fishingState.bobberTo 校验）
  const F = window.__fishingState;
  const s = window.__scene;
  return { inLake: s.pondDist(F.bobberTo.x, F.bobberTo.z) < s.lakeEdge(F.bobberTo.x, F.bobberTo.z) - .1,
           y: +F.bobberTo.y.toFixed(2), waterY: s.WATER_Y };
});
console.log(`   bobberTo inLake=${bobberOk.inLake} y=${bobberOk.y} (WATER_Y ${bobberOk.waterY})`);

// 2) 强制快咬钩：缩短 biteAt → 应进入 bite；不操作 1.6s 后应回到 float（鱼跑了）
const waitState = (t, timeout = 4000) => page.waitForFunction(
  (x) => window.__fishingState.state === x, { timeout }, t);
await page.evaluate(() => { const F = window.__fishingState; F.t = 0; F.biteAt = .2; });
await waitState('bite');
f = await st();
console.log(`[3] bite        state=${f.s}`);
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 120));
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 200));
f = await st();
console.log(`[4] move-cancel state=${f.s} (期望 idle)`);

// 3) 重新抛竿 → 快咬钩 → 按住空格 → 应进入 fight
await page.keyboard.press('KeyE');
await waitState('float', 5000);
await page.evaluate(() => { const F = window.__fishingState; F.t = 0; F.biteAt = .2; });
await waitState('bite');
await page.keyboard.down('Space');
await waitState('fight', 2000);
f = await st();
const holdNow = await page.evaluate(() => window.__fishingState.hold);
console.log(`[5] fight       state=${f.s} tension=${f.ten} hold=${holdNow}`);
const uiOn = await page.evaluate(() => document.getElementById('fishui').classList.contains('on'));
console.log(`   tension UI on=${uiOn}`);

// 4) 钓获：调弱拉力 + 收线到 0.86 → 按住空格直到 caught；断言 localStorage 入库
await page.evaluate(() => {
  const F = window.__fishingState;
  F.fish.pull = .04;         // 试玩探针：把拉力调到几乎不涨张力
  F.reel = .86;
});
await waitState('caught', 6000);
f = await st();
console.log(`[6] caught      state=${f.s}`);
const dex = await page.evaluate(() => JSON.parse(localStorage.getItem('jc-fishing-v1') || '{}'));
const dexKeys = Object.keys(dex);
console.log(`   dex after catch: ${JSON.stringify(dex)}`);

// 5) 图鉴面板：G 开关
await page.keyboard.press('KeyG');
await page.waitForFunction(() => document.getElementById('fishdex').classList.contains('on'), { timeout: 2000 });
const dexOn = true;
await page.keyboard.press('KeyG');
console.log(`[7] dex toggle  on=${dexOn}`);

// 6) 收竿与清理
await page.keyboard.up('Space');
await page.evaluate(() => localStorage.removeItem('jc-fishing-v1'));
await browser.close();

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };
expect(f.s === 'caught' || f.s === 'float', '状态机走到了 caught/重新浮漂');
expect(bobberOk.inLake, '浮漂落点在湖面上');
expect(uiOn, '张力条 UI 在对抗中显示');
expect(dexKeys.length >= 1, '钓获写入 localStorage 图鉴');
expect(dexOn, '图鉴面板可开关');
expect(errors.length === 0, '零页面报错');
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
console.log(fail === 0 ? 'FISHING PROBE: ALL PASS' : `FISHING PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
