// 阶段17 视觉取证：夜景萤火虫 / 采集物高亮光点 / 靠近聚焦 / 灯笼耐久条
// 每个场景用独立页面，避免前一个场景改过的 day/lantern 状态串味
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
  await new Promise(r => setTimeout(r, 1700));
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (errs.length) console.log(`ERR(${name})`, errs.slice(0, 3));
  await page.close();
  console.log('shot', name);
}

/* 1. 夜·湖畔开阔处：朝湖面看，多只萤火虫 */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase17-night-flies', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 600));
  s.fp.pos.set(2.5, 0, 9.0);
  s.fp.yaw = Math.atan2(-(s.LAKE.x - 2.5), -(s.LAKE.z - 9.0));
  s.fp.pitch = -.02;
});

/* 2. 昼·柴火旁：看聚焦光环 */
await shoot('day=1&fog=0&envoff=1&nolock=1&pr=1', 'phase17-day-wood-focus', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 500));
  const it = s.forage.items.find(i => i.type === 'wood' && !i.hidden &&
    !s.fishSpots.some(sp => Math.hypot(i.x - sp.x, i.z - sp.z) < 2.2) &&
    !s.forage.items.some(o => o !== i && !o.hidden && Math.hypot(o.x - i.x, o.z - i.z) < 3.4));
  s.fp.pos.set(it.x + .9, 0, it.z + .9);
  s.fp.yaw = Math.atan2(-(it.x - (it.x + .9)), -(it.z - (it.z + .9)));
  s.fp.pitch = -.42;
});

/* 3. 灯笼耐久条：站到门边灯笼下，砍到 20%（红条） */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase17-lamp-gauge', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 500));
  s.fp.pos.set(1.2, 0, 5.4);
  s.fp.yaw = Math.atan2(-(.95 - 1.2), -(4.1 - 5.4));
  s.fp.pitch = .34;
  s.lantern.fuel = .2; s.lantern.on = true;
});

/* 4. 夜·蘑菇林间：低角度看光点在林子里指路 */
await shoot('day=0&fog=0&envoff=1&nolock=1&pr=1', 'phase17-night-mushroom', async () => {
  const s = window.__scene;
  s.enterFP();
  await new Promise(r => setTimeout(r, 500));
  const it = s.forage.items.find(i => i.type === 'mushroom' && !i.hidden);
  s.fp.pos.set(it.x + 2.2, 0, it.z + 2.6);
  s.fp.yaw = Math.atan2(-(it.x - (it.x + 2.2)), -(it.z - (it.z + 2.6)));
  s.fp.pitch = -.16;
});

await browser.close();
console.log('SHOTS DONE');
