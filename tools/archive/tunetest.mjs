import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 } });
const p = await b.newPage();
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&fog=0&nolock=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 9000));
const shot = async (n) => { await new Promise(r=>setTimeout(r,600)); await p.screenshot({ path: `D:/projects/jungle-cabin/shots/tune-${n}.png` }); };
await shot("dof-on");
await p.evaluate(() => { window.__scene.dofPass.enabled = false; });
await shot("dof-off");
console.log("完成");
await b.close();
