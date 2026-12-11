import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1200, height: 675 } });
const p = await b.newPage();
p.on("pageerror", e => console.log("ERR", String(e).slice(0, 200)));
// 雾天白天
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&fog=1&nolock=1&pr=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2500));

const info = await p.evaluate(() => { const u = window.__scene.godPass.uniforms;
  return { intensity: +u.uIntensity.value.toFixed(4), sun: u.uSun.value.toArray().map(v=>+v.toFixed(3)), threshold: +u.uThreshold.value.toFixed(2) }; });
console.log("光柱参数:", JSON.stringify(info));

const shot = async (n) => { for (let i=0;i<2;i++){ await new Promise(r=>setTimeout(r,400)); await p.screenshot({ path: `D:/projects/jungle-cabin/shots/ray-${n}-${i}.png` }); } };
await p.evaluate(() => { window.__scene.godPass.enabled = true; });
await shot("on");
await p.evaluate(() => { window.__scene.godPass.enabled = false; });
await shot("off");
console.log("采样完成");
await b.close();
