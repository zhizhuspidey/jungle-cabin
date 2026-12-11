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
const r = await page.evaluate(async () => {
  const s = window.__scene, f = s.forage, dock = s.dock, LAKE = s.LAKE;
  const calls = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res(window.__perf.sceneCalls))));
  const L = dock.rIn - dock.rOut;
  const cx = LAKE.x + dock.ca * (dock.rOut + L / 2), cz = LAKE.z + dock.sa * (dock.rOut + L / 2);
  const c = new s.THREE.Vector3(cx, dock.deckY, cz);
  const dockMeshes = [];
  s.scene.traverse(o => { if (o.isMesh && o.position && o.position.distanceTo(c) < .8) dockMeshes.push(o); });
  const out = { base: await calls(), found: dockMeshes.length };
  // 先把 forage 藏掉，只看栈桥
  for (const im of f.im) im.visible = false;
  out.noForage = await calls();
  for (let i = 0; i < dockMeshes.length; i++){
    dockMeshes[i].visible = false;
    out['hideDock' + i] = await calls();
    dockMeshes[i].visible = true;
  }
  // 再试 castShadow=false
  for (let i = 0; i < dockMeshes.length; i++) dockMeshes[i].castShadow = false;
  out.dockNoCast = await calls();
  for (let i = 0; i < dockMeshes.length; i++) dockMeshes[i].castShadow = true;
  for (const im of f.im) im.visible = true;
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
