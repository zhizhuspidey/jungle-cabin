import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1200, height: 675 } });
for (const round of [1, 2]) {
  const p = await b.newPage();
  const t0 = Date.now();
  await p.goto("file:///D:/projects/jungle-cabin/index.html", { waitUntil: "load", timeout: 60000 });
  const tLoad = Date.now() - t0;
  await p.waitForFunction("window.__READY === true", { timeout: 30000 });
  const tReady = Date.now() - t0;
  const boot = await p.evaluate(() => document.getElementById("boot")?.className || "");
  console.log(`第 ${round} 次: DOM就绪 ${tLoad} ms | 首帧就绪 ${tReady} ms | boot=${boot}`);
  await p.close();
}
await b.close();
