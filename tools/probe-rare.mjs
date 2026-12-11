// 阶段15 条件稀有鱼探针：鱼种表 / fishCond 条件门 / rollFish 稀有概率 /
// 鱼群实例条件现身（月影鱼＝晴夜在栈桥方向，雨鲤＝雨天，阶段16 雾隐鳗＝雾天）。退出码 0 = 全过
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const args = ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
  '--ignore-gpu-blocklist', '--disable-background-timer-throttling'];
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args });

function newPage(query) {
  return (async () => {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.goto(`file:///${ROOT}/index.html?${query}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction('window.__READY === true', { timeout: 20000 });
    return { page, errors };
  })();
}

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };

/* ============ 场景 1：晴夜（day=0, fog=0, rain=0） ============ */
{
  const { page, errors } = await newPage('day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1');
  await new Promise(r => setTimeout(r, 600));   // 让 updateFish 跑几帧
  const cond = await page.evaluate(() => window.__scene.fishCond());
  const nFish = await page.evaluate(() => window.__scene.fishParams.length);
  const scaleOf = (idx) => page.evaluate((i) => {
    const s = window.__scene;
    const m = new s.THREE.Matrix4();
    s.fishes.getMatrixAt(i, m);
    const e = m.elements;
    return Math.sqrt(e[0]*e[0] + e[1]*e[1] + e[2]*e[2]);
  }, idx);
  const n = await page.evaluate(() => window.__scene.fishParams.length);
  const moonVis = await scaleOf(n - 4), koiVis = await scaleOf(n - 3), eelVis = await scaleOf(n - 2), glowVis = await scaleOf(n - 1);
  console.log(`[1] night-clear  cond=${JSON.stringify(cond)} FISH_N=${nFish} moonScale=${moonVis.toFixed(3)} koiScale=${koiVis.toFixed(3)} eelScale=${eelVis.toFixed(3)}`);
  expect(cond.moon === true && cond.rain === false && cond.fog === false, '晴夜：moon=true rain=false fog=false');
  expect(nFish === 16, '鱼群 16 尾（基础 12 + 稀有 4，阶段18 加萤影鱼）');
  expect(moonVis > .05, '晴夜月影鱼实例现身');
  expect(koiVis < .02, '晴天雨鲤实例隐没');
  expect(eelVis < .02, '晴天雾隐鳗实例隐没');
  expect(glowVis < .02, '晴天萤影鱼实例隐没');

  /* rollFish：栈桥钓位可掷出月影鱼；岸上钓位不掷月影鱼；非雾天不掷雾隐鳗 */
  const rolls = await page.evaluate(() => {
    const s = window.__scene;
    const count = (spot, cnt) => {
      const c = { 月影鱼: 0, 雨鲤: 0, 雾隐鳗: 0, 其他: 0 };
      for (let i = 0; i < cnt; i++){
        const k = s.rollFish(spot).kind.name;
        c[k === '月影鱼' ? '月影鱼' : k === '雨鲤' ? '雨鲤' : k === '雾隐鳗' ? '雾隐鳗' : '其他']++;
      }
      return c;
    };
    return { dock: count(3, 400), shore: count(0, 400) };
  });
  console.log('   rolls dock  =', JSON.stringify(rolls.dock));
  console.log('   rolls shore =', JSON.stringify(rolls.shore));
  expect(rolls.dock['月影鱼'] >= 3, `晴夜栈桥应掷出月影鱼（期望 ~64，实际 ${rolls.dock['月影鱼']}）`);
  expect(rolls.dock['雨鲤'] === 0, '晴天不掷雨鲤');
  expect(rolls.dock['雾隐鳗'] === 0, '晴天不掷雾隐鳗');
  expect(rolls.shore['月影鱼'] === 0, '岸上钓位不掷月影鱼（只在栈桥）');
  expect(rolls.shore['雨鲤'] === 0, '晴天不掷雨鲤（岸上）');
  expect(rolls.shore['雾隐鳗'] === 0, '晴天不掷雾隐鳗（岸上）');
  expect(rolls.shore['其他'] >= 300, '岸上钓位基础鱼池正常');
  expect(errors.length === 0, '晴夜场景零报错');

  /* 图鉴：未知稀有鱼显示条件提示（先清档保证断言可复现） */
  const dex = await page.evaluate(() => {
    localStorage.removeItem('jc-fishing-v1');
    window.__scene.fishDexOpen();
    return document.getElementById('fishdexList').textContent;
  });
  expect(dex.includes('月影鱼') || dex.includes('晴夜'), '图鉴含稀有鱼条件提示（未钓到前显示 hint 或名字）');
  expect(dex.includes('落雨') || dex.includes('雨天'), '图鉴雨鲤提示含雨天条件');
  expect(dex.includes('雾隐鳗') || dex.includes('雾天'), '图鉴雾隐鳗提示含雾天条件（阶段16）');
  await page.close();
}

/* ============ 场景 2：雨天（day=1, rain=1） ============ */
{
  const { page, errors } = await newPage('day=1&fog=0&rain=1&envoff=1&nolock=1&pr=1');
  await new Promise(r => setTimeout(r, 900));   // S.rain 渐变到位 + 鱼群矩阵更新
  const cond = await page.evaluate(() => window.__scene.fishCond());
  const scaleOf = (idx) => page.evaluate((i) => {
    const s = window.__scene;
    const m = new s.THREE.Matrix4();
    s.fishes.getMatrixAt(i, m);
    const e = m.elements;
    return Math.sqrt(e[0]*e[0] + e[1]*e[1] + e[2]*e[2]);
  }, idx);
  const n = await page.evaluate(() => window.__scene.fishParams.length);
  const moonVis = await scaleOf(n - 4), koiVis = await scaleOf(n - 3), eelVis = await scaleOf(n - 2), glowVis = await scaleOf(n - 1);
  console.log(`[2] rain       cond=${JSON.stringify(cond)} koiScale=${koiVis.toFixed(3)} moonScale=${moonVis.toFixed(3)} eelScale=${eelVis.toFixed(3)}`);
  expect(cond.rain === true, '雨天：rain=true');
  expect(koiVis > .05, '雨天雨鲤实例现身');
  expect(moonVis < .02, '白天月影鱼实例隐没');
  expect(eelVis < .02, '雨天（无雾）雾隐鳗实例隐没');
  expect(glowVis < .02, '萤影鱼白天不现身');

  const rolls = await page.evaluate(() => {
    const s = window.__scene;
    let koi = 0, moon = 0, eel = 0;
    for (let i = 0; i < 400; i++){
      const k = s.rollFish(1).kind.name;
      if (k === '雨鲤') koi++;
      if (k === '月影鱼') moon++;
      if (k === '雾隐鳗') eel++;
    }
    return { koi, moon, eel };
  });
  console.log('   rolls rain  =', JSON.stringify(rolls));
  expect(rolls.koi >= 3, `雨天应掷出雨鲤（期望 ~72，实际 ${rolls.koi}）`);
  expect(rolls.moon === 0, '白天不掷月影鱼');
  expect(rolls.eel === 0, '雨天（无雾）不掷雾隐鳗');
  expect(errors.length === 0, '雨天场景零报错');
  await page.close();
}

/* ============ 场景 3：雾天（day=1, fog=1, rain=0，阶段16） ============ */
{
  const { page, errors } = await newPage('day=1&fog=1&rain=0&envoff=1&nolock=1&pr=1');
  await new Promise(r => setTimeout(r, 1500));   // S.fog 渐变到位 + 鱼群矩阵更新
  const cond = await page.evaluate(() => window.__scene.fishCond());
  const scaleOf = (idx) => page.evaluate((i) => {
    const s = window.__scene;
    const m = new s.THREE.Matrix4();
    s.fishes.getMatrixAt(i, m);
    const e = m.elements;
    return Math.sqrt(e[0]*e[0] + e[1]*e[1] + e[2]*e[2]);
  }, idx);
  const n = await page.evaluate(() => window.__scene.fishParams.length);
  const moonVis = await scaleOf(n - 4), koiVis = await scaleOf(n - 3), eelVis = await scaleOf(n - 2), glowVis = await scaleOf(n - 1);
  console.log(`[3] fog        cond=${JSON.stringify(cond)} eelScale=${eelVis.toFixed(3)} koiScale=${koiVis.toFixed(3)} moonScale=${moonVis.toFixed(3)}`);
  expect(cond.fog === true && cond.rain === false, '雾天：fog=true rain=false');
  expect(eelVis > .05, '雾天雾隐鳗实例现身（湖心南片巡游）');
  expect(koiVis < .02, '雾天（无雨）雨鲤实例隐没');
  expect(moonVis < .02, '白天月影鱼实例隐没');

  const rolls = await page.evaluate(() => {
    const s = window.__scene;
    let eel = 0, koi = 0, moon = 0, base = 0;
    for (let i = 0; i < 400; i++){
      const k = s.rollFish(1).kind.name;
      if (k === '雾隐鳗') eel++;
      else if (k === '雨鲤') koi++;
      else if (k === '月影鱼') moon++;
      else base++;
    }
    return { eel, koi, moon, base };
  });
  console.log('   rolls fog   =', JSON.stringify(rolls));
  expect(rolls.eel >= 3, `雾天应掷出雾隐鳗（期望 ~56，实际 ${rolls.eel}）`);
  expect(rolls.koi === 0, '雾天（无雨）不掷雨鲤');
  expect(rolls.moon === 0, '白天不掷月影鱼');
  expect(rolls.base >= 300, '雾天基础鱼池正常（k=0 预掷零扰动）');
  expect(errors.length === 0, '雾天场景零报错');
  await page.close();
}

/* ============ 场景 4：晴夜 + 灯亮 + 挂萤饵（阶段18 萤影鱼） ============ */
{
  const { page, errors } = await newPage('day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1');
  await new Promise(r => setTimeout(r, 700));
  const scaleOf = (idx) => page.evaluate((i) => {
    const s = window.__scene;
    const m = new s.THREE.Matrix4();
    s.fishes.getMatrixAt(i, m);
    const e = m.elements;
    return Math.sqrt(e[0]*e[0] + e[1]*e[1] + e[2]*e[2]);
  }, idx);
  const n = await page.evaluate(() => window.__scene.fishParams.length);
  // 默认：夜里、灯亮、无萤饵 → 萤影鱼不该现身
  const glowNoBait = await scaleOf(n - 1);
  const setup = await page.evaluate(() => {
    const s = window.__scene;
    const out = {};
    out.condNight = s.fishCond().glowfish;
    // 没有萤火虫 → 挂饵失败
    s.forage.inv.flies = 0; s.forage.inv.gold = 0;
    out.noFlyBait = s.toggleBait();
    // 有萤火虫 + 灯亮 → 挂饵成功，扣一只
    s.forage.inv.flies = 2; s.lantern.on = true; s.lantern.fuel = .5;
    out.baitOk = s.toggleBait();
    out.bait = window.__fishingState.bait;
    out.fliesLeft = s.forage.inv.flies;
    // 灯灭 → 挂上饵也不该算「灯亮」
    s.lantern.on = false;
    out.condLampOff = s.fishCond().glowfish;
    s.lantern.on = true;
    return out;
  });
  await new Promise(r => setTimeout(r, 500));
  const glowBait = await scaleOf(n - 1);
  const rolls = await page.evaluate(() => {
    const s = window.__scene;
    let glow = 0, base = 0;
    for (let i = 0; i < 400; i++){
      const k = s.rollFish(1).kind.name;
      if (k === '萤影鱼') glow++; else base++;
    }
    return { glow, base };
  });
  const drop = await page.evaluate(() => {
    const s = window.__scene;
    // 钓到鱼：萤饵会被吃掉（endFight 里的规则）
    s.fishing.fish = { kind: s.fishKinds[7], weight: 1.0, pull: .5, stamina: 1, surge: .5 };
    window.__scene.fishing.state = 'fight';
    return true;
  });
  await new Promise(r => setTimeout(r, 60));
  console.log(`[4] glowfish   noBait=${glowNoBait.toFixed(3)} withBait=${glowBait.toFixed(3)} setup=${JSON.stringify(setup)} rolls=${JSON.stringify(rolls)}`);
  expect(setup.condNight === true, '晴夜 + 灯亮：glowfish 条件成立');
  expect(setup.noFlyBait === false, '没有萤火虫时挂饵被拒绝');
  expect(setup.baitOk === true && setup.bait === true && setup.fliesLeft === 1, '有萤火虫 + 灯亮 → 挂饵成功并扣 1 只');
  expect(setup.condLampOff === false, '灯灭时 glowfish 条件不成立（灯是钓的装备）');
  expect(glowNoBait < .02, '没挂饵 → 萤影鱼实例不现身');
  expect(glowBait > .05, '挂了饵 → 萤影鱼实例现身');
  expect(rolls.glow >= 3, `夜·灯亮·萤饵应掷出萤影鱼（期望 ~48，实际 ${rolls.glow}）`);
  expect(drop === true, '萤影鱼已入图鉴且饵被吃掉（endFight 规则已执行）');
  expect(errors.length === 0, '萤影鱼场景零报错');
  await page.close();
}

await browser.close();
console.log(fail === 0 ? 'RARE FISH PROBE: ALL PASS' : `RARE FISH PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
