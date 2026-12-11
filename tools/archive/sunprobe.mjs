import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11"],
  defaultViewport: { width: 900, height: 560 } });
const p = await b.newPage();
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&fog=1&nolock=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 1200));
const d = await p.evaluate(() => {
  const { scene, camera, THREE } = window.__scene;
  let sun = null;
  scene.traverse(o => { if (o.isDirectionalLight && !sun && o.castShadow) sun = o; });
  const pos = sun.position.clone();
  const dir = pos.clone().normalize();
  const fwd = new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);
  const wp = pos.clone().normalize().multiplyScalar(120).add(camera.position);
  const sp = wp.clone().project(camera);
  return { sunPos: pos.toArray().map(v=>+v.toFixed(1)), sunDir: dir.toArray().map(v=>+v.toFixed(2)),
           camPos: camera.position.toArray().map(v=>+v.toFixed(1)),
           fwd: fwd.toArray().map(v=>+v.toFixed(2)),
           dotSunFwd: +dir.dot(fwd).toFixed(2),
           screen: [+sp.x.toFixed(2), +sp.y.toFixed(2), +sp.z.toFixed(2)] };
});
console.log(JSON.stringify(d, null, 1));
await b.close();
