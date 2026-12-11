// 几何验证：从上往下打射线，量屋顶表面高度曲线（屋脊必须高于屋檐）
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

const res = await page.evaluate(() => {
  const { scene, THREE } = window.__scene;
  const rc = new THREE.Raycaster();
  const dir = new THREE.Vector3(0, -1, 0);
  const out = [];
  for (const z of [-4.6, -4.0, -3.0, -1.5, 0, 1.5, 3.0, 4.0, 4.6]) {
    let best = null;
    for (const x of [-1.5, 0, 1.5]) {
      rc.set(new THREE.Vector3(x, 12, z), dir);
      const hits = rc.intersectObjects(scene.children, true);
      for (const h of hits) {
        if (h.object.material && h.object.material.color && h.point.y > 3.0 && h.point.y < 7.0) {
          if (best === null || h.point.y > best) best = h.point.y;
        }
      }
    }
    out.push({ z, y: best === null ? null : +best.toFixed(2) });
  }
  // 顺带量建筑占地
  const box = new THREE.Box3();
  scene.traverse(o => { if (o.isMesh && o.geometry && o.parent && o.parent.type === 'Group') box.expandByObject(o); });
  return { profile: out };
});

console.log('屋顶高度剖面（沿 Z 轴，屋脊应在 z=0）:');
for (const p of res.profile) console.log(`  z=${String(p.z).padStart(5)}  y=${p.y === null ? '  — ' : p.y.toFixed(2)}`);

const mid = res.profile.find(p => p.z === 0)?.y;
const eaves = res.profile.filter(p => Math.abs(p.z) > 3.9).map(p => p.y).filter(v => v !== null);
const maxEave = eaves.length ? Math.max(...eaves) : null;
console.log('');
if (mid && maxEave) {
  console.log(mid > maxEave + 0.8
    ? `PASS  屋脊 ${mid} 高于屋檐 ${maxEave}，坡向正确（水会往外流）`
    : `FAIL  屋脊 ${mid} 不高于屋檐 ${maxEave}，屋顶仍是凹的`);
} else console.log('FAIL  取不到屋顶高度');
await browser.close();