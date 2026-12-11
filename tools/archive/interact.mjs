// 交互功能验证：被动环境（无手动栏目）下的视角/环境行为，读回内部状态
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 1200, height: 700 },
});
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0,200)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?nolock=1&dlen=6', { waitUntil:'load' });
await page.waitForFunction('window.__READY === true', { timeout: 90000 });
await new Promise(r => setTimeout(r, 800));

const st = () => page.evaluate(() => ({
  target: { ...window.__scene.TARGET },
  smooth: { day: +window.__scene.S.day.toFixed(2), fog: +window.__scene.S.fog.toFixed(2) },
  fov: window.__scene.camera.fov,
  locked: !!window.__lockCam,
}));

const results = [];
const check = (name, cond, detail) => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); };

const s0 = await st();
check('初始为白天/晴朗/第三人称', s0.target.day === 1 && s0.target.fog === 0 && s0.fov === 46, JSON.stringify(s0.target));

// 旧的手动栏目（昼夜/天气/雨/视角按钮）已移除：dock 不存在，F/N/R/Y 不再改环境
const dockGone = await page.evaluate(() => !document.getElementById('dock') && !document.getElementById('bFirst'));
check('底部选择栏目已移除', dockGone, `dock=${!!dockGone}`);
await page.keyboard.press('KeyN');
await page.keyboard.press('KeyF');
await page.keyboard.press('KeyR');
await new Promise(r => setTimeout(r, 600));
let s = await st();
check('N/F/R 键不再手动改环境', s.target.day === 1 && s.target.fog === 0 && s.target.rain === 0, JSON.stringify(s.target));

// dlen=6：3 秒半轮翻转一次，昼夜被动轮番
await new Promise(r => setTimeout(r, 3500));
s = await st();
check('昼夜被动翻转（dlen=6）', s.target.day === 0, `day=${s.target.day}`);
await page.screenshot({ path: 'D:/projects/jungle-cabin/shots/interact-fp.png' });

// V 键仍可切换视角
await page.keyboard.press('KeyV');
await new Promise(r => setTimeout(r, 600));
s = await st();
check('按 V → 进入第一人称', s.fov === 62, `fov=${s.fov}`);
await page.keyboard.press('KeyV');
await new Promise(r => setTimeout(r, 600));
s = await st();
check('按 V → 回到第三人称', s.fov === 46, `fov=${s.fov}`);

console.log(results.join('\n'));
console.log('\n页面错误:', errs.length ? errs.join('\n') : '无');
await browser.close();
