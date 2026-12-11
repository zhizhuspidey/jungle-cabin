// 裁剪放大灯笼耐久条区域，验证低油红条
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 2 },
});
const p = await browser.newPage();
await p.goto('file:///D:/projects/jungle-cabin/index.html?day=0&envoff=1&nolock=1&pr=1', { waitUntil: 'load' });
await p.waitForFunction('window.__READY === true');
const st = await p.evaluate(async () => {
  const s = window.__scene; s.enterFP();
  await new Promise(r => setTimeout(r, 500));
  s.fp.pos.set(1.2, 0, 5.4);
  s.fp.yaw = Math.atan2(-(.95 - 1.2), -(3.98 - 5.4));
  s.fp.pitch = .34;
  s.lantern.fuel = .2; s.lantern.on = true;
  await new Promise(r => setTimeout(r, 700));
  const g = document.getElementById('lampGauge');
  const f = document.getElementById('lampFuel');
  const cs = getComputedStyle(f);
  const gs = getComputedStyle(g);
  return { gaugeOn: g.classList.contains('on'), low: g.classList.contains('low'),
    width: f.style.width, display: gs.display, opacity: gs.opacity, fillBg: cs.backgroundImage || cs.backgroundColor };
});
console.log(JSON.stringify(st, null, 1));
await p.screenshot({ path: 'D:/projects/jungle-cabin/shots/_lampcrop.png', clip: { x: 540, y: 560, width: 320, height: 140 } });
await browser.close();
