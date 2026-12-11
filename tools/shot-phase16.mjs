// 阶段16 视觉取证：雾天雾隐鳗现身湖心 / 小屋日志面板（含集齐徽章）/ 人物惰性加载首进 FP。
// 每张存 shots/phase16-*.png 供人工/视觉模型核对
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

async function shot(tag, query, fn){
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(`file:///${ROOT}/index.html?${query}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 1200));
  await fn(page);
  await new Promise(r => setTimeout(r, 500));
  const b64 = await page.screenshot({ encoding: 'base64' });
  writeFileSync(`${ROOT}/shots/${tag}.png`, Buffer.from(b64, 'base64'));
  console.log(`${tag}: errors=${errors.length}${errors.length ? ' ' + errors.slice(0, 2).join(' | ') : ''}`);
  await page.close();
}

/* 雾湖机位：南岸偏东俯视湖面（雾隐鳗在 a≈2.3 半径 ~.52 巡游，湖心开阔水） */
const orbitFogLake = (page) => page.evaluate(() => {
  const s = window.__scene;
  s.camera.position.set(6.5, 6.8, 19.5);
  s.orbit.target.set(2.5, .4, 13.5);
  s.orbit.update();
});

// 1) 雾天：湖面雾霭 + 雾隐鳗现身（灰绿大鱼在南片开阔水）
await shot('phase16-fog-eel', 'day=1&fog=1&rain=0&envoff=1&nolock=1&pr=1', async (page) => {
  await orbitFogLake(page);
  await new Promise(r => setTimeout(r, 1500));   // 让鱼游进视野
});

// 2) 小屋日志面板（塞图鉴数据 + 采集/点火痕迹 → 第 N 天/鱼获/采集/烤食/炉火 + 湖主徽章）
await shot('phase16-journal-panel', 'day=1&fog=0&rain=0&envoff=1&nolock=1&pr=1', async (page) => {
  await page.evaluate(() => {
    const s = window.__scene;
    localStorage.removeItem('jc-journal-v1');
    const rec = {};
    for (const k of s.fishKinds) rec[k.name] = { n: 1, best: 1.0 };
    localStorage.setItem('jc-fishing-v1', JSON.stringify(rec));
    location.reload();
  });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 800));
  await page.evaluate(() => {
    const s = window.__scene;
    s.collectForage(s.forage.items.find(i => i.type === 'wood' && !i.hidden));
    s.journal.days = 4; s.journal.fires = 2;        // 造点历史痕迹供面板展示
    s.journalToggle();
  });
});

// 3) 人物惰性加载：启动时 avatar=null，enterFP 后解码完成、肩后相机带头可见
await shot('phase16-avatar-lazy', 'day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1', async (page) => {
  const atBoot = await page.evaluate(() => window.__scene.fp.avatar === null);
  console.log(`   (lazy boot avatar=null: ${atBoot})`);
  await page.evaluate(() => window.__scene.enterFP());
  await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 90000 });
  await new Promise(r => setTimeout(r, 1200));
});

await browser.close();
console.log('shots written');
