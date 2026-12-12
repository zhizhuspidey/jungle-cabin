// 阶段15 木栈桥码头探针：甲板几何 / FP 可行走（deck 高度 + 护栏限位 + 水端封闭）
// / 第 4 钓位（栈桥水端）抛竿落湖面。断言式，退出码 0 = 全过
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
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

const r = await page.evaluate(() => {
  const s = window.__scene;
  const { dock, LAKE, WATER_Y, lakeEdge, pondDist, fpGroundY, fpCollide, fishSpots } = s;
  const out = { bad: [] };

  /* --- 栈桥基本几何 --- */
  out.deck = { deckY: +dock.deckY.toFixed(3), rOut: +dock.rOut.toFixed(3), rIn: +dock.rIn.toFixed(3),
               shoreY: +dock.shoreY.toFixed(3), e: +dock.e.toFixed(3) };
  if (!(dock.deckY > WATER_Y + .3)) out.bad.push(`甲板高度 ${dock.deckY} 低于水位 +.3m`);
  if (!(dock.rOut < dock.rIn)) out.bad.push('水端半径 >= 岸端半径，方向反了');
  if (!(dock.rIn - dock.rOut > 4.8)) out.bad.push(`甲板本体长度 ${dock.rIn - dock.rOut}m 太短`);

  // 局部坐标 → 世界
  const toWorld = (rr, ss) => [LAKE.x + dock.ca * rr - dock.sa * ss, LAKE.z + dock.sa * rr + dock.ca * ss];
  const mid = toWorld((dock.rOut + dock.rIn) / 2, 0);

  /* --- fpGroundY：甲板 / 水端下方 / 引坡 / 坡外 --- */
  const deckH = fpGroundY(mid[0], mid[1]);
  const under = toWorld(dock.rOut - .3, 0);
  const underH = fpGroundY(under[0], under[1]);
  const ramp = toWorld(dock.rIn + .6, 0);
  const rampH = fpGroundY(ramp[0], ramp[1]);
  const beyond = toWorld(dock.rIn + 2.2, 0);
  const beyondH = fpGroundY(beyond[0], beyond[1]);
  out.y = { deck: +deckH.toFixed(3), under: +underH.toFixed(3), ramp: +rampH.toFixed(3), beyond: +beyondH.toFixed(3) };
  if (Math.abs(deckH - dock.deckY) > .001) out.bad.push(`甲板 fpGroundY ${deckH} ≠ deckY ${dock.deckY}`);
  if (Math.abs(underH - dock.deckY) > .001) out.bad.push(`水端下方应踏上甲板：${underH}`);
  if (rampH < Math.min(dock.deckY, dock.shoreY) - .05 || rampH > Math.max(dock.deckY, dock.shoreY) + .05)
    out.bad.push(`引坡高度 ${rampH} 不在 [岸地, 甲板] 之间`);
  if (beyondH !== null && Math.abs(beyondH - s.terrainH(beyond[0], beyond[1])) > .001)
    out.bad.push(`引坡外应是自然地形：${beyondH}`);

  /* --- fpCollide：护栏限位 + 水端封闭 --- */
  const side = toWorld((dock.rOut + dock.rIn) / 2, .7);          // 甲板中部偏侧 0.7m → 应收进 0.45
  const [csx, csz] = fpCollide(0, 0, side[0], side[1]);
  const csSide = - (csx - LAKE.x) * dock.sa + (csz - LAKE.z) * dock.ca;
  const waterEnd = toWorld(dock.rOut - .1, 0);                   // 水端外 0.1m（护栏可及区）→ 应被端杆挡回
  const [wx, wz] = fpCollide(0, 0, waterEnd[0], waterEnd[1]);
  const wRr = (wx - LAKE.x) * dock.ca + (wz - LAKE.z) * dock.sa;
  out.clamp = { side: +csSide.toFixed(3), waterEndR: +wRr.toFixed(3) };
  if (Math.abs(Math.abs(csSide) - .45) > .02) out.bad.push(`护栏限位：横向 ${csSide} 应收进 ±0.45`);
  if (wRr < dock.rOut + .1) out.bad.push(`水端封闭：r=${wRr} 应 >= rOut+.18`);

  /* --- 第 4 钓位：站在甲板上、正面 1.2m 是水面 --- */
  const sp = fishSpots[3];
  out.spot3 = { x: +sp.x.toFixed(2), z: +sp.z.toFixed(2), y: +sp.y.toFixed(3), dock: sp.dock };
  if (!sp.dock) out.bad.push('钓位 #3 缺少 dock 标记');
  if (Math.abs(sp.y - dock.deckY) > .001) out.bad.push(`钓位 #3 高度 ${sp.y} ≠ deckY`);
  if (pondDist(sp.x, sp.z) >= lakeEdge(sp.x, sp.z) - .15) out.bad.push('钓位 #3 不在开阔水面');
  const dx = -Math.sin(sp.yaw), dz = -Math.cos(sp.yaw);
  if (!(pondDist(sp.x + dx * 1.2, sp.z + dz * 1.2) < lakeEdge(sp.x + dx * 1.2, sp.z + dz * 1.2) - .1))
    out.bad.push('钓位 #3 正面 1.2m 不是水面');
  return out;
});

console.log(JSON.stringify(r.deck, null, 2));
console.log('fpGroundY :', JSON.stringify(r.y));
console.log('fpCollide :', JSON.stringify(r.clamp));
console.log('spot #3   :', JSON.stringify(r.spot3));

/* --- 抛竿：站到栈桥钓位，E 抛竿 → float → 浮漂落湖面 --- */
await page.evaluate(() => {
  const s = window.__scene;
  s.enterFP();
  const sp = s.fishSpots[3];
  s.fp.pos.set(sp.x, 0, sp.z);
  s.fp.yaw = sp.yaw; s.fp.pitch = -.10;
});
await new Promise(res => setTimeout(res, 700));
await page.keyboard.press('KeyE');
await page.waitForFunction("window.__fishingState.state === 'float'", { timeout: 5000 });
const cast = await page.evaluate(() => {
  const s = window.__scene, F = window.__fishingState;
  return { inLake: s.pondDist(F.bobberTo.x, F.bobberTo.z) < s.lakeEdge(F.bobberTo.x, F.bobberTo.z) - .1,
           y: +F.bobberTo.y.toFixed(2) };
});
console.log('cast      :', JSON.stringify(cast));
if (!cast.inLake) r.bad.push('栈桥抛竿浮漂未落湖面');
await page.keyboard.press('KeyE');   // 收竿

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
if (r.bad.length){ console.log('BAD:'); r.bad.forEach(b => console.log('  -', b)); }
await browser.close();
const fail = r.bad.length + (errors.length ? 1 : 0);
console.log(fail === 0 ? 'DOCK PROBE: ALL PASS' : `DOCK PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
