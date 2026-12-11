import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new", args: ["--allow-file-access-from-files","--enable-unsafe-swiftshader","--use-angle=d3d11","--ignore-gpu-blocklist"],
  defaultViewport: { width: 900, height: 560 } });
const p = await b.newPage();
await p.goto("file:///D:/projects/jungle-cabin/index.html?day=1&nolock=1&pr=1", { waitUntil: "load", timeout: 90000 });
for (let i=0;i<4;i++){ try { await p.waitForFunction("window.__READY === true",{timeout:25000}); break; } catch {} }
await new Promise(r => setTimeout(r, 1500));
const info = await p.evaluate(() => {
  const s = window.__scene;
  return {
    passTypes: s.composer.passes.map(x => x.constructor.name + (x.enabled ? "" : "(off)")),
    dofEnabled: s.dofPass.enabled,
    tDiffuseIsSceneRT: s.dofPass.uniforms.tDiffuse.value === s.composer.passes[0].uniforms.tDiffuse.value,
    textureID: s.dofPass.textureID,
    sceneRTsize: [s.composer.passes[0].uniforms.tDiffuse.value.image?.width, s.composer.passes[0].uniforms.tDiffuse.value.image?.height],
  };
});
console.log(JSON.stringify(info, null, 1));
await b.close();
