// 性能归因：逐项关闭对象/特性，测各自帧率代价
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<4;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }

// 先给所有对象打标签
await page.evaluate(() => {
  const { scene } = window.__scene;
  let idx = 0;
  window.__objs = [];
  scene.traverse(o => {
    if (o.isInstancedMesh) {
      const n = o.count;
      o.name = `inst-${n}`;
      window.__objs.push(o);
    }
  });
});

const measure = async (label, setup) => {
  await page.evaluate(setup);
  await new Promise(r => setTimeout(r, 300));
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / 2); };
    requestAnimationFrame(tick);
  }));
  console.log(`${label.padEnd(26)} ${fps.toFixed(1)} fps`);
  return fps;
};

const showAll = `window.__objs.forEach(o => o.visible = true);`;
await measure('基线（全开）', showAll);
await measure('关 1500 张叶卡', `window.__objs.filter(o=>o.count===1500).forEach(o=>o.visible=false);`);
await measure('再关 620 张灌木', `window.__objs.filter(o=>o.count===620).forEach(o=>o.visible=false);`);
await measure('再关 300 蕨类', `window.__objs.filter(o=>o.count===300).forEach(o=>o.visible=false);`);
await measure('再关 210 树冠球', `window.__objs.filter(o=>o.count===210).forEach(o=>o.visible=false);`);
await measure('恢复全部 + 关阴影', `window.__objs.forEach(o=>o.visible=true); window.__scene.renderer.shadowMap.enabled=false;`);
await measure('恢复阴影 + 像素比 0.7', `window.__scene.renderer.shadowMap.enabled=true; window.__scene.renderer.setPixelRatio(0.7); window.__scene.renderer.setSize(innerWidth, innerHeight);`);
await measure('像素比 1.0 全部开', `window.__scene.renderer.setPixelRatio(1); window.__scene.renderer.setSize(innerWidth, innerHeight);`);

await browser.close();