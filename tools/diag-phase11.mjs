// 归因：列出场景内所有可渲染网格的三角面 / castShadow / 父级，定位增量
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await new Promise(r => setTimeout(r, 2500));

const rows = await page.evaluate(() => {
  const S = window.__scene.scene;
  const out = [];
  S.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    let tri = 0;
    if (o.geometry && o.geometry.index) tri = o.geometry.index.count / 3;
    else if (o.geometry && o.geometry.attributes.position) tri = o.geometry.attributes.position.count / 3;
    const parent = o.parent ? (o.parent.name || o.parent.type) : '-';
    out.push({
      name: o.name || o.type,
      parent,
      inst: o.isInstancedMesh ? o.count : 1,
      tri: Math.round(tri),
      cast: o.castShadow,
      mat: o.material && o.material.type,
    });
  });
  return out;
});

let total = 0;
for (const r of rows){
  const t = r.tri * (r.inst > 1 ? r.inst : 1);
  total += t;
  if (t > 200 || r.cast) console.log(`${r.parent.padEnd(14)} ${r.name.padEnd(16)} inst=${String(r.inst).padStart(4)} tri=${String(r.tri).padStart(6)} x${r.inst}=${String(t).padStart(7)} cast=${r.cast} ${r.mat}`);
}
console.log('\nTOTAL tri (main, visible) =', total);
await browser.close();
