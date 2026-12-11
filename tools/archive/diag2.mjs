import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 800, height: 500 } });
const p = await b.newPage();
const errs = [];
p.on("console", m => { const t = m.text(); if (/error|Error|GL_|shader|Shader/.test(t)) errs.push(t.slice(0, 300)); });
p.on("pageerror", e => errs.push("PAGEERROR " + String(e).slice(0, 300)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1&pr=0.5", { waitUntil: "load", timeout: 90000 });
for (let i=0;i<4;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2500));
const st = await p.evaluate(() => {
  const s = window.__scene;
  return {
    ready: !!window.__READY,
    passes: s.composer.passes.map(x => x.constructor.name),
    focus: s.bokeh ? +s.bokeh.uniforms.focus.value.toFixed(2) : null,
    maxblur: s.bokeh ? +s.bokeh.uniforms.maxblur.value.toFixed(4) : null,
  };
});
console.log("STATE", JSON.stringify(st));
console.log("问题:", errs.length ? errs.slice(0,5).join(" | ") : "无");
await b.close();
