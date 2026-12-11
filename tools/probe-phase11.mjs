// 阶段十一互动探针：门廊长凳落座 / 灯笼开关 / 水面涟漪（退出码 0=全过）
import puppeteer from 'puppeteer-core';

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
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await new Promise(r => setTimeout(r, 1500));

const clickAt = (wx, wy, wz) => page.evaluate(([wx, wy, wz]) => {
  const v = new window.__scene.THREE.Vector3(wx, wy, wz).project(window.__scene.camera);
  return { x: Math.round((v.x * .5 + .5) * innerWidth), y: Math.round((-v.y * .5 + .5) * innerHeight) };
}, [wx, wy, wz]);

let fail = 0;

// === 1) 水面涟漪：直接调用 tryWaterAt 验证函数逻辑 ===
// 阶段16 修复：湖改湖盆后 water 网格是圆心在原点的大圆盘（原探针投影 water.position=原点，
// 射线命中近岸地形生成不了涟漪）；改为取一次真实命中点：从相机向开阔湖心投点。
// 另：#dock 栏目已在阶段14 随被动环境一起移除，element 守卫后不再崩溃。
const sWater = await page.evaluate(() => {
  const s = window.__scene;
  const lake = s.LAKE;
  window.__lockCam = true;   // 挡住 orbit.update() 每帧夺回相机（与 verify --lock 同机制）
  // 相机摆在南岸高处看向湖心，把 (LAKE.x, WATER_Y+.02, LAKE.z+2) 投上屏（湖心开阔水）
  s.camera.position.set(lake.x, 7.5, lake.z + 14);
  s.camera.lookAt(lake.x, s.WATER_Y, lake.z);
  s.camera.updateMatrixWorld(true);   // lookAt 后必须手动更新，否则 project() 用的是上一帧矩阵
  const v = new s.THREE.Vector3(lake.x, s.WATER_Y + .02, lake.z + 2).project(s.camera);
  return { x: Math.round((v.x * .5 + .5) * innerWidth), y: Math.round((-v.y * .5 + .5) * innerHeight) };
});
// 先清空涟漪，再直接调用 tryWaterAt
await page.evaluate(() => { window.__scene.ripples.forEach(r => { r.userData.age = -1; r.visible = false; }); });
await page.evaluate(([x, y]) => { window.__scene.tryWaterAt(x, y, null); }, [sWater.x, sWater.y]);
await new Promise(r => setTimeout(r, 200));
const rippleCount = await page.evaluate(() => window.__scene.ripples.filter(r => r.userData.age >= 0).length);
console.log('[1] water ripple (direct)  screen=', JSON.stringify(sWater), 'active=', rippleCount);
if (rippleCount < 1) { console.log('FAIL: tryWaterAt 直接调用未生成涟漪'); fail++; }

// 再验证真实点击链路：清空后把可能拦截点击的 UI 藏起来（#dock 已在阶段14 移除，加守卫）
await page.evaluate(() => { window.__scene.ripples.forEach(r => { r.userData.age = -1; r.visible = false; }); });
await page.evaluate(() => {
  for (const id of ['dock', 'hint', 'journal']){
    const n = document.getElementById(id);
    if (n) n.style.display = 'none';
  }
});
await page.mouse.click(sWater.x, sWater.y);
await new Promise(r => setTimeout(r, 200));
const rippleCount2 = await page.evaluate(() => window.__scene.ripples.filter(r => r.userData.age >= 0).length);
console.log('[1b] water ripple (click)   active=', rippleCount2);
if (rippleCount2 < 1) { console.log('FAIL: 鼠标点击未生成涟漪（检查 pointerup 链路）'); fail++; }
await page.evaluate(() => {
  for (const id of ['dock', 'hint', 'journal']){
    const n = document.getElementById(id);
    if (n) n.style.display = '';
  }
  window.__lockCam = false;   // 恢复 orbit 相机（后续灯笼/长凳走默认机位）
});
await new Promise(r => setTimeout(r, 2000));

// === 2) 灯笼开关：点击门边灯笼 → __lanternState.on 翻转 ===
const lanPos = await page.evaluate(() => {
  const c = window.__scene.cabin;
  return c.userData.lanternPos ? [c.userData.lanternPos.x, c.userData.lanternPos.y, c.userData.lanternPos.z] : null;
});
if (lanPos){
  const sLantern = await clickAt(lanPos[0], lanPos[1], lanPos[2]);
  const before = await page.evaluate(() => window.__lanternState.on);
  await page.mouse.click(sLantern.x, sLantern.y);
  await new Promise(r => setTimeout(r, 300));
  const after1 = await page.evaluate(() => window.__lanternState.on);
  await page.mouse.click(sLantern.x, sLantern.y);
  await new Promise(r => setTimeout(r, 300));
  const after2 = await page.evaluate(() => window.__lanternState.on);
  console.log('[2] lantern toggle screen=', JSON.stringify(sLantern), 'before=', before, 'after1=', after1, 'after2=', after2);
  if (before === after1) { console.log('FAIL: 灯笼第一次点击未翻转'); fail++; }
  if (after2 === after1) { console.log('FAIL: 灯笼第二次点击未翻转'); fail++; }
  await page.evaluate(() => { if (!window.__lanternState.on) window.__lanternState.on = true; });
} else {
  console.log('FAIL: 未找到灯笼位置'); fail++;
}

// === 3) 门廊长凳落座：第一人称走到长凳正前方，点击长凳 → 坐下（视高 1.32）===
await page.evaluate(() => window.__scene.enterFP());   // dock 按钮已移除
await new Promise(r => setTimeout(r, 1000));
// 长凳在 (HX+1.75=4.75, HZ+1.0=4.6)；相机放到长凳正前方，俯角加大让椅面入画
await page.evaluate(() => {
  window.__scene.fp.pos.set(4.75, 0, 5.7);
  window.__scene.fp.yaw = 0;   // 默认朝 -z，长凳在 z=4.6（前方）
  window.__scene.fp.pitch = -.75;   // 椅面在地面，需大幅俯视才能入画
});
await new Promise(r => setTimeout(r, 800));
const benchPt = [4.75, .56, 4.6];
const sBench = await clickAt(benchPt[0], benchPt[1], benchPt[2]);
console.log('[3] bench screen=', JSON.stringify(sBench));
await page.mouse.click(sBench.x, sBench.y);
await new Promise(r => setTimeout(r, 1500));
const camSit = await page.evaluate(() => JSON.stringify(window.__scene.camera.position));
console.log('    cam after sit:', camSit);
const pSit = JSON.parse(camSit);
if (!(pSit.y > 1.1 && pSit.y < 1.55)) { console.log('FAIL: 长凳落座视高不对（期望≈1.32，实际', pSit.y.toFixed(2), '）'); fail++; }

// 坐着按 W → 起身
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 300));
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 1200));
const camStand = await page.evaluate(() => JSON.stringify(window.__scene.camera.position));
console.log('[4] cam after stand:', camStand);
const pStand = JSON.parse(camStand);
if (!(pStand.y > 1.5)) { console.log('FAIL: 长凳起身视高不对（期望≈1.66+，实际', pStand.y.toFixed(2), '）'); fail++; }

await browser.close();
if (errors.length) { console.log('PAGE ERRORS:', errors.slice(0, 5)); fail++; }
console.log(fail === 0 ? 'PHASE11 INTERACT PROBE: ALL PASS' : `PHASE11 INTERACT PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
