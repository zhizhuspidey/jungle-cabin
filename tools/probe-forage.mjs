// 阶段15 采集与柴火探针：可采集物布置 / E 采集入库 / 重生 / 壁炉燃料-柴火循环 /
// F 烤食 / 背包持久化。退出码 0 = 全过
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

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };

/* --- 布置与清档 --- */
const items = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  localStorage.removeItem('jc-forage-v1');
  f.inv = { wood: 0, berry: 0, mushroom: 0, cooked: 0 };
  f.items.forEach(it => { it.hidden = false; it.respawn = 0; });
  for (const im of f.im) im.instanceMatrix.needsUpdate = true;
  return {
    total: f.items.length,
    byType: f.items.reduce((a, it) => (a[it.type] = (a[it.type] || 0) + 1, a), {}),
  };
});
console.log(`[1] items total=${items.total} byType=${JSON.stringify(items.byType)}`);
expect(items.total === 30, '30 件可采集物（柴火 8 / 浆果 10 / 蘑菇 12）');
expect(items.byType.wood === 8 && items.byType.berry === 10 && items.byType.mushroom === 12, '三类数量正确');

/* --- E 采集（站到某件物旁；避开钓位 1.7m 优先区，确保 E 走采集分支） --- */
const pick = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  s.enterFP();
  const nearSpot = (x, z) => s.fishSpots.some(sp => Math.hypot(x - sp.x, z - sp.z) < 2.2);
  const it = f.items.find(i => !i.hidden && !nearSpot(i.x, i.z));
  s.fp.pos.set(it.x, 0, it.z);
  return { type: it.type, idx: f.items.indexOf(it), x: +it.x.toFixed(2), z: +it.z.toFixed(2) };
});
await new Promise(r => setTimeout(r, 500));
await page.keyboard.press('KeyE');
await new Promise(r => setTimeout(r, 200));
const afterPick = await page.evaluate((p) => {
  const s = window.__scene, f = s.forage;
  return { inv: { ...f.inv }, hidden: f.items[p.idx].hidden,
           bagOn: document.getElementById('bagui').classList.contains('on'),
           saved: JSON.parse(localStorage.getItem('jc-forage-v1') || '{}') };
}, pick);
console.log(`[2] pick ${pick.type}  inv=${JSON.stringify(afterPick.inv)} hidden=${afterPick.hidden} bagOn=${afterPick.bagOn}`);
expect(afterPick.inv[pick.type] === 1, 'E 采集入背包 +1');
expect(afterPick.hidden, '采走即隐没');
expect(afterPick.bagOn, '背包 UI 显示');
expect(afterPick.saved[pick.type] === 1, '背包持久化 localStorage');

/* --- 采集动作层：残留副本 + 相机轻沉 + 飞向背包的小点 --- */
const anim = await page.evaluate((p) => {
  const s = window.__scene, f = s.forage;
  const it = f.items[p.idx];
  it.hidden = false; it.respawn = 0;
  f.inv[p.type] = 0;
  s.fp.pos.set(it.x, 0, it.z);
  s.collectForage(it);
  const on = { ghosts: s.pick.list.length, kick: +s.pick.kick.toFixed(2),
               fliers: document.querySelectorAll('.flydot').length };
  return new Promise(r => setTimeout(() => r({
    on,
    off: { ghosts: s.pick.list.length, kick: +s.pick.kick.toFixed(2) },
  }), 700));
}, pick);
console.log(`[2b] pick anim  ghost=${anim.on.ghosts} kick=${anim.on.kick} fly=${anim.on.fliers} → 700ms 后 ghost=${anim.off.ghosts} kick=${anim.off.kick}`);
expect(anim.on.ghosts >= 1 && anim.on.kick > .5, '采集生成残留副本 + 相机轻沉');
expect(anim.off.ghosts === 0 && anim.off.kick === 0, '0.42s 后副本销毁、相机回位');
expect(anim.on.fliers >= 1, '采集时有一颗小点飞向背包 chip');

/* --- 重生：把 respawn 调到当前时刻 --- */
const resp = await page.evaluate((p) => {
  const s = window.__scene, f = s.forage;
  f.items[p.idx].respawn = 0;                    // U.time.value > 0 立刻满足
  f.items[p.idx].hidden = true;
  return new Promise(res => setTimeout(res, 300)).then(() => !f.items[p.idx].hidden);
}, pick);
console.log(`[3] respawn     back=${resp}`);
expect(resp, '120s 重生机制（respawn 到期自动复现）');

/* --- 壁炉燃料-柴火循环 --- */
const fire = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  const fs = window.__fireState;
  s.fp.pos.set(1.2, 0, -0.5);                    // 屋内壁炉旁（距 (2.0,-0.78) < 1.9m）
  const out = {};
  // a) 无燃料无柴火：E 不点火
  fs.on = false; fs.fuel = 0; f.inv.wood = 0;
  s.toggleFire();
  out.a = { on: fs.on, hint: document.getElementById('hint').textContent };
  // b) 无燃料有柴火：E 添柴点火
  f.inv.wood = 1;
  s.toggleFire();
  out.b = { on: fs.on, fuel: +fs.fuel.toFixed(2), wood: f.inv.wood };
  // c) 燃着有柴火：E 添柴（燃料 +0.5 封顶 1）
  f.inv.wood = 1; fs.fuel = .5;
  s.toggleFire();
  out.c = { on: fs.on, fuel: +fs.fuel.toFixed(2), wood: f.inv.wood };
  // d) 燃着无柴火：E 熄火
  f.inv.wood = 0;
  s.toggleFire();
  out.d = { on: fs.on };
  return out;
});
console.log('[4] fire loop   ', JSON.stringify(fire, null, 2));
expect(fire.a.on === false && /柴火/.test(fire.a.hint), 'a) 无燃料无柴火 → 拒绝点火并提示');
expect(fire.b.on === true && fire.b.fuel > .4 && fire.b.wood === 0, 'b) 柴火点火（燃料 +50%）');
expect(fire.c.on === true && fire.c.fuel <= 1.01 && fire.c.wood === 0, 'c) 添柴（燃料 +50% 封顶 1）');
expect(fire.d.on === false, 'd) 无柴火时 E 熄火');

/* --- 燃料燃尽自动熄火（主循环断言） --- */
const burnout = await page.evaluate(() => {
  const fs = window.__fireState;
  fs.on = true; fs.fuel = .001; fs.level = 1;
  return new Promise(res => setTimeout(res, 2000)).then(() => !fs.on);
}, 0);
console.log(`[5] burnout     auto-off=${burnout}`);
expect(burnout, '燃料烧尽 → 自动熄火');

/* --- F 烤食 / 吃烤食（同键：有生货先烤，没有就吃） --- */
const cook = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  const fs = window.__fireState;
  fs.on = true; fs.fuel = .8;
  f.inv.berry = 1; f.inv.mushroom = 1; f.inv.cooked = 0; s.eat.t = 0;
  s.cookAtFire();
  const one = { berry: f.inv.berry, cooked: f.inv.cooked };
  s.cookAtFire();
  const two = { mushroom: f.inv.mushroom, cooked: f.inv.cooked };
  s.cookAtFire();                                    // 生货清零 → 这一下是「吃」
  const three = { cooked: f.inv.cooked, eatT: +s.eat.t.toFixed(1),
                  hint: document.getElementById('hint').textContent };
  f.inv.cooked = 0; s.eat.t = 0;
  s.cookAtFire();
  const noMore = { hint: document.getElementById('hint').textContent };
  return { one, two, three, noMore };
});
console.log(`[6] cook/eat    berry→${cook.one.berry} cooked=${cook.one.cooked} | mushroom→${cook.two.mushroom} cooked=${cook.two.cooked}`
  + ` | 再按F吃: cooked=${cook.three.cooked} warm=${cook.three.eatT}s | hint="${cook.noMore.hint.slice(0, 24)}"`);
expect(cook.one.berry === 0 && cook.one.cooked === 1, 'F 烤浆果（浆果 -1，烤食 +1）');
expect(cook.two.mushroom === 0 && cook.two.cooked === 2, 'F 烤蘑菇（依次消耗）');
expect(cook.three.cooked === 1 && cook.three.eatT > 100, '同键再按 → 吃掉一份烤食（cooked -1，暖身计时启动）');
expect(/没有可烤|去采/.test(cook.noMore.hint), '无可烤物时提示去采集');

/* --- 烤食的出口：吃后灯油 ×0.55，120s 到期恢复 --- */
const warm = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  f.inv.cooked = 2; s.eat.t = 0;
  const base = s.lanternBurnK();
  const ok = s.eatCooked();
  const during = s.lanternBurnK();
  const st = { cooked: f.inv.cooked, t: +s.eat.t.toFixed(1) };
  s.eat.t = .04;                                    // 快进到到期
  return new Promise(r => setTimeout(() => r({
    ok, st, base, during, after: s.lanternBurnK(), tAfter: +s.eat.t.toFixed(2),
  }), 700));
});
console.log(`[7] warm       burnK ${warm.base.toFixed(3)} → ${warm.during.toFixed(3)} → (到期) ${warm.after.toFixed(3)}`);
expect(warm.ok && warm.st.cooked === 1, '吃掉烤食（cooked -1）');
expect(warm.during < warm.base * .7, '吃后灯油消耗降到 ~55%');
expect(warm.tAfter === 0 && Math.abs(warm.after - warm.base) < 1e-6, '到期后恢复常规耗油');

/* --- 采集判定：浆果判定放宽到 1.7m / 天气隐没的物件不可采 --- */
const reach = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  const it = f.items.find(i => i.type === 'berry');
  s.enterFP();
  s.fp.pos.set(it.x + 1.55, 0, it.z);
  const at155 = !!s.forageNearest(s.fp.pos);
  s.fp.pos.set(it.x + 2.0, 0, it.z);
  const at200 = !!s.forageNearest(s.fp.pos);
  s.fp.pos.set(it.x + 1.2, 0, it.z);
  it.wHidden = true;                       // 连晴减产把它藏起来
  const wHiddenNo = !!s.forageNearest(s.fp.pos);
  it.wHidden = false;
  return { at155, at200, wHiddenNo };
});
console.log(`[8] reach      1.55m=${reach.at155} 2.0m=${reach.at200} wHidden=${reach.wHiddenNo}`);
expect(reach.at155, '浆果判定半径放宽到 1.7m');
expect(!reach.at200, '2.0m 外不触发采集');
expect(!reach.wHiddenNo, '天气隐没的物件不可采（不留「空按 E」）');

/* --- 日志面板天气行（把「连晴减产」从一次性提示变成随时可查） --- */
const wxRow = await page.evaluate(() => {
  const s = window.__scene;
  s.journalToggle();
  const rows = [...document.querySelectorAll('#jlist .row')].map(r => r.textContent);
  s.journalToggle();
  return rows.find(t => /浆果 \d+%/.test(t)) || '';
});
console.log(`[9] journal    "${wxRow.slice(0, 64)}"`);
expect(/浆果 \d+%/.test(wxRow) && /蘑菇/.test(wxRow), '日志面板显示天气 / 浆果结实率 / 蘑菇时令');

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await page.close();
await browser.close();
console.log(fail === 0 ? 'FORAGE PROBE: ALL PASS' : `FORAGE PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
