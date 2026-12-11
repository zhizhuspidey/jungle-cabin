// 结构验证：从正前方打射线，确认门在 z≈3.6 的前墙上
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist'],
  defaultViewport: { width: 900, height: 600 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0,300)));
await page.goto('file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1', { waitUntil:'load', timeout:90000 });
for (let i=0;i<3;i++){ try { await page.waitForFunction('window.__READY === true',{timeout:25000}); break; } catch {} }

const out = await page.evaluate(() => {
  const { scene, THREE } = window.__scene;
  const rc = new THREE.Raycaster();
  const shot = (from, to) => {
    const dir = new THREE.Vector3().subVectors(new THREE.Vector3(...to), new THREE.Vector3(...from)).normalize();
    rc.set(new THREE.Vector3(...from), dir);
    const hits = rc.intersectObjects(scene.children, true)
      .filter(h => h.distance < 40 && h.object.isMesh);
    if (!hits.length) return null;
    const h = hits[0];
    return { z: +h.point.z.toFixed(2), y: +h.point.y.toFixed(2),
             name: h.object.geometry?.type || 'mesh', dist: +h.distance.toFixed(2) };
  };
  return {
    doorLow:  shot([0, 1.3, 12], [0, 1.3, 0]),
    doorMid:  shot([0, 1.8, 12], [0, 1.8, 0]),
    wallSide: shot([0, 1.3, 12], [0, 1.3, 0]),
    lintel:   shot([0, 2.9, 12], [0, 2.9, 0]),
    gableL:   shot([-9, 4.6, 0], [0, 4.6, 0]),
    roofRidge:shot([0, 12, 0.0], [0, 0, 0.0]),
  };
});

console.log('射线命中（从 +z 方向朝屋里打）:');
for (const [k, v] of Object.entries(out)) {
  console.log(`  ${k.padEnd(9)} ${v ? `首个命中 z=${v.z} y=${v.y} (${v.name}, 距离 ${v.dist})` : '未命中'}`);
}
const d = out.doorMid;
console.log('');
console.log(d && Math.abs(d.z - 3.6) < 0.35
  ? `PASS  门在 z=${d.z}，正好是前墙位置（3.6）`
  : `FAIL  门口位置异常：${JSON.stringify(d)}`);
await browser.close();