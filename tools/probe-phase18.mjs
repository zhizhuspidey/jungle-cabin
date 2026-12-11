// 阶段18 探针：金萤分层 / 萤脂灯升级 / 萤钩钓法（萤影鱼）/ 雷雨耗油 /
// 天气反向进采集（浆果连晴减产·蘑菇雨后窗口）/ 炉火借灯 / 徽章 / 萤过耳畔
// 退出码 0 = 全过
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
    '--ignore-gpu-blocklist', '--disable-background-timer-throttling',
    '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } else console.log(`  ok  ${name}`); };

const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 260)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)); });

/* 清档重开，保证断言可复现 */
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 25000 });
await page.evaluate(() => {
  localStorage.removeItem('jc-journal-v1');
  localStorage.removeItem('jc-forage-v1');
  localStorage.removeItem('jc-fishing-v1');
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction('window.__READY === true', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1200));   // 等萤火虫淡入 + 坐标就位

/* ---------- 1. 金萤分层 ---------- */
const gold = await page.evaluate(() => {
  const s = window.__scene;
  const f = s.flies;
  const g = f.list.filter(x => x.gold);
  const goldIdx = g.map(x => x.idx);
  const attr = f.geo.attributes.aGold ? Array.from(f.geo.attributes.aGold.array) : null;
  return {
    total: f.list.length,
    goldCount: g.length,
    goldIdx,
    attrOn: attr ? attr.filter(v => v === 1).length : -1,
    respawnOfGold: g[0] ? 0 : -1,
    reach0: s.lantern.reach,
  };
});
console.log('[1] gold', JSON.stringify(gold));
expect(gold.total === 14 && gold.goldCount === 2, '14 只萤火虫中 2 只为金萤');
expect(gold.attrOn === 4, 'aGold 属性只在金萤顶点为 1（2 只 × 2 顶点，同一 draw call 不变）');

/* ---------- 2. 抓金萤 → 一次续满 + 照得更远 ---------- */
const goldCatch = await page.evaluate(async () => {
  const s = window.__scene;
  s.enterFP();
  const f = s.flies.list.find(x => x.gold && !x.caught && x.wx !== undefined);
  s.fp.pos.set(f.wx, 0, f.wz);
  await new Promise(r => setTimeout(r, 120));
  const ls = s.lantern;
  const reachBefore = ls.reach;
  const got = s.catchFly();
  const after = { got, gold: s.forage.inv.gold, flies: s.forage.inv.flies, journalGold: s.journal.goldFlies };
  // 灯油见底 + 金萤 → 一次续满 100%（普通萤只回 60%）
  ls.fuel = .02; ls.on = false;
  s.toggleLantern();
  const refilled = { on: ls.on, fuel: ls.fuel, goldLeft: s.forage.inv.gold, reach: ls.reach, reachUp: ls.reach > reachBefore };
  // 高亮光点视野随 reach 放大
  const reachK = s.lanternReachK();
  return { after, refilled, reachK, fwx: f ? f.wx : null };
});
console.log('[2] goldCatch', JSON.stringify(goldCatch));
expect(goldCatch.after.got && goldCatch.after.gold === 1, '抓到金萤 → 背包 gold +1（不占普通萤计数）');
expect(goldCatch.after.journalGold === 1, '日志累计金萤数');
expect(goldCatch.refilled.on === true && goldCatch.refilled.fuel === 1, '金萤入灯 → 一次续满 100%');
expect(goldCatch.refilled.goldLeft === 0, '金萤被消耗');
expect(goldCatch.refilled.reachUp && goldCatch.refilled.reach > 1, '金萤让照明半径 +0.22（抓金萤→照得更远）');
expect(goldCatch.reachK > 1.2, '高亮光点视野随 reach 放大');

/* ---------- 3. 萤脂灯升级（5 萤 + 1 金） ---------- */
const tier = await page.evaluate(async () => {
  const s = window.__scene;
  const ls = s.lantern;
  const out = {};
  // 材料不足：拒绝
  s.forage.inv.flies = 3; s.forage.inv.gold = 0;
  out.canNot = s.canUpgradeLantern();
  s.upgradeLantern(); out.rejectedFuel = ls.tier;
  // 材料够：站灯下按升级
  s.forage.inv.flies = 5; s.forage.inv.gold = 1;
  out.canYes = s.canUpgradeLantern();
  s.upgradeLantern();
  out.after = {
    tier: ls.tier, fuel: ls.fuel, on: ls.on,
    fliesLeft: s.forage.inv.flies, goldLeft: s.forage.inv.gold,
    journalTier: s.journal.lampTier, badge: s.journal.badges.lamp2 === true,
    burnSecs: s.lanternBurnSecs(),
  };
  await new Promise(r => setTimeout(r, 300));
  // 光色：萤脂灯应把玻璃罩自发光换成青绿（0x5ff0c4），和柴火橙光分开
  out.shadeEmissive = s.cabin.userData.shadeMat ? s.cabin.userData.shadeMat.emissive.getHex() : null;
  return out;
});
console.log('[3] tier', JSON.stringify(tier));
expect(tier.canNot === false, '材料不足时不能升级');
expect(tier.rejectedFuel === 1, '升级失败灯源等级不变');
expect(tier.canYes === true, '5 萤 + 1 金 → 可升级');
expect(tier.after.tier === 2 && tier.after.on === true, '萤脂灯升级成功并点亮');
expect(tier.after.fliesLeft === 0 && tier.after.goldLeft === 0, '材料被扣掉');
expect(tier.after.journalTier === 2, '日志灯源等级落盘');
expect(tier.after.badge, '「萤脂灯已点亮」徽章解锁');
expect(tier.after.burnSecs === 480, '萤脂灯满耐久 8 分钟（翻倍）');
expect(tier.shadeEmissive === 0x5ff0c4, '玻璃罩自发光转青绿（0x5ff0c4）');

/* ---------- 4. 雷雨夜耗油 ×1.9 ---------- */
const storm = await page.evaluate(async () => {
  const s = window.__scene, ls = s.lantern;
  const out = {};
  // 先测晴天掉油（S.rain=0）
  s.S.rain = 0; s.TARGET.rain = 0;
  const dryK = s.lanternBurnK();
  /* 按游戏时间（U.time，和燃烧用的是同一个 dt）归一化，而不是墙钟：
     headless 帧率抖动时 400ms 里可能只有 1-2 帧，墙钟比值会被帧数噪声带偏。 */
  const measure = async () => {
    ls.fuel = .9; ls.on = true; ls.warned = true;
    const b = ls.fuel, t0 = s.U.time.value;
    await new Promise(r => setTimeout(r, 500));
    const dtGame = Math.max(.001, s.U.time.value - t0);
    return (b - ls.fuel) / dtGame;
  };
  const dryDrop = await measure();
  // 再切雷雨测掉油（S.rain 向 1 渐变，等它到位再量）
  s.S.rain = 1; s.TARGET.rain = 1;
  const wetK = s.lanternBurnK();
  await new Promise(r => setTimeout(r, 1500));
  const wetDrop = await measure();
  s.S.rain = 0; s.TARGET.rain = 0;
  out.dryK = dryK; out.wetK = wetK; out.ratio = wetDrop / dryDrop;
  return out;
});
console.log('[4] storm', JSON.stringify(storm, null, 1));
expect(storm.dryK < 1.05, '晴天耗油倍率 ≈1');
expect(storm.wetK > 1.8, '雷雨夜耗油倍率 ×1.9');
expect(storm.ratio > 1.5 && storm.ratio < 2.6, `实测雷雨耗油约为晴天 ${storm.ratio.toFixed(2)} 倍（临场决策：赶在暴雨前点满）`);

/* ---------- 5. 雷闪震萤（彩蛋） ---------- */
const strike = await page.evaluate(() => {
  const s = window.__scene;
  const before = s.flies.list.map(f => [f.cx, f.cz]);
  const ok = s.strikeNearFly(0);
  const moved = s.flies.list.filter(f => f.stunT > 0).length;
  const dist = moved ? Math.min(...s.flies.list.filter(f => f.stunT > 0).map(f => Math.hypot(f.cx - s.fp.pos.x, f.cz - s.fp.pos.z))) : 99;
  return { ok, moved, dist };
});
console.log('[5] strike', JSON.stringify(strike));
expect(strike.ok && strike.moved >= 1, '雷闪可震落一只萤火虫（stunT 原地抖，方便抓）');
expect(strike.dist < 2, '被震落的萤火虫落在玩家 2m 内');

/* ---------- 6. 天气反向进采集 ---------- */
const weather = await page.evaluate(() => {
  const s = window.__scene, w = s.weatherMem;
  const out = {};
  out.dry0 = s.berryYieldK();
  w.dryDays = 4; out.dry4 = s.berryYieldK();
  w.dryDays = 9; out.dry9 = s.berryYieldK();
  w.dryDays = 0;
  // 蘑菇雨后窗口（纯函数）：雨停 5s 内在季，停 1e9s 出季
  out.mushStale = s.mushroomInSeason(1e9);
  out.mushRecent = s.mushroomInSeason(5);
  return out;
});
console.log('[6a] weather', JSON.stringify(weather));
expect(weather.dry0 === 1, '连晴 0 天：浆果 100% 结实');
expect(weather.dry4 === .28, `连晴 4 天：浆果结实率触底 28%（1 - 4×18%）`);
expect(weather.dry9 === .28, '连晴 9 天：浆果结实率 28% 封顶');
expect(weather.mushStale === false, '雨停超过 1 个昼夜：蘑菇出季');
expect(weather.mushRecent === true, '雨停 5s 内：蘑菇在季');

/* 场景内实测：雨停太久 → 蘑菇全隐没；刚下过雨 → 复现；连晴 5 天 → 部分浆果结不出 */
const weather2 = await page.evaluate(async () => {
  const s = window.__scene, f = s.forage, w = s.weatherMem;
  const out = {};
  const vis = t => f.items.filter(it => it.type === t && !it.hidden);
  // 雨停很久前（-1e6）：主循环 0.4s 节流重扫也会把蘑菇藏掉
  w.lastRainEnd = -1e6; w.raining = false; w.dryDays = 0;
  s.weatherForagePass(s.U.time.value);   // headless 帧率抖动时 700ms 可能一帧都没有：显式扫一次
  await new Promise(r => setTimeout(r, 700));
  out.mushHidden = vis('mushroom').filter(it => it.wHidden).length;
  out.mushTotal = vis('mushroom').length;
  // 雨刚刚停：蘑菇复现
  w.lastRainEnd = -0.001;
  s.weatherForagePass(s.U.time.value);
  await new Promise(r => setTimeout(r, 700));
  out.mushBack = !vis('mushroom').some(it => it.wHidden);
  // 连晴 5 天：浆果结实率 28% → 多数浆果结不出
  w.dryDays = 5;
  s.weatherForagePass(s.U.time.value);
  await new Promise(r => setTimeout(r, 700));
  out.berryHidden = vis('berry').filter(it => it.wHidden).length;
  out.berryTotal = vis('berry').length;
  // 回晴天：浆果全复现
  w.dryDays = 0;
  s.weatherForagePass(s.U.time.value);
  await new Promise(r => setTimeout(r, 700));
  out.berryRestored = !vis('berry').some(it => it.wHidden);
  // 独立性：浆果复现的同时蘑菇仍在出季（两套判定互不牵连）
  w.dryDays = 0; w.lastRainEnd = -1e6;
  s.weatherForagePass(s.U.time.value);
  await new Promise(r => setTimeout(r, 700));
  out.mushStillOut = vis('mushroom').some(it => it.wHidden);
  out.berryStillIn = !vis('berry').some(it => it.wHidden);
  w.lastRainEnd = -0.001;   // 复位
  s.weatherForagePass(s.U.time.value);
  await new Promise(r => setTimeout(r, 700));
  return out;
});
console.log('[6b] weather', JSON.stringify(weather2));
expect(weather2.mushHidden === weather2.mushTotal && weather2.mushTotal === 12, '雨停太久：12 朵蘑菇全部隐没');
expect(weather2.mushBack === true, '雨刚停：蘑菇复现（雨后 24h 窗口）');
expect(weather2.berryHidden > 3, `连晴 5 天：多数浆果结不出（${weather2.berryHidden}/${weather2.berryTotal}）`);
expect(weather2.berryRestored === true, '回晴天：浆果全部复现');
expect(weather2.mushStillOut === true && weather2.berryStillIn === true, '浆果判定与蘑菇判定互相独立');

/* ---------- 7. 萤钩钓法 + 萤影鱼 ---------- */
const bait = await page.evaluate(async () => {
  const s = window.__scene, fs = s.fishing;
  const out = {};
  s.S.day = 0; s.TARGET.day = 0;
  s.lantern.on = true; s.lantern.fuel = .5;
  out.condOn = s.fishCond().glowfish;
  s.lantern.on = false;
  out.condLampOff = s.fishCond().glowfish;
  s.lantern.on = true;
  s.forage.inv.flies = 2;
  out.noBaitScale = await (async () => {
    fs.bait = false;
    await new Promise(r => setTimeout(r, 300));
    const m = new s.THREE.Matrix4(); s.fishes.getMatrixAt(15, m);
    return Math.sqrt(m.elements[0] ** 2 + m.elements[1] ** 2 + m.elements[2] ** 2);
  })();
  out.baitOk = s.toggleBait();
  out.bait = fs.bait; out.fliesLeft = s.forage.inv.flies;
  out.withBaitScale = await (async () => {
    await new Promise(r => setTimeout(r, 400));
    const m = new s.THREE.Matrix4(); s.fishes.getMatrixAt(15, m);
    return Math.sqrt(m.elements[0] ** 2 + m.elements[1] ** 2 + m.elements[2] ** 2);
  })();
  let glow = 0;
  for (let i = 0; i < 400; i++){ if (s.rollFish(1).kind.name === '萤影鱼') glow++; }
  out.rolls = glow;
  // 图鉴：萤影鱼行出现（未钓到时显示 ？？？ + 条件提示「挂萤饵」）
  s.fishDexOpen();
  out.dexHas = document.getElementById('fishdexList').textContent.includes('挂萤饵');
  s.fishDexOpen();   // 复原收起
  return out;
});
console.log('[7] bait', JSON.stringify(bait));
expect(bait.condOn === true, '夜 + 灯亮：glowfish 条件成立');
expect(bait.condLampOff === false, '灯灭：glowfish 不成立（灯是钓的装备）');
expect(bait.noBaitScale < .02, '没挂萤饵：萤影鱼实例不现身');
expect(bait.baitOk && bait.bait && bait.fliesLeft === 1, 'Q 挂萤饵成功并扣 1 只');
expect(bait.withBaitScale > .05, '挂了萤饵：萤影鱼现身水里');
expect(bait.rolls >= 3, `夜·灯亮·萤饵应掷出萤影鱼（期望 ~48，实际 ${bait.rolls}）`);
expect(bait.dexHas, '图鉴出现萤影鱼行');

/* ---------- 8. 炉火借灯 ---------- */
const borrow = await page.evaluate(async () => {
  const s = window.__scene, fs = s.windowFire = window.__fireState, ls = s.lantern;
  const out = {};
  // 炉火旺：借灯补满
  fs.on = true; fs.fuel = .8; ls.fuel = .1;
  s.fp.pos.set(1.4, 0, -0.4);
  out.near = s.fireNear();
  const fuelBefore = fs.fuel;
  s.borrowFire();
  out.after = { lantern: ls.fuel, fire: fs.fuel, on: ls.on };
  // 炉子冷 + 有柴：点火顺便补灯
  fs.on = false; fs.fuel = 0; s.forage.inv.wood = 1; ls.fuel = .2;
  s.borrowFire();
  out.wood = { lantern: ls.fuel, on: ls.on, woodLeft: s.forage.inv.wood, fires: s.journal.fires };
  // 炉子冷 + 无柴：拒绝
  fs.on = false; fs.fuel = 0; s.forage.inv.wood = 0; ls.fuel = .5;
  s.borrowFire();
  out.nothing = { lantern: ls.fuel, hint: document.getElementById('hint').textContent };
  return out;
});
console.log('[8] borrow', JSON.stringify(borrow));
expect(borrow.near === true, 'FP 站在炉旁 2m 内判定为 fireNear');
expect(borrow.after.lantern === 1 && borrow.after.on === true, '炉火旺 → 借灯把灯笼补满并点亮');
expect(borrow.after.fire < .8, '借灯有代价：炉子燃料被吃掉一截（屋内外两团火联动）');
expect(borrow.wood.lantern === 1 && borrow.wood.woodLeft === 0, '炉冷 + 有柴 → 点火顺便补灯');
expect(borrow.nothing.lantern === .5, '炉冷无柴 → 拒绝借灯');

/* ---------- 9. 徽章与日志 ---------- */
const badges = await page.evaluate(async () => {
  const s = window.__scene, j = s.journal;
  const out = {};
  out.defCount = s.badges.length;
  // 连抓 3 只 → 徽章
  j.streak = 1; j.maxStreak = 2;
  j.streak = 3; j.maxStreak = 3;
  const fresh = s.syncBadges();
  out.freshIds = fresh.map(b => b.id);
  j.soloLit = true;
  const fresh2 = s.syncBadges();
  out.soloGot = fresh2.some(b => b.id === 'soloLit');
  // 灯油从未见底
  j.litSeconds = 300; j.everDry = false; j.badges = {};
  const fresh3 = s.syncBadges();
  out.neverDry = fresh3.some(b => b.id === 'neverDry');
  j.everDry = true;
  const fresh4 = s.syncBadges();
  out.neverDryAfterDry = fresh4.some(b => b.id === 'neverDry');
  // 面板渲染
  s.journalToggle();
  out.panel = document.getElementById('jlist').textContent;
  out.hasBadgeWall = document.getElementById('jlist').innerHTML.includes('class="badges"');
  s.journalToggle();
  return out;
});
console.log('[9] badges', JSON.stringify(badges));
expect(badges.defCount === 7, '7 枚徽章定义');
expect(badges.freshIds.includes('streak3'), '连抓 3 只 → 徽章解锁');
expect(badges.soloGot, '第一夜独自点灯 → 徽章解锁');
expect(badges.neverDry, '点亮 5 分钟且从未见底 → 徽章解锁');
expect(badges.neverDryAfterDry === false, '灯油见底过：徽章拿不到');
expect(badges.hasBadgeWall, '日志面板渲染徽章墙');
expect(badges.panel.includes('徽章'), '日志显示徽章计数');

/* ---------- 10. 萤过耳畔（纯合成零资源） ---------- */
const whizz = await page.evaluate(async () => {
  const s = window.__scene;
  const a = window.__audio;
  a.unlock();
  if (!a.ctx) return { noAudio: true, triggered: false, count: -1 };
  // 晴夜：虫鸣层起来后，把玩家挪到一只萤火虫 2m 内，等 updateAudio 触发「嗡」
  const f = s.flies.list.find(x => !x.caught && x.wx !== undefined);
  s.enterFP();
  s.fp.pos.set(f.wx + 1.2, 0, f.wz);
  const before = a.whizzCount;
  const t0ms = Date.now();
  let ok = false;
  while (!ok && Date.now() - t0ms < 20000){
    await new Promise(r => setTimeout(r, 400));
    ok = a.whizzCount > before;
  }
  return { noAudio: false, triggered: ok, count: a.whizzCount };
});
console.log('[10] whizz', JSON.stringify(whizz));
if (!whizz.noAudio){
  expect(whizz.triggered === true, '萤火虫在 2m 内掠过 → Web Audio 响一记极轻「嗡」（纯合成零资源）');
}

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await page.close();
await browser.close();
const bad = fail === 0 && errors.length === 0;
console.log(bad ? 'PHASE18 PROBE: ALL PASS' : `PHASE18 PROBE: ${fail} FAILED, ${errors.length} errors`);
process.exit(bad ? 0 : 1);
