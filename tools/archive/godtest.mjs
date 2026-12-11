import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1200, height: 675 } });
for (const g of [4, 8]) {
  const p = await b.newPage();
  await p.goto(`file:///D:/projects/jungle-cabin/index-offline.html?day=1&fog=1&nolock=1&pr=1&god=${g}`, { waitUntil: "load", timeout: 60000 });
  for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
  await new Promise(r => setTimeout(r, 2500));
  const iv = await p.evaluate(() => +window.__scene.godPass.uniforms.uIntensity.value.toFixed(3));
  await p.screenshot({ path: `D:/projects/jungle-cabin/shots/god-${g}.png` });
  console.log(`gain=${g} intensity=${iv}`);
  await p.close();
}
await b.close();
