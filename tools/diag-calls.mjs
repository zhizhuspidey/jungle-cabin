// 诊断：逐对象隐藏定位 draw call 增量来源（每个切换等真实帧再读数）
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

const waitFrames = (page, n = 3) => page.evaluate(n => new Promise(res => {
  let k = 0;
  const tick = () => (++k >= n ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

async function audit(file, tag){
  const page = await browser.newPage();
  await page.goto(`file:///D:/projects/jungle-cabin/${file}?day=1&fog=0&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 2500));
  const read = () => page.evaluate(() => window.__perf.sceneCalls);
  console.log(`\n== ${tag} ==  base=${await read()}`);
  // 1) 关阴影
  await page.evaluate(() => {
    const r = window.__scene.renderer;
    r.shadowMap.enabled = false;
    window.__scene.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  });
  await waitFrames(page);
  console.log('no-shadow       ', await read());
  await page.evaluate(() => {
    const r = window.__scene.renderer;
    r.shadowMap.enabled = true;
    window.__scene.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  });
  await waitFrames(page);
  // 2) 逐个顶层对象隐藏
  const ids = await page.evaluate(() => window.__scene.scene.children
    .map((ch, i) => ch.visible ? [i, ch.name || ch.type] : null).filter(Boolean));
  for (const [i, name] of ids){
    await page.evaluate(i => { window.__scene.scene.children[i].visible = false; }, i);
    await waitFrames(page);
    const c = await read();
    await page.evaluate(i => { window.__scene.scene.children[i].visible = true; }, i);
    await waitFrames(page);
    if (c !== 92 && c !== 89) console.log(`hide[${i}] ${name}`.padEnd(30), c);
  }
  await page.close();
}

await audit('reports/index-pre10.html', 'pre10');
await audit('index.html', 'new');
await browser.close();
