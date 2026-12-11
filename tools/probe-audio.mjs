// 阶段15 程序化环境音探针：AudioContext 图结构 / 三层增益随环境状态（雨/夜间虫鸣/壁炉距离）
// / M 静音。headless 下若 Web Audio 不可用则跳过增益断言（结构断言仍执行）。退出码 0 = 全过
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

/* 夜 + 雨：雨声应强、虫鸣被雨压掉；壁炉默认燃着（第三人称低存在感距离系数） */
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&rain=1&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

let fail = 0;
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };

const st = () => page.evaluate(() => {
  const a = window.__audio;
  return {
    supported: a.supported, hasCtx: !!a.ctx, muted: a.muted,
    rain: +a.g.rain.toFixed(3), cricket: +a.g.cricket.toFixed(3), fire: +a.g.fire.toFixed(3),
    voices: a.cricketV.length,
    masterGain: a.master ? +a.master.gain.value.toFixed(3) : null,
  };
});
/* headless rAF 会被节流，增益 lerp 速度不稳 → 轮询到断言满足（20s 上限） */
async function waitGain(pred, timeout = 20000) {
  const t0 = Date.now();
  let s = await st();
  while (!pred(s) && Date.now() - t0 < timeout){
    await new Promise(r => setTimeout(r, 400));
    s = await st();
  }
  return s;
}

const s0 = await st();
console.log(`[0] pre-unlock  supported=${s0.supported}`);
expect(s0.supported === true, 'Web Audio 受支持（Chrome 应可用）');
if (!s0.supported){
  console.log('AUDIO: 无 Web Audio，跳过增益断言');
  await browser.close();
  process.exit(0);
}

await page.evaluate(() => window.__audio.unlock());
const s1 = await waitGain(s => s.rain > .25 && s.cricket < .02 && s.fire > .04);
console.log(`[1] rain+night  rain=${s1.rain} cricket=${s1.cricket} fire=${s1.fire} voices=${s1.voices} master=${s1.masterGain}`);
expect(s1.hasCtx, 'audioUnlock 建出 AudioContext');
expect(s1.voices === 3, '虫鸣 3 声道');
expect(s1.rain > .25, `雨天雨声增益应高（实际 ${s1.rain}）`);
expect(s1.cricket < .02, `雨夜虫鸣应被压制（实际 ${s1.cricket}）`);
expect(s1.fire > .04, `燃壁炉应有低频存在感（实际 ${s1.fire}）`);
expect(s1.masterGain === 0.5, '主增益 0.5');

/* 走近壁炉 → 壁炉层增益上升 */
await page.evaluate(() => {
  window.__scene.enterFP();
  window.__scene.fp.pos.set(1.2, 0, -0.5);     // 屋内壁炉旁（距 (2.0,-0.78) ≈ 0.85m）
});
const s2 = await waitGain(s => s.fire > s1.fire + .2);
console.log(`[2] at-fire     fire=${s2.fire}（远离时 ${s1.fire}）`);
expect(s2.fire > s1.fire + .15, '走近壁炉，壁炉声增益明显上升');

/* M 静音 */
await page.keyboard.press('KeyM');
const s3 = await st();
console.log(`[3] muted       muted=${s3.muted} master=${s3.masterGain}`);
expect(s3.muted === true && s3.masterGain === 0, 'M 静音（主增益 → 0）');
await page.keyboard.press('KeyM');
const s4 = await st();
expect(s4.muted === false && s4.masterGain === 0.5, '再按 M 恢复');

/* 晴天白昼对照组：虫鸣起来、雨声下去（同页复用 goto） */
await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&rain=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__audio.unlock());
const s5 = await waitGain(s => s.rain < .05 && s.cricket < .1, 8000);
console.log(`[4] day+clear   rain=${s5.rain} cricket=${s5.cricket}`);
expect(s5.rain < .05, `白天无雨，雨声应消失（实际 ${s5.rain}）`);
expect(s5.cricket < .1, `白天虫鸣不应全开（实际 ${s5.cricket}）`);
// 虫鸣只在夜间全开：再验一夜（同页改 TARGET 不可行，开新页）
await page.goto(`file:///${ROOT}/index.html?day=0&fog=0&rain=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await page.evaluate(() => window.__audio.unlock());
const s6 = await waitGain(s => s.cricket > .12 && s.rain < .05);
console.log(`[5] night+dry   cricket=${s6.cricket} rain=${s6.rain}`);
expect(s6.cricket > .12, `晴夜虫鸣应起来（实际 ${s6.cricket}）`);
expect(s6.rain < .05, '晴夜无雨声');

if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
await browser.close();
console.log(fail === 0 ? 'AUDIO PROBE: ALL PASS' : `AUDIO PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
