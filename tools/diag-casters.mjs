// 诊断：对比新旧构建的 shadow caster 清单（临时工具）
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});

async function casters(file, tag){
  const page = await browser.newPage();
  await page.goto(`file:///D:/projects/jungle-cabin/${file}?day=1&fog=0&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 2500));
  const list = await page.evaluate(() => {
    const out = [];
    window.__scene.scene.traverse(o => {
      if ((o.isMesh || o.isInstancedMesh) && o.visible && o.castShadow){
        const g = o.geometry;
        g.computeBoundingSphere?.();
        const c = g.boundingSphere?.center, r = g.boundingSphere?.radius;
        const wp = new window.__scene.THREE.Vector3();
        o.getWorldPosition(wp);
        out.push(`${o.type} mat=${(o.material?.type || '?')}@${(o.material?.color?.getHexString?.() || '?')} wp=(${wp.x.toFixed(1)},${wp.y.toFixed(1)},${wp.z.toFixed(1)}) bs=(${c ? c.x.toFixed(1) + ',' + c.y.toFixed(1) + ',' + c.z.toFixed(1) : '?'}) r=${r ? r.toFixed(1) : '?'}`);
      }
    });
    return out;
  });
  console.log(`\n== ${tag} ==  casters=${list.length}`);
  for (const l of list) console.log(' ', l);
  await page.close();
  return list;
}

const a = await casters('reports/index-pre10.html', 'pre10');
const b = await casters('index.html', 'new');
console.log('\n=== 仅在新版出现的 caster ===');
for (const l of b) if (!a.includes(l)) console.log(' ', l);
console.log('=== 仅在旧版出现的 caster ===');
for (const l of a) if (!b.includes(l)) console.log(' ', l);
await browser.close();
