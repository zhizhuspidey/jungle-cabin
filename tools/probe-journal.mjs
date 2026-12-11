// 阶段16 小屋日志探针：天数（黎明+1）/ 累计采集 / 点火次数 / 图鉴集齐庆祝（只播一次）/
// J 键面板 / localStorage 持久化 / 鱼获统计从图鉴派生。退出码 0 = 全过
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
    '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };

const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

const QUERY = 'day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1';
await page.goto(`file:///${ROOT}/index.html?${QUERY}`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

/* 清档重开，保证断言可复现 */
await page.evaluate(() => {
  localStorage.removeItem('jc-journal-v1');
  localStorage.removeItem('jc-fishing-v1');
  localStorage.removeItem('jc-forage-v1');
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

// [0] 初始态：天数 1、采集 0、点火 0、未庆祝
const j0 = await page.evaluate(() => {
  const j = window.__scene.journal;
  return { days: j.days, wood: j.forage.wood, fires: j.fires, celebrated: j.celebrated,
           panelOn: document.getElementById('journal').classList.contains('on') };
});
console.log('[0] initial:', JSON.stringify(j0));
expect(j0.days === 1, '初始第 1 天');
expect(j0.wood === 0 && j0.fires === 0 && j0.celebrated === false, '初始累计归零');
expect(j0.panelOn === false, '日志面板默认收起（J 键打开）');

// [1] J 键开合
await page.keyboard.press('KeyJ');
const on1 = await page.evaluate(() => document.getElementById('journal').classList.contains('on'));
await page.keyboard.press('KeyJ');
const on2 = await page.evaluate(() => document.getElementById('journal').classList.contains('on'));
console.log('[1] J toggle:', { on1, on2 });
expect(on1 === true, 'J 键打开日志面板');
expect(on2 === false, 'J 键再按收起');

// [2] 天数：envoff 冻结了调度，直接驱动 dayNightApply —— 黎明（翻到白天）才 +1
const j2 = await page.evaluate(() => {
  const s = window.__scene;
  s.dayNightApply();   // 当前 day=0（夜）→ 翻白天：第 2 天
  s.dayNightApply();   // 翻夜：天数不动
  const mid = s.journal.days;
  s.dayNightApply();   // 再黎明：第 3 天
  return { mid, days: s.journal.days, target: s.TARGET.day };
});
console.log('[2] days:', JSON.stringify(j2));
expect(j2.mid === 2, '第一次黎明 +1 天（第 2 天）');
expect(j2.days === 3, '夜晚翻转不加天数、第二次黎明 +1（第 3 天）');
expect(j2.target === 1, '最后一次翻到白天');

// [3] 累计采集：采 3 根柴火 → 日志累计 3（背包同步 3）
const j3 = await page.evaluate(() => {
  const s = window.__scene;
  const items = s.forage.items.filter(i => i.type === 'wood' && !i.hidden).slice(0, 3);
  for (const it of items) s.collectForage(it);
  return { wood: s.journal.forage.wood, bag: s.forage.inv.wood, bagWood: document.getElementById('bagWood').textContent };
});
console.log('[3] forage:', JSON.stringify(j3));
expect(j3.wood === 3, '日志累计采集 3 根柴火');
expect(j3.bag === 3, '背包同步 3');

// [4] 点火次数：熄火态点火 2 次（中间添柴不重复计数）
const j4 = await page.evaluate(() => {
  const s = window.__scene, fs = window.__fireState;
  fs.on = false; s.toggleFire();            // 燃料 >.06 → 点燃（fires +1）
  const mid = s.journal.fires;
  fs.on = false; s.toggleFire();            // 再熄再点（fires +1）
  return { mid, fires: s.journal.fires };
});
console.log('[4] fires:', JSON.stringify(j4));
expect(j4.mid === 1, '首次点火 +1');
expect(j4.fires === 2, '二次点火 +1（共 2）');

// [5] 图鉴集齐庆祝：塞满 7 种图鉴 → milestones 返回 true 一次；面板出现「湖主」徽章
const j5 = await page.evaluate(() => {
  const s = window.__scene;
  const rec = {};
  for (const k of s.fishKinds) rec[k.name] = { n: 1, best: 1.0 };
  localStorage.setItem('jc-fishing-v1', JSON.stringify(rec));
  const first = s.journalMilestones();      // 集齐 → 庆祝一次
  const second = s.journalMilestones();     // 已庆祝 → 不再触发
  const panel = document.getElementById('journal');
  if (!panel.classList.contains('on')) s.journalToggle();   // 打开（开时自动 renderJournal）
  const panelHtml = document.getElementById('jlist').innerHTML;
  if (panel.classList.contains('on')) s.journalToggle();   // 复原收起，避免影响后续断言
  return { first, second, celebrated: s.journal.celebrated,
           badge: panelHtml.includes('雾湖之主'), text: document.getElementById('jlist').textContent };
});
console.log('[5] milestone:', JSON.stringify(j5));
expect(j5.first === true, '图鉴集齐：首次 milestones 触发庆祝');
expect(j5.second === false, '已庆祝过：不再重复触发');
expect(j5.celebrated === true, 'celebrated 标志为 true（已落盘）');
expect(j5.badge, '日志面板出现「图鉴集齐 · 湖主」徽章');
expect(j5.text.includes('8/8'), '面板鱼获行显示 8/8 种（阶段18 加萤影鱼）');

// [6] 鱼获统计派生自图鉴（只清图鉴 → 面板 0/7 种；天数等日志自身数据不受影响）
const j6 = await page.evaluate(() => {
  const s = window.__scene;
  localStorage.removeItem('jc-fishing-v1');
  const panel = document.getElementById('journal');
  if (!panel.classList.contains('on')) s.journalToggle();
  const t = document.getElementById('jlist').textContent;
  const out = { days: t.includes('第 3 天'), fish: t.includes('0/8 种') };
  if (panel.classList.contains('on')) s.journalToggle();
  return out;
});
console.log('[6] derived:', JSON.stringify(j6));
expect(j6.days, '天数 3 保持（清图鉴不影响日志自身数据）');
expect(j6.fish, '鱼获行派生自图鉴：清档后 0/8 种');

// [7] 持久化：整页重载后天数/采集/点火/庆祝全部保留
await page.reload({ waitUntil: 'load' });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
const j7 = await page.evaluate(() => {
  const j = window.__scene.journal;
  return { days: j.days, wood: j.forage.wood, fires: j.fires, celebrated: j.celebrated };
});
console.log('[7] after reload:', JSON.stringify(j7));
expect(j7.days === 3 && j7.wood === 3 && j7.fires === 2 && j7.celebrated === true, '重载后日志全量保留（localStorage）');

expect(errors.length === 0, '零页面报错');
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await browser.close();
console.log(fail === 0 ? 'JOURNAL PROBE: ALL PASS' : `JOURNAL PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
