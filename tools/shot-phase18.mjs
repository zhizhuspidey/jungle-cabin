// 阶段18 视觉取证：金萤夜景 / 萤脂灯升级卡 / 萤影鱼现身 / 徽章墙
// 每个场景独立页面，避免前一场景改过的 day/lantern/flies 状态串味
import puppeteer from 'puppeteer-core';
const ROOT = 'D:/projects/jungle-cabin';
const OUT = `${ROOT}/shots`;
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

async function shoot(q, name, setup){
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  await page.goto(`file:///${ROOT}/index.html?${q}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 25000 });
  await new Promise(r => setTimeout(r, 900));
  await page.evaluate(setup);
  await new Promise(r => setTimeout(r, 1800));
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (errs.length) console.log(`ERR(${name})`, errs.slice(0, 3));
  await page.close();
  console.log('shot', name);
}

/* 1. 夜·湖畔：金萤（更金更大）与普通萤同框 */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase18-night-gold-flies', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 600));
  const g = s.flies.list.find(f => f.gold && !f.caught && f.wx !== undefined);
  s.fp.pos.set(g.wx, 0, g.wz);
  s.fp.yaw = Math.atan2(-(s.LAKE.x - g.wx), -(s.LAKE.z - g.wz));
  s.fp.pitch = -.1;
});

/* 2. 萤脂灯：材料够 → 升级卡在灯笼下淡入（青绿） */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase18-lamp-card', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 400));
  s.forage.inv.flies = 5; s.forage.inv.gold = 1;
  s.renderBag();
  const p = s.cabin.userData.lanternPos;
  s.fp.pos.set(1.4, 0, p.z + 1.1);
  s.fp.yaw = Math.atan2(-(p.x - 1.4), -(p.z - (p.z + 1.1)));
  s.fp.pitch = .30;
});

/* 3. 萤影鱼：夜里灯亮 + 挂萤饵 → 水里的发绿小鱼实例现身（站到栈桥水端，朝它巡游的浅水看） */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase18-glow-fish', async () => {
  const s = window.__scene;
  s.enterFP();
  s.forage.inv.flies = 2;
  s.lantern.on = true; s.lantern.fuel = .8;
  s.toggleBait();
  await new Promise(r => setTimeout(r, 1200));   // 等萤影鱼实例就位
  const m = new s.THREE.Matrix4();
  s.fishes.getMatrixAt(15, m);
  const gx = m.elements[12], gz = m.elements[14];
  const spot = s.fishSpots[3];   // 栈桥水端
  s.fp.pos.set(spot.x, 0, spot.z);
  s.fp.yaw = Math.atan2(-(gx - spot.x), -(gz - spot.z));
  s.fp.pitch = -.08;
});

/* 4. 日志徽章墙：点亮 5 分钟 + 从未见底 + 连抓 3 只 + 萤脂灯 → 5 枚徽章 */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase18-badge-wall', async () => {
  const s = window.__scene;
  const j = s.journal;
  j.litSeconds = 320; j.everDry = false; j.maxStreak = 3;
  j.soloLit = true; j.lampTier = 2; j.goldFlies = 1;
  s.syncBadges();
  s.lantern.tier = 2; s.applyLanternLook();
  s.journalToggle();
});

await browser.close();
console.log('SHOTS DONE');
