import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 788 } });
const p = await b.newPage();
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 8000));
const d = await p.evaluate(() => {
  const { renderer, composer, scene } = window.__scene;
  const rt = composer.renderTarget1;
  return {
    dpr: window.devicePixelRatio,
    rendererPR: renderer.getPixelRatio(),
    canvasPx: [renderer.domElement.width, renderer.domElement.height],
    cssPx: [renderer.domElement.clientWidth, renderer.domElement.clientHeight],
    rtSamples: rt.samples,
    rtSize: [rt.width, rt.height],
    fps: window.__perf ? Math.round(window.__perf.fps) : -1,
  };
});
console.log(JSON.stringify(d, null, 1));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/soft-default.png" });
await b.close();
