import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--disable-web-security"], defaultViewport: { width: 600, height: 400 } });
const p = await b.newPage();
p.on("pageerror", e => console.log("STACK:", (e.stack || String(e)).slice(0, 800)));
await p.goto("file:///D:/projects/jungle-cabin/index.html", { waitUntil: "load", timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await b.close();
