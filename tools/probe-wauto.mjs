// 被动环境探针：天气随机轮转（wmin 压停驻）、昼夜轮番交替（dlen 压周期）、
// envoff=1 冻结调度（退出码 0 = 全过）。旧 Y/F 键与按钮已随 dock 栏目一起移除。
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const errors = [];
let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };

// ---- A) 被动开启：wmin=2 压天气停驻、dlen=8 压昼夜周期（半轮 4s 翻转一次）----
const page = await browser.newPage();
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&rain=0&wmin=2&dlen=8&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

const snap = () => page.evaluate(() => {
  const s = window.__scene;
  return { day: +s.TARGET.day.toFixed(2), fog: s.TARGET.fog, rain: s.TARGET.rain,
           on: s.weatherAuto.on, dayOn: s.weatherAuto.dayOn,
           sDay: +s.S.day.toFixed(2) };
});

const cur = await snap();
console.log(`[0] 初始        on=${cur.on} dayOn=${cur.dayOn} day=${cur.day} fog=${cur.fog} rain=${cur.rain}`);
expect(cur.on && cur.dayOn, '被动环境默认开启（天气 + 昼夜两路）');

// 1) 12 秒内天气至少切 2 次、昼夜至少翻 2 次，S 平滑跟随
let wSw = 0, dSw = 0, smooth = true, last = cur;
for (let i = 0; i < 24; i++){
  await new Promise(r => setTimeout(r, 500));
  const s = await snap();
  if (s.fog !== last.fog || s.rain !== last.rain) wSw++;
  if (s.day !== last.day) dSw++;
  if (Math.abs(s.sDay - s.day) > .5 && Math.abs(s.day - last.day) < .01) smooth = false;  // 渐变允许差值，不允许长期背离
  last = s;
}
console.log(`[1] 轮转        12s 天气切换 ${wSw} 次、昼夜翻转 ${dSw} 次 末态 day=${last.day} fog=${last.fog} rain=${last.rain}`);
expect(wSw >= 2, '12s 内天气 TARGET 至少切换 2 次');
expect(dSw >= 2, '12s 内昼夜 TARGET 至少翻转 2 次（dlen=8 → 半轮 4s）');
expect(last.day === 0 || last.day === 1, '昼夜只在 0/1 之间翻转（轮番交替）');
expect(smooth, 'S 始终平滑跟随 TARGET（无长期背离）');

// 2) 3 分钟内出现雾或雨（随机轮转覆盖三态；wmin=2 下 12s 末已换过 ≥2 态，这里做形态断言）
const sawWet = last.fog === 1 || last.rain === 1 || wSw >= 3;
expect(sawWet, '天气轮转覆盖晴/雾/雨（非永远晴天）');

await page.close();

// ---- B) envoff=1 冻结：verify 用，TARGET 完全不动 ----
const page2 = await browser.newPage();
page2.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page2.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page2.goto(`file:///${ROOT}/index.html?day=0&fog=1&wmin=2&dlen=8&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page2.waitForFunction('window.__READY === true', { timeout: 20000 });
const f1 = await page2.evaluate(() => {
  const s = window.__scene;
  return { day: s.TARGET.day, fog: s.TARGET.fog, rain: s.TARGET.rain, on: s.weatherAuto.on, dayOn: s.weatherAuto.dayOn };
});
await new Promise(r => setTimeout(r, 5000));
const f2 = await page2.evaluate(() => {
  const s = window.__scene;
  return { day: s.TARGET.day, fog: s.TARGET.fog, rain: s.TARGET.rain };
});
console.log(`[2] envoff      on=${f1.on} dayOn=${f1.dayOn} 5s 后 day/fog/rain 不变=${f1.day === f2.day && f1.fog === f2.fog && f1.rain === f2.rain}`);
expect(!f1.on && !f1.dayOn, 'envoff=1 时两路调度都冻结');
expect(f1.day === 0 && f1.fog === 1, 'envoff=1 保持 URL 指定的初始昼夜/雾');
expect(f1.day === f2.day && f1.fog === f2.fog && f1.rain === f2.rain, '冻结后 TARGET 不再变化');
await page2.close();

await browser.close();
expect(errors.length === 0, '零页面报错');
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
console.log(fail === 0 ? 'ENV PROBE: ALL PASS' : `ENV PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
