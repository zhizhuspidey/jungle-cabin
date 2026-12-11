// 第一人称视觉取证：低头看身体 + 平视，确认头部已藏、身体/手在位
// 阶段16：人物惰性加载 —— enterFP 触发解码，等就位再截图
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__scene.enterFP());   // 触发人物惰性加载
await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 90000 });
await new Promise(r => setTimeout(r, 1500));

const shot = async (tag) => {
  const b64 = await page.screenshot({ encoding: 'base64' });
  writeFileSync(`${ROOT}/shots/${tag}.png`, Buffer.from(b64, 'base64'));
  console.log(`${tag}: err=${errors.length}`);
};

// 平视小屋
await shot('avatar-fp-forward');
// 低头看身体（pitch 大幅向下）
await page.evaluate(() => { window.__scene.fp.pitch = -0.9; });
await new Promise(r => setTimeout(r, 500));
await shot('avatar-fp-lookdown');
// 边走边看（walk 动画中低头）
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 900));
await shot('avatar-fp-walk');
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 600));

// 正面视角：按 A 让角色朝 −x 走并松手（heading 保留），再把相机绕到角色面前：
// 角色朝向 H≡−π/2 → 相机 yaw=H（在 +x…即面前 −x 侧，往 +x 回看正脸）
await page.keyboard.down('KeyA');
await new Promise(r => setTimeout(r, 700));
await page.keyboard.up('KeyA');
await page.evaluate(() => { window.__scene.fp.yaw = -Math.PI / 2; window.__scene.fp.pitch = -.05; });
await new Promise(r => setTimeout(r, 600));
await shot('avatar-fp-front');
await browser.close();
console.log('errors:', errors.length ? errors.slice(0, 3) : 'none');
