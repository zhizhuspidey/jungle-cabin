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
  const s = window.__scene, f = s.forage;
  const calls = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res(window.__perf.sceneCalls))));
  const out = { base: await calls() };
  const im = f.im[0];
  im.castShadow = false;
  out.noCast = await calls();
  im.visible = false;
  out.noCastNoVis = await calls();
  im.visible = true; im.castShadow = true;
  // 再看一个既有 IM（睡莲 pads）的成本：找 7 实例的
  let pads = null;
  s.scene.traverse(o => { if (o.isInstancedMesh && o.count === 7) pads = o; });
  out.padsFound = !!pads;
  if (pads){
    pads.visible = false;
    out.padsHidden = await calls();
    pads.visible = true;
    out.padsRestored = await calls();
  }
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
