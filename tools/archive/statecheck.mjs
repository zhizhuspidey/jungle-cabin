import puppeteer from "puppeteer-core";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 900, height: 560 } });
const p = await b.newPage();
p.on("pageerror", e => console.log("PAGEERROR", String(e).slice(0,300)));
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1&pr=1", { waitUntil: "load", timeout: 90000 });
for (let i=0;i<4;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 2000));

const cap = async (name) => {
  await new Promise(r => setTimeout(r, 500));
  const path = `D:/projects/jungle-cabin/shots/${name}.png`;
  await p.screenshot({ path });
  const h = createHash("md5").update(readFileSync(path)).digest("hex").slice(0,10);
  const st = await p.evaluate(() => ({
    passes: window.__scene.composer.passes.map(x => x.constructor.name),
    enabled: window.__scene.composer.passes.map(x => x.enabled),
    dbg: window.__scene.dofPass.uniforms.uDebug.value,
  }));
  console.log(`${name}: hash=${h} enabled=${JSON.stringify(st.enabled)} uDebug=${st.dbg}`);
};
await cap("t-on");
await p.evaluate(() => { window.__scene.dofPass.enabled = false; });
await cap("t-off");
await p.evaluate(() => { window.__scene.dofPass.enabled = true; window.__scene.dofPass.uniforms.uDebug.value = 1; });
await cap("t-dbg");
await b.close();
