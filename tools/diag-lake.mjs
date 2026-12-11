// 湖盆地形断言：湖床低于水位 / 岸台高于水位 / 岸唇拦水 / 外带回归自然地形 /
// 屋旁活动区不落水 / 钓点临水 / 默认机位悬湖上空（开场「隔水望屋」构图锚点）
// 用法：node tools/diag-lake.mjs   （退出码 0 = 全过）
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

const r = await page.evaluate(() => {
  const s = window.__scene;
  const { LAKE, WATER_Y, lakeEdge, pondDist, terrainH, terrainBase, inPond, fishSpots } = s;
  const out = { WATER_Y, LAKE, rings: [], bad: [] };

  // 环湖 32 个方向：床深 / 岸台 / 岸唇 / 外带回归自然
  for (let k = 0; k < 32; k++){
    const a = k / 32 * Math.PI * 2;
    const px = LAKE.x + Math.cos(a), pz = LAKE.z + Math.sin(a);
    const e = lakeEdge(px, pz);
    const bed = terrainH(LAKE.x + Math.cos(a) * e * .3, LAKE.z + Math.sin(a) * e * .3); // 湖心侧深水床
    const bank = terrainH(LAKE.x + Math.cos(a) * (e + .12), LAKE.z + Math.sin(a) * (e + .12));  // 岸台
    const lip  = terrainH(LAKE.x + Math.cos(a) * (e + .35), LAKE.z + Math.sin(a) * (e + .35));  // 岸唇
    const op   = LAKE.x + Math.cos(a) * (e + 3.6), oz = LAKE.z + Math.sin(a) * (e + 3.6);
    const outer = terrainH(op, oz);
    const row = { a: +(a).toFixed(2), e: +e.toFixed(2),
      bed: +bed.toFixed(2), bank: +bank.toFixed(2), lip: +lip.toFixed(2),
      outerD: +(outer - terrainBase(op, oz)).toFixed(3) };
    out.rings.push(row);
    if (bed > WATER_Y - .45) out.bad.push(`a=${row.a} 湖床 ${bed} 未低于水位 ${WATER_Y}`);
    if (bank < WATER_Y + .02) out.bad.push(`a=${row.a} 岸台 ${bank} 低于水面 ${WATER_Y}`);
    if (lip < WATER_Y + .02) out.bad.push(`a=${row.a} 岸唇 ${lip} 低于水位，会漫岸`);
    if (Math.abs(row.outerD) > .06) out.bad.push(`a=${row.a} 外带未回归自然地形（偏差 ${row.outerD}）`);
  }

  // 屋旁活动区不落水：门廊长凳两坐点 / 台阶 / 踏石小径三点 / 门廊前 / 柴堆
  const HX = 3.0, HZ = 3.6;
  const dry = [
    [HX + 1.75, HZ + 1.0], [HX + 1.75 - .9, HZ + 1.0],   // 门廊长凳
    [0.8, 6.8],                                           // 台阶
    [0.3, 9], [0.3, 14], [0.3, 19],                       // 踏石小径
    [0, 5], [1.5, 3],                                     // 门廊前
    [-HX - 1.45, HZ + .75],                               // 柴堆
  ];
  out.dry = dry.map(([x, z]) => ({ x, z, h: +terrainH(x, z).toFixed(3), water: inPond(x, z, 0) }));
  for (const d of out.dry) if (d.water) out.bad.push(`活动区 ${d.x},${d.z} 落入湖盆`);

  // 钓点：岸上 3 个站位在岸、正面 1.2m 内是水面；#3 是木栈桥水端（站甲板上，阶段15 新增）
  out.spots = fishSpots.map(sp => {
    const dx = -Math.sin(sp.yaw), dz = -Math.cos(sp.yaw);
    const px = sp.x + dx * 1.2, pz = sp.z + dz * 1.2;
    return { x: +sp.x.toFixed(2), z: +sp.z.toFixed(2), y: +sp.y.toFixed(2),
      dock: !!sp.dock, dry: sp.dock ? true : !inPond(sp.x, sp.z, 0),
      ahead: pondDist(px, pz) < lakeEdge(px, pz) - .05 };
  });
  out.spots.forEach((sp, i) => {
    if (!sp.dry) out.bad.push(`钓点${i} (${sp.x},${sp.z}) 站位在水里`);
    if (!sp.ahead) out.bad.push(`钓点${i} (${sp.x},${sp.z}) 正面 1.2m 不是水面`);
    if (sp.dock && Math.abs(sp.y - s.dock.deckY) > .01)
      out.bad.push(`钓点${i} 栈桥站位高度 ${sp.y} ≠ 甲板 ${s.dock.deckY}`);
  });

  // 默认机位悬湖上空（第三人称 hero 构图锚点）
  out.camOverLake = pondDist(11.6, 14.8) < lakeEdge(11.6, 14.8);
  if (!out.camOverLake) out.bad.push('默认机位 (11.6,14.8) 不在湖面上空，开场构图失效');
  return out;
});

console.log(`WATER_Y = ${r.WATER_Y}  LAKE = ${JSON.stringify(r.LAKE)}`);
for (const row of r.rings.filter((_, i) => i % 4 === 0)) console.log(JSON.stringify(row));
console.log('dry spots :', r.dry.map(d => `${d.water ? '✗' : '✓'}(${d.x},${d.z})`).join(' '));
console.log('fish spots:', r.spots.map((d, i) => `#${i} dry=${d.dry} ahead=${d.ahead} (${d.x},${d.z})`).join('  '));
console.log('camera over lake:', r.camOverLake);
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
if (r.bad.length){ console.log('BAD:'); r.bad.forEach(b => console.log('  -', b)); }
await browser.close();
const fail = r.bad.length || errors.length;
console.log(fail === 0 ? 'LAKE DIAG: ALL PASS' : `LAKE DIAG: ${fail} PROBLEM(S)`);
process.exit(fail === 0 ? 0 : 1);
