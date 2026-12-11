// Jungle Cabin · 画质/性能质量门
// 用法：node verify.mjs --tag=baseline   （结果落到 reports/<tag>.json 与 shots/<tag>-*.png）
// 采集：四场景截图、FPS、像素比、draw call、三角面、后期 pass 数、边缘能量 / 拉普拉斯方差 / 过曝比例
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = 'D:/projects/jungle-cabin';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TAG = (process.argv.find(a => a.startsWith('--tag=')) || '--tag=run').slice(6);
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const W = +(process.argv.find(a => a.startsWith('--w=')) || '--w=1400').slice(4);
const H = +(process.argv.find(a => a.startsWith('--h=')) || '--h=788').slice(4);
const SETTLE = +(process.argv.find(a => a.startsWith('--settle=')) || '--settle=7000').slice(9);
const FILE = (process.argv.find(a => a.startsWith('--file=')) || '--file=index.html').slice(7);
const LOCK = process.argv.includes('--lock');   // 锁 pr=1，A/B 对比排除自适应干扰
const EXTRA = (process.argv.find(a => a.startsWith('--extra=')) || '').slice(8);  // 追加任意查询参数，如 q=high&msaa=2
const FP_TEST = process.argv.includes('--fp');  // 额外回归第一人称视角

const OUT = resolve(ROOT, 'reports');
const SHOTS = resolve(ROOT, 'shots');
mkdirSync(OUT, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

const CASES = [
  ['day-clear', 'day=1&fog=0'],
  ['day-fog', 'day=1&fog=1'],
  ['night-clear', 'day=0&fog=0'],
  ['night-fog', 'day=0&fog=1'],
].filter(([n]) => !ONLY || n === ONLY);
// envoff=1：天气/昼夜已改为被动系统，回归时冻结调度以锁定四场景
const ENV = 'envoff=1';

// 在页面里解码截图并计算客观画质指标，无需任何第三方图像库
async function imageMetrics(page, b64) {
  return page.evaluate(async (data) => {
    const im = new Image();
    im.src = 'data:image/png;base64,' + data;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    const W = c.width, H = c.height;

    // 半分辨率副本：锯齿被滤掉，梯度反映中频结构（真正该变清晰的层次）
    const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
    const half = document.createElement('canvas');
    half.width = hw; half.height = hh;
    const hg = half.getContext('2d', { willReadFrequently: true });
    hg.imageSmoothingQuality = 'high';
    hg.drawImage(c, 0, 0, hw, hh);

    function measure(img, w, x0, y0, x1, y1) {
      const d = img.data;
      const L = (x, y) => {
        const i = (y * w + x) * 4;
        return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      };
      let n = 0, sum = 0, sumSq = 0, lapSum = 0, lapSq = 0, hpSum = 0, hpSq = 0, clip = 0;
      for (let y = y0 + 1; y < y1 - 1; y += 2) {
        for (let x = x0 + 1; x < x1 - 1; x += 2) {
          const v = L(x, y), l = L(x - 1, y), r = L(x + 1, y), u = L(x, y - 1), dn = L(x, y + 1);
          sum += Math.abs(v - r) + Math.abs(v - dn);
          sumSq += v * v;
          const lap = 4 * v - l - r - u - dn;
          lapSum += lap; lapSq += lap * lap;
          const hp = v - (l + r + u + dn + 4 * v) / 8;   // 高通残差：颗粒 + 锯齿
          hpSum += hp; hpSq += hp * hp;
          if (v > 250) clip++;
          n++;
        }
      }
      return {
        edge: +(sum / n).toFixed(3),                               // 平均梯度
        detail: +(lapSq / n - (lapSum / n) ** 2).toFixed(2),       // 拉普拉斯方差
        noise: +(hpSq / n - (hpSum / n) ** 2).toFixed(2),          // 高频噪点
        luma: +Math.sqrt(sumSq / n).toFixed(2),
        clipPct: +(clip / n * 100).toFixed(3),                     // 过曝面积
      };
    }
    const full = g.getImageData(0, 0, W, H);
    const halfData = hg.getImageData(0, 0, hw, hh);
    return {
      subject: measure(full, W, (W * .30) | 0, (H * .25) | 0, (W * .72) | 0, (H * .78) | 0),
      full: measure(full, W, 1, 1, W - 1, H - 1),
      structure: measure(halfData, hw, (hw * .30) | 0, (hh * .25) | 0, (hw * .72) | 0, (hh * .78) | 0),
      structureFull: measure(halfData, hw, 1, 1, hw - 1, hh - 1),
    };
  }, b64);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});

const report = { tag: TAG, file: FILE, lockedPR: LOCK, extra: EXTRA || null, fp: FP_TEST,
                 at: new Date().toISOString(), viewport: [W, H], cases: [] };
console.log(`\n=== ${TAG} ===  ${W}x${H} · settle ${SETTLE}ms`);

for (const [name, query] of CASES) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text().slice(0, 200)); });

  await page.goto(`file:///${ROOT}/${FILE}?${query}&${ENV}&nolock=1${LOCK ? '&pr=1' : ''}${EXTRA ? '&' + EXTRA : ''}`,
    { waitUntil: 'load', timeout: 60000 });
  let ready = false;
  for (let i = 0; i < 3 && !ready; i++) {
    try { await page.waitForFunction('window.__READY === true', { timeout: 20000 }); ready = true; } catch {}
  }
  if (!ready) errors.push('NOT READY: window.__READY 未置位');
  if (FP_TEST) {
    await page.evaluate(() => window.__scene.enterFP());   // 回归第一人称：贴地行走、fov 切换（dock 按钮已移除）
    await new Promise(r => setTimeout(r, 1200));
  }
  await new Promise(r => setTimeout(r, SETTLE));   // 等自适应分辨率收敛

  // 统一用 rAF 实测 2 秒帧率：不依赖页面内部 __perf 实现，A/B 才公平
  const measuredFps = await page.evaluate(() => new Promise(resolve => {
    let n = 0; const t0 = performance.now();
    const tick = () => {
      n++;
      const dt = performance.now() - t0;
      if (dt >= 2000) resolve(Math.round(n * 1000 / dt));
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));

  const stat = await page.evaluate(() => {
    const s = window.__scene, r = s && s.renderer;
    if (!r) return null;
    return {
      fps: window.__perf.fps,
      pr: window.__perf.pr(),
      canvas: [r.domElement.width, r.domElement.height],
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      textures: r.info.memory.textures,
      geometries: r.info.memory.geometries,
      passes: s.composer.passes.length,
      composerRT: [s.composer.renderTarget1.width, s.composer.renderTarget1.height, s.composer.renderTarget1.samples],
      sceneRT: s.sceneRT ? [s.sceneRT.width, s.sceneRT.height, s.sceneRT.samples] : null,
      dof: s.dofPass ? s.dofPass.enabled : null,
      sceneCalls: window.__perf?.sceneCalls ?? null,
      totalCalls: window.__perf?.totalCalls ?? null,
      quality: window.__perf?.quality ?? null,
    };
  });

  if (stat) { stat.fpsReported = stat.fps; stat.fps = measuredFps; }

  const b64 = await page.screenshot({ encoding: 'base64' });
  writeFileSync(resolve(SHOTS, `${TAG}-${name}.png`), Buffer.from(b64, 'base64'));
  const metrics = stat ? await imageMetrics(page, b64) : null;

  report.cases.push({ name, query, ready, stat, metrics, errors });
  console.log(
    `${name.padEnd(12)} fps=${String(stat?.fps ?? '-').padStart(3)} pr=${stat?.pr?.toFixed(2) ?? '-'} ` +
    `calls=${String(stat?.sceneCalls ?? stat?.calls ?? '-').padStart(3)} passes=${stat?.passes ?? '-'} ` +
    `edge=${metrics?.subject.edge ?? '-'} struct=${metrics?.structure.edge ?? '-'} ` +
    `noise=${metrics?.subject.noise ?? '-'} clip=${metrics?.full.clipPct ?? '-'}% err=${errors.length}`
  );
  await page.close();
}

await browser.close();
writeFileSync(resolve(OUT, `${TAG}.json`), JSON.stringify(report, null, 2), 'utf8');
console.log(`\n报告：reports/${TAG}.json`);
