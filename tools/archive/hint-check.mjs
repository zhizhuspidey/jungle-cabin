import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'C://Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:'new',
  args:['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist','--disable-background-timer-throttling'],
  defaultViewport:{width:1280,height:720,deviceScaleFactor:1}});
const p=await b.newPage();
p.on('pageerror',e=>console.log('ERR',String(e).slice(0,200)));
await p.goto('file:///D:/projects/jungle-cabin/index.html?fresh=1&pr=1',{waitUntil:'load',timeout:60000});
await p.waitForFunction('window.__READY===true',{timeout:30000});
await new Promise(r=>setTimeout(r,4600));
console.log(await p.evaluate(()=>({hint:document.getElementById('hint').textContent,flash:window.__hintFlash,greet:window.__scene.guide.greet,step:window.__scene.guide.step})));
await p.evaluate(()=>localStorage.removeItem('jc-world-v1'));
await b.close();
