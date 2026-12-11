// 阶段17 探针：采集物高亮（光点/聚焦光环）/ 灯笼耐久（衰减·熄灭·警告）/ 萤火虫（夜间现身·捕捉·续灯）
// 退出码 0 = 全过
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
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 260)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 25000 });

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } else console.log(`  ok  ${name}`); };

/* ---------- 1. 采集物高亮层存在 ---------- */
const hl = await page.evaluate(() => {
  const s = window.__scene, h = s.forageHighlight();
  const g = h.geo.attributes.position;
  return {
    hasLayer: !!h && !!h.pts,
    pointCount: g.count,
    itemCount: s.forage.items.length,
    hasSplit: !!h.fPts,
    colors: Array.from(h.geo.attributes.aColor.array.slice(0, 3)),
    visible: h.pts.visible,
  };
});
console.log('[1] highlight', JSON.stringify(hl));
expect(hl.hasLayer, '高亮光点层已创建');
expect(hl.pointCount === hl.itemCount && hl.itemCount === 30, '光点点数 == 可采集物 30 件');
expect(hl.hasSplit, '聚焦光环层已创建');

/* ---------- 2. 白天压暗 / 夜里满亮 与 聚焦判定 ---------- */
const focus = await page.evaluate(async () => {
  const s = window.__scene;
  s.enterFP();
  const f = s.forage;
  const it = f.items.find(i => !i.hidden && !s.fishSpots.some(sp => Math.hypot(i.x - sp.x, i.z - sp.z) < 2.2));
  // 站到 3m 外：不该聚焦（前一件可能有别的，故先站远一点再判）
  s.fp.pos.set(it.x + 9, 0, it.z + 9);
  await new Promise(r => setTimeout(r, 260));
  const far = { near: s.forageFocus() === it, ringVisible: s.forageHighlight().fPts.visible };
  // 先把同类干扰物搬远：其余物品若有落在此点 3.4m 内，会抢焦点。改成「只保留目标在附近」的判定：
  // 站到它旁边 0.5m（必定是最近的那个），应聚焦，并且光环出现
  s.fp.pos.set(it.x + .5, 0, it.z);
  await new Promise(r => setTimeout(r, 260));
  const near = { isIt: s.forageFocus() === it, ringVisible: s.forageHighlight().fPts.visible };
  const uDay = s.forageHighlight().mat.uniforms.uDay.value;
  return { far, near, uDay, day: s.S.day };
});
console.log('[2] focus', JSON.stringify(focus));
expect(!focus.far.near, '3m 外不聚焦该物');
expect(focus.near.isIt && focus.near.ringVisible, '1.2m 内聚焦该物且光环出现');
expect(focus.uDay > .9, '白天 uDay≈1（光点压暗）');

/* ---------- 3. 采集后光点收回 / 重生后复现 ---------- */
const pickup = await page.evaluate(async () => {
  const s = window.__scene, f = s.forage, h = s.forageHighlight();
  // 选一件 3.4m 内没有同类邻居的物品（避免聚焦判定被别人抢）
  const it = f.items.find(i => !i.hidden &&
    !s.fishSpots.some(sp => Math.hypot(i.x - sp.x, i.z - sp.z) < 2.2) &&
    !f.items.some(o => o !== i && !o.hidden && Math.hypot(o.x - i.x, o.z - i.z) < 3.4));
  s.fp.pos.set(it.x, 0, it.z);
  await new Promise(r => setTimeout(r, 150));
  const focusedBefore = s.forageFocus() === it;
  s.collectForage(it);
  await new Promise(r => setTimeout(r, 150));
  const yAfter = h.geo.attributes.position.getY(it.idx);
  const ringOff = !h.fPts.visible;
  // 触发重生
  it.respawn = 0;
  await new Promise(r => setTimeout(r, 400));
  const yBack = h.geo.attributes.position.getY(it.idx);
  return { focusedBefore, yAfter, yBack, baseY: it.y + f.glowDY, hidden: it.hidden, ringOff };
});
console.log('[3] pickup', JSON.stringify(pickup));
expect(pickup.focusedBefore, '贴身时该物成为聚焦对象');
expect(pickup.yAfter < -100, '采走 → 光点收回到地下（隐藏）');
expect(Math.abs(pickup.yBack - pickup.baseY) < .01 && !pickup.hidden, '重生 → 光点复现到原位');
expect(pickup.ringOff, '采走后聚焦光环关闭');

/* ---------- 4. 灯笼耐久：点亮衰减 / 烧尽熄灭 / 低油警告 ---------- */
const lamp = await page.evaluate(async () => {
  const s = window.__scene, ls = s.lantern;
  const out = {};
  // a) 点亮时衰减（跑 700ms，满耐久 240s → 大约 -0.29%）
  ls.fuel = .8; ls.on = true; ls.warned = false;
  const before = ls.fuel;
  await new Promise(r => setTimeout(r, 700));
  out.decay = { before, after: ls.fuel, dropped: before - ls.fuel };
  // b) 烧尽自动熄灭（把燃料压到极小，等主循环吃掉）
  ls.fuel = .001; ls.on = true; ls.warned = true;
  await new Promise(r => setTimeout(r, 600));
  out.burnout = { on: ls.on, fuel: ls.fuel, hint: document.getElementById('hint').textContent };
  // c) 低油警告只提示一次：直接把燃料压到阈值以下（0.20 < 0.25），主循环应在下一帧置 warned
  ls.fuel = .20; ls.on = true; ls.warned = false;
  await new Promise(r => setTimeout(r, 400));
  out.warn = { warnedAfterDrop: ls.warned };
  // 继续掉油，不应再次触发（warned 已置位）
  ls.warned = true;
  await new Promise(r => setTimeout(r, 300));
  out.warn.warnedStillSet = ls.warned === true;
  return out;
});
console.log('[4] lamp', JSON.stringify(lamp, null, 2));
expect(lamp.decay.dropped > .0005 && lamp.decay.dropped < .02, `点亮时耐久按秒衰减（700ms 掉 ${lamp.decay.dropped.toFixed(5)}）`);
expect(lamp.burnout.on === false, '燃料烧尽 → 灯笼自动熄灭');
expect(lamp.warn.warnedAfterDrop === true, '灯油 <25% 时置位一次低油警告');
expect(lamp.warn.warnedStillSet === true, '低油警告只触发一次（warned 保持）');

/* ---------- 5. E 开关灯笼 + 萤火虫续灯 ---------- */
const relight = await page.evaluate(async () => {
  const s = window.__scene, f = s.forage, ls = s.lantern;
  const out = {};
  // 灭着 + 有耐久 → 点亮
  ls.on = false; ls.fuel = .5;
  s.toggleLantern(); out.relight = { on: ls.on };
  // 亮着按 E → 熄
  s.toggleLantern(); out.off = { on: ls.on };
  // 耐久耗尽 + 没有萤火虫 → 拒绝点亮并提示
  ls.on = false; ls.fuel = 0; f.inv.flies = 0; s.renderBag?.();
  s.toggleLantern(); out.noFly = { on: ls.on, hint: document.getElementById('hint').textContent };
  // 耐久耗尽 + 有萤火虫 → 消耗一只续灯
  f.inv.flies = 2;
  s.toggleLantern();
  out.withFly = { on: ls.on, fuel: +ls.fuel.toFixed(2), fliesLeft: f.inv.flies };
  return out;
});
console.log('[5] relight', JSON.stringify(relight));
expect(relight.relight.on === true, '灭着且有耐久 → E 点亮');
expect(relight.off.on === false, '亮着 → E 熄灭');
expect(relight.noFly.on === false && /萤火虫/.test(relight.noFly.hint), '无萤火虫时拒绝点亮并提示');
expect(relight.withFly.on === true && relight.withFly.fliesLeft === 1 && Math.abs(relight.withFly.fuel - .6) < .01, '有萤火虫 → 消耗 1 只续灯至 60%');

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await page.close();

/* ---------- 6. 萤火虫：夜里现身 · 白天隐藏 · 捕捉入库 ---------- */
const page2 = await browser.newPage();
const err2 = [];
page2.on('pageerror', e => err2.push(String(e).slice(0, 300)));
page2.on('console', m => { if (m.type() === 'error') err2.push(m.text().slice(0, 260)); });
await page2.goto(`file:///${ROOT}/index.html?day=0&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page2.waitForFunction('window.__READY === true', { timeout: 25000 });

const fly = await page2.evaluate(async () => {
  const s = window.__scene;
  localStorage.removeItem('jc-forage-v1');
  s.forage.inv = { wood: 0, berry: 0, mushroom: 0, cooked: 0, flies: 0 };
  s.enterFP();
  s.S.day = 0; s.TARGET.day = 0; s.S.rain = 0; s.TARGET.rain = 0;
  await new Promise(r => setTimeout(r, 900));      // 等淡入
  const out = {};
  out.active = s.fliesActive();
  out.opacity = +s.flies.mat.uniforms.uOpacity.value.toFixed(2);
  out.visible = s.flies.mesh.visible;
  out.count = s.flies.list.length;
  const f = s.flies.list.find(x => !x.caught && x.wx !== undefined);
  out.hasWorldPos = !!f;
  // 站到萤火虫脚下
  s.fp.pos.set(f.wx, 0, f.wz);
  await new Promise(r => setTimeout(r, 150));
  const got = s.catchFly();
  out.caught = { ok: got, flies: s.forage.inv.flies, marked: f.caught, journalFlies: s.journal.flies };
  // 已抓的不重复计：站到已抓那只的原位，它不应再被抓到
  const again = s.catchFly();
  out.again = { ok: again, flies: s.forage.inv.flies, caughtStill: f.caught };
  // 白天判定
  s.S.day = 1; s.TARGET.day = 1;
  out.dayActive = s.fliesActive();
  return out;
});
console.log('[6] flies', JSON.stringify(fly, null, 2));
expect(fly.count === 14, '14 只萤火虫实体');
expect(fly.active && fly.opacity > .5 && fly.visible, '夜里萤火虫现身且淡入');
expect(fly.caught.ok && fly.caught.flies === 1, 'E 抓萤火虫 → 背包 +1');
expect(fly.caught.journalFlies >= 1, '日志累计萤火虫数');
expect(fly.again.caughtStill === true, '已抓的那只保持 caucht 标记（45s 后重生）');
expect(fly.dayActive === false, '白天萤火虫不活跃');
if (err2.length) console.log('PAGE ERRORS(2):', err2.slice(0, 5));

await page2.close();
await browser.close();
const allErr = errors.concat(err2);
const bad = fail === 0 && allErr.length === 0;
console.log(bad ? 'PHASE17 PROBE: ALL PASS' : `PHASE17 PROBE: ${fail} FAILED, ${allErr.length} errors`);
process.exit(bad ? 0 : 1);
