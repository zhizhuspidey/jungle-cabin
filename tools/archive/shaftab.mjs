import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 788 } });
const p = await b.newPage();
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&fog=1&nolock=1&pr=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 3000));
const shafts = await p.evaluate(() => {
  const list = []; window.__scene.scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uWarm) list.push(o); });
  window.__shafts = list; return list.length;
});
console.log("光柱数量:", shafts);
const shot = async (n) => { for (let i=0;i<2;i++){ await new Promise(r=>setTimeout(r,350)); await p.screenshot({ path: `D:/projects/jungle-cabin/shots/shaft-${n}-${i}.png` }); } };
await p.evaluate(() => window.__shafts.forEach(o => o.visible = true));
await shot("on");
await p.evaluate(() => window.__shafts.forEach(o => o.visible = false));
await shot("off");
console.log("完成");
await b.close();
