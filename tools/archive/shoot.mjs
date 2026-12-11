// 截图验证：跑起真实 Chrome，等 window.__READY，按模式截图并抓控制台错误
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PAGE = 'file:///D:/projects/jungle-cabin/index.html';
const OUT = 'D:/projects/jungle-cabin/shots';
mkdirSync(OUT, { recursive: true });

const shots = [
  { id: 'day-clear',  day: 1, fog: 0, view: 'tp' },
  { id: 'day-fog',    day: 1, fog: 1, view: 'tp' },
  { id: 'night-clear',day: 0, fog: 0, view: 'tp' },
  { id: 'night-fog',  day: 0, fog: 1, view: 'tp' },
  { id: 'day-fp',     day: 1, fog: 0, view: 'fp' },
  { id: 'night-fp',   day: 0, fog: 0, view: 'fp' },
];

const BOOT_OFF = "document.getElementById('boot').classList.contains('off')";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: [
    '--allow-file-access-from-files',
    '--enable-unsafe-swiftshader',
    '--use-angle=d3d11',
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--window-size=1600,900',
    '--hide-scrollbars',
  ],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});

const logs = [];

for (const s of shots) {
  const page = await browser.newPage();
  page.on('console', m => {
    const t = m.text();
    if (/error|Error|ERROR|shader|GLSL/.test(t)) logs.push(`[${s.id}] ${t.slice(0, 300)}`);
  });
  page.on('pageerror', e => logs.push(`[${s.id}] PAGEERROR ${String(e).slice(0, 300)}`));

  const url = `${PAGE}?day=${s.day}&fog=${s.fog}&view=${s.view}&nolock=1`;
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  try {
    await page.waitForFunction('window.__READY === true', { timeout: 90000 });
    await page.waitForFunction(BOOT_OFF, { timeout: 20000 });
  } catch { logs.push(`[${s.id}] 就绪等待超时`); }
  await new Promise(r => setTimeout(r, 7000));   // 等自适应分辨率稳定

  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n); };
    requestAnimationFrame(tick);
  }));

  const pr = await page.evaluate(() => window.__perf.pr());
  console.log(`${s.id}: ${fps} fps @像素比 ${pr.toFixed(2)}`);
  await page.screenshot({ path: `${OUT}/${s.id}.png` });
  await page.close();
}

await browser.close();
console.log('\n--- 控制台问题 ---');
console.log(logs.length ? logs.slice(0, 20).join('\n') : '（无）');