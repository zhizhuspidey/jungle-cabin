import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1200, height: 675 } });
const p = await b.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 200)); });
await p.goto("file:///D:/projects/jungle-cabin/index-offline.html?day=1&fog=0&nolock=1&pr=1", { waitUntil: "load", timeout: 60000 });
for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2500));
const gi = await p.evaluate(() => { const u = window.__scene ? null : null;
  const g = [...document.querySelectorAll("canvas")].length;
  return { canvas: g, god: window.__GOD ? window.__GOD : "未导出" }; });
// 晴天和雾天各拍一张，比较体积光
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/ray-clear.png" });
await p.keyboard.press("KeyF");
await new Promise(r => setTimeout(r, 2500));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/ray-fog.png" });
console.log("就绪, canvas:", gi.canvas, "| 报错:", errs.length ? errs.slice(0,3).join(" | ") : "无");
await b.close();
