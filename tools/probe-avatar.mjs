// 人物模型探针：NYC 模板移植 —— 加载成功、肩后相机下带头可见、行走切步态、动态藏头接口
// 阶段16：惰性加载语义 —— 启动（第三人称）时人物尚未解码，enterFP 才触发注入/解码
import puppeteer from 'puppeteer-core';

const ROOT = 'D:/projects/jungle-cabin';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: 'new',
  args: ['--allow-file-access-from-files', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1400, height: 788, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 240)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto(`file:///${ROOT}/index.html?day=1&fog=0&envoff=1&nolock=1&pr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__READY === true', { timeout: 20000 });

/* 阶段16 惰性加载断言 ①：启动（第三人称）时人物尚未解码 —— 引擎/资源全局已就位（离线版），
   atob + GLTF 解析推迟到首进第一人称 */
const lazy = await page.evaluate(() => ({
  avatar: window.__scene.fp.avatar,
  engine: !!window.NYC_AVATAR,
  assets: !!window.AVATAR_ASSETS,
}));
console.log(`[0] lazy boot : avatar=${lazy.avatar === null ? 'null(未解码)' : 'loaded'} engine=${lazy.engine} assets=${lazy.assets}`);

/* enterFP 触发惰性加载，等人物就位（离线版解码 5.6MB + GLTF 解析，给足时间） */
await page.evaluate(() => window.__scene.enterFP());
const loaded = await page.waitForFunction('window.__scene.fp.avatar !== null', { timeout: 90000 })
  .then(() => true).catch(() => false);
const info = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  if (!a) return null;
  return {
    clips: a.clips,
    state: a.state,
    headMeshes: a.headMeshes ? a.headMeshes.length : -1,
    headVisible: a.headMeshes && a.headMeshes.length ? a.headMeshes.every(m => m.visible) : null,
    groupVisible: a.group.visible,
  };
});
console.log('[1] avatar loaded:', JSON.stringify(info));

await new Promise(r => setTimeout(r, 1500));
const s1 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  const p = a.group.position;
  return { vis: a.group.visible, state: a.state,
           headVis: a.headMeshes.every(m => m.visible),
           camD: +window.__scene.fp.camD.toFixed(2),
           x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
});
console.log('[2] first person (shoulder):', JSON.stringify(s1));

// 直走 2s：应切 walk 且腿部骨骼四元数在动
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 2000));
const s2 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  const thigh = a.bones['thigh_l'];
  return { state: a.state,
           thighQ: thigh ? [+thigh.quaternion.x.toFixed(3), +thigh.quaternion.y.toFixed(3), +thigh.quaternion.z.toFixed(3), +thigh.quaternion.w.toFixed(3)] : null };
});
await page.keyboard.up('KeyW');
await new Promise(r => setTimeout(r, 800));
const s3 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  const thigh = a.bones['thigh_l'];
  return { state: a.state, thighQ: thigh ? [+thigh.quaternion.x.toFixed(3), +thigh.quaternion.y.toFixed(3), +thigh.quaternion.z.toFixed(3), +thigh.quaternion.w.toFixed(3)] : null };
});
console.log('[3] walking:', JSON.stringify(s2));
console.log('[4] stopped :', JSON.stringify(s3));

// 动态藏头接口：贴墙/眼高路径由 updateFP 调 setHeadVisible
const s4 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  a.setHeadVisible(false);
  const hidden = a.headMeshes.every(m => !m.visible);
  a.setHeadVisible(true);
  const back = a.headMeshes.every(m => m.visible);
  return { hidden, back };
});
console.log('[4] setHeadVisible:', JSON.stringify(s4));

// 按左移（A）：角色应朝移动方向转身（head → −π/2），而不是背对镜头往左平移
await page.evaluate(() => { window.__scene.fp.yaw = 0; window.__scene.fp.head = Math.PI; });
await new Promise(r => setTimeout(r, 300));
await page.keyboard.down('KeyA');
await new Promise(r => setTimeout(r, 1200));
const s4b = await page.evaluate(() => {
  const fp = window.__scene.fp;
  return { head: +fp.head.toFixed(2), rotY: +fp.avatar.group.rotation.y.toFixed(2) };
});
await page.keyboard.up('KeyA');
console.log('[4b] strafe-left turn:', JSON.stringify(s4b), '（期望 head → -1.57）');

await page.evaluate(() => window.__scene.leaveFP());
await new Promise(r => setTimeout(r, 400));
const s5 = await page.evaluate(() => {
  const a = window.__scene.fp.avatar;
  return { vis: a.group.visible, fov: window.__scene.camera.fov };
});
console.log('[5] third person:', JSON.stringify(s5));

await browser.close();
let fail = 0;
const norm = (a) => { a = a % (2 * Math.PI); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };
const expect = (cond, name) => { if (!cond){ console.log(`FAIL: ${name}`); fail++; } };
expect(lazy.avatar === null, '阶段16 惰性：启动（第三人称）时人物尚未解码');
expect(lazy.engine && lazy.assets, '离线版引擎/资源全局已就位（仅解码推迟到 enterFP）');
expect(loaded === true, 'enterFP 触发惰性加载，人物在 90s 内就位');
expect(!!info, '人物模型加载成功（avatar 就位）');
expect(info && info.clips.includes('idle') && info.clips.includes('walk') && info.clips.includes('run'), '三段烘焙动画就位');
expect(info && info.headMeshes >= 4, '头部件清单已收集（脸/眼/发等）');
expect(s1.vis && s1.headVis && s1.camD > 1.5, '肩后相机下人物带头可见（camD 未收缩）');
expect(s1.state === 'idle', '静止时 Idle 动画');
expect(s2.state === 'walk' || s2.state === 'run', '行走切换步态动画');
expect(JSON.stringify(s2.thighQ) !== JSON.stringify(s3.thighQ), '行走时腿部骨骼四元数在动（retarget 生效）');
expect(s4.hidden && s4.back, 'setHeadVisible 动态藏头/恢复生效');
expect(Math.abs(norm(s4b.head - (-Math.PI / 2))) < .35 && Math.abs(norm(s4b.rotY - s4b.head)) < .01, '按 A 时角色朝移动方向转身（head≡−π/2 且同步到模型）');
expect(s5.vis === false && s5.fov === 46, '第三人称隐藏人物、fov 还原');
expect(errors.length === 0, '零页面报错');
if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
console.log(fail === 0 ? 'AVATAR PROBE: ALL PASS' : `AVATAR PROBE: ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
