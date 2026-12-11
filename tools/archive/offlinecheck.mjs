import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1000, height: 600 } });
const p = await b.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
p.on("requestfailed", r => errs.push("REQFAIL " + r.url().slice(0, 80)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1", { waitUntil: "load", timeout: 60000 });
let ok = false;
for (let i = 0; i < 3; i++) { try { await p.waitForFunction("window.__READY === true", { timeout: 20000 }); ok = true; break; } catch {} }
await new Promise(r => setTimeout(r, 1500));
await p.screenshot({ path: "D:/projects/jungle-cabin/shots/offline-check.png" });
console.log("离线版就绪:", ok, "| 报错:", errs.length ? errs.slice(0, 3).join(" | ") : "无");
await b.close();
