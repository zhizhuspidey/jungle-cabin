import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 900, height: 560 } });
const p = await b.newPage();
p.on("console", m => console.log("[c]", m.type(), m.text().slice(0, 400)));
p.on("pageerror", e => console.log("[PAGEERROR]", String(e).slice(0, 600)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1&pr=1", { waitUntil: "load", timeout: 60000 });
await new Promise(r => setTimeout(r, 4000));
const st = await p.evaluate(() => ({
  libs: typeof window.__LIBS, three: !!(window.__LIBS && window.__LIBS.THREE),
  ready: !!window.__READY, scene: !!window.__scene,
  boot: document.getElementById("boot")?.className,
}));
console.log("STATE", JSON.stringify(st));
await b.close();
