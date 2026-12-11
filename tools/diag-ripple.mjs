// 诊断：水面涟漪射线命中 + 相机位置
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1&pr=1', { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });
await new Promise(r => setTimeout(r, 1500));

const diag = await page.evaluate(() => {
  const S = window.__scene;
  const cam = S.camera;
  const water = S.water;
  // 相机位置与朝向
  const camPos = [cam.position.x, cam.position.y, cam.position.z];
  const camDir = cam.getWorldDirection(new S.THREE.Vector3()).toArray();
  // 水塘中心
  const wPos = [water.position.x, water.position.y, water.position.z];
  // 投影水塘中心到屏幕
  const v = new S.THREE.Vector3(wPos[0], wPos[1] + .02, wPos[2]).project(cam);
  const screen = { x: Math.round((v.x * .5 + .5) * innerWidth), y: Math.round((-v.y * .5 + .5) * innerHeight) };
  // 从相机向屏幕点发射射线，检查是否命中 water
  const ray = new S.THREE.Raycaster();
  ray.setFromCamera(new S.THREE.Vector2(v.x, v.y), cam);
  const hits = ray.intersectObjects([water, ...S.puddles], false);
  return {
    camPos, camDir, wPos, screen,
    hitCount: hits.length,
    hitDist: hits.length ? hits[0].distance : null,
    hitPoint: hits.length ? hits[0].point.toArray() : null,
  };
});
console.log(JSON.stringify(diag, null, 2));
await browser.close();
