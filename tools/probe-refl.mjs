// 倒影生效性探针：q=high（planar 反射）vs auto（近似）在水塘区域的像素差
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 200)));

async function shot(query, file) {
  await page.goto(`file:///${ROOT}/index.html?${query}&nolock=1&pr=1&seed=77`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 4500));
  const b64 = await page.screenshot({ encoding: 'base64' });
  writeFileSync(`${ROOT}/shots/${file}.png`, Buffer.from(b64, 'base64'));
  return file;
}

// 两次加载同一画面（seed 77、白天），只有反射实现不同
const a = await shot('day=1&fog=0', 'refl-auto');
const b = await shot('day=1&fog=0&q=high', 'refl-high');

// 在 q=high 页面里求水塘屏幕矩形，然后同时解码两张截图对比
const result = await page.evaluate(async ([fa, fb]) => {
  const im = {};
  for (const f of [fa, fb]) {
    const img = new Image();
    img.src = 'shots/' + f + '.png';          // file:// 相对路径（页面本身就是 file://）
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
    im[f] = c;
  }
  // 河面世界点（河中心 x≈6.9@z9.4，半宽 2.0）投影成屏幕矩形
  const pond = [[6.9, 8.4], [6.9, 10.4], [5.2, 9.4], [8.6, 9.4]].map(([x, z]) => {
    const v = new window.__scene.THREE.Vector3(x, window.__scene.scene.position.y + 0.5, z).project(window.__scene.camera);
    return [Math.round((v.x * .5 + .5) * innerWidth), Math.round((-v.y * .5 + .5) * innerHeight)];
  });
  const xs = pond.map(p => p[0]), ys = pond.map(p => p[1]);
  const rx = Math.max(2, Math.min(...xs) - 10), rw = Math.min(innerWidth - 2, Math.max(...xs) + 10) - rx;
  const ry = Math.max(2, Math.min(...ys) - 10), rh = Math.min(innerHeight - 2, Math.max(...ys) + 10) - ry;
  function region(c, x, y, w, h) {
    const d = c.getContext('2d').getImageData(x, y, w, h).data;
    let s = 0, n = 0;
    const acc = new Float64Array(3);
    for (let i = 0; i < d.length; i += 4) { acc[0]+=d[i]; acc[1]+=d[i+1]; acc[2]+=d[i+2]; n++; }
    return { mean: [acc[0]/n, acc[1]/n, acc[2]/n] };
  }
  function diff(c1, c2, x, y, w, h) {
    const d1 = c1.getContext('2d').getImageData(x, y, w, h).data;
    const d2 = c2.getContext('2d').getImageData(x, y, w, h).data;
    let s = 0, n = 0;
    for (let i = 0; i < d1.length; i += 4) s += Math.abs(d1[i]-d2[i]) + Math.abs(d1[i+1]-d2[i+1]) + Math.abs(d1[i+2]-d2[i+2]), n++;
    return s / n / 3;
  }
  // 水面大概在矩形下半；取矩形中下带对比
  const pondY = ry + Math.round(rh * .45), pondH = Math.max(8, Math.round(rh * .5));
  const pondDiff = diff(im[fa], im[fb], rx, pondY, rw, pondH);
  const skyDiff = diff(im[fa], im[fb], 200, 60, 400, 160);
  return { rect: [rx, ry, rw, rh], pondDiff: +pondDiff.toFixed(2), skyDiff: +skyDiff.toFixed(2), pondMean: region(im[fb], rx, pondY, rw, pondH).mean.map(v => Math.round(v)) };
}, [a, b]);
console.log('pond rect:', JSON.stringify(result.rect));
console.log('pond mean rgb (high):', JSON.stringify(result.pondMean));
console.log(`diff pond=${result.pondDiff}  sky=${result.skyDiff}  ratio=${(result.pondDiff / Math.max(result.skyDiff, .01)).toFixed(2)}`);
await browser.close();
console.log(result.pondDiff > result.skyDiff * 2 && result.pondDiff > 3 ? 'REFL PROBE: PASS' : 'REFL PROBE: INCONCLUSIVE');
