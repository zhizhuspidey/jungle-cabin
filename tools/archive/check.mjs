import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 900, height: 600 } });
const p = await b.newPage();
p.on("pageerror", e => console.log("PAGEERROR", String(e).slice(0,200)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=0&nolock=1", { waitUntil: "load", timeout: 90000 });
for (let i=0;i<4;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 1500));
const r = await p.evaluate(() => {
  const { scene } = window.__scene;
  let lantern = null, glass = null, meshes = 0;
  const mats = new Set();
  scene.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const m = o.material;
    if (!m || !m.emissive) return;
    const hex = m.emissive.getHexString();
    if (hex === "ffb14e") lantern = { intensity: +m.emissiveIntensity.toFixed(2) };
    if (m === window.__scene.scene.userData?.glassMat) glass = m;
    mats.add(m.uuid);
  });
  return { meshes, uniqueMaterials: mats.size, lantern };
});
console.log(JSON.stringify(r));
await b.close();
