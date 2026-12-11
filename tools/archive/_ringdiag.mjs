import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1400, height: 788 },
});
const p = await browser.newPage();
await p.goto('file:///D:/projects/jungle-cabin/index.html?day=1&envoff=1&nolock=1&pr=1', { waitUntil: 'load' });
await p.waitForFunction('window.__READY === true');
const r = await p.evaluate(async () => {
  const s = window.__scene; s.enterFP();
  await new Promise(r => setTimeout(r, 500));
  const it = s.forage.items.find(i => i.type === 'wood' && !i.hidden);
  s.fp.pos.set(it.x + .9, 0, it.z + .9);
  s.fp.yaw = Math.atan2(.9, .9); s.fp.pitch = -.42;
  await new Promise(r => setTimeout(r, 600));
  const h = s.forageHighlight();
  const near = s.forageFocus();
  const v = new s.THREE.Vector3(near.x, near.y + .72, near.z).project(s.camera);
  return {
    near: { type: near.type, x: +near.x.toFixed(1), z: +near.z.toFixed(1) },
    ringVis: h.fPts.visible,
    proj: { sx: Math.round((v.x * .5 + .5) * innerWidth), sy: Math.round((1 - (v.y * .5 + .5)) * innerHeight), z: +v.z.toFixed(3) },
    camPos: [s.camera.position.x.toFixed(2), s.camera.position.y.toFixed(2), s.camera.position.z.toFixed(2)],
    fpPos: [s.fp.pos.x.toFixed(2), s.fp.pos.z.toFixed(2)],
  };
});
console.log(JSON.stringify(r));
await p.screenshot({ path: 'D:/projects/jungle-cabin/shots/_ringdiag.png', clip: { x: 0, y: 0, width: 1400, height: 788 } });
await browser.close();
