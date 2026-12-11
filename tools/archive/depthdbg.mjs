import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1000, height: 600 } });
const p = await b.newPage();
p.on("pageerror", e => console.log("PAGEERROR", String(e).slice(0,300)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1&pr=1", { waitUntil: "load", timeout: 90000 });
for (let i=0;i<4;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2000));
await p.evaluate(() => { window.__scene.dofPass.uniforms.uDebug.value = 1; });
await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/depth-debug.png" });
const u = await p.evaluate(() => {
  const u = window.__scene.dofPass.uniforms;
  return { near: u.uNear.value, far: u.uFar.value, focus: +u.uFocus.value.toFixed(2),
           aperture: u.uAperture.value, maxR: u.uMaxR.value };
});
console.log("uniforms:", JSON.stringify(u));
await b.close();
