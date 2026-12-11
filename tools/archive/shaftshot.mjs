import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 788 } });
for (const [tag, q] of [["shaft-clear","day=1&fog=0"],["shaft-fog","day=1&fog=1"],["shaft-nightfog","day=0&fog=1"]]) {
  const p = await b.newPage();
  await p.goto(`file:///D:/projects/jungle-cabin/index.html?${q}&nolock=1&pr=1`, { waitUntil: "load", timeout: 60000 });
  for (let i=0;i<3;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:20000}); break; } catch {} }
  await new Promise(r => setTimeout(r, 5000));
  const op = await p.evaluate(() => {
    const u = window.__scene.scene.getObjectByProperty("type","Mesh");
    let m = null; window.__scene.scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uWarm && !m) m = o.material; });
    return m ? +m.uniforms.uOpacity.value.toFixed(3) : -1;
  });
  await p.screenshot({ path: `D:/projects/jungle-cabin/shots/${tag}.png` });
  console.log(`${tag}: opacity=${op}`);
  await p.close();
}
await b.close();
