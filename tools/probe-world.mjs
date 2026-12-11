// 阶段21 世界存档探针：jc-world-v1 的往返一致 / 旧档兼容 / 三次重载不漂移 /
// ?fresh=1 强制新档 / 重开入口（只清世界档）/ 读档不刷屏 / 天气调度不覆盖 / 首日引导状态机。
// 退出码 0 = 全过。
//
// 关键手法：不比对「重载前 vs 重载后」的活值（活值本来就会随时间/燃烧前进），而是
//   固定顺序 seed → saveWorld() → 取 localStorage 里的 JSON 当 expected → reload →
//   READY 后立刻读活值，逐字段比对；连续 3 轮，任何一次性偏移或每轮累积误差都会在
//   第 2、3 轮放大并失败。燃烧中的灯/炉允许 ≤0.01/0.02 的衰减（时间真的在走），
//   漂移轮里灯炉都关掉，要求逐位相等。
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const KEY = 'jc-world-v1';
const AUX = ['jc-forage-v1', 'jc-fishing-v1', 'jc-journal-v1'];
/* 不带 day/fog/rain/envoff：这四项任意一个出现，应用就会判定「环境被钉死」而不读档。
   dlen 拉长只影响昼夜轮转，避免探针跑到一半天亮/天黑。 */
const Q = 'nolock=1&pr=1&dlen=100000';
const URL = (q) => `file:///${ROOT}/index.html?${q}`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
    '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const fmt = (o) => JSON.stringify(o);

async function open(q){
  await page.goto(URL(q), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 30000 });
}
async function reload(){
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 30000 });
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 读活值：全部按存档精度取整，便于逐字段比对 */
const readLive = () => page.evaluate(() => {
  const s = window.__scene, ls = window.__lanternState, fs = window.__fireState;
  return {
    restored: s.world.restored, ready: s.world.ready, persist: s.world.persist,
    pos: [+s.fp.pos.x.toFixed(3), +s.fp.pos.z.toFixed(3)],
    yaw: +s.fp.yaw.toFixed(4), pitch: +s.fp.pitch.toFixed(4), on: s.fp.on,
    view: s.fp.on ? 'fp' : 'tp',
    time: +s.U.time.value.toFixed(2),
    day: +s.TARGET.day.toFixed(3), fog: +s.TARGET.fog.toFixed(3), rain: +s.TARGET.rain.toFixed(3),
    sDay: +s.S.day.toFixed(3), sFog: +s.S.fog.toFixed(3), sRain: +s.S.rain.toFixed(3),
    dry: s.weatherMem.dryDays | 0, lastRain: +s.weatherMem.lastRainEnd.toFixed(2),
    lamp: { fuel: +ls.fuel.toFixed(4), tier: ls.tier, on: !!ls.on, level: +ls.level.toFixed(3) },
    fire: { fuel: +fs.fuel.toFixed(4), on: !!fs.on, level: +fs.level.toFixed(3) },
    lanternI: +s.lanternLight.intensity.toFixed(2),
    fireI: +s.cabin.userData.fireLight.intensity.toFixed(2),
    guide: { step: s.guide.step | 0, done: !!s.guide.done, on: s.guide.on },
    hints: window.__hintFlash | 0,
    journal: (document.getElementById('jlist') || {}).textContent || '',
  };
});
const readSaved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
/* 直接改 localStorage 前先静音当前页：否则导航触发的 pagehide 会把当前世界写回去，
   把刚塞进去的「坏档/旧档」覆盖成合法档，兼容性测试就白做了。 */
const putRaw = (raw) => page.evaluate(([k, raw]) => {
  window.__scene.world.muted = true;
  if (raw === null) localStorage.removeItem(k);
  else localStorage.setItem(k, raw);
}, [KEY, raw]);

/* 把状态写进运行时 → 立即落盘，返回落盘后的 JSON（expected） */
const seed = (o) => page.evaluate((o) => {
  const s = window.__scene, ls = window.__lanternState, fs = window.__fireState;
  s.fp.pos.set(o.pos[0], 0, o.pos[1]);
  s.fp.yaw = o.yaw; s.fp.pitch = o.pitch;
  s.U.time.value = o.time;
  s.TARGET.day = o.day; s.TARGET.fog = o.fog; s.TARGET.rain = o.rain;
  s.weatherMem.dryDays = o.dry; s.weatherMem.lastRainEnd = o.lastRain;
  ls.fuel = o.lampFuel; ls.tier = o.lampTier; ls.on = o.lampOn; ls.level = o.lampOn ? 1 : 0;
  fs.fuel = o.fireFuel; fs.on = o.fireOn; fs.level = o.fireOn ? 1 : 0;
  s.guide.step = o.step; s.guide.done = o.done;
  window.__hintFlash = 0;
  const ok = s.saveWorld();
  s.world.muted = true;   // 冻住：reload 的 pagehide 不许把 expected 改掉
  return { ok, saved: JSON.parse(localStorage.getItem('jc-world-v1') || 'null') };
}, o);

const clearAll = () => page.evaluate((keys) => {
  for (const k of keys) localStorage.removeItem(k);
}, [KEY, ...AUX]);

/* ================= [0] ?fresh=1：强制新档（先塞一个假档，验证它被清掉） ================= */
await open(Q);
await clearAll();
await putRaw(JSON.stringify({
  v: 1, pos: [30, 30], yaw: 2, pitch: .5, view: 'fp', time: 9999, day: 0,
  fog: 1, rain: 0, dryDays: 6, lastRainEnd: 1234,
  lantern: { fuel: .1, tier: 2, on: false }, fire: { fuel: .1, on: false },
  guide: { step: 2, done: false },
}));
await open(`fresh=1&${Q}&view=fp`);
const s0 = await readLive();
const key0 = await page.evaluate((k) => localStorage.getItem(k), KEY);
console.log(`[0] fresh=1   key=${key0 === null ? 'null' : 'EXISTS'} pos=${fmt(s0.pos)} day=${s0.day} lamp=${fmt(s0.lamp)} fire=${fmt(s0.fire)}`);
expect(key0 === null, '?fresh=1 清掉 jc-world-v1');
expect(s0.restored === false, '?fresh=1 不读档（world.restored=false）');
expect(s0.on === true && near(s0.pos[1], 10.5, .01), '?fresh=1 回到第一人称出生点（z=10.5）');
expect(s0.day === 1, '?fresh=1 是白天');
expect(s0.lamp.on === true && s0.lamp.tier === 1 && s0.lamp.fuel > .78, '?fresh=1 灯是默认亮着的（约 80% 油）');
expect(s0.fire.on === true && s0.fire.fuel > .54, '?fresh=1 炉子是默认点着的（约 60% 燃料）');
expect(s0.guide.step === 0 && !s0.guide.done, '?fresh=1 引导从第 1 步开始');

/* ================= [1] 旧档兼容：坏 JSON / 错版本 / 残档 / 无档 ================= */
const legacy = [];
await putRaw('{broken json');
await open(Q);
legacy.push({ name: 'broken', ...(await readLive()) });
await putRaw(JSON.stringify({ v: 99, pos: [30, 30], day: 0 }));
await open(Q);
legacy.push({ name: 'v99', ...(await readLive()) });
await putRaw(JSON.stringify({ v: 1 }));
await open(Q);
legacy.push({ name: 'partial', ...(await readLive()) });
await putRaw(null);
await open(Q);
legacy.push({ name: 'missing', ...(await readLive()) });
const legOK = legacy.every(v => v.restored === false && v.day === 1 && v.lamp.tier === 1
  && near(v.pos[1], 10, .01) && v.guide.step === 0 && !v.guide.done);
console.log('[1] legacy    ' + legacy.map(v => `${v.name}:restored=${v.restored},day=${v.day},z=${v.pos[1]},tier=${v.lamp.tier}`).join(' | '));
expect(legOK, '旧档/坏档/残档一律按默认值启动且不报错');

/* ================= [2] 存档往返一致（位置/朝向/时间/天气/灯油/炉火/引导） ================= */
await clearAll();
await open(`fresh=1&${Q}&view=fp`);
const target = {
  pos: [7.25, -3.5], yaw: 1.2345, pitch: -.42, time: 1234.5,
  day: 0, fog: 1, rain: 0, dry: 4, lastRain: 900,
  lampFuel: .37, lampTier: 2, lampOn: true, fireFuel: .42, fireOn: true,
  step: 1, done: false,
};
const seeded = await seed(target);
const exp = seeded.saved;
console.log(`[2] seed      ok=${seeded.ok} v=${exp && exp.v} pos=${fmt(exp.pos)} lamp=${fmt(exp.lantern)} fire=${fmt(exp.fire)} guide=${fmt(exp.guide)}`);
expect(seeded.ok === true && exp && exp.v === 1, 'saveWorld 写盘成功且带 schema 版本号');
await open(Q);   // 不能 reload：URL 里的 fresh=1 会把刚写好的档又清掉
const rt = await readLive();
console.log(`[2] restore   pos=${fmt(rt.pos)} yaw=${rt.yaw} pitch=${rt.pitch} view=${rt.view} time=${rt.time} (saved ${exp.time})`);
console.log(`              day=${rt.day} fog=${rt.fog} rain=${rt.rain} dry=${rt.dry} lastRain=${rt.lastRain} lamp=${fmt(rt.lamp)} fire=${fmt(rt.fire)}`);
expect(rt.restored === true, '读档进入（world.restored=true）');
expect(rt.pos[0] === exp.pos[0] && rt.pos[1] === exp.pos[1], '位置往返一致（x/z 精确到 1e-3）');
expect(rt.yaw === exp.yaw && rt.pitch === exp.pitch, '朝向往返一致（yaw/pitch）');
expect(rt.view === 'fp' && rt.on === true, '视角模式恢复为第一人称');
expect(rt.day === 0 && rt.fog === 1 && rt.rain === 0, 'TARGET 昼夜/雾/雨恢复');
expect(rt.sDay === 0 && rt.sFog === 1 && rt.sRain === 0, '首帧 S 已对齐（天色/雾/雨不靠渐变追赶）');
expect(rt.dry === 4 && rt.lastRain === 900, '天气记忆（连晴天数 / 上次雨停）恢复');
expect(rt.lamp.tier === 2 && rt.lamp.on === true && near(rt.lamp.fuel, exp.lantern.fuel, .01), '灯：tier/on 精确，油量在燃烧误差内');
expect(rt.fire.on === true && near(rt.fire.fuel, exp.fire.fuel, .02), '炉：on 精确，燃料在燃烧误差内');
expect(rt.lamp.level === 1 && rt.fire.level === 1, '灯/炉的渐变值首帧到位（不从灭到亮过渡）');
expect(rt.lanternI > 1 && rt.fireI > 3, `灯是亮的、炉火在烧（lanternI=${rt.lanternI} fireI=${rt.fireI}）`);
expect(rt.guide.step === 1 && !rt.guide.done, '引导进度随档恢复（第 2 步）');
expect(rt.journal.includes('引导 2/3'), 'J 面板显示「引导 2/3」');
expect(rt.hints === 0, `读档不刷 flashHint（实际 ${rt.hints} 次）`);

/* [2a] 炉火不只是「亮」：走近后壁炉音层要被点起来（噼啪声的输入是真在烧） */
const fireAudio = await page.evaluate(async () => {
  const s = window.__scene;
  s.fp.pos.set(1.2, 0, -.5);
  window.__audio.unlock();
  const t0 = performance.now();
  return new Promise(res => {
    const tick = () => {
      const a = window.__audio;
      if ((a.ctx && a.g.fire > .05) || performance.now() - t0 > 8000)
        res({ has: !!a.ctx, gain: +a.g.fire.toFixed(3) });
      else setTimeout(tick, 200);
    };
    tick();
  });
});
console.log(`[2a] fire audio gain=${fireAudio.gain} ctx=${fireAudio.has}`);
expect(fireAudio.has && fireAudio.gain > .05, '读档后炉火噼啪声正常（壁炉音层有增益）');

/* [2b] 停留 2s：天气调度没有把刚恢复的天气改掉 */
await sleep(2200);
const hold = await page.evaluate(() => {
  const s = window.__scene;
  return { day: s.TARGET.day, fog: s.TARGET.fog, rain: s.TARGET.rain,
           next: +(s.weatherAuto.next - s.U.time.value).toFixed(1), dayNext: +(s.weatherAuto.dayNext - s.U.time.value).toFixed(1) };
});
console.log(`[2b] hold     day=${hold.day} fog=${hold.fog} rain=${hold.rain} 距天气轮转=${hold.next}s 距昼夜翻转=${hold.dayNext}s`);
expect(hold.day === 0 && hold.fog === 1 && hold.rain === 0, '2s 后刚恢复的天气/昼夜没被调度覆盖');
expect(hold.next > 30 && hold.dayNext > 30, '读档后重新给了完整停驻窗口（不是「一进游戏就轮转」）');

/* ================= [3] 非状态表组合：keep 语义（调度只补窗口，不回写 TARGET） ================= */
await seed({ ...target, day: 1, fog: 1, rain: 1, lampOn: false, fireOn: false, step: 1, done: false });
await reload();
await sleep(1200);
const keep = await page.evaluate(() => {
  const s = window.__scene;
  return { fog: s.TARGET.fog, rain: s.TARGET.rain, sFog: +s.S.fog.toFixed(2), sRain: +s.S.rain.toFixed(2) };
});
console.log(`[3] keep      TARGET.fog=${keep.fog} TARGET.rain=${keep.rain} S=${keep.sFog}/${keep.sRain}`);
expect(keep.fog === 1 && keep.rain === 1, '天气调度不回写刚恢复的 TARGET（雾+雨组合原样保留）');
expect(keep.sFog > .95 && keep.sRain > .95, '雾/雨在首帧就是满值');

/* ================= [4] 连续三次「存 → 重载」不漂移 ================= */
/* 灯/炉都关掉：排除「燃料随时间燃烧」的合法变化，只验证存储/恢复本身 */
await page.evaluate(() => window.__scene.leaveFP());   // 第三人称：避免每轮重载都解码 7.5MB 人物
const driftBase = {
  pos: [12.345, -6.789], yaw: -2.3456, pitch: .1234, time: 777.77,
  day: 1, fog: 0, rain: 0, dry: 2, lastRain: 500,
  lampFuel: .6155, lampTier: 1, lampOn: false, fireFuel: .4321, fireOn: false,
  step: 2, done: false,
};
const rounds = [];
for (let i = 1; i <= 3; i++){
  const seeded2 = await seed(driftBase);
  const saved = seeded2.saved;
  await reload();
  const live = await readLive();
  rounds.push({ i, saved, live });
  console.log(`[4.${i}] cycle    pos=${fmt(live.pos)} yaw=${live.yaw} pitch=${live.pitch} lamp=${live.lamp.fuel} fire=${live.fire.fuel}`
    + ` time ${saved.time}→${live.time} (+${(live.time - saved.time).toFixed(2)}) guide=${live.guide.step}`);
}
const first = rounds[0];
const allSame = rounds.every(r =>
  r.live.pos[0] === first.live.pos[0] && r.live.pos[1] === first.live.pos[1] &&
  r.live.yaw === first.live.yaw && r.live.pitch === first.live.pitch &&
  r.live.lamp.fuel === first.live.lamp.fuel && r.live.fire.fuel === first.live.fire.fuel &&
  r.live.day === first.live.day && r.live.fog === first.live.fog && r.live.rain === first.live.rain &&
  r.live.dry === first.live.dry && r.live.lastRain === first.live.lastRain &&
  r.live.guide.step === first.live.guide.step);
const timeOK = rounds.every(r => r.live.time >= r.saved.time && (r.live.time - r.saved.time) < 3);
const backOK = rounds.every(r =>
  r.live.pos[0] === r.saved.pos[0] && r.live.pos[1] === r.saved.pos[1] &&
  r.live.yaw === r.saved.yaw && r.live.pitch === r.saved.pitch &&
  r.live.lamp.fuel === r.saved.lantern.fuel && r.live.fire.fuel === r.saved.fire.fuel);
console.log(`[4] drift     三轮逐字段相同=${allSame} 每轮往返精确=${backOK} 时间单调且单轮<3s=${timeOK}`);
expect(backOK, '每轮「存→重载」位置/朝向/灯油/炉火逐位一致');
expect(allSame, '连续三次重载不漂移（位置/朝向/灯油/炉火/天气/引导全相同）');
expect(timeOK, 'U.time 单调前进，单轮增量 <3s（无倒退/跳变）');

/* ================= [5] ?fresh=1 生效 + 不误伤其它存档 ================= */
await page.evaluate((keys) => {
  localStorage.setItem(keys[0], JSON.stringify({ wood: 9, berry: 9, mushroom: 9, cooked: 9, flies: 3, gold: 1 }));
  localStorage.setItem(keys[1], JSON.stringify({ '月影鱼': { n: 2, best: 5.5 } }));
  localStorage.setItem(keys[2], JSON.stringify({ days: 7, forage: { wood: 9, berry: 0, mushroom: 0 }, fires: 5 }));
}, AUX);
await seed({ ...target, pos: [30, 30], day: 0, fog: 0, rain: 0, lampOn: false, fireOn: false });
await open(`fresh=1&${Q}&view=fp`);
const fresh = await readLive();
const auxAfter = await page.evaluate((keys) => keys.map(k => localStorage.getItem(k)), AUX);
console.log(`[5] fresh     key=${(await page.evaluate((k) => localStorage.getItem(k), KEY)) === null ? 'null' : 'EXISTS'} pos=${fmt(fresh.pos)} aux=${auxAfter.map(v => v ? 'kept' : 'LOST').join('/')}`);
expect((await page.evaluate((k) => localStorage.getItem(k), KEY)) === null, '?fresh=1 清掉世界档');
expect(near(fresh.pos[1], 10.5, .01) && fresh.day === 1, '?fresh=1 回出生点 + 白天');
expect(auxAfter.every(Boolean), '?fresh=1 不动背包/图鉴/日志');
await page.evaluate(() => window.__scene.toggleLantern());   // 触发一次关键事件存档
const afterToggle = await readSaved();
console.log(`[5b] re-save  lantern=${fmt(afterToggle && afterToggle.lantern)}`);
expect(afterToggle && afterToggle.v === 1 && afterToggle.lantern.on === false, '新档下关键事件会立刻重新建档');

/* ================= [6] 重开入口：只清世界档，图鉴/日志/背包保留 ================= */
await open(Q);   // 不带 fresh：应读回 [5] 的档（灯已熄）
const beforeReset = await readLive();
console.log(`[6] before    restored=${beforeReset.restored} lamp.on=${beforeReset.lamp.on} journalReset=${beforeReset.journal.includes('重开这一局')}`);
expect(beforeReset.restored === true && beforeReset.lamp.on === false, '重开前：读档进入且灯是熄的（上一节写入）');
expect(beforeReset.journal.includes('重开这一局'), 'J 面板里有「重开这一局」入口');
const resetRes = await page.evaluate(() => {
  const r = window.__scene.resetWorld(false);
  return {
    r, key: localStorage.getItem('jc-world-v1'), muted: window.__scene.world.muted,
    aux: ['jc-forage-v1', 'jc-fishing-v1', 'jc-journal-v1'].map(k => !!localStorage.getItem(k)),
  };
});
console.log(`[6b] reset    ret=${resetRes.r} key=${resetRes.key === null ? 'null' : 'EXISTS'} muted=${resetRes.muted} aux=${fmt(resetRes.aux)}`);
expect(resetRes.r === true && resetRes.key === null, 'resetWorld 清掉 jc-world-v1');
expect(resetRes.muted === true, '重开后立刻停写（不会被下一次心跳写回来）');
expect(resetRes.aux.every(Boolean), '重开保留背包/图鉴/日志');
await reload();
const afterReset = await readLive();
console.log(`[6c] reload   restored=${afterReset.restored} pos=${fmt(afterReset.pos)} day=${afterReset.day} lamp=${afterReset.lamp.fuel} fire=${afterReset.fire.fuel}`);
expect(afterReset.restored === false && afterReset.day === 1 && afterReset.lamp.fuel > .78 && afterReset.fire.fuel > .54, '重开后刷新 = 默认新档（出生点 / 白天 / 灯亮 / 炉暖）');
expect(afterReset.journal.includes('重开这一局'), '新档下入口仍在');

/* [6d] 入口是真的能点：先造一个档，J 打开面板 → 第一次点击只上膛，第二次才清档并刷新 */
await page.evaluate(() => window.__scene.toggleLantern());     // 关键事件建档
const armedTest = await page.evaluate(() => {
  window.__scene.journalToggle();                              // 打开 J 面板
  const row = document.querySelector('#jlist .row.reset');
  row.click();
  return {
    text: (document.querySelector('#jlist .row.reset b') || {}).textContent,
    key: localStorage.getItem('jc-world-v1') !== null,
    armed: window.__scene.world.resetArmed,
  };
});
console.log(`[6d] click     text="${armedTest.text}" keyExists=${armedTest.key} armed=${armedTest.armed}`);
expect(armedTest.armed === true && /再点一次/.test(armedTest.text), '第一次点击只进入确认态（文案变「再点一次确认重开」）');
expect(armedTest.key === true, '确认态不清档（还来得及反悔）');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }),
  page.evaluate(() => document.querySelector('#jlist .row.reset').click()),
]);
await page.waitForFunction('window.__READY === true', { timeout: 30000 });
const clickedReset = await readLive();
const keyAfterClick = await page.evaluate((k) => localStorage.getItem(k), KEY);
console.log(`[6e] click2    key=${keyAfterClick === null ? 'null' : 'EXISTS'} restored=${clickedReset.restored} day=${clickedReset.day}`);
expect(keyAfterClick === null && clickedReset.restored === false, '第二次点击清档并刷新到新档');

/* ================= [7] P1 首日引导：生火 → 烤食 → 钓鱼 ================= */
await page.evaluate((k) => localStorage.removeItem(k), 'jc-forage-v1');   // 背包清空：别让上一节的烤食跳过教学
await open(`fresh=1&${Q}`);
const g0 = await readLive();
console.log(`[7] guide     step=${g0.guide.step} done=${g0.guide.done} row=${g0.journal.includes('引导 1/3')}`);
expect(g0.guide.on === true && g0.guide.step === 0 && !g0.guide.done, '新档引导从第 1 步（生火）开始');
expect(g0.journal.includes('引导 1/3') && g0.journal.includes('生火'), 'J 面板显示「引导 1/3 · 生火」');
const g1 = await page.evaluate(async () => {
  const s = window.__scene;
  s.enterFP();
  s.fp.pos.set(1.2, 0, -.5);          // 屋内炉边（默认炉火本来就燃着）
  await new Promise(r => setTimeout(r, 1700));
  return { step: s.guide.step, row: document.getElementById('jlist').textContent };
});
console.log(`[7.1] near    step=${g1.step} row=${g1.row.includes('引导 2/3')}`);
expect(g1.step === 1, '站到燃着的炉边 1.2s → 第 1 步完成（默认炉火本来就着）');
expect(g1.row.includes('引导 2/3') && g1.row.includes('烤一份浆果/蘑菇吃掉'), '面板文案切到第 2 步');
const g1b = await page.evaluate(() => {
  const s = window.__scene, fs = window.__fireState;
  s.guide.step = 0; s.guide.done = false;   // 复位只测事件分支（会话内状态，不入档）
  fs.on = false; fs.fuel = .5;
  s.toggleFire();                           // E 点火
  return { step: s.guide.step };
});
console.log(`[7.1b] fire    step=${g1b.step}`);
expect(g1b.step === 1, '点火事件本身也能推进第 1 步');

const g2 = await page.evaluate(() => {
  const s = window.__scene;
  s.enterFP();
  s.fp.pos.set(1.2, 0, -.5);
  const it = s.forage.items.find(i => i.type === 'berry' && !i.hidden);
  s.collectForage(it);
  s.forage.inv.berry = 1; s.forage.inv.mushroom = 0; s.forage.inv.cooked = 0;   // 去掉背包残留的干扰
  const picked = s.guide.picked;
  s.cookAtFire();                       // 烤
  const cooked = { n: s.forage.inv.cooked, flag: s.guide.cooked, step: s.guide.step };
  s.cookAtFire();                       // 同键再按 = 吃掉
  return { picked, cooked, step: s.guide.step, row: document.getElementById('jlist').textContent };
});
console.log(`[7.2] eat     picked=${g2.picked} cooked=${g2.cooked.n} cookedFlag=${g2.cooked.flag} step=${g2.step}`);
expect(g2.picked === true, '采到浆果 → 记录第 2 步的采集标记');
expect(g2.cooked.n === 1 && g2.cooked.flag === true, '炉旁烤好一份（cooked=1）');
expect(g2.step === 2 && g2.row.includes('引导 3/3'), '吃掉后引导推进到第 3 步');
const g3 = await page.evaluate(() => {
  const s = window.__scene;
  s.fishing.fish = { kind: s.fishKinds[0], weight: 1.2, pull: .4, surge: .4, stamina: 1 };
  s.endFight(true);                     // 走真实钓获分支（含图鉴入库）
  return { step: s.guide.step, done: s.guide.done, row: document.getElementById('jlist').textContent };
});
console.log(`[7.3] fish    step=${g3.step} done=${g3.done} rowHasGuide=${g3.row.includes('引导 ')}`);
expect(g3.done === true && g3.step === 3, '钓上一条鱼 → 引导完成');
expect(!g3.row.includes('引导 '), '完成后 J 面板不再出现引导行');
const savedGuide = await readSaved();
expect(savedGuide && savedGuide.guide.done === true, '引导完成状态写进 jc-world-v1');
await open(Q);   // 不能 reload：URL 里的 fresh=1 会把刚写好的档又清掉
const g4 = await readLive();
console.log(`[7.4] reload  done=${g4.guide.done} rowHasGuide=${g4.journal.includes('引导 ')}`);
expect(g4.guide.done === true && !g4.journal.includes('引导 '), '重载后引导仍为完成，不再出现');
await open(`fresh=1&${Q}&guide=0`);
const g5 = await readLive();
console.log(`[7.5] guide=0 on=${g5.guide.on} rowHasGuide=${g5.journal.includes('引导 ')}`);
expect(g5.guide.on === false && !g5.journal.includes('引导 '), '?guide=0 关闭引导（不显示、不拦截）');

/* ================= [8] 20s 心跳 / 写盘失败静默降级 / 零报错 ================= */
await page.evaluate((k) => localStorage.removeItem(k), KEY);
await page.evaluate(() => { window.__scene.world.acc = 19.9; });   // 把 20s 心跳拨到临门一脚
await sleep(500);
const heartbeat = await page.evaluate((k) => {
  const raw = localStorage.getItem(k);
  return { exists: !!raw, v: raw ? JSON.parse(raw).v : null };
}, KEY);
console.log(`[8] heartbeat exists=${heartbeat.exists} v=${heartbeat.v}`);
expect(heartbeat.exists && heartbeat.v === 1, '20s 心跳会自动落盘（acc 到点即写）');

const degrade = await page.evaluate(() => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function(){ throw new Error('QuotaExceededError'); };   // 模拟隐私模式/配额满
  let r = null, threw = false;
  try { r = window.__scene.saveWorld(); } catch { threw = true; }
  Storage.prototype.setItem = orig;
  return { r, threw };
});
console.log(`[8b] degrade  ret=${degrade.r} threw=${degrade.threw}`);
expect(degrade.r === false && degrade.threw === false, '写盘失败静默降级（setItem 抛错不外溢）');

await page.evaluate((keys) => { for (const k of keys) localStorage.removeItem(k); }, [KEY, ...AUX]);
console.log(`[8c] errors   ${errors.length}`);
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 6));
expect(errors.length === 0, '零页面报错');

await page.close();
await browser.close();
console.log(fail === 0 ? 'WORLD PROBE: ALL PASS' : `WORLD PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
