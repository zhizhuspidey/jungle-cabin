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
  for (const im of f.im) im.visible = false;
  const out = { noForage: await calls() };
  // 找到 sun（主平行/聚光）与 fireLight
  const lights = [];
  s.scene.traverse(o => { if (o.isLight && o.castShadow) lights.push({ t: o.type, n: o.name, d: o.distance }); });
  out.shadowLights = lights;
  // 逐个关阴影光
  const outCosts = [];
  for (let i = 0; i < lights.length; i++){
    const l = lights[i];
    s.scene.traverse(o => { if (o.isLight && o.castShadow === true && o.type === l.t && o.distance === l.d) o.castShadow = false; });
    outCosts.push(await calls());
    s.scene.traverse(o => { if (o.isLight && o.type === l.t && o.distance === l.d) o.castShadow = true; });
  }
  out.lightCosts = outCosts;
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
