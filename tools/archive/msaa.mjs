import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 788 } });
const p = await b.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0,300)));
p.on("console", m => { if (m.type()==="error") errs.push("C:"+m.text().slice(0,240)); });
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 9000));
const d = await p.evaluate(() => {
  const { renderer, composer, dofPass } = window.__scene;
  dofPass.uniforms.uDebug.value = 2;   // 深度视图
  return { pr: renderer.getPixelRatio(), samples: composer.renderTarget1.samples,
           size: [renderer.domElement.width, renderer.domElement.height], fps: Math.round(window.__perf.fps) };
});
await new Promise(r => setTimeout(r, 600));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/depth-msaa.png" });
await p.evaluate(() => { window.__scene.dofPass.uniforms.uDebug.value = 0; });
await new Promise(r => setTimeout(r, 500));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/msaa-scene.png" });
console.log(JSON.stringify(d), "| 报错:", errs.length ? errs.slice(0,2).join(" | ") : "无");
await b.close();
