// 烤食/天气 UI 取证：日志面板天气行 + 背包 chip 暖光状态
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11',
         '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&envoff=1&nolock=1&pr=1&view=fp`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__READY === true', { timeout: 40000 });
await new Promise(r => setTimeout(r, 2200));

/* 造一个「连晴 3 天 + 有烤食 + 刚吃过」的状态，一屏看到三件事 */
const state = await page.evaluate(() => {
  const s = window.__scene, f = s.forage;
  s.weatherMem.dryDays = 3;
  f.inv.wood = 4; f.inv.berry = 2; f.inv.mushroom = 1; f.inv.cooked = 2;
  s.renderBag();
  s.eatCooked();                       // 吃掉一份 → chip 暖光 + 灯油 55%
  s.journalToggle();                   // 打开日志（天气行）
  return { dryDays: s.weatherMem.dryDays, yield: Math.round(s.berryYieldK() * 100),
           burnK: +s.lanternBurnK().toFixed(3), eatT: +s.eat.t.toFixed(0),
           warm: document.getElementById('bagCook').classList.contains('warm') };
});
console.log('[1] state', JSON.stringify(state));
await new Promise(r => setTimeout(r, 700));
await page.screenshot({ path: `${ROOT}/shots/eat-journal.png` });
await page.evaluate(() => window.__scene.journalToggle());
await new Promise(r => setTimeout(r, 500));
await page.screenshot({ path: `${ROOT}/shots/eat-chip.png` });

if (errs.length) console.log('PAGE ERRORS:', errs.slice(0, 3));
await page.close();
await browser.close();
console.log('shots: eat-journal.png / eat-chip.png');
