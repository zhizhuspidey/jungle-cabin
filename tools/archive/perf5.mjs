// 材质替换实验：植被从 Standard(PBR) 换成 Lambert(廉价光照)，看能省多少
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }

const meas = () => page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n/2); };
  requestAnimationFrame(tick);
}));

const insts = await page.evaluate(() => {
  const { scene } = window.__scene;
  window.__inst = [];
  scene.traverse(o => { if (o.isInstancedMesh) window.__inst.push(o); });
  return window.__inst.map(o => ({ count: o.count, mat: o.material.type }));
});
console.log('植被实例:', JSON.stringify(insts), '\n');
console.log(`基线  ${(await meas()).toFixed(1)} fps`);

// 换 Lambert，保留贴图/颜色/裁切
await page.evaluate(() => {
  const T = window.__scene.THREE;
  window.__old = [];
  for (const o of window.__inst) {
    window.__old.push([o, o.material]);
    const m = new T.MeshLambertMaterial({
      map: o.material.map || null,
      color: o.material.color.clone(),
      alphaTest: o.material.alphaTest,
      side: o.material.side,
      transparent: o.material.transparent,
      depthWrite: o.material.depthWrite,
      vertexColors: o.material.vertexColors,
      fog: true,
    });
    o.material = m;
  }
});
console.log(`植被换 Lambert  ${(await meas()).toFixed(1)} fps`);

// 再砍一半实例数量
await page.evaluate(() => {
  window.__inst.forEach(o => { o.count = Math.floor(o.count * 0.55); });
});
console.log(`Lambert + 数量减半  ${(await meas()).toFixed(1)} fps`);

await browser.close();