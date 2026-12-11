// 浆果可见性探针：统计布置 / 计算屏幕投影尺寸 / 近景取证截图
// 用法：node tools/probe-berry.mjs before|after
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const TAG = process.argv[2] || 'before';
const NIGHT = process.argv[3] === 'night';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
         '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=${NIGHT ? 0 : 1}&fog=0&envoff=1&nolock=1&pr=1&view=fp`,
  { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__READY === true', { timeout: 40000 });
await new Promise(r => setTimeout(r, 2500));

/* --- 1. 布置数据 --- */
const stats = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  const b = f.items.filter(i => i.type === 'berry');
  return {
    total: f.items.length,
    berry: b.length,
    hidden: b.filter(i => i.hidden).length,
    wHidden: b.filter(i => i.wHidden).length,
    dryDays: s.weatherMem?.dryDays,
    pos: b.slice(0, 4).map(i => ({ x: +i.x.toFixed(2), y: +i.y.toFixed(2), z: +i.z.toFixed(2) })),
    scale: b.slice(0, 4).map(i => +i.base.elements[0].toFixed(2)),
  };
});
console.log('[1] berry stats', JSON.stringify(stats));

/* --- 2. 屏幕投影：把浆果丛最高点投到 NDC，量像素高 --- */
const proj = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  const cam = s.camera;
  const out = [];
  const b = f.items.filter(i => i.type === 'berry');
  for (const it of b.slice(0, 5)){
    // 站到浆果前 2.2m，正对它
    const back = 2.2;
    const dx = 1, dz = 0;                       // 从 +x 侧靠近
    const px = it.x + back, pz = it.z;
    s.fp.pos.set(px, 0, pz);
    s.fp.yaw = Math.atan2(-(it.x - px), -(it.z - pz));
    s.fp.pitch = -0.42;
    cam.position.set(px, s.terrainH ? s.terrainH(px, pz) + 1.66 : 1.66, pz);
    cam.rotation.set(0, 0, 0);
    cam.rotateY(s.fp.yaw); cam.rotateX(s.fp.pitch);
    cam.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const top = new THREE.Vector3(it.x, it.y + 0.92, it.z).project(cam);
    const bot = new THREE.Vector3(it.x, it.y, it.z).project(cam);
    out.push({ px: +px.toFixed(1), pz: +pz.toFixed(1), ndcX: +top.x.toFixed(2), ndcY: +top.y.toFixed(2),
               pxHeight: Math.round(Math.abs(top.y - bot.y) * 788 / 2) });
  }
  return out;
});
console.log('[2] projected height (px @788p, 2.2m):', JSON.stringify(proj));

/* --- 3. 近景截图 --- */
const shots = [];
for (let k = 0; k < 3; k++){
  const p = proj[k];
  if (!p) break;
  await page.evaluate((p) => {
    const s = window.__scene;
    s.fp.pos.set(p.px, 0, p.pz);
    s.fp.yaw = Math.atan2(-(p.bx ?? 0), 0);
  }, p);
  // 重新用真实目标角度（evaluate 内重算，避免上面占位）
  await page.evaluate((idx) => {
    const s = window.__scene, f = s.forage;
    const it = f.items.filter(i => i.type === 'berry')[idx];
    const back = 2.6, side = 0.5;
    const px = it.x + back, pz = it.z + side;
    s.fp.pos.set(px, 0, pz);
    s.fp.yaw = Math.atan2(-(it.x - px), -(it.z - pz));
    s.fp.pitch = -0.16;
    s.fp.dist = 0.01;                      // 贴眼高：camD < .5 自动隐藏人物，纯第一人称取证
  }, k);
  await new Promise(r => setTimeout(r, 900));
  const file = `${ROOT}/shots/berry-${TAG}-${NIGHT ? 'night' : 'day'}-${k}.png`;
  await page.screenshot({ path: file });
  shots.push(file);
}
console.log('[3] shots:', shots.join(' '));

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await page.close();
await browser.close();
