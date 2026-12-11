import puppeteer from 'puppeteer-core';
const ROOT='D:/projects/jungle-cabin';
const Q='nolock=1&pr=1&dlen=100000';
const b=await puppeteer.launch({executablePath:'C://Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:'new',
  args:['--allow-file-access-from-files','--enable-unsafe-swiftshader','--use-angle=d3d11','--ignore-gpu-blocklist','--disable-background-timer-throttling'],
  defaultViewport:{width:1400,height:788,deviceScaleFactor:1}});
const p=await b.newPage();
p.on('pageerror',e=>console.log('ERR',String(e).slice(0,200)));
await p.goto(`file:///${ROOT}/index.html?fresh=1&${Q}&view=fp`,{waitUntil:'load',timeout:60000});
await p.waitForFunction('window.__READY===true',{timeout:30000});
await p.evaluate(()=>{
  const s=window.__scene;
  s.fp.pos.set(6.0,0,8.6); s.fp.yaw=.72; s.fp.pitch=-.06;
  s.U.time.value=321.5;
  s.TARGET.day=0; s.S.day=0; s.TARGET.fog=.45; s.S.fog=.45; s.TARGET.rain=0; s.S.rain=0;
  s.weatherMem.dryDays=3; s.weatherMem.lastRainEnd=200;
  const ls=window.__lanternState; ls.fuel=.72; ls.tier=1; ls.on=true; ls.level=1;
  const fs=window.__fireState; fs.fuel=.55; fs.on=true; fs.level=1;
  s.weatherAuto.next = s.U.time.value + 100000;   // 别让调度在截图前把天气换掉
  s.weatherAuto.dayNext = s.U.time.value + 100000;
  s.saveWorld();
  s.world.muted = true;                           // pagehide 不许覆盖 expected
});
await new Promise(r=>setTimeout(r,600));
await p.screenshot({path:`${ROOT}/shots/world-before-reload.png`});
await p.goto(`file:///${ROOT}/index.html?${Q}`,{waitUntil:'load',timeout:60000});
await p.waitForFunction('window.__READY===true',{timeout:30000});
await new Promise(r=>setTimeout(r,2500));
const st=await p.evaluate(()=>{const s=window.__scene;return {day:s.S.day,fog:s.S.fog,fp:s.fp.on,yaw:s.fp.yaw,pos:[s.fp.pos.x,s.fp.pos.z],fuel:window.__lanternState.fuel,on:window.__lanternState.on,fire:window.__fireState.on,lampI:s.lanternLight.intensity,fireI:s.cabin.userData.fireLight.intensity,hints:window.__hintFlash}});
console.log(JSON.stringify(st));
await p.screenshot({path:`${ROOT}/shots/world-after-reload.png`});
await p.evaluate(()=>localStorage.removeItem('jc-world-v1'));
await b.close();
