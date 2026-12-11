// 一次性诊断：逐 mesh 打印材质名，确认哪些头部件没被隐藏
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 900, height: 600, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto(`file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 30000 });
const rows = await page.evaluate(() => {
  const out = [];
  window.__scene.fp.avatar.root.traverse(o => {
    if (o.isMesh || o.isSkinnedMesh) {
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).map(m => m.name);
      out.push({ mesh: o.name, vis: o.visible, mats });
    }
  });
  return out;
});
console.log(JSON.stringify(rows, null, 1));
await browser.close();
