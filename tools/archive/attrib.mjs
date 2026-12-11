// 归因：逐个关掉后处理环节，量同一个区域的细节能量
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil: 'load', timeout: 60000 });
for (let i = 0; i < 3; i++) {
  try { await page.waitForFunction('window.__READY === true', { timeout: 20000 }); break; } catch {}
}
await new Promise(r => setTimeout(r, 9000));   // 等自适应稳定

const shot = async (n) => {
  for (let i = 0; i < 2; i++) {
    await new Promise(r => setTimeout(r, 450));
    await page.screenshot({ path: `D:/projects/jungle-cabin/shots/attr-${n}.png` });
  }
};

// 基线：全开
await shot('all');

// 关泛光
await page.evaluate(() => { window.__scene.bloom.enabled = false; });
await shot('nobloom');
await page.evaluate(() => { window.__scene.bloom.enabled = true; });

// 关景深
await page.evaluate(() => { window.__scene.dofPass.enabled = false; });
await shot('nodof');
await page.evaluate(() => { window.__scene.dofPass.enabled = true; });

// 关锐化
await page.evaluate(() => {
  const s = window.__scene.composer.passes.find(p => p.uniforms.uStrength !== undefined && p.uniforms.uTexel !== undefined);
  window.__sharpen = s; s.enabled = false;
});
await shot('nosharpen');
await page.evaluate(() => { window.__sharpen.enabled = true; });

// 关掉整个后期链（直接渲染场景）
await page.evaluate(() => { window.__composerOff(true); });
await shot('raw');

const names = ['all', 'nobloom', 'nodof', 'nosharpen', 'raw'];
console.log('已拍: ' + names.join(', '));
await browser.close();