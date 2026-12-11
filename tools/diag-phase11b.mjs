// 归因：逐个隐藏新增网格，测 sceneCalls 增量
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

const waitFrames = (n = 3) => page.evaluate(n => new Promise(res => {
  let k = 0;
  const tick = () => (++k >= n ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

const base = await page.evaluate(() => window.__perf.sceneCalls);
console.log('base =', base);

// 列出 world 子节点与 scene 直接子节点
const listing = await page.evaluate(() => {
  const S = window.__scene.scene;
  const world = S.children.find(c => c.type === 'Group' && c.children.length > 10);
  const worldKids = world ? world.children.map((c, i) => [i, c.type, c.isInstancedMesh ? 'inst'+c.count : 'mesh', c.name]) : [];
  const sceneKids = S.children.map((c, i) => [i, c.type, c.isInstancedMesh ? 'inst'+c.count : 'mesh', c.name]);
  return { worldKids, sceneKids };
});
console.log('world kids:', JSON.stringify(listing.worldKids));
console.log('scene kids:', JSON.stringify(listing.sceneKids));

// 隐藏 world 子节点逐个
for (const [i, type, kind] of listing.worldKids){
  await page.evaluate(i => { window.__scene.scene.children.find(c => c.type==='Group' && c.children.length>10).children[i].visible = false; }, i);
  await waitFrames();
  const c = await page.evaluate(() => window.__perf.sceneCalls);
  await page.evaluate(i => { window.__scene.scene.children.find(c => c.type==='Group' && c.children.length>10).children[i].visible = true; }, i);
  await waitFrames();
  console.log(`hide world[${i}] ${kind} -> ${c}  (delta ${base - c})`);
}

// 隐藏 scene 直接子节点逐个（跳过 sky/terrain/world/water 等）
for (const [i, type, kind, name] of listing.sceneKids){
  if (type === 'Group' && listing.worldKids.length && i === listing.sceneKids.findIndex(k => k[1]==='Group' && k[3]==='world')) continue;
  await page.evaluate(i => { window.__scene.scene.children[i].visible = false; }, i);
  await waitFrames();
  const c = await page.evaluate(() => window.__perf.sceneCalls);
  await page.evaluate(i => { window.__scene.scene.children[i].visible = true; }, i);
  await waitFrames();
  console.log(`hide scene[${i}] ${name||type} ${kind} -> ${c}  (delta ${base - c})`);
}

await browser.close();
