// 钓鱼视觉取证：第一人称站在钓位、抛竿/对抗/夜景各拍一张，供人工或视觉模型核对
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

async function run(tag, extra, fn){
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1${extra}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除
  await new Promise(r => setTimeout(r, 900));
  await fn(page);
  const b64 = await page.screenshot({ encoding: 'base64' });
  writeFileSync(`${ROOT}/shots/${tag}.png`, Buffer.from(b64, 'base64'));
  console.log(`${tag}: errors=${errors.length}`);
  if (errors.length) console.log('  ', errors.slice(0, 3));
  await page.close();
}

const goSpot = async (page, i = 0) => {
  await page.evaluate((i) => {
    const s = window.__fishSpots[i];
    window.__scene.fp.pos.set(s.x, 0, s.z);
    window.__scene.fp.yaw = s.yaw;
    window.__scene.fp.pitch = -.10;
  }, i);
  await new Promise(r => setTimeout(r, 700));
};
const waitState = (page, t, timeout = 8000) => page.waitForFunction(
  (x) => window.__fishingState.state === x, { timeout }, t);

// 1) 站在钓位、看向河面（未抛竿）
await run('fish-a-spot', '', async (page) => { await goSpot(page); });

// 2) 抛竿后浮漂在水面
await run('fish-b-float', '', async (page) => {
  await goSpot(page);
  await page.keyboard.press('KeyE');
  await waitState(page, 'float');
  await new Promise(r => setTimeout(r, 600));
});

// 3) 咬钩 + 张力对抗（UI 可见）
await run('fish-c-fight', '', async (page) => {
  await goSpot(page);
  await page.keyboard.press('KeyE');
  await waitState(page, 'float');
  await page.evaluate(() => { const F = window.__fishingState; F.t = 0; F.biteAt = .2; });
  await waitState(page, 'bite');
  await page.keyboard.down('Space');
  await waitState(page, 'fight');
  await new Promise(r => setTimeout(r, 700));
  await page.keyboard.up('Space');
  await new Promise(r => setTimeout(r, 150));
});

// 4) 夜里钓位（灯笼/月光下的河面）
await run('fish-d-night', '&day=0', async (page) => {
  await goSpot(page, 1);
  await page.keyboard.press('KeyE');
  await waitState(page, 'float');
  await new Promise(r => setTimeout(r, 600));
});

// 5) 高质量档（planar 倒影）下的钓鱼——检查倒影里没有插半截鱼竿
await run('fish-e-high', '&q=high', async (page) => {
  await goSpot(page);
  await page.keyboard.press('KeyE');
  await waitState(page, 'float');
  await new Promise(r => setTimeout(r, 800));
});

await browser.close();
console.log('shots written');