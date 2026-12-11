// 硬性验证：未就绪直接报错，不再静默吞掉
import puppeteer from 'puppeteer-core';

async function open(attempts = 3) {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
    defaultViewport: { width: 1200, height: 700, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)));
  for (let i = 0; i < attempts; i++) {
    await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil: 'load', timeout: 60000 });
    try {
      await page.waitForFunction('window.__READY === true', { timeout: 20000 });
      return { browser, page };
    } catch {
      console.log(`  第 ${i + 1} 次加载未就绪，重试…`);
    }
  }
  await browser.close();
  throw new Error('页面始终没有就绪（多半是 CDN 没拉到）');
}

const { browser, page } = await open();
await new Promise(r => setTimeout(r, 1500));

for (const [mode, label] of [[2, '深度'], [1, 'CoC'], [0, '正常']]) {
  await page.evaluate(m => { window.__scene.dofPass.uniforms.uDebug.value = m; }, mode);
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: `D:/projects/jungle-cabin/shots/dbg-${label}.png` });
  console.log(`已拍 ${label}`);
}

const info = await page.evaluate(() => {
  const u = window.__scene.dofPass.uniforms;
  return { focus: +u.uFocus.value.toFixed(2), aperture: u.uAperture.value, maxR: u.uMaxR.value,
           disabled: !window.__scene.dofPass.enabled };
});
console.log('uniforms:', JSON.stringify(info));
await browser.close();