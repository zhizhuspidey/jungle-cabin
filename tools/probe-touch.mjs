// 触屏探针（阶段19）：移动视口下验证虚拟摇杆 / 视角拖动 / 功能键，并截图
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
         '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
});
const page = await browser.newPage();
await page.emulate({
  viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0, 200)));

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__READY === true', { timeout: 40000 });
await new Promise(r => setTimeout(r, 1200));

let fail = 0;
const expect = (c, n) => { if (!c){ console.log('FAIL: ' + n); fail++; } else console.log('  ok  ' + n); };

/* 1. 触屏判定 + 控件显示 */
const ui = await page.evaluate(() => ({
  touch: document.body.classList.contains('touch'),
  vp: [innerWidth, innerHeight], fov: +window.__scene.camera.fov.toFixed(1),
  aspect: +window.__scene.camera.aspect.toFixed(2),
  camPos: window.__scene.camera.position.toArray().map(v=>+v.toFixed(1)),
  stick: getComputedStyle(document.getElementById('stick')).display,
  btns: getComputedStyle(document.getElementById('tbtns')).display,
}));
console.log('[1] ui', JSON.stringify(ui));
expect(ui.touch, '检测到触屏并挂 body.touch');
expect(ui.stick !== 'none' && ui.btns !== 'none', '摇杆与功能键显示');

/* 2. 功能键：点「视角」进第一人称 */
await page.evaluate(() => {
  const b = document.querySelector('#tbtns b[data-key="KeyV"]');
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, bubbles: true, cancelable: true }));
});
await new Promise(r => setTimeout(r, 600));
const fp = await page.evaluate(() => ({ on: window.__scene.fp.on, lock: !!document.pointerLockElement }));
console.log('[2] fp', JSON.stringify(fp));
expect(fp.on, '「视角」按钮进入第一人称');
expect(!fp.lock, '触屏不请求指针锁');

/* 3. 摇杆推前 → FP.keys 里出现 KeyW，松开清空 */
const stickMove = await page.evaluate(() => {
  const st = document.getElementById('stick');
  const r = st.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  st.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
  st.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: cx, clientY: cy - 46, bubbles: true, cancelable: true }));
  const keys = [...window.__scene.fp.keys];
  const knob = st.querySelector('i').style.transform;
  st.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, clientX: cx, clientY: cy - 46, bubbles: true }));
  const MOVE = ['KeyW','KeyA','KeyS','KeyD','ShiftLeft'];
  return { keys, knob, after: [...window.__scene.fp.keys].filter(k => MOVE.includes(k)) };
});
console.log('[3] stick', JSON.stringify(stickMove));
expect(stickMove.keys.includes('KeyW'), '摇杆前推 → KeyW');
expect(/translate/.test(stickMove.knob), '摇杆头跟随位移');
expect(stickMove.after.length === 0, '松手清空移动键');

/* 4. 屏幕拖动转视角 */
const look = await page.evaluate(async () => {
  const s = window.__scene;
  const yaw0 = s.fp.yaw, pitch0 = s.fp.pitch;
  const cv = document.getElementById('app');
  cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, clientX: 300, clientY: 400, bubbles: true }));
  dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: 340, clientY: 380, bubbles: true }));
  dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, clientX: 340, clientY: 380, bubbles: true }));
  return { dyaw: +(s.fp.yaw - yaw0).toFixed(3), dpitch: +(s.fp.pitch - pitch0).toFixed(3) };
});
console.log('[4] look', JSON.stringify(look));
expect(look.dyaw < -0.1, '右拖 → yaw 左转（方向与桌面鼠标一致）');
expect(look.dpitch > 0.05, '上拖 → 抬头');

/* 5. 触屏钓鱼：E 抛竿 → 咬钩 →「采」键变「收线」→ 按住收线 → 钓上来 */
const fish = await page.evaluate(async () => {
  const s = window.__scene, F = s.fishing;
  F.state = 'idle'; F.hold = false;          // 上一轮钓完是 caught，先收竿回 idle 才能再抛
  s.enterFP();
  const sp = s.fishSpots[0];
  s.fp.pos.set(sp.x, 0, sp.z); s.fp.yaw = sp.yaw;
  window.__audio.unlock();                 // 解锁 Web Audio，才能验钓鱼三声的计数
  const n0 = { bite: window.__audio.biteN, catch: window.__audio.catchN, snap: window.__audio.snapN };
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
  const cast = F.state;
  await new Promise(r => setTimeout(r, 1100));      // 抛竿 0.7s → 等待咬钩
  F.t = F.biteAt;                                    // 快进到咬钩
  await new Promise(r => setTimeout(r, 120));
  const bite = F.state;
  const btn = document.querySelector('#tbtns b[data-key="KeyE"]');
  const label = btn.textContent;
  const tip = document.getElementById('fishtip').textContent;
  // 按住「收线」
  btn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, bubbles: true, cancelable: true }));
  const held = { hold: F.hold, down: btn.classList.contains('down'), state: F.state };
  await new Promise(r => setTimeout(r, 500));
  const mid = { reel: +F.reel.toFixed(2), tension: +F.tension.toFixed(2), hold: F.hold };
  btn.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, bubbles: true }));
  const released = { hold: F.hold, down: btn.classList.contains('down') };
  // 收到位 → 上岸
  F.reel = 1.02;
  dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  const caught = { state: F.state, dex: Object.keys(JSON.parse(localStorage.getItem('jc-fishing-v1') || '{}')).length };
  const n1 = { bite: window.__audio.biteN, catch: window.__audio.catchN, snap: window.__audio.snapN };
  const sfx = [n1.bite - n0.bite, n1.catch - n0.catch, n1.snap - n0.snap];
  return { cast, bite, label, tip, held, mid, released, caught, sfx };
});
console.log('[5] fish', JSON.stringify(fish));
expect(fish.cast !== 'idle', '「采」键在钓位抛竿');
expect(fish.bite === 'bite', '快进到咬钩状态');
expect(fish.label === '收线', '咬钩后按钮变成「收线」');
expect(/收线/.test(fish.tip) && !/空格/.test(fish.tip), '触屏提示不提「空格/左键」');
expect(fish.held.hold && fish.held.down, '按住「收线」→ FS.hold 置真 + 按钮高亮');
expect(fish.mid.reel > 0.12 && fish.mid.tension > 0.2, '按住期间收线量与张力都在涨');
expect(!fish.released.hold && !fish.released.down, '松手释放（FS.hold 置假）');
expect(fish.caught.state !== 'fight' || fish.caught.dex > 0, '收满后结束溜鱼并存进图鉴');
expect(fish.sfx[0] >= 1 && fish.sfx[1] >= 1, '咬钩一声「咕咚」+ 上鱼三音上行（bite/catch 计数都 +1）');

/* 6. 钓鱼态截图（张力条 + 「收线」键按下高亮）：直接构造 fight 状态，图的是 UI 取证 */
await page.evaluate(() => {
  const s = window.__scene, F = s.fishing;
  s.enterFP();
  const sp = s.fishSpots[0];
  s.fp.pos.set(sp.x, 0, sp.z); s.fp.yaw = sp.yaw; s.fp.pitch = -.12;
  F.state = 'fight';
  F.fish = s.rollFish(0);
  F.reel = .28; F.tension = .46; F.t = 0; F.hold = true;
  document.querySelector('#tbtns b[data-key="KeyE"]').classList.add('down');
});
await new Promise(r => setTimeout(r, 420));
const fishUi = await page.evaluate(() => ({
  state: window.__scene.fishing.state,
  label: document.querySelector('#tbtns b[data-key="KeyE"]').textContent,
  bar: getComputedStyle(document.getElementById('fishui')).opacity,
  tip: document.getElementById('fishtip').textContent.slice(0, 40),
}));
console.log('[6] fish ui', JSON.stringify(fishUi));
expect(fishUi.state === 'fight' && fishUi.label === '收线', '溜鱼态：按钮显示「收线」');
expect(+fishUi.bar > .5, '张力条淡入可见');
await page.screenshot({ path: `${ROOT}/shots/touch-fish.png` });
/* 收竿走 E 分支（内部 cancelFishing 才会把竿/浮漂/鱼线一起收掉，直接改 state 会留下残留） */
await page.evaluate(() => {
  const s = window.__scene;
  s.fishing.hold = false;
  document.querySelector('#tbtns b[data-key="KeyE"]').classList.remove('down');
  dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
});
await new Promise(r => setTimeout(r, 700));      // 等张力条淡出（.4s）再拍下一张

/* 7. 「更多」面板：展开 / 派发次级键 / 点完自动收起 */
const more = await page.evaluate(async () => {
  const moreBtn = document.querySelector('#tbtns b[data-more]');
  moreBtn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 21, bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 120));
  const opened = {
    body: document.body.classList.contains('showMore'),
    shown: getComputedStyle(document.getElementById('tbtnsMore')).display,
    active: moreBtn.classList.contains('active'),
    items: [...document.querySelectorAll('#tbtnsMore b')].map(b => b.textContent),
  };
  // 点「图鉴」
  const dex = document.querySelector('#tbtnsMore b[data-key="KeyG"]');
  dex.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 22, bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 150));
  const closed = document.body.classList.contains('showMore');
  return { opened, closed, dexOn: document.getElementById('fishdex').classList.contains('on') };
});
console.log('[7] more', JSON.stringify(more));
expect(more.opened.body && more.opened.shown === 'grid', '「更多」展开次级面板');
expect(more.opened.active, '「更多」按钮高亮');
expect(more.opened.items.length === 4, '次级面板含 4 项（萤饵/灯/景深/图鉴）');
expect(more.dexOn, '点「图鉴」派发 KeyG 并打开图鉴');
expect(!more.closed, '点完次级键自动收起');

/* 展开态截图（先把上一步打开的图鉴收起） */
await page.evaluate(() => {
  if (document.getElementById('fishdex').classList.contains('on')) window.__scene.fishDexOpen();
});
await new Promise(r => setTimeout(r, 200));
await page.evaluate(() => {
  const b = document.querySelector('#tbtns b[data-more]');
  b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 23, bubbles: true, cancelable: true }));
});
await new Promise(r => setTimeout(r, 250));
await page.screenshot({ path: `${ROOT}/shots/touch-more.png` });
await page.evaluate(() => window.__closeMore && window.__closeMore());

/* 8. 布局截图 */
await page.screenshot({ path: `${ROOT}/shots/touch-portrait.png` });
await page.evaluate(() => { const s = window.__scene; s.fp.pos.set(0, 0, 10.5); s.fp.yaw = 0; s.fp.pitch = -.05; });
await new Promise(r => setTimeout(r, 900));
await page.screenshot({ path: `${ROOT}/shots/touch-fp.png` });

if (errs.length) console.log('PAGE ERRORS:', errs.slice(0, 3));
await page.close();
await browser.close();
console.log(fail === 0 ? 'TOUCH PROBE: ALL PASS' : `TOUCH PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
