import puppeteer from 'puppeteer-core';
const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
const calls = () => page.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res(window.__perf.sceneCalls)))));
console.log('base =', await calls());
const r = await page.evaluate(async () => {
  const s = window.__scene, f = s.forage;
  const dock = s.dock, LAKE = s.LAKE;
  const L = dock.rIn - dock.rOut;
  const cx = LAKE.x + dock.ca * (dock.rOut + L / 2), cz = LAKE.z + dock.sa * (dock.rOut + L / 2);
  const c = new s.THREE.Vector3(cx, dock.deckY, cz);
  const dockMeshes = [];
  s.scene.traverse(o => {
    if (o.isMesh && o.position && o.position.distanceTo(c) < .8) dockMeshes.push(o);
  });
  // 1) 只藏 forage
  for (const im of f.im) im.visible = false;
  await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
  const noForage = window.__perf.sceneCalls;
  // 2) 再藏栈桥
  for (const m of dockMeshes) m.visible = false;
  await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
  const noDockForage = window.__perf.sceneCalls;
  for (const im of f.im) im.visible = true;
  for (const m of dockMeshes) m.visible = true;
  await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
  const restored = window.__perf.sceneCalls;
  return { dockMeshes: dockMeshes.length, noForage, noDockForage, restored };
});
console.log(JSON.stringify(r));
await browser.close();
