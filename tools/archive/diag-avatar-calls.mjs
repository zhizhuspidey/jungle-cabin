// 诊断：avatar 相关 draw call 归因（隐藏人物组 / 关影子圆片 / 翻拍对比）
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto(`file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 30000 });
await new Promise(r => setTimeout(r, 2500));

const read = () => page.evaluate(() => window.__perf.sceneCalls);
console.log('base (tp, avatar hidden):', await read());

// 第三人称下人物本来就隐藏 —— 直接强制可见看代价
await page.evaluate(() => { window.__scene.fp.avatar.group.visible = true; });
await new Promise(r => setTimeout(r, 400));
const withAvatar = await read();
console.log('avatar forced visible  :', withAvatar, '(delta', withAvatar - (await read().then ? 0 : 0), ')');
const base = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  a.group.visible = false;
  return window.__perf.sceneCalls;
});
await new Promise(r => setTimeout(r, 100));
console.log('hidden again           :', await read());

// 影子圆片开销
await page.evaluate(() => { window.__scene.fp.avatar.group.visible = true; });
await new Promise(r => setTimeout(r, 300));

// 各网格逐个隐藏归因
const meshes = await page.evaluate(() => {
  const list = [];
  window.__scene.fp.avatar.root.traverse(o => {
    if ((o.isMesh || o.isSkinnedMesh)) list.push({ name: o.name, v: o.visible });
  });
  return list;
});
console.log('meshes:', JSON.stringify(meshes));

// FP 模式下实测
await page.evaluate(() => window.__scene.enterFP());
await new Promise(r => setTimeout(r, 1500));
console.log('fp visible :', await read());
await page.evaluate(() => {
  window.__scene.fp.avatar.group.traverse(o => { if (o.isSkinnedMesh) o.visible = false; });
});
await new Promise(r => setTimeout(r, 400));
console.log('fp no-skin :', await read());

await browser.close();
