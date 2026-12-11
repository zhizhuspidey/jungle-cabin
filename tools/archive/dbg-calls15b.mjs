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
  for (let i = 0; i < f.im.length; i++){
    f.im[i].visible = false;
    out['hideIM' + i] = await calls();
    f.im[i].visible = true;
    out['restoreIM' + i] = await calls();
  }
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
