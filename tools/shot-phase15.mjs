// 阶段15 视觉取证：栈桥（昼/月夜）、雨天雨鲤、采集背包、壁炉燃料。
// 每张存 shots/phase15-*.png 供人工/视觉模型核对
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

/* 环绕机位对准栈桥 */
const orbitDock = (page) => page.evaluate(() => {
  const s = window.__scene;
  s.camera.position.set(1.5, 5.2, 17.5);
  s.orbit.target.set(5.6, .6, 12.6);
  s.orbit.update();
});

// 1) 白天栈桥全貌（桩柱/护栏/引坡/旗杆）
await shot('phase15-dock-day', 'day=1&fog=0&envoff=1&nolock=1&pr=1', async (page) => {
  await orbitDock(page);
  await new Promise(r => setTimeout(r, 800));
});

// 2) 晴夜栈桥：月影鱼现身水面 + 月光碎光
await shot('phase15-dock-night', 'day=0&fog=0&envoff=1&nolock=1&pr=1', async (page) => {
  await orbitDock(page);
  await new Promise(r => setTimeout(r, 1200));
});

// 3) 雨天：雨鲤现身 + 雨丝
await shot('phase15-rain-koi', 'day=1&rain=1&envoff=1&nolock=1&pr=1', async (page) => {
  await orbitDock(page);
  await new Promise(r => setTimeout(r, 1200));
});

// 4) 第一人称站在栈桥水端（钓位 #3），看湖面/旗杆
await shot('phase15-fp-dock-end', 'day=0&fog=0&envoff=1&nolock=1&pr=1', async (page) => {
  await page.evaluate(() => {
    const s = window.__scene;
    s.enterFP();
    const sp = s.fishSpots[3];
    s.fp.pos.set(sp.x, 0, sp.z);
    s.fp.yaw = sp.yaw; s.fp.pitch = -.12;
  });
  await new Promise(r => setTimeout(r, 900));
});

// 5) 采集：第一人称站到浆果丛旁，采一件 → 背包 chip 可见
await shot('phase15-forage-berry', 'day=1&fog=0&envoff=1&nolock=1&pr=1', async (page) => {
  await page.evaluate(() => {
    const s = window.__scene;
    s.enterFP();
    localStorage.removeItem('jc-forage-v1');
    const f = s.forage;
    const it = f.items.find(i => i.type === 'berry' && !i.hidden);
    s.fp.pos.set(it.x, 0, it.z);
    s.fp.yaw = Math.PI; s.fp.pitch = -.2;
    s.collectForage(it);
  });
  await new Promise(r => setTimeout(r, 900));
});

// 6) 壁炉：屋内点燃、燃料条语境（火苗/炭红/炊烟）
await shot('phase15-fire-burning', 'day=0&fog=0&envoff=1&nolock=1&pr=1', async (page) => {
  await page.evaluate(() => {
    const s = window.__scene;
    s.enterFP();
    s.fp.pos.set(0.4, 0, -0.4);
    s.fp.yaw = Math.PI * .85; s.fp.pitch = .05;
    const fs = s.__fireState ? null : null;
  });
  await new Promise(r => setTimeout(r, 900));
});

await browser.close();
console.log('shots written');
