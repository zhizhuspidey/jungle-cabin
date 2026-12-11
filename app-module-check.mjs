
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

window.THREE = THREE;   // 供 data/avatar-engine.js（经典脚本，运行在全局域）在调用期解析 THREE
window.NYC_AVATAR?.setLoader?.(GLTFLoader);










/* =====================================================================
   0. 状态（所有视觉效果都由这三个数插值出来，切换是渐变的）
   ===================================================================== */
const Q = new URLSearchParams(location.search);
/* 后者覆盖：--extra 追加的同名参数要覆盖 CASES 的基础 query（如 day=.45 覆盖 day=1） */
const QLAST = (k, dflt) => { const v = Q.getAll(k); return v.length ? +v[v.length - 1] : dflt; };
const TARGET = {
  day:  QLAST('day', 1),          // 1 = 白天, 0 = 黑夜, 0~1 = 过渡（0.45 ≈ 黄金时刻）
  fog:  QLAST('fog', 0),          // 1 = 起雾, 0 = 晴朗
  rain: QLAST('rain', 0),         // 1 = 下雨（第三种天气，可与晴/雾叠加）
  view: Q.get('view') || 'tp',
};
const S = { day: TARGET.day, fog: TARGET.fog, rain: TARGET.rain, view: TARGET.view };
const NOLOCK = Q.has('nolock');
/* ?flashat=N：t∈[N, N+3) 强制雷闪窗（回归截图用）；不传则 30s 后每 17s 一次真实周期闪 */
const FLASH_AT = parseFloat(Q.get('flashat')) || 0;
/* 昼夜 / 天气已全部改为被动环境（明日之后式）：无手动按钮与 F/N/R/Y 键。
   ?cycle=N 仍可压昼夜周期秒数（演示/回归用）；?envoff=1 冻结被动调度（verify 四场景锁定）。
   ?wauto/WMIN 旧参数保留兼容：wmin 仍压最短停驻秒数（探针调试用），wauto 视为开启（现默认即开） */
const CYCLE = parseFloat(Q.get('cycle')) || 0;
const ENVOFF = QLAST('envoff', 0) === 1;
const WAUTO = QLAST('wauto', 0) === 1;
const WMIN = Math.max(0, parseFloat(Q.get('wmin')) || 0);

/* 可复现随机：默认固定种子，每次加载生成完全相同的场景布局，A/B 对比才成立。
   ?seed=N 可换一套布局；所有场景代码统一走 R()，不再直接调用 Math.random */
const SEED = (Q.has('seed') ? (+Q.get('seed') >>> 0) : 0x1a2b3c4d) || 1;
let _rngState = SEED;
function R(){
  _rngState = (_rngState + 0x6D2B79F5) | 0;       // mulberry32
  let t = Math.imul(_rngState ^ (_rngState >>> 15), 1 | _rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* 细节随机流：新增装饰（贴图 / 枝 / 根 / 草 / 石 / 云）专用，绝不消耗布局流 R()。
   这样加再多装饰也不会挪动优化前任何一棵树的位置，A/B 仍逐点可比。 */
let _dState = (SEED ^ 0x9e3779b9) >>> 0;
function D(){
  _dState = (_dState + 0x6D2B79F5) | 0;
  let t = Math.imul(_dState ^ (_dState >>> 15), 1 | _dState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function drnd(a, b){ return a + D() * (b - a); }

/* 自动天气轮转随机流 W()：独立于布局流 R() 与装饰流 D()，
   同一 SEED 下序列可复现；被动昼夜用同一 W() 流（声明顺序固定，序列确定） */
let _wRng = (SEED ^ 0x51ed270b) >>> 0;
function W(){
  _wRng = (_wRng + 0x6D2B79F5) | 0;
  let t = Math.imul(_wRng ^ (_wRng >>> 15), 1 | _wRng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* 画质档位：auto=自适应 / high=锁定高画质 / ultra=锁定超高画质
   ?pr=... 强制像素比（优先级最高），?q=... 选档，?dof=1 开景深 */
const QUALITY = Q.get('q') || 'auto';
const FORCED_PR = parseFloat(Q.get('pr')) || 0;
const DPR = devicePixelRatio || 1;
const QCFG_ALL = {
  auto:  { maxPR: Math.min(DPR, 1.5), initPR: Math.min(DPR, 1.25), minPR: .86, msaa: 4, shadow: 1536, terSeg: 168 },
  // high / ultra 是超采样档：即使屏幕 DPR=1，也按更高内部分辨率渲染再下采样
  high:  { maxPR: 1.75, initPR: 1.50, minPR: 1.25, msaa: 4, shadow: 2048, terSeg: 192 },
  ultra: { maxPR: 2.00, initPR: 2.00, minPR: 2.00, msaa: 8, shadow: 3072, terSeg: 224 },
};
const QCFG = QCFG_ALL[QUALITY] || QCFG_ALL.auto;
const MAX_PR = FORCED_PR || QCFG.maxPR;
const MIN_PR = FORCED_PR || Math.min(QCFG.minPR, QCFG.maxPR);   // 保证下限不越过上限
let pr = FORCED_PR || QCFG.initPR;

/* =====================================================================
   1. 渲染器 / 场景 / 相机
   ===================================================================== */
const canvas = document.getElementById('app');
// 场景渲染到自带 RenderTarget，默认 framebuffer 的 antialias 不起作用；
// 真正的抗锯齿由 sceneRT.samples（MSAA）+ alphaToCoverage 提供
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance'
});
renderer.setPixelRatio(pr);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;      // 每帧手动 reset，才能统计整帧 draw call

const gl = renderer.getContext();
const MAX_SAMPLES = renderer.capabilities.isWebGL2 ? (gl.getParameter(gl.MAX_SAMPLES) || 0) : 0;
const FLOAT_RT = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('WEBGL_color_buffer_float');
const MSAA_OVERRIDE = Q.has('msaa') ? Math.max(0, Math.min(8, parseInt(Q.get('msaa'), 10) || 0)) : null;  // ?msaa=0|2|4|8
const SAMPLES = MSAA_OVERRIDE !== null
  ? (MAX_SAMPLES >= MSAA_OVERRIDE ? MSAA_OVERRIDE : 0)
  : ((MAX_SAMPLES >= 2 && FLOAT_RT) ? Math.min(QCFG.msaa, MAX_SAMPLES) : 0);
const MAX_ANISO = Math.min(16, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fb9a8, 0.012);

const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 600);
camera.position.set(11.6, 3.55, 14.8);

const clock = new THREE.Clock();
const U = { time: { value: 0 }, wind: { value: 1 } };   // 共享 uniform

/* =====================================================================
   2. 程序化贴图（canvas 生成，零外部资源）
   ===================================================================== */
function cv(size){ const c=document.createElement('canvas'); c.width=c.height=size; return c; }

function leafTexture(){
  const SZ = 1024, C = SZ / 2, c = cv(SZ), g = c.getContext('2d');
  g.clearRect(0,0,SZ,SZ);
  const leaf = (x,y,len,wid,rot,hue) => {
    g.save(); g.translate(x,y); g.rotate(rot);
    // 带细锯齿的叶缘轮廓（比原来的光滑二次曲线更经得起近看）
    const N = 16, edge = [];
    for (let k=0;k<=N;k++){
      const t=k/N;
      const w = wid * Math.sin(Math.PI*Math.pow(t,.82)) * (1 - .10*t);
      const tooth = (k>0 && k<N) ? (k%2 ? 1.0 : .86) : 1;
      edge.push([w*tooth, -len*t]);
    }
    g.beginPath(); g.moveTo(0,0);
    for (let k=1;k<=N;k++) g.lineTo(edge[k][0], edge[k][1] - (k%2?0:len*.004));
    for (let k=N;k>=1;k--) g.lineTo(-edge[k][0], edge[k][1] - (k%2?0:len*.004));
    g.closePath();
    const grd = g.createLinearGradient(-wid,0,wid,-len);
    grd.addColorStop(0,  `hsl(${hue},36%,19%)`);
    grd.addColorStop(.42,`hsl(${hue+3},46%,38%)`);
    grd.addColorStop(1,  `hsl(${hue+9},52%,57%)`);
    g.fillStyle = grd; g.fill();
    g.save(); g.clip();
    // 主脉
    g.strokeStyle = `hsla(${hue+14},38%,78%,.62)`; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(0,2); g.quadraticCurveTo(wid*.12,-len*.5,0,-len*.96); g.stroke();
    // 8 对侧脉，越往尖端越细越淡
    for (let k=1;k<=8;k++){
      const t=k/9, yy=-len*t, ww=wid*Math.sin(Math.PI*Math.pow(t,.82))*.82;
      g.strokeStyle=`hsla(${hue+12},36%,74%,${(.42-t*.16).toFixed(3)})`;
      g.lineWidth=1.5-t*.7;
      for (const s of [-1,1]){
        g.beginPath(); g.moveTo(0,yy);
        g.quadraticCurveTo(s*ww*.55, yy-len*.045, s*ww*.96, yy-len*.115); g.stroke();
      }
    }
    // 叶肉斑驳 + 少量病斑，避免整片平涂
    for (let k=0;k<26;k++){
      g.fillStyle=`hsla(${hue+drnd(-12,18)},${drnd(28,52)|0}%,${drnd(28,66)|0}%,${drnd(.03,.13).toFixed(3)})`;
      g.beginPath();
      g.ellipse(drnd(-wid*.75,wid*.75), -len*drnd(.08,.92), drnd(3,14), drnd(6,26), drnd(-.5,.5), 0, 6.2832);
      g.fill();
    }
    g.strokeStyle='rgba(235,255,214,.10)'; g.lineWidth=wid*.28;
    g.beginPath(); g.moveTo(-wid*.28,-len*.12);
    g.quadraticCurveTo(-wid*.16,-len*.55,0,-len*.88); g.stroke();
    g.restore();
    g.lineWidth=1.8; g.strokeStyle=`hsla(${hue-6},40%,16%,.75)`; g.stroke();
    g.restore();
  };
  for(let i=0;i<38;i++){
    const a = D()*Math.PI*2, r = 80+D()*350;
    leaf(C+Math.cos(a)*r, C+Math.sin(a)*r,
         180+D()*200, 56+D()*56,
         D()*Math.PI*2, 92+D()*38);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
  return t;
}

function fernTexture(){
  const SZ = 1024, c = cv(SZ), g = c.getContext('2d');
  g.clearRect(0,0,SZ,SZ);
  // 真正的羽状复叶：主茎 + 26 对小叶，每片小叶再带裂齿与叶脉
  const frond = (x0, rot, scale) => {
    g.save(); g.translate(x0, SZ+16); g.rotate(rot); g.scale(scale, scale);
    g.strokeStyle='hsla(108,32%,22%,1)'; g.lineWidth=6;
    g.beginPath(); g.moveTo(0,0); g.quadraticCurveTo(26,-420,-8,-880); g.stroke();
    for(let i=0;i<26;i++){
      const t=i/26, y=-t*850, len=182*(1-t*.78)+14;
      const bx=10*Math.sin(t*Math.PI)-t*14;
      for (const s of [-1,1]){
        g.save(); g.translate(bx,y);
        g.beginPath(); g.moveTo(0,0);
        g.quadraticCurveTo(s*len*.46, -len*.20, s*len, -len*.56);
        g.quadraticCurveTo(s*len*.58, -len*.08, 0, 0);
        g.closePath();
        const hue = 98+t*24;
        const grd = g.createLinearGradient(0,0,s*len,-len*.5);
        grd.addColorStop(0,`hsla(${hue},40%,${24+t*18}%,1)`);
        grd.addColorStop(1,`hsla(${hue+8},48%,${40+t*22}%,1)`);
        g.fillStyle=grd; g.fill();
        // 小叶主脉
        g.strokeStyle=`hsla(${hue+12},40%,74%,.48)`; g.lineWidth=1.4;
        g.beginPath(); g.moveTo(0,0);
        g.quadraticCurveTo(s*len*.5,-len*.22,s*len*.94,-len*.52); g.stroke();
        // 裂齿
        for(let k=1;k<=5;k++){
          const q=k/6;
          g.strokeStyle=`hsla(${hue+10},38%,68%,.32)`; g.lineWidth=1.0;
          g.beginPath();
          g.moveTo(s*len*q*.92, -len*.52*q);
          g.lineTo(s*len*(q*.92+.05), -len*(.52*q+.10)); g.stroke();
        }
        g.restore();
      }
    }
    g.restore();
  };
  frond(188,-.10,.95); frond(512,0,1.0); frond(836,.10,.95);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
  return t;
}

function softDot(){
  const SZ = 128, C = SZ/2, c = cv(SZ), g = c.getContext('2d');
  const grd = g.createRadialGradient(C,C,0,C,C,C);
  grd.addColorStop(0,'rgba(255,255,255,1)');
  grd.addColorStop(.35,'rgba(255,255,255,.55)');
  grd.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=grd; g.fillRect(0,0,SZ,SZ);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

function barkTexture(){
  const SZ = 512, c = cv(SZ), g = c.getContext('2d');
  g.fillStyle='#5a4732'; g.fillRect(0,0,SZ,SZ);
  // 纵向沟壑 + 亮边
  for(let i=0;i<760;i++){
    const x=D()*SZ, y=D()*SZ, h=36+D()*300;
    g.strokeStyle=`rgba(${26+D()*34|0},${18+D()*24|0},${10+D()*16|0},${(.10+D()*.28).toFixed(3)})`;
    g.lineWidth=.8+D()*4.2;
    g.beginPath(); g.moveTo(x,y);
    g.bezierCurveTo(x+drnd(-5,5),y+h*.3, x+drnd(-7,7),y+h*.7, x+drnd(-4,4),y+h); g.stroke();
    g.strokeStyle=`rgba(${168+D()*56|0},${138+D()*46|0},${98+D()*36|0},${(.04+D()*.13).toFixed(3)})`;
    g.lineWidth=1.1;
    g.beginPath(); g.moveTo(x+3.5,y); g.lineTo(x+drnd(1,6),y+h); g.stroke();
  }
  // 横向裂纹
  for(let i=0;i<170;i++){
    const x=D()*SZ, y=D()*SZ, w=6+D()*34;
    g.strokeStyle=`rgba(26,18,10,${(.12+D()*.22).toFixed(3)})`; g.lineWidth=1+D()*2;
    g.beginPath(); g.moveTo(x,y); g.lineTo(x+w,y+drnd(-4,4)); g.stroke();
  }
  // 节疤
  for(let i=0;i<8;i++){
    const x=D()*SZ, y=D()*SZ, r=7+D()*15;
    for(let k=4;k>=1;k--){
      g.strokeStyle=`rgba(48,32,18,${.10+.09*(4-k)})`; g.lineWidth=2;
      g.beginPath(); g.ellipse(x,y,r*k*.32,r*k*.60,0,0,6.2832); g.stroke();
    }
  }
  // 苔斑
  for(let i=0;i<120;i++){
    g.fillStyle=`rgba(${64+D()*44|0},${88+D()*52|0},${40+D()*30|0},${(.03+D()*.13).toFixed(3)})`;
    g.beginPath(); g.ellipse(D()*SZ,D()*SZ,4+D()*24,3+D()*13,D()*3,0,6.2832); g.fill();
  }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(2,3); return t;
}

/* ---- 第二阶段：建筑 / 地面 / 天空用的程序化贴图 ---- */
function makeTex(c, rx=1, ry=1){
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.anisotropy = MAX_ANISO;
  return t;
}
/* 从颜色贴图直接生成灰度凹凸：亮边=凸起、暗缝=凹陷，不需要额外采样源 */
function bumpFrom(src, rx=1, ry=1){
  const c = cv(src.width), g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const im = g.getImageData(0,0,c.width,c.height), d = im.data;
  for (let i=0;i<d.length;i+=4){
    const l = (d[i]*.3 + d[i+1]*.59 + d[i+2]*.11) | 0;
    d[i]=d[i+1]=d[i+2]=l; d[i+3]=255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.anisotropy = MAX_ANISO;
  return t;
}

/* 原木：纵向木纹 + 节疤 + 苔斑（canvas 纵向 = 圆木长度方向） */
function logTexture(){
  const SZ=512, c=cv(SZ), g=c.getContext('2d');
  g.fillStyle='#8a6c48'; g.fillRect(0,0,SZ,SZ);
  for(let i=0;i<820;i++){
    const x=D()*SZ, y=D()*SZ, h=34+D()*300;
    g.strokeStyle=`rgba(${42+D()*46|0},${28+D()*32|0},${16+D()*20|0},${(.05+D()*.20).toFixed(3)})`;
    g.lineWidth=.6+D()*3.4;
    g.beginPath(); g.moveTo(x,y);
    g.bezierCurveTo(x+drnd(-4,4),y+h*.3, x+drnd(-6,6),y+h*.7, x+drnd(-3,3),y+h); g.stroke();
    g.strokeStyle=`rgba(${186+D()*54|0},${156+D()*50|0},${116+D()*40|0},${(.04+D()*.12).toFixed(3)})`;
    g.lineWidth=.9;
    g.beginPath(); g.moveTo(x+3,y); g.lineTo(x+drnd(0,5),y+h); g.stroke();
  }
  for(let i=0;i<9;i++){
    const x=D()*SZ, y=D()*SZ, r=6+D()*16;
    for(let k=4;k>=1;k--){
      g.strokeStyle=`rgba(56,38,22,${.10+.08*(4-k)})`; g.lineWidth=2;
      g.beginPath(); g.ellipse(x,y,r*k*.34,r*k*.62,0,0,6.2832); g.stroke();
    }
  }
  for(let i=0;i<80;i++){
    g.fillStyle=`rgba(${68+D()*42|0},${90+D()*52|0},${42+D()*30|0},${(.03+D()*.12).toFixed(3)})`;
    g.beginPath(); g.ellipse(D()*SZ,D()*SZ,4+D()*22,3+D()*12,D()*3,0,6.2832); g.fill();
  }
  return c;
}

/* 木板：板缝 + 木纹 + 钉头 */
function plankTexture(){
  const SZ=512, c=cv(SZ), g=c.getContext('2d');
  g.fillStyle='#a07c52'; g.fillRect(0,0,SZ,SZ);
  const N=4, bw=SZ/N;
  for(let b=0;b<N;b++){
    const x0=b*bw;
    g.fillStyle=`hsl(${30+D()*8},${28+D()*12}%,${34+D()*12}%)`;
    g.fillRect(x0,0,bw,SZ);
    for(let i=0;i<110;i++){
      const x=x0+D()*bw, y=D()*SZ, h=40+D()*260;
      g.strokeStyle=`rgba(${50+D()*40|0},${34+D()*26|0},${20+D()*18|0},${(.05+D()*.18).toFixed(3)})`;
      g.lineWidth=.6+D()*2.2;
      g.beginPath(); g.moveTo(x,y);
      g.bezierCurveTo(x+drnd(-3,3),y+h*.4, x+drnd(-4,4),y+h*.7, x+drnd(-2,2),y+h); g.stroke();
    }
    g.fillStyle='rgba(28,20,12,.72)'; g.fillRect(x0,0,3,SZ);
    g.fillStyle='rgba(226,200,158,.16)'; g.fillRect(x0+3,0,2,SZ);
    for(const yy of [42, SZ-42]){
      g.fillStyle='rgba(38,36,32,.85)'; g.beginPath(); g.arc(x0+bw*.5,yy,4.2,0,6.2832); g.fill();
      g.fillStyle='rgba(198,186,164,.30)'; g.beginPath(); g.arc(x0+bw*.5-.8,yy-.8,1.6,0,6.2832); g.fill();
    }
  }
  return c;
}

/* 木瓦：错缝排列、下沿投影、上沿亮边、零星苔痕 */
function shingleTexture(){
  const SZ=512, c=cv(SZ), g=c.getContext('2d');
  g.fillStyle='#43413b'; g.fillRect(0,0,SZ,SZ);
  const rows=9, rh=SZ/rows, cols=6, cw=SZ/cols;
  for(let r=0;r<rows;r++){
    const off=(r%2)?cw*.5:0;
    for(let k=-1;k<=cols;k++){
      const x=k*cw+off, y=r*rh;
      g.fillStyle=`hsl(${30+D()*16},${7+D()*8}%,${32+D()*22}%)`;
      g.fillRect(x+2,y+2,cw-4,rh-5);
      for(let i=0;i<7;i++){
        g.strokeStyle=`rgba(${20+D()*30|0},${18+D()*24|0},${16+D()*20|0},${(.10+D()*.18).toFixed(3)})`;
        g.lineWidth=.7;
        const xx=x+5+D()*(cw-10);
        g.beginPath(); g.moveTo(xx,y+4); g.lineTo(xx+drnd(-3,3),y+rh-7); g.stroke();
      }
      g.fillStyle='rgba(10,10,10,.72)'; g.fillRect(x+2,y+rh-6,cw-4,4);
      g.fillStyle='rgba(214,208,190,.17)'; g.fillRect(x+2,y+2,cw-4,2);
      if (D()<.22){ g.fillStyle='rgba(78,96,52,.24)'; g.fillRect(x+3,y+rh-11,cw-6,5); }
    }
  }
  return c;
}

/* 石砌：不规则石块 + 深灰勾缝 */
function stoneTexture(){
  const SZ=512, c=cv(SZ), g=c.getContext('2d');
  g.fillStyle='#34332e'; g.fillRect(0,0,SZ,SZ);
  const rows=6, rh=SZ/rows;
  for(let r=0;r<rows;r++){
    const off=(r%2)?48:0;
    for(let k=-1;k<8;k++){
      const w=74+D()*42, x=k*82+off, y=r*rh+3, h=rh-7;
      g.fillStyle=`hsl(${36+D()*24},${4+D()*9}%,${26+D()*22}%)`;
      g.beginPath();
      g.moveTo(x+5,y); g.lineTo(x+w-6,y+2); g.lineTo(x+w,y+h-5);
      g.lineTo(x+2,y+h); g.closePath(); g.fill();
      g.strokeStyle='rgba(18,18,16,.6)'; g.lineWidth=2; g.stroke();
      for(let i=0;i<22;i++){
        g.fillStyle=`rgba(${180+D()*50|0},${176+D()*46|0},${160+D()*40|0},${(.03+D()*.11).toFixed(3)})`;
        g.fillRect(x+6+D()*(w-14), y+4+D()*(h-9), 1+D()*3, 1+D()*2);
      }
      g.strokeStyle='rgba(210,206,190,.13)'; g.lineWidth=1;
      g.beginPath(); g.moveTo(x+6,y+2); g.lineTo(x+w-7,y+3); g.stroke();
    }
  }
  return c;
}

/* 圆木端头年轮（CircleGeometry 的 uv 中心正好是 0.5,0.5） */
function endgrainTexture(){
  const SZ=256, C=SZ/2, c=cv(SZ), g=c.getContext('2d');
  g.fillStyle='#d8b98c'; g.fillRect(0,0,SZ,SZ);
  for(let r=9;r<C*1.45;r+=4+D()*5){
    // 环纹加深加粗：远看年轮清晰，而不是一块匀色圆
    g.strokeStyle=`rgba(${70+D()*40|0},${46+D()*26|0},${26+D()*18|0},${(.50+D()*.34).toFixed(3)})`;
    g.lineWidth=1.8+D()*2.6;
    g.beginPath();
    for(let a=0;a<=64;a++){
      const ang=a/64*6.2832;
      const rr=r*(1+.035*Math.sin(ang*5+r*.1)+.02*Math.sin(ang*11));
      const x=C+Math.cos(ang)*rr, y=C+Math.sin(ang)*rr*.96;
      a ? g.lineTo(x,y) : g.moveTo(x,y);
    }
    g.closePath(); g.stroke();
  }
  g.fillStyle='rgba(70,48,28,.8)'; g.beginPath(); g.arc(C,C,5,0,6.2832); g.fill();
  for(let k=0;k<4;k++){
    const a=D()*6.2832;
    g.strokeStyle='rgba(60,40,24,.42)'; g.lineWidth=1.6;
    g.beginPath(); g.moveTo(C,C); g.lineTo(C+Math.cos(a)*C*1.3, C+Math.sin(a)*C*1.3); g.stroke();
  }
  return c;
}

/* 草叶簇（alpha 卡）：一簇 34 根弯叶，带渐变与中脉 */
function grassTexture(){
  const SZ=256, c=cv(SZ), g=c.getContext('2d');
  g.clearRect(0,0,SZ,SZ);
  for(let i=0;i<34;i++){
    const x=18+D()*(SZ-36), h=70+D()*170, w=4+D()*9, bend=drnd(-34,34);
    const grd=g.createLinearGradient(x,SZ,x,SZ-h);
    grd.addColorStop(0,`hsla(${86+D()*30},${38+D()*22}%,${18+D()*10}%,1)`);
    grd.addColorStop(1,`hsla(${78+D()*40},${46+D()*22}%,${42+D()*20}%,1)`);
    g.fillStyle=grd;
    g.beginPath();
    g.moveTo(x-w,SZ);
    g.quadraticCurveTo(x-w*.4+bend*.35,SZ-h*.55,x+bend,SZ-h);
    g.quadraticCurveTo(x+w*.4+bend*.35,SZ-h*.55,x+w,SZ);
    g.closePath(); g.fill();
    g.strokeStyle='rgba(220,240,180,.22)'; g.lineWidth=1;
    g.beginPath(); g.moveTo(x,SZ); g.quadraticCurveTo(x+bend*.35,SZ-h*.5,x+bend,SZ-h); g.stroke();
  }
  return c;
}

/* 云数据贴图（预烘焙）：R=密度 G=受光/厚度 B=高频细节。
   横向周期化，球面接缝不会露馅；把每像素多次 fbm 从 fragment 挪到启动期，省下大量 GPU 时间。 */
function cloudTexture(){
  const W=512, H=256, c=document.createElement('canvas'); c.width=W; c.height=H;
  const g=c.getContext('2d'), im=g.createImageData(W,H), d=im.data;
  const hn=(x,y)=>{ const s=Math.sin(x*127.1+y*311.7)*43758.5453; return s-Math.floor(s); };
  const pvn=(x,y,p)=>{
    const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy;
    const ux=fx*fx*(3-2*fx), uy=fy*fy*(3-2*fy);
    const m=n=>((n%p)+p)%p;
    const a=hn(m(ix),iy), b=hn(m(ix+1),iy), e=hn(m(ix),iy+1), f=hn(m(ix+1),iy+1);
    const t0=a+(b-a)*ux, t1=e+(f-e)*ux;
    return t0+(t1-t0)*uy;
  };
  const pfbm=(u,v,oct)=>{
    let s=0, amp=.55, fr=6;
    for(let i=0;i<oct;i++){ s+=amp*pvn(u*fr, v*fr*.55, fr); fr*=2; amp*=.5; }
    return s;
  };
  for(let j=0;j<H;j++){
    const v=j/(H-1), lat=Math.abs(v-.5)*2, band=.45+.55*(1-Math.pow(lat,1.35));
    for(let i=0;i<W;i++){
      const u=i/W;
      const n=pfbm(u,v,4), n2=pfbm(u+2.2/W,v+2.2/H,3), fine=pvn(u*96,v*52,96);
      let dens=Math.max(0,Math.min(1,(n-.385)/.24))*band;
      const light=Math.max(0,Math.min(1,.5+(n-n2)*7));
      const k=(j*W+i)*4;
      d[k]=(dens*255)|0; d[k+1]=(light*255)|0; d[k+2]=(fine*255)|0; d[k+3]=255;
    }
  }
  g.putImageData(im,0,0);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=THREE.RepeatWrapping; t.wrapT=THREE.ClampToEdgeWrapping;
  t.minFilter=THREE.LinearFilter; t.magFilter=THREE.LinearFilter;
  return t;
}

/* 地面细节贴图：苔藓斑驳 + 泥粒 + 碎石点，按世界坐标平铺，近看地面不再是纯色渐变。
   明度整体压在 .82~1.02，只会轻微调制顶点色，不会改变大块苔/土分布 */
function groundDetailTexture(){
  const SZ = 512, c = cv(SZ), g = c.getContext('2d');
  g.fillStyle = '#ececec'; g.fillRect(0, 0, SZ, SZ);
  // 大块明暗斑（苔藓浓淡）
  for (let i = 0; i < 90; i++){
    const x = D()*SZ, y = D()*SZ, r = 14 + D()*54;
    const l = (200 + D()*46)|0;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${l},${l},${l},${.10 + D()*.16})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(x, y, r, r*(.55+D()*.5), D()*Math.PI, 0, 6.2832); g.fill();
  }
  // 细碎泥粒 / 苔点
  for (let i = 0; i < 1500; i++){
    const l = 168 + D()*88;
    g.fillStyle = `rgba(${l|0},${(l+D()*14)|0},${(l*.9)|0},${.14 + D()*.20})`;
    g.beginPath();
    g.ellipse(D()*SZ, D()*SZ, 1 + D()*2.6, 1 + D()*2.2, D()*6.28, 0, 6.2832);
    g.fill();
  }
  // 碎石 / 小枝：暗色小短条
  for (let i = 0; i < 130; i++){
    const x = D()*SZ, y = D()*SZ, len = 3 + D()*10, a = D()*Math.PI;
    const l = (120 + D()*54)|0;
    g.strokeStyle = `rgba(${l},${l},${(l*.96)|0},${.20 + D()*.22})`;
    g.lineWidth = 1.2 + D()*1.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a)*len, y + Math.sin(a)*len); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO;
  t.repeat.set(86, 86);          // 260 / 86 ≈ 3m 一重复
  return t;
}

const _logC = logTexture(), _plankC = plankTexture();
const _shingleC = shingleTexture(), _stoneC = stoneTexture();
const TEX = {
  leaf: leafTexture(), fern: fernTexture(), dot: softDot(), bark: barkTexture(),
  log: makeTex(_logC, 2, 1.5),            logBump: bumpFrom(_logC, 2, 1.5),
  plank: makeTex(_plankC, 1, 1),          plankBump: bumpFrom(_plankC, 1, 1),
  shingle: makeTex(_shingleC, 2, 1.2),    shingleBump: bumpFrom(_shingleC, 2, 1.2),
  stone: makeTex(_stoneC, 2, 1),          stoneBump: bumpFrom(_stoneC, 2, 1),
  endgrain: makeTex(endgrainTexture(), 1, 1),
  grass: makeTex(grassTexture(), 1, 1),
  groundDetail: groundDetailTexture(),
  cloud: cloudTexture(),
};
_rngState = SEED;   // 纹理全部走 D()，布局流仍从固定种子开始：换贴图细节不会挪动一棵树

/* =====================================================================
   3. 地形高度（JS 与 GLSL 用同一套公式，第一人称才能贴地走）
   ===================================================================== */
/* =====================================================================
   3.5 湖泊与小屋地形（阶段13：河改湖）。湖盘踞屋东北草地，默认机位
   (11.6, 3.55, 14.8) 恰好悬在湖面上空看向小屋 —— 开场即「隔水望屋」。
   LAKE 常量供地形、植被排斥、水面共用；pondDist/inPond 换回本义——
   「到湖心的距离 / 在湖盆内」，径向几何让全部植被排斥逻辑零改动继承。
   恒定水位 WATER_Y 不动 —— planar 倒影裁剪面、涟漪、涉水全部按平面
   处理，是整套水面系统零重写继承的前提。
   ===================================================================== */
const LAKE = { x: 11.5, z: 12.0, r: 7.5, depth: .80 };
function lakeA(x, z){ return Math.atan2(z - LAKE.z, x - LAKE.x); }
/* 岸线半径：三组谐波扰动 —— 正圆不像湖，带摆动的岸线才有机 */
function lakeEdge(x, z){
  const a = lakeA(x, z);
  return LAKE.r * (1 + .10 * Math.sin(a * 2.3 + 1.7)
                     + .05 * Math.sin(a * 4.1 - .6)
                     + .04 * Math.sin(a * 6.3 + 2.1));
}
function pondDist(x, z){ return Math.hypot(x - LAKE.x, z - LAKE.z); }
function inPond(x, z, pad = .9){ return pondDist(x, z) < lakeEdge(x, z) + pad; }
function terrainBase(x, z){
  const r = Math.hypot(x, z);
  const flat = Math.min(1, Math.max(0, (r - 7) / 19));   // 小屋周围压平
  const h = Math.sin(x*.09)*Math.cos(z*.075)*1.5
          + Math.sin((x+z)*.135)*.72
          + Math.cos(x*.052 - z*.061)*.95
          + Math.sin(x*.021 + z*.028)*1.9;
  return h * flat;
}
/* 恒定水位（湖岸台 - .12）。湖面取平——planar 倒影裁剪面、涟漪、
   涉水高度全部按平面处理，是整套水面系统零重写继承的前提 */
const WATER_Y = .35;
function terrainH(x, z){
  let h = terrainBase(x, z);
  const pd = pondDist(x, z);
  const e = lakeEdge(x, z);
  if (pd < e + 3.2){
    const ca = Math.cos(lakeA(x, z)), sa = Math.sin(lakeA(x, z));
    const cy = terrainBase(LAKE.x + ca * e, LAKE.z + sa * e);   // 该方向岸点处自然地形（沿岸线缓变）
    /* 外带（e+3.2 → e+1.4）：自然地形渐变到岸点标高；高岸段自然削平、低洼段抬出一道缓土埂（天然湖堤） */
    if (pd < e + 3.2){
      const t1 = Math.min(1, Math.max(0, (pd - e - 1.4) / 1.8));
      const s1 = t1*t1*(3 - 2*t1);
      h = cy * (1 - s1) + h * s1;
      /* 内带（e+1.4 → e）：岸台降到水面以上 .12m 的岸坡 */
      if (pd < e + 1.4){
        const t2 = Math.min(1, Math.max(0, (pd - e) / 1.4));
        const s2 = t2*t2*(3 - 2*t2);
        h = (WATER_Y + .12) * (1 - s2) + h * s2;
        /* 湖床：平底碗（近岸盘水深稳定，岸线是缓坡不是悬崖） */
        if (pd < e){
          const b = pd < e*.55 ? 1 : Math.cos((pd - e*.55) / (e*.45) * Math.PI*.5) ** 2;
          h = WATER_Y + .12 - (LAKE.depth + .12) * b;
        }
      }
    }
  }
  return h;
}

/* =====================================================================
   4. 材质工厂：给 Standard 材质注入 GLSL（风摆 / 地面苔藓细节）
   ===================================================================== */
function inject(mat, opt={}){
  // alphaTest 硬边改用 alpha-to-coverage：MSAA 下叶片边缘按覆盖率平滑，不再有阶梯锯齿
  if (SAMPLES > 0 && mat.alphaTest > 0) mat.alphaToCoverage = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.uniforms.uWind = U.wind;
    sh.uniforms.uSway = { value: opt.sway ?? 0 };
    sh.uniforms.uHue =  { value: opt.hue ?? 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uWind; uniform float uSway;
        varying float vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUp = uv.y;
        #ifdef USE_INSTANCING
          vec3 iw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 iw = vec3(0.0);
        #endif
        float ph = iw.x*.63 + iw.z*.79;
        float w = uSway * uWind * (${opt.weight || 'uv.y'});
        transformed.x += (sin(uTime*1.15 + ph) + .45*sin(uTime*2.3 + ph*1.7)) * w;
        transformed.z += (cos(uTime*.93 + ph*1.31) + .4*sin(uTime*1.9 + ph*.7)) * w * .8;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vUp;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 叶片/苔藓：沿纵向做一点明暗层次，避免平涂
        diffuseColor.rgb *= mix(.72, 1.12, smoothstep(0.0, .9, vUp));`);
  };
  mat.customProgramCacheKey = () => 'inj' + (opt.key || 'a');
  return mat;
}

/* 地面材质：GLSL 里叠苔藓与泥的斑驳 + 明暗层次；细节贴图按世界坐标平铺 */
function groundMaterial(){
  const m = new THREE.MeshStandardMaterial({
    map: TEX.groundDetail, vertexColors: true, roughness: .96, metalness: 0
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(transformed,1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vnoise(vec2 p){
          vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
        }
        float fbm2(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*vnoise(p); p*=2.03; a*=.5; } return v; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // 顶点色负责大块分布（苔/土/岩），这里只叠细碎的斑驳和苔藓亮点
          float n2 = fbm2(vWPos.xz * 2.6);
          float n3 = fbm2(vWPos.xz * 9.0);
          diffuseColor.rgb *= .84 + .34 * n2;
          diffuseColor.rgb *= .93 + .14 * n3;
          diffuseColor.rgb += vec3(.045,.065,.020) * pow(n2, 3.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06,1.12,.92), n3*.6);
        }`);
  };
  return m;
}

/* =====================================================================
   5. 天空（GLSL 渐变 + 太阳/月亮 + 云 + 星）
   ===================================================================== */
const skyUniforms = {
  uTop:     { value: new THREE.Color('#2e6ea8') },
  uHorizon: { value: new THREE.Color('#cfe0dd') },
  uBot:     { value: new THREE.Color('#5d6b57') },
  uSunDir:  { value: new THREE.Vector3(0.4,0.7,0.3) },
  uSunCol:  { value: new THREE.Color('#fff0cf') },
  uSunPow:  { value: 1 },
  uStars:   { value: 0 },
  uHaze:    { value: 0 },
  uFlash:   { value: 0 },
  uGold:    { value: 0 },
  uTime:    U.time,
  uCloud:   { value: .55 },
  uCloudMap:{ value: TEX.cloud },
  uDay:     { value: 1 },
  // 月亮方位与照明方向解耦：不改阴影，只让月盘落在初始机位可见的天空里
  uMoonDir: { value: new THREE.Vector3(-0.45, 0.25, -0.86).normalize() },
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(360, 48, 32),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon, uBot, uSunCol, uSunDir, uMoonDir;
      uniform float uSunPow, uStars, uHaze, uTime, uCloud, uDay, uFlash, uGold;
      uniform sampler2D uCloudMap;
      #define PI 3.14159265
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm2(vec2 p){ return .65*vn(p) + .35*vn(p*2.13+7.0); }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 sd3 = normalize(uSunDir);
        float sd = max(dot(d, sd3), 0.0);
        float sunY = sd3.y;

        // --- 大气底色 + 米氏散射（太阳附近暖辉 + 亮核） ---
        vec3 col = mix(uBot, uHorizon, smoothstep(-.22,.14,y));
        col = mix(col, uTop, pow(smoothstep(-.04,.62,y), .85));
        col += uSunCol * (pow(sd,8.0)*.10 + pow(sd,48.0)*.26 + pow(sd,320.0)*.9) * uSunPow;
        col += uSunCol * pow(sd, 1500.0) * 3.0 * uSunPow;
        float lowSun = 1.0 - smoothstep(.18,.72,sunY);
        col = mix(col, mix(uHorizon, vec3(1.0,.66,.38), .55),
                  exp(-abs(y)*11.0) * lowSun * uDay * (.34 + uGold*.75));
        col += vec3(.010,.026,.052) * pow(smoothstep(.15,.85,y),1.2) * uDay;

        // --- 夜空：银河带 + 两级星点 + 月盘 ---
        if (uStars > .001){
          vec2 sp = d.xz / max(abs(y)+.16, .10) * 52.0;
          vec3 ga = normalize(vec3(.42,.76,-.50));
          float bd = abs(dot(d, ga));
          float band = exp(-bd*bd*20.0) * smoothstep(-.05,.25,y);
          float milkyn = .5 + .5*sin(sp.x*.13 + sp.y*.07) * sin(sp.y*.09 - sp.x*.05);
          col += vec3(.18,.22,.34) * band * (.35+.65*milkyn) * uStars * 1.15;
          for (int layer=0; layer<2; layer++){
            float sc = layer==0 ? 1.0 : 2.15;
            vec2 st = sp*sc, ip=floor(st), f=fract(st)-.5;
            float r = h21(ip + float(layer)*37.0);
            float thr = layer==0 ? .960 : .979;
            if (r > thr){
              float mag=(r-thr)/(1.0-thr);
              float dist=length(f);
              float sz=layer==0 ? (.06+.14*mag) : (.04+.07*mag);
              float tw=.62+.38*sin(uTime*(1.1+1.3*mag)+r*97.0);
              vec3 sc2=mix(vec3(.78,.86,1.0), vec3(1.0,.94,.84), h21(ip+11.0));
              float s=smoothstep(sz,0.0,dist)*(.28+.72*mag)*tw*(1.0+band*.6);
              col += sc2*s*uStars*(layer==0?1.5:.85);
              if (layer==0 && mag>.72){
                float ray=(smoothstep(.055,0.,abs(f.x))+smoothstep(.055,0.,abs(f.y)))*exp(-dist*8.0);
                col += sc2*ray*.65*mag*uStars;
              }
            }
          }
          float md = dot(d, uMoonDir);
          float disc = smoothstep(.99925,.99945, md);
          if (disc > 0.0){
            vec2 mp = (d.xy - uMoonDir.xy) * 300.0;
            float cr = .18*h21(floor(mp*1.7)) + .14*h21(floor(mp*3.3+5.0));
            vec3 moon = vec3(.90,.93,.98) * (.72+cr) * (.80+.20*smoothstep(.99925,.99955,md));
            col = mix(col, moon, disc);
          }
          col += vec3(.40,.55,.82) * (pow(max(md,0.0),500.0)*.36 + pow(max(md,0.0),45.0)*.05) * uStars;
        }

        // --- 双层云：预烘焙贴图采样，无逐像素 fbm ---
        vec2 suv = vec2(atan(d.z,d.x)/(2.0*PI)+.5, asin(clamp(y,-1.,1.))/PI+.5);
        vec4 c1 = texture2D(uCloudMap, suv + vec2(uTime*.0016, 0.0));
        vec4 c2 = texture2D(uCloudMap, suv*vec2(2.0,1.0) + vec2(uTime*.0031+.31, 0.0));
        float dens = clamp(c1.r*.92 + (c2.r-.35)*.20, 0.0, 1.0);
        float cy = smoothstep(.005,.20,y) * (1.0 - smoothstep(.82,1.0,y)*.35);
        float cov = smoothstep(.26,.62,dens) * cy * uCloud;
        float cir = smoothstep(.40,.78, c2.r*.65 + c2.b*.35) * cy * uCloud * .38;
        float lit = clamp(c1.g*.72 + .28*pow(sd,3.0), 0.0, 1.0);
        vec3 shadeC = mix(uHorizon*.42, uTop*.55, .45) + vec3(.02);
        vec3 litC = mix(uHorizon, uSunCol, .35+.55*pow(sd,4.0)) * (1.0+uDay*.12);
        vec3 cloudCol = mix(shadeC, litC, lit);
        float silver = smoothstep(.28,.42,dens) * (1.0-smoothstep(.42,.62,dens)) * pow(sd,5.0) * uDay;
        cloudCol += uSunCol * silver * .30;
        col = mix(col, cloudCol, clamp(cov + cir*.34, 0.0, .92));
        col *= 1.0 - cov*.06*(1.0-lit);

        // --- 雷闪：雨天整片天被瞬时空电照亮，越高越亮 ---
        col += vec3(.85,.90,1.0) * uFlash * 1.5 * (.22 + .78*smoothstep(-.08,.55,y));

        // --- 地平线雾霭：只贴着地面一线，不再把整片天洗白 ---
        float haze = smoothstep(.16,-.05,y) * uHaze;
        col = mix(col, mix(uHorizon, uSunCol, .10), haze*.62);

        gl_FragColor = vec4(col, 1.0);
      }`
  })
);
sky.frustumCulled = false;
scene.add(sky);

/* 远山昼/夜/雾配色：由 applyState 逐帧插值，白天青灰、夜里深蓝、雾天吃掉对比 */
const RIDGE_DAY = ['#8fa7ad','#63827f','#44645a'].map(s=>new THREE.Color(s));
const RIDGE_NIGHT = ['#101c30','#0c1728','#091220'].map(s=>new THREE.Color(s));

/* 远山剪影（三层，靠雾拉开纵深） */
function ridges(){
  const g = new THREE.Group();
  g.userData.meshes = [];
  const layers = [
    { r: 175, h: 26, col: 0x2b3a34, o: .95, seg: 90 },
    { r: 135, h: 20, col: 0x243029, o: .95, seg: 80 },
    { r:  96, h: 14, col: 0x1c2720, o: 1,   seg: 70 },
  ];
  layers.forEach((L, li) => {
    const pts = [];
    for (let i = 0; i <= L.seg; i++){
      const a = i / L.seg * Math.PI * 2;
      const n = Math.sin(a*3 + li*1.7)*.5 + Math.sin(a*7 + li*2.3)*.3 + Math.sin(a*13+li)*.2;
      const hh = L.h * (.55 + .45 * (n*.5+.5));
      pts.push([Math.cos(a)*L.r, hh, Math.sin(a)*L.r]);
    }
    const verts = [], idx = [];
    for (let i = 0; i <= L.seg; i++){
      verts.push(pts[i][0], 0, pts[i][2]);
      verts.push(pts[i][0], pts[i][1], pts[i][2]);
    }
    for (let i = 0; i < L.seg; i++){
      const a = i*2, b = i*2+1, c = i*2+2, d = i*2+3;
      idx.push(a,b,c, b,d,c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: L.col, transparent: L.o < 1, opacity: L.o, fog: true, side: THREE.DoubleSide
    }));
    g.add(m);
    g.userData.meshes.push(m);
  });
  return g;
}
const ridgeGroup = ridges();
scene.add(ridgeGroup);

/* =====================================================================
   6. 地形
   ===================================================================== */
const TER_SIZE = 260, TER_SEG = QCFG.terSeg;
const terGeo = new THREE.PlaneGeometry(TER_SIZE, TER_SIZE, TER_SEG, TER_SEG);
terGeo.rotateX(-Math.PI / 2);
{
  const pos = terGeo.attributes.position;
  const colors = [];
  const cMoss = new THREE.Color('#3c5426'), cMoss2 = new THREE.Color('#557a30');
  const cSoil = new THREE.Color('#42362a'), cRock = new THREE.Color('#4a4a42');
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainH(x, z);
    pos.setY(i, h);
    const slope = Math.min(1, Math.abs(terrainH(x+1,z)-h) + Math.abs(terrainH(x,z+1)-h));
    const n = Math.sin(x*.7)*Math.cos(z*.63)*.5+.5;
    const n2 = Math.sin(x*.21+1.7)*Math.cos(z*.18-.6)*.5+.5;
    const n3 = Math.sin(x*1.9)*Math.cos(z*2.3)*.5+.5;
    const c = cMoss.clone().lerp(cMoss2, n*.7 + n2*.3)
      .lerp(cSoil, Math.min(1, slope*1.5 + (1-n2)*.45))
      .lerp(cRock, Math.max(0, slope-1.1));
    c.multiplyScalar(.76 + .40*n3 + .12*n2);
    // 通往门廊的小径：土色提亮，形成视觉引导线
    const onPath = Math.max(0, 1 - Math.abs(x) / (1.55 + Math.max(0, 6 - z) * .10));
    if (z > 2.2 && z < 17 && onPath > 0.02){
      c.lerp(new THREE.Color('#7d6a49'), Math.min(.85, onPath * .95));
    }
    // 湖岸沙滩环：岸线内外 1.6m 渐变土金色，水陆交界不生硬（浅水透视见沙底）
    const lpd = pondDist(x, z), led = lakeEdge(x, z);
    const beach = Math.max(0, 1 - (lpd - led + .8) / 1.6);
    if (beach > 0.02) c.lerp(new THREE.Color('#a5906a'), Math.min(.72, beach * .75));
    colors.push(c.r, c.g, c.b);
  }
  terGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terGeo.computeVertexNormals();
}
const groundMat = groundMaterial();
const terrain = new THREE.Mesh(terGeo, groundMat);
terrain.receiveShadow = true;
scene.add(terrain);

/* =====================================================================
   7. 植被：树、树冠、叶卡、蕨、草丛
   ===================================================================== */
const world = new THREE.Group();
scene.add(world);

function rnd(a, b){ return a + R() * (b - a); }
function pick(arr){ return arr[(R()*arr.length)|0]; }

/* --- 树 --- */
const TRUNK_N = 54;
const trunkGeo = new THREE.CylinderGeometry(.16, .40, 1, 7, 3, true);
trunkGeo.translate(0, .5, 0);
const trunkMat = inject(new THREE.MeshStandardMaterial({
  map: TEX.bark, color: 0x9a8f7d, roughness: .95, metalness: 0
}), { key: 'bark', sway: .022 });   // 树干顶端微摆（uv.y 权重→摆幅随高度递增），树冠摆动有了锚点
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TRUNK_N);
trunks.castShadow = true; trunks.receiveShadow = true;

const treeSpots = [];
for (let i = 0; i < TRUNK_N; i++){
  let x, z, tries = 0;
  do {
    const a = R() * Math.PI * 2, r = rnd(9, 78);
    x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
  } while ((Math.hypot(x, z-11) < 6 || (z > 1 && Math.abs(x) < 8 && Math.hypot(x,z) < 24)) && tries < 40);
  /* 湖盆里不许长树：不重掷随机（保住布局流与既有树位），沿湖心方向确定性推出岸线 */
  if (inPond(x, z, 1.4)){
    const dx = x - LAKE.x, dz = z - LAKE.z;
    const d = Math.hypot(dx, dz) || 1e-4;
    const e = lakeEdge(x, z) + 1.8;
    x = LAKE.x + dx / d * e;
    z = LAKE.z + dz / d * e;
  }
  const h = rnd(7, 15), w = rnd(.75, 1.5);
  treeSpots.push({ x, z, h, w, rot: R()*Math.PI*2 });
}
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  treeSpots.forEach((t, i) => {
    p.set(t.x, terrainH(t.x, t.z) - .3, t.z);
    q.setFromEuler(new THREE.Euler(0, t.rot, 0));
    sc.set(t.w, t.h, t.w);
    m.compose(p, q, sc);
    trunks.setMatrixAt(i, m);
  });
  trunks.instanceMatrix.needsUpdate = true;
}
world.add(trunks);

/* --- 树冠团（低多边形，flatShading 有体积感） --- */
const CANOPY_N = 210;
const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
{
  const p = canopyGeo.attributes.position;
  for (let i = 0; i < p.count; i++){
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    v.multiplyScalar(.82 + R()*.42);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  canopyGeo.computeVertexNormals();
}
const canopyMat = inject(new THREE.MeshStandardMaterial({
  color: 0x9cb46e, roughness: .92, flatShading: true, vertexColors: false
}), { key: 'canopy', sway: .06, weight: 'uv.y' });
const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, CANOPY_N);
canopies.castShadow = true; canopies.receiveShadow = true;
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < CANOPY_N; i++){
    const t = treeSpots[i % treeSpots.length];
    const rr = rnd(0, 3.1);
    const px = t.x + Math.cos(rr) * rnd(0, 2.4);
    const pz = t.z + Math.sin(rr) * rnd(0, 2.4);
    const py = terrainH(t.x, t.z) + t.h * rnd(.62, 1.02);
    p.set(px, py, pz);
    q.setFromEuler(new THREE.Euler(rnd(0,1), rnd(0,6.3), rnd(0,1)));
    const s = rnd(1.5, 3.3);
    sc.set(s, s * rnd(.65,.95), s);
    m.compose(p, q, sc);
    canopies.setMatrixAt(i, m);
    col.setHSL(rnd(.20,.29), rnd(.30,.48), rnd(.34,.58));
    canopies.setColorAt(i, col);
  }
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
}
world.add(canopies);

/* --- 叶卡（大量面片，撑起茂密感） --- */
const CARD_N = 1500;
const cardGeo = new THREE.PlaneGeometry(1, 1);
cardGeo.translate(0, .5, 0);
const cardMat = inject(new THREE.MeshStandardMaterial({
  map: TEX.leaf, transparent: false, alphaTest: .42, side: THREE.DoubleSide,
  roughness: .88, metalness: 0, color: 0xdfe8d2
}), { key: 'card', sway: .13, weight: 'uv.y' });
const cards = new THREE.InstancedMesh(cardGeo, cardMat, CARD_N);
cards.castShadow = false;   // 叶片不投影：省一次 1500 面片的阴影渲染
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const colC = new THREE.Color();
  for (let i = 0; i < CARD_N; i++){
    const t = treeSpots[(R()*treeSpots.length)|0];
    const a = R()*Math.PI*2, r = rnd(0, 3.6);
    const px = t.x + Math.cos(a)*r, pz = t.z + Math.sin(a)*r;
    const py = terrainH(t.x,t.z) + rnd(1.2, t.h*1.05);
    p.set(px, py, pz);
    q.setFromEuler(new THREE.Euler(rnd(-.5,.5), rnd(0,6.3), rnd(-.5,.5)));
    const s = rnd(.8, 2.1);
    sc.set(s, s*rnd(.8,1.25), s);
    m.compose(p,q,sc); cards.setMatrixAt(i,m);
    colC.setHSL(rnd(.20,.30), rnd(.26,.50), rnd(.40,.66));
    cards.setColorAt(i, colC);
  }
  cards.instanceMatrix.needsUpdate = true;
  if (cards.instanceColor) cards.instanceColor.needsUpdate = true;
}
world.add(cards);

/* --- 灌木层 --- */
const BUSH_N = 620;
const bushGeo = new THREE.PlaneGeometry(1,1); bushGeo.translate(0,.5,0);
const bushMat = inject(new THREE.MeshStandardMaterial({
  map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide, roughness: .9, color: 0xc8d8b8
}), { key:'bush', sway: .07, weight:'uv.y' });
const bushes = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_N);
bushes.castShadow = false;
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i=0;i<BUSH_N;i++){
    const a = R()*Math.PI*2, r = rnd(6, 46);
    const x = Math.cos(a)*r, z = Math.sin(a)*r;
    if (Math.hypot(x, z-9) < 6.2 || (z > 1 && Math.abs(x) < 5.5 && r < 21) || inPond(x, z, 1.0)) { i--; continue; }
    p.set(x, terrainH(x,z)-.1, z);
    q.setFromEuler(new THREE.Euler(rnd(-.2,.2), rnd(0,6.3), rnd(-.2,.2)));
    const s = rnd(.7, 1.9);
    sc.set(s, s*rnd(.7,1.2), s);
    m.compose(p,q,sc); bushes.setMatrixAt(i,m);
  }
  bushes.instanceMatrix.needsUpdate = true;
}
world.add(bushes);

/* --- 蕨类 --- */
const FERN_N = 300;
const fernGeo = new THREE.PlaneGeometry(1.5, 1.5); fernGeo.translate(0,.75,0);
const fernMat = inject(new THREE.MeshStandardMaterial({
  map: TEX.fern, alphaTest: .40, side: THREE.DoubleSide, roughness: .92, color: 0xcfdcbe
}), { key:'fern', sway: .05, weight:'uv.y' });
const ferns = new THREE.InstancedMesh(fernGeo, fernMat, FERN_N);
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i=0;i<FERN_N;i++){
    const a = R()*Math.PI*2, r = rnd(4.5, 30);
    const x = Math.cos(a)*r, z = Math.sin(a)*r;
    if (z > 2 && z < 17.5 && Math.abs(x) < 1.9 || inPond(x, z, .8)) { i--; continue; }   // 小径上不长蕨
    p.set(x, terrainH(x,z)-.05, z);
    q.setFromEuler(new THREE.Euler(0, rnd(0,6.3), 0));
    const s = rnd(.6, 1.5);
    sc.set(s,s,s);
    m.compose(p,q,sc); ferns.setMatrixAt(i,m);
  }
  ferns.instanceMatrix.needsUpdate = true;
}
world.add(ferns);

/* --- 前景遮挡：镜头和主体之间压一层暗叶，建立纵深层次 --- */
{
  const fgMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide,
    roughness: .95, color: 0x5c6f4c
  }), { key:'fg', sway: .04, weight:'uv.y' });
  const spots = [
    [10.2, 1.5, 7.9, 2.6], [4.9, 1.1, 12.5, 2.4],
    [9.4, 2.9, 8.6, 2.2], [3.6, 2.6, 11.3, 2.0],
  ];
  const fg = new THREE.InstancedMesh(cardGeo, fgMat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  spots.forEach(([x, y, z, s], i) => {
    p.set(x, y, z);
    q.setFromEuler(new THREE.Euler(rnd(-.3,.3), rnd(0,6.3), rnd(-.3,.3)));
    sc.set(s, s * rnd(.9,1.2), s);
    m.compose(p, q, sc); fg.setMatrixAt(i, m);
  });
  fg.instanceMatrix.needsUpdate = true;
  world.add(fg);
}

/* =====================================================================
   7.5 细节层：树枝 / 板根 / 小冠团 / 草丛 / 落叶 / 蘑菇 / 垂藤
   全部使用独立随机流 D()，不消耗 R()：优化前的每棵树、每片叶卡位置逐点不变
   ===================================================================== */
{
  const M = new THREE.Matrix4(), Qq = new THREE.Quaternion(), V = new THREE.Vector3(), P = new THREE.Vector3();
  const UP = new THREE.Vector3(0,1,0);
  const putColor = (im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };

  /* 树枝：每棵树 3 根，斜向上撑开树冠，光杆圆柱立刻有了结构 */
  const BR_N = TRUNK_N * 3;
  const branchGeo = new THREE.CylinderGeometry(.026,.075,1,5,1); branchGeo.translate(0,.5,0);
  const branches = new THREE.InstancedMesh(branchGeo, trunkMat, BR_N);
  branches.castShadow = true;
  for(let i=0;i<BR_N;i++){
    const t = treeSpots[i % TRUNK_N];
    const a = D()*Math.PI*2, tilt = drnd(.42,.90);
    const dir = new THREE.Vector3(Math.cos(a)*Math.sin(tilt), Math.cos(tilt)*drnd(.55,1.05), Math.sin(a)*Math.sin(tilt)).normalize();
    const len = drnd(1.8,4.2) * (t.h/11);
    P.set(t.x, terrainH(t.x,t.z) + t.h*drnd(.48,.90), t.z);
    Qq.setFromUnitVectors(UP, dir);
    V.set(t.w*drnd(.55,.95), len, t.w*drnd(.55,.95));
    M.compose(P,Qq,V); branches.setMatrixAt(i,M);
  }
  putColor(branches); world.add(branches);

  /* 板根：树干底部向外张开的支撑，解决"树插在地上"的漂浮感 */
  const RT_N = TRUNK_N * 4;
  const rootGeo = new THREE.CylinderGeometry(.03,.26,1,4,1); rootGeo.translate(0,.5,0);
  const roots = new THREE.InstancedMesh(rootGeo, trunkMat, RT_N);
  roots.castShadow = true;
  for(let i=0;i<RT_N;i++){
    const t = treeSpots[i % TRUNK_N];
    const a = (i/RT_N)*Math.PI*2 + drnd(-.3,.3);
    const dir = new THREE.Vector3(Math.cos(a)*.86, .5, Math.sin(a)*.86).normalize();
    const len = drnd(.8,1.7) * t.w;
    P.set(t.x+Math.cos(a)*.16, terrainH(t.x,t.z)-.12, t.z+Math.sin(a)*.16);
    Qq.setFromUnitVectors(UP, dir);
    V.set(t.w*drnd(.7,1.2), len, t.w*drnd(.7,1.2));
    M.compose(P,Qq,V); roots.setMatrixAt(i,M);
  }
  putColor(roots); world.add(roots);

  /* 小冠团：在大团之间补一层更细碎、更亮的叶团，打散低多边形的球状轮廓 */
  const CP2_N = 260;
  const cp2 = new THREE.InstancedMesh(canopyGeo, canopyMat, CP2_N);
  cp2.castShadow = true;
  {
    const col = new THREE.Color();
    for(let i=0;i<CP2_N;i++){
      const t = treeSpots[(D()*TRUNK_N)|0];
      // 半径与高度贴着主树冠（r≤2.9、h≤0.98t.h），不再出现悬空的孤叶团
      const a = D()*Math.PI*2, r = drnd(.9,2.9);
      P.set(t.x+Math.cos(a)*r, terrainH(t.x,t.z)+t.h*drnd(.68,.98)+drnd(-.35,.45), t.z+Math.sin(a)*r);
      Qq.setFromEuler(new THREE.Euler(drnd(0,1), drnd(0,6.3), drnd(0,1)));
      const s = drnd(.45,1.25);
      V.set(s, s*drnd(.6,.95), s);
      M.compose(P,Qq,V); cp2.setMatrixAt(i,M);
      col.setHSL(drnd(.19,.28), drnd(.32,.52), drnd(.40,.64));
      cp2.setColorAt(i,col);
    }
  }
  putColor(cp2); world.add(cp2);

  /* 草丛：一簇簇带 alpha 的弯叶，填掉原来空白的林下地面 */
  const grassMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.grass, alphaTest: .40, side: THREE.DoubleSide, roughness:.95, color:0xb9cf96
  }), { key:'grass', sway:.10, weight:'uv.y' });
  const GRASS_N = 1100;
  const grassGeo = new THREE.PlaneGeometry(1,1); grassGeo.translate(0,.5,0);
  const grasses = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_N);
  {
    const col = new THREE.Color();
    for(let i=0;i<GRASS_N;i++){
      let x, z, tries = 0;
      do {
        const a = D()*Math.PI*2, r = drnd(3.8,54);
        x = Math.cos(a)*r; z = Math.sin(a)*r; tries++;
      } while ((Math.hypot(x,z) < 4.2 || (Math.abs(x) < 4.6 && z > -1 && z < 7.5) ||
                (z > 2 && z < 18 && Math.abs(x) < 2.0) || inPond(x, z, 1.0)) && tries < 12);
      P.set(x, terrainH(x,z)-.06, z);
      Qq.setFromEuler(new THREE.Euler(0, D()*Math.PI*2, 0));
      const s = drnd(.42,1.15);
      V.set(s*drnd(.7,1.3), s, s);
      M.compose(P,Qq,V); grasses.setMatrixAt(i,M);
      col.setHSL(drnd(.20,.30), drnd(.30,.55), drnd(.34,.58));
      grasses.setColorAt(i,col);
    }
  }
  putColor(grasses); world.add(grasses);

  /* 落叶 / 碎石：贴地小片，给近景地面加尺度参照 */
  const LIT_N = 460;
  const litGeo = new THREE.PlaneGeometry(.30,.30); litGeo.rotateX(-Math.PI/2);
  const litter = new THREE.InstancedMesh(litGeo,
    new THREE.MeshStandardMaterial({ color:0xffffff, roughness:1, side:THREE.DoubleSide }), LIT_N);
  {
    const col = new THREE.Color();
    for(let i=0;i<LIT_N;i++){
      const a=D()*Math.PI*2, r=drnd(3.5,48);
      const x=Math.cos(a)*r, z=Math.sin(a)*r;
      if (inPond(x, z, .8)) { i--; continue; }
      P.set(x, terrainH(x,z)+.025, z);
      Qq.setFromEuler(new THREE.Euler(0, D()*Math.PI*2, 0));
      const s=drnd(.5,1.7); V.set(s,1,s);
      M.compose(P,Qq,V); litter.setMatrixAt(i,M);
      col.setHSL(D()<.55 ? drnd(.07,.11) : drnd(.20,.28), drnd(.18,.42), drnd(.20,.42));
      litter.setColorAt(i,col);
    }
  }
  putColor(litter); world.add(litter);

  /* 蘑菇：柄 + 伞盖合成单个几何，一次实例化画完 */
  const mushGeo = mergeGeometries([
    new THREE.CylinderGeometry(.045,.062,.24,6).translate(0,.12,0),
    new THREE.SphereGeometry(.17,8,5,0,Math.PI*2,0,Math.PI/2).translate(0,.24,0)
  ], false);
  const MUSH_N = 72;
  const mush = new THREE.InstancedMesh(mushGeo,
    new THREE.MeshStandardMaterial({ color:0xe8d8c0, roughness:.85 }), MUSH_N);
  {
    const col = new THREE.Color();
    for(let i=0;i<MUSH_N;i++){
      const a=D()*Math.PI*2, r=drnd(4.5,30);
      const x=Math.cos(a)*r, z=Math.sin(a)*r;
      if (inPond(x, z, .7)) { i--; continue; }
      P.set(x, terrainH(x,z)-.01, z);
      Qq.setFromEuler(new THREE.Euler(0, D()*6.283, 0));
      const s=drnd(.7,1.6); V.set(s,s,s);
      M.compose(P,Qq,V); mush.setMatrixAt(i,M);
      col.setHSL(drnd(.02,.10), drnd(.25,.55), drnd(.45,.70));
      mush.setColorAt(i,col);
    }
  }
  putColor(mush); world.add(mush);

  /* 垂藤 + 藤叶：从树冠挂下来的细丝，近景纵向层次 */
  const VINE_N = 30;
  const vineGeo = new THREE.CylinderGeometry(.012,.022,1,4); vineGeo.translate(0,-.5,0);
  const vines = new THREE.InstancedMesh(vineGeo,
    new THREE.MeshStandardMaterial({ color:0x3c4a2c, roughness:.95 }), VINE_N);
  const vineTop = [];
  for(let i=0;i<VINE_N;i++){
    const t = treeSpots[(D()*TRUNK_N)|0];
    const a=D()*Math.PI*2, r=drnd(1.2,3.4);
    const len=drnd(1.8,5.2);
    P.set(t.x+Math.cos(a)*r, terrainH(t.x,t.z)+t.h*drnd(.72,1.0), t.z+Math.sin(a)*r);
    vineTop.push([P.x,P.y,P.z,len]);
    Qq.setFromEuler(new THREE.Euler(drnd(-.10,.10), D()*6.283, drnd(-.10,.10)));
    V.set(1,len,1); M.compose(P,Qq,V); vines.setMatrixAt(i,M);
  }
  putColor(vines); world.add(vines);

  const VL_N = VINE_N * 4;
  const vineLeaves = new THREE.InstancedMesh(cardGeo, cardMat, VL_N);
  {
    const col = new THREE.Color();
    for(let i=0;i<VL_N;i++){
      const [x,y,z,len] = vineTop[(i/4)|0];
      P.set(x+drnd(-.15,.15), y-len*drnd(.15,.95), z+drnd(-.15,.15));
      Qq.setFromEuler(new THREE.Euler(drnd(-.4,.4), D()*6.283, drnd(-.4,.4)));
      const s=drnd(.28,.62); V.set(s,s*drnd(.8,1.2),s);
      M.compose(P,Qq,V); vineLeaves.setMatrixAt(i,M);
      col.setHSL(drnd(.22,.30), drnd(.30,.50), drnd(.34,.54));
      vineLeaves.setColorAt(i,col);
    }
  }
  putColor(vineLeaves); world.add(vineLeaves);
}

/* =====================================================================
   7.6 植被补充细节：苔藓 / 野花 / 树桩 / 倒木
   全部使用独立随机流 D()，不消耗 R()：树、屋与前几阶段逐点不变
   ===================================================================== */
const FLOWER_N = 172;      // 野花 + 睡莲点缀花总槽位（水塘段补写后 6 个）
let flowers;               // 实例网格，在下方块内创建，水塘段补写睡莲花
{
  const M2 = new THREE.Matrix4(), Q2 = new THREE.Quaternion(), V2 = new THREE.Vector3(), P2 = new THREE.Vector3();
  const putC = (im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };

  /* 苔藓 / 地衣：树根、地面、石上的低矮团块（后 4 个槽留给窗台花盆） */
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2b, roughness: 1, flatShading: true, side: THREE.DoubleSide });
  const MOSS_N = 50;
  const mossGeo = new THREE.IcosahedronGeometry(1, 0);
  {
    const p = mossGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .38);   // 压扁成贴地苔藓团
    mossGeo.computeVertexNormals();
  }
  const moss = new THREE.InstancedMesh(mossGeo, mossMat, MOSS_N);
  for (let i = 0; i < 46; i++){
    const t = treeSpots[(D() * TRUNK_N) | 0];
    const a = D() * Math.PI * 2, r = drnd(.3, .95) * t.w;
    P2.set(t.x + Math.cos(a) * r, terrainH(t.x, t.z) - .02, t.z + Math.sin(a) * r);
    Q2.setFromEuler(new THREE.Euler(drnd(-.2, .2), D() * 6.283, drnd(-.2, .2)));
    const s = drnd(.28, .58) * t.w;
    V2.set(s, s * .7, s);
    M2.compose(P2, Q2, V2);
    moss.setMatrixAt(i, M2);
  }
  putC(moss); world.add(moss);

  /* 野花 + 睡莲点缀花：小球体 + 实例色，一次实例化（睡莲花在水塘段补写后 6 槽） */
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, side: THREE.DoubleSide });
  const flowerGeo = new THREE.IcosahedronGeometry(.045, 0);
  flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_N);
  {
    const col = new THREE.Color();
    for (let i = 0; i < FLOWER_N - 6; i++){
      let x, z;
      for (let tries = 0; tries < 12; tries++){
        const a = D() * Math.PI * 2, r = drnd(5, 40);
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        if (!((Math.abs(x) < 4.6 && z > -1 && z < 8) || (z > 2 && z < 18 && Math.abs(x) < 2.0) ||
              inPond(x, z, .8) || Math.hypot(x, z - 9) < 6.2)) break;
      }
      P2.set(x, terrainH(x, z) + .04, z);
      Q2.setFromEuler(new THREE.Euler(0, D() * 6.283, 0));
      V2.set(1, 1, 1);
      M2.compose(P2, Q2, V2);
      flowers.setMatrixAt(i, M2);
      col.setHSL(drnd(.0, .10), drnd(.4, .7), drnd(.75, .92));
      flowers.setColorAt(i, col);
    }
  }
  putC(flowers); world.add(flowers);

  /* 树桩：伐木截桩，顶面顶点压暗读作年轮截面（顶点色，单材质） */
  const STUMP_N = 4;
  const stumpGeo = new THREE.CylinderGeometry(.26, .32, .55, 8, 1).translate(0, .275, 0);
  {
    const p = stumpGeo.attributes.position;
    const cols = new Float32Array(p.count * 3).fill(1);
    for (let i = 0; i < p.count; i++){
      if (p.getY(i) > .5){ cols[i * 3] = .55; cols[i * 3 + 1] = .40; cols[i * 3 + 2] = .24; }
    }
    stumpGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  }
  const stumpMat = new THREE.MeshStandardMaterial({
    map: TEX.log, bumpMap: TEX.logBump, bumpScale: .045,
    color: 0xc0a57e, roughness: .92, vertexColors: true
  });
  const stumps = new THREE.InstancedMesh(stumpGeo, stumpMat, STUMP_N);
  stumps.receiveShadow = true;   // 树桩贴地，阴影微弱：不投影省两张 shadow map
  {
    const defs = [[-5.2, 3.2], [5.6, 2.4], [-3.4, -4.5], [7.2, -1.5]];
    for (let i = 0; i < STUMP_N; i++){
      const [sx, sz] = defs[i];
      const x = sx + drnd(-.4, .4), z = sz + drnd(-.4, .4);
      P2.set(x, terrainH(x, z) + .02, z);
      Q2.setFromEuler(new THREE.Euler(0, D() * 6.283, 0));
      const s = drnd(.8, 1.2);
      V2.set(s, s, s);
      M2.compose(P2, Q2, V2);
      stumps.setMatrixAt(i, M2);
    }
  }
  putC(stumps); world.add(stumps);

  /* 倒木：横卧枯木，丰富林下结构与尺度参照 */
  const fallLogMat = new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x8a7a62, roughness: .95 });
  const FALL_N = 3;
  const fallGeo = new THREE.CylinderGeometry(.20, .26, 1, 8, 1);
  const fallLogs = new THREE.InstancedMesh(fallGeo, fallLogMat, FALL_N);
  fallLogs.receiveShadow = true;   // 倒木贴地，阴影微弱：不投影省两张 shadow map
  {
    const defs = [[-7.5, 5.5], [8.5, 2.0], [-6.0, -6.0]];
    for (let i = 0; i < FALL_N; i++){
      const [fx, fz] = defs[i];
      const x = fx + drnd(-.5, .5), z = fz + drnd(-.5, .5);
      const len = drnd(2.2, 3.2);
      P2.set(x, terrainH(x, z) + .20, z);
      Q2.setFromEuler(new THREE.Euler(drnd(-.12, .12), D() * 6.283, Math.PI / 2 + drnd(-.1, .1)));
      V2.set(len, 1, 1);
      M2.compose(P2, Q2, V2);
      fallLogs.setMatrixAt(i, M2);
    }
  }
  putC(fallLogs); world.add(fallLogs);
}

/* =====================================================================
   8. 小屋（全部用基础几何拼，不用外部模型）
   ===================================================================== */
const cabin = new THREE.Group();
world.add(cabin);

const MAT = {
  log:   inject(new THREE.MeshStandardMaterial({ map: TEX.log, bumpMap: TEX.logBump, bumpScale:.045,
           color: 0xe6d6b8, roughness:.90 }), {key:'log'}),
  logDk: new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness:.92 }),
  plank: new THREE.MeshStandardMaterial({ map: TEX.plank, bumpMap: TEX.plankBump, bumpScale:.028,
           color: 0xd8c2a0, roughness:.88 }),
  roof:  new THREE.MeshStandardMaterial({ map: TEX.shingle, bumpMap: TEX.shingleBump, bumpScale:.055,
           color: 0xb9bcc0, roughness:.84, metalness:.05 }),
  stone: new THREE.MeshStandardMaterial({ map: TEX.stone, bumpMap: TEX.stoneBump, bumpScale:.06,
           color: 0xd0cec8, roughness:.95 }),
  endgrain: new THREE.MeshStandardMaterial({ map: TEX.endgrain, color: 0xe6d2b0, roughness:.94 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x243033, roughness:.16, metalness:.45,
            emissive: new THREE.Color('#ffb45e'), emissiveIntensity: 0 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x353838, roughness:.46, metalness:.72 }),
};

const W_W = 7.2, W_D = 6.0, W_H = 3.0;     // 墙宽 / 进深 / 檐高
const LOG_R = .17, LOG_GAP = .34;

function addBox(w,h,d, mat, x,y,z, rx=0, ry=0, rz=0, shadow=true){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
  m.position.set(x,y,z); m.rotation.set(rx,ry,rz);
  if (shadow){ m.castShadow = true; m.receiveShadow = true; }
  cabin.add(m); return m;
}

/* 石基 */
addBox(W_W+.7, .55, W_D+.7, MAT.stone, 0, .27, 0);

/* 四面墙：横向堆叠的圆木 */
const CAP_GEO = new THREE.CircleGeometry(LOG_R*1.04, 12);
const CAP_FWD = new THREE.Vector3(0,0,1);
function logRow(len, x, y, z, rotY){
  const g = new THREE.CylinderGeometry(LOG_R, LOG_R, len, 10, 1);
  const m = new THREE.Mesh(g, MAT.log);
  m.rotation.z = Math.PI/2; m.position.set(x, y, z); m.rotation.y = rotY;
  m.castShadow = true; m.receiveShadow = true;
  cabin.add(m);
  // 两端补年轮截面：圆木墙转角原来是一排空端头，这是建筑最显眼的细节缺失
  const axis = new THREE.Vector3(0,1,0).applyEuler(m.rotation).normalize();
  for (const sgn of [-1, 1]){
    const cap = new THREE.Mesh(CAP_GEO, MAT.endgrain);
    cap.position.copy(m.position).addScaledVector(axis, sgn*(len/2 + .006));
    cap.quaternion.setFromUnitVectors(CAP_FWD, axis.clone().multiplyScalar(sgn));
    cap.castShadow = true; cap.receiveShadow = true;
    cabin.add(cap);
  }
}
/* 尺寸基准（门窗开洞都靠它） */
const HX = W_D / 2, HZ = W_W / 2, WALL_TOP = .55 + W_H;
const doorW = 1.05, doorH = 2.15;
const DOOR_HALF = doorW / 2 + .11;        // 门洞半宽（含门框）
const DOOR_TOP  = .55 + doorH + .11;      // 门洞上沿
const WIN_HALF  = .70, WIN_Y0 = 1.42, WIN_Y1 = 2.48;   // 侧窗洞

const rows = Math.floor((W_H + .2) / LOG_GAP);
for (let i = 0; i < rows; i++){
  const y = .55 + LOG_R + i * LOG_GAP;

  // 山墙两侧（沿 Z 方向）：窗洞位置断开
  if (y > WIN_Y0 && y < WIN_Y1){
    const segZ = HZ - WIN_HALF;
    [-1, 1].forEach(sx => {
      logRow(segZ, sx * HX, y, -(WIN_HALF + segZ / 2), Math.PI/2);
      logRow(segZ, sx * HX, y,  (WIN_HALF + segZ / 2), Math.PI/2);
    });
  } else {
    logRow(W_W, -HX, y, 0, Math.PI/2);
    logRow(W_W,  HX, y, 0, Math.PI/2);
  }

  // 背墙
  logRow(W_D, 0, y, -HZ, 0);

  // 前墙：门洞位置断开
  if (y < DOOR_TOP){
    const segX = HX - DOOR_HALF;
    logRow(segX, -(DOOR_HALF + segX / 2), y, HZ, 0);
    logRow(segX,  (DOOR_HALF + segX / 2), y, HZ, 0);
  } else {
    logRow(W_D, 0, y, HZ, 0);
  }
}

/* 门：开在真正的前墙上（z = +HZ），带门框、门槛 */
{
  const frameMat = MAT.logDk;
  // 门框
  addBox(.16, doorH + .18, .13, frameMat, -doorW/2 - .08, .55 + doorH/2, HZ + .11);
  addBox(.16, doorH + .18, .13, frameMat,  doorW/2 + .08, .55 + doorH/2, HZ + .11);
  addBox(doorW + .34, .34, .44, frameMat, 0, .55 + doorH + .06, HZ);   // 门楣横梁：贯穿墙厚，封住圆木与门框之间的缝
  /* 门板 + 竖木条：挂在铰链组上，点击可开合（userData.keep → 不参与静态合并）。
     底边从 .55 抬到 .67：坐在门槛石上，开门时不再切进屋内地板（地板顶面 .605） */
  const doorGroup = new THREE.Group();
  doorGroup.position.set(-doorW / 2, 0, HZ + .01);      // 铰链轴在门左沿
  const leafH = doorH - .115;
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, leafH, .09), MAT.plank);
  doorLeaf.position.set(doorW / 2, .67 + leafH / 2, -.03);
  doorLeaf.castShadow = true; doorLeaf.receiveShadow = true;
  doorLeaf.userData.keep = true;
  doorGroup.add(doorLeaf);
  {
    const stripGeos = [];
    for (const dx of [-.31, 0, .31])
      stripGeos.push(new THREE.BoxGeometry(.08, leafH * .95, .11).translate(dx, 0, 0));
    const strips = new THREE.Mesh(mergeGeometries(stripGeos, false), MAT.logDk);
    strips.position.set(doorW / 2, .67 + leafH / 2, .06);
    strips.castShadow = true;
    strips.userData.keep = true;
    doorGroup.add(strips);
  }
  cabin.add(doorGroup);
  cabin.userData.door = doorGroup;
  window.__doorState = { open: 0, target: 0 };   // 0 关 / 1 开，动画插值
  // 铁艺铰链 + 铆钉 + 把手：合成单个五金网格挂进门组（局部坐标），开门时随门叶一起动
  // —— 此前固定在门框上，开门后把手悬在原地；合并为一个 mesh 只多 1 个 draw call
  {
    const hwGeos = [];
    for (const yy of [.67+.32, .67+leafH-.30]){
      hwGeos.push(new THREE.BoxGeometry(.34,.075,.035).translate(.16, yy, .033));
      for (const dx of [-.11,.11])
        hwGeos.push(new THREE.SphereGeometry(.018, 8, 6).translate(.16+dx, yy, .058));
    }
    hwGeos.push(new THREE.SphereGeometry(.055, 12, 10).translate(.885, 1.50, .10));
    const hw = new THREE.Mesh(mergeGeometries(hwGeos, false), MAT.metal);
    hw.userData.noShadow = true;      // 小五金不投影：否则同时进太阳+壁炉两张 shadow map，各 +1 call
    hw.userData.keep = true;
    doorGroup.add(hw);
  }
  // 门楣压条
  addBox(doorW+.58, .09, .18, MAT.logDk, 0, .55+doorH+.22, HZ+.10);
  // 门槛石：卡在门线下方、顶面略低于门叶底边 5mm（顶面若与地台共面会闪面，按 .55 摆又会被地台整块盖住）
  addBox(doorW + .42, .10, .30, MAT.stone, 0, .615, HZ);
}

/* 窗（两侧各一，夜里透暖光） */
function window_(x, z, ry){
  const g = new THREE.Group();
  const w = 1.15, h = .95;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.glass);
  glass.position.set(0,0,0);
  g.add(glass);
  const fr = MAT.logDk;
  const t = .07;
  const top = new THREE.Mesh(new THREE.BoxGeometry(w+t*2, t, .14), fr); top.position.y = h/2; g.add(top);
  const bot = top.clone(); bot.position.y = -h/2; g.add(bot);
  const lft = new THREE.Mesh(new THREE.BoxGeometry(t, h, .14), fr); lft.position.x = -w/2; g.add(lft);
  const rgt = lft.clone(); rgt.position.x = w/2; g.add(rgt);
  const mid = new THREE.Mesh(new THREE.BoxGeometry(t*.7, h, .12), fr); g.add(mid);
  const midh = new THREE.Mesh(new THREE.BoxGeometry(w, t*.7, .12), fr); g.add(midh);
  // 外窗台 + 窗楣压檐 + 托木：窗不再像贴在墙上的一张纸
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w+.30,.09,.28), MAT.plank);
  sill.position.set(0,-h/2-.09,.13); g.add(sill);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(w+.34,.075,.26), MAT.roof);
  hood.position.set(0,h/2+.10,.11); hood.rotation.x = .16; g.add(hood);   // 外沿略低：雨水往外排（负值会把水兜进窗内）
  for (const sx of [-1,1]){
    const br = new THREE.Mesh(new THREE.BoxGeometry(.06,.20,.10), fr);
    br.position.set(sx*(w/2+.10), -h/2-.20, .10); g.add(br);
  }
  g.position.set(x, 1.95, z); g.rotation.y = ry;
  g.traverse(o=>{ if(o.isMesh){ o.castShadow = false; o.receiveShadow = true; } });
  cabin.add(g);
  return glass;
}
window_(-W_D/2 - .01, 0, -Math.PI/2);
window_( W_D/2 + .01, 0,  Math.PI/2);

/* 屋顶：真正的双坡顶——屋脊在中间，水朝前后两边流；配天沟和落水管 */
{
  const EAVE_Y = WALL_TOP + .14;          // 檐口高度
  const EAVE_Z = HZ + .72;                // 檐口外挑
  const RIDGE_Y = 5.34;                   // 屋脊高度
  const run  = EAVE_Z;
  const rise = RIDGE_Y - EAVE_Y;
  const ang  = Math.atan2(rise, run);     // 坡度角（约 18°）
  const slopeLen = Math.hypot(run, rise);
  const rwX = HX * 2 + 1.5;               // 山墙方向两侧各出檐 0.75
  const th  = .22;

  [1, -1].forEach(sgn => {
    const sgeo = new THREE.BoxGeometry(rwX, th, slopeLen + .28);
    // 按真实尺寸铺瓦：每片瓦在世界空间里大小一致，不会被 UV 拉伸成一大块
    const suv = sgeo.attributes.uv;
    for (let k=0;k<suv.count;k++)
      suv.setXY(k, suv.getX(k)*rwX/4.2, suv.getY(k)*(slopeLen+.28)/4.2);
    suv.needsUpdate = true;
    const slab = new THREE.Mesh(sgeo, MAT.roof);
    slab.position.set(0, (RIDGE_Y + EAVE_Y) / 2, sgn * run / 2);
    // 关键：+z 侧朝 +x 方向转，外沿才会向下，形成"人"字排水坡
    slab.rotation.x = sgn * ang;
    slab.castShadow = true; slab.receiveShadow = true;
    cabin.add(slab);
  });

  // 檐口椽尾：沿坡度外露的一排小方木，屋檐立刻有了厚度与节奏
  for (let i=0;i<=13;i++){
    const rx = -rwX/2 + .38 + i*(rwX-.76)/13;
    for (const sgn of [1,-1]){
      const zMid = sgn*(HZ + (EAVE_Z-HZ)/2 + .06);
      const raf = new THREE.Mesh(new THREE.BoxGeometry(.085,.10,EAVE_Z-HZ+.42), MAT.logDk);
      raf.position.set(rx, RIDGE_Y - rise*(Math.abs(zMid)/run) - .17, zMid);
      raf.rotation.x = sgn*ang;
      raf.castShadow = true; cabin.add(raf);
    }
  }

  // 屋脊压顶（盖住两块板的接缝，雨水不会从缝里渗）
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, rwX, 8), MAT.logDk);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, RIDGE_Y + .02, 0);
  ridge.castShadow = true; cabin.add(ridge);

  // 山墙：三角形封板，把屋顶和墙之间的洞堵上
  [HX - .02, -HX + .02].forEach(x => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      x, WALL_TOP - .05, -EAVE_Z, x, WALL_TOP - .05, EAVE_Z, x, RIDGE_Y - .06, 0
    ], 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: 0x7d6042, roughness: .90, side: THREE.DoubleSide
    }));
    m.castShadow = true; m.receiveShadow = true; cabin.add(m);
  });

  // 天沟 + 落水管：每根天沟两端各一根，管脚落到地面（管位在门廊地台 x 范围之外，不再穿平台）
  const PIPE_X = HX + 1.30, PIPE_TOP = EAVE_Y - .13, PIPE_BOT = .30;
  [1, -1].forEach(sgn => {
    const gutter = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, PIPE_X * 2 + .1, 7), MAT.metal);
    gutter.rotation.z = Math.PI / 2;
    gutter.position.set(0, EAVE_Y - .05, sgn * (EAVE_Z + .06));
    gutter.castShadow = true; cabin.add(gutter);

    for (const sx of [-1, 1]){
      const pipeH = PIPE_TOP - PIPE_BOT;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, pipeH, 6), MAT.metal);
      pipe.position.set(sx * PIPE_X, PIPE_BOT + pipeH / 2, sgn * (EAVE_Z + .08));
      pipe.castShadow = true; cabin.add(pipe);
      const shoe = new THREE.Mesh(new THREE.CylinderGeometry(.062, .078, .09, 6), MAT.metal);   // 管脚弯头
      shoe.position.set(sx * PIPE_X, PIPE_BOT + .045, sgn * (EAVE_Z + .08));
      shoe.castShadow = true; cabin.add(shoe);
    }
  });

  // 烟囱：从屋内穿出屋面
  const chX = 2.0, chZ = -1.3;
  const roofAt = RIDGE_Y - rise * (Math.abs(chZ) / run);
  const chY0 = WALL_TOP - .1, chY1 = roofAt + .48;
  const ch = new THREE.Mesh(new THREE.BoxGeometry(.62, chY1 - chY0, .62), MAT.stone);
  ch.position.set(chX, (chY0 + chY1) / 2, chZ);
  ch.castShadow = true; ch.receiveShadow = true; cabin.add(ch);
  const chTop = new THREE.Mesh(new THREE.BoxGeometry(.80, .14, .80), MAT.stone);
  chTop.position.set(chX, chY1 + .06, chZ);
  chTop.castShadow = true; cabin.add(chTop);
  // 烟道口 + 四边压顶：从屋内看是一个有厚度的砖烟囱，不是一根方柱
  const flue = new THREE.Mesh(new THREE.BoxGeometry(.36,.05,.36), MAT.logDk);
  flue.position.set(chX, chY1+.145, chZ); cabin.add(flue);
  for (const [dx,dz,w,dd] of [[0,-.36,.86,.08],[0,.36,.86,.08],[-.36,0,.08,.86],[.36,0,.08,.86]]){
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w,.10,dd), MAT.logDk);
    rim.position.set(chX+dx, chY1+.16, chZ+dz); rim.castShadow = true; cabin.add(rim);
  }
  cabin.userData.chimney = new THREE.Vector3(chX, chY1 + .25, chZ);
}

/* 前廊：地台贴着前墙外挑 + 立柱 + 栏杆 + 雨棚 */
{
  const deckY = .55, deckDepth = 2.4;
  const deckZ = HZ + deckDepth / 2;                 // 台面从前墙往外长
  // 地台
  addBox(HX * 2 + 2.2, .18, deckDepth, MAT.plank, 0, deckY, deckZ);
  // 台阶（实体落到地面 —— 此前是悬空的薄板，侧面看底下漏空）
  addBox(2.0, .44, .7, MAT.plank, 0, .22, HZ + deckDepth + .35);
  addBox(2.0, .26, .7, MAT.plank, 0, .13, HZ + deckDepth + .85);
  // 立柱（立在台面前沿）+ 柱础石 + 斜撑
  [-1, 1].forEach(sgn => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.10, .11, WALL_TOP - deckY + .10, 8), MAT.log);
    c.position.set(sgn * (HX + .95), (deckY + WALL_TOP) / 2, HZ + deckDepth - .12);
    c.castShadow = true; cabin.add(c);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(.17,.19,.16,8), MAT.stone);
    foot.position.set(sgn*(HX+.95), deckY+.08, HZ+deckDepth-.12);
    foot.castShadow = true; cabin.add(foot);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(.10,.10,.72), MAT.logDk);
    brace.position.set(sgn*(HX+.95), WALL_TOP-.36, HZ+deckDepth-.52);
    brace.rotation.x = -.62; brace.castShadow = true; cabin.add(brace);
  });
  // 栏杆（立柱落地、扶手压在立柱顶 —— 此前立柱浮空 10cm、扶手与立柱脱节 15cm）
  [-1, 1].forEach(sgn => {
    const deckTop = deckY + .09;                    // 地台面实际高度
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(.07, .62, .07), MAT.plank);
      b.position.set(sgn * (HX + .95), deckTop + .31, HZ + .35 + i * .42);
      b.castShadow = true; cabin.add(b);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, deckDepth - .3), MAT.plank);
    rail.position.set(sgn * (HX + .95), deckTop + .665, deckZ);
    rail.castShadow = true; cabin.add(rail);
  });
  // 雨棚：接在檐口下方，向外挑，外沿略低好排水
  const awn = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 1.9, .14, deckDepth + .55), MAT.roof);
  awn.position.set(0, WALL_TOP - .10, deckZ + .08);
  awn.rotation.x = .13;
  awn.castShadow = true; cabin.add(awn);
  // 雨棚支撑：前缘两根斜撑 + 前横梁，雨棚不再像悬空的一块板
  for (const sgn of [-1, 1]){
    const brace = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, .92), MAT.logDk);
    brace.position.set(sgn * (HX - .1), WALL_TOP - .42, deckZ + .34);
    brace.rotation.x = -.52; brace.rotation.z = sgn * .04;
    brace.castShadow = true; cabin.add(brace);
  }
  const awnBeam = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 1.7, .10, .10), MAT.logDk);
  awnBeam.position.set(0, WALL_TOP - .66, deckZ + .30);
  awnBeam.castShadow = true; cabin.add(awnBeam);
  // 地台前缘封边：盖住台板断面，读作收口的木沿
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 2.2, .16, .06), MAT.plank);
  fascia.position.set(0, deckY, HZ + deckDepth - .03);
  fascia.castShadow = true; cabin.add(fascia);
  // 台阶两侧封板：堵住台阶侧面的空腔，侧面看不再漏空
  for (const sgn of [-1, 1]){
    const sd = new THREE.Mesh(new THREE.BoxGeometry(.05, .44, 1.35), MAT.plank);
    sd.position.set(sgn * 1.02, .22, HZ + deckDepth + .35);
    sd.castShadow = true; cabin.add(sd);
    const sd2 = new THREE.Mesh(new THREE.BoxGeometry(.05, .26, 1.35), MAT.plank);
    sd2.position.set(sgn * 1.02, .13, HZ + deckDepth + .85);
    sd2.castShadow = true; cabin.add(sd2);
  }
}

/* 户外细节：柴堆、木桶、长凳、石阶两旁的灯 */
{
  const fire = new THREE.Group();
  for (let i=0;i<9;i++){
    const l = new THREE.Mesh(new THREE.CylinderGeometry(.10,.11,1.0,7), MAT.log);
    l.rotation.z = Math.PI/2;
    l.position.set(rnd(-.05,.05), .12 + Math.floor(i/3)*.20, (i%3)*.22 - .22);
    l.castShadow = true; fire.add(l);
    // 柴火断面年轮（用 D()，不改变上面 rnd() 的调用次数）
    for (const sgn of [-1,1]){
      const ec = new THREE.Mesh(new THREE.CircleGeometry(.105,10), MAT.endgrain);
      ec.position.set(l.position.x + sgn*.502, l.position.y, l.position.z);
      ec.rotation.y = sgn*Math.PI/2;
      fire.add(ec);
    }
  }
  fire.position.set(-HX - 1.45, 0, HZ + .75);   // 柴堆落地（此前按地台高度 .55 摆，悬空半米多）
  fire.rotation.y = .3;
  cabin.add(fire);
  // 柴堆顶：几根劈柴斜搭在最上层，柴堆有了"堆"的形态而不是齐平的一垛
  for (let i = 0; i < 4; i++){
    const tl = new THREE.Mesh(new THREE.CylinderGeometry(.075, .085, .86, 6), MAT.log);
    tl.rotation.z = Math.PI / 2;
    tl.rotation.y = .4 + i * .5;
    tl.position.set(-HX - 1.45 + Math.sin(i * 1.3) * .22, .62 + (i % 2) * .12, HZ + .75 + Math.cos(i * 1.3) * .18);
    tl.castShadow = true; cabin.add(tl);
  }

  const barrel = (x, z)=>{
    const base = .64;   // 门廊地台面（deckY .55 + 板厚 .09）
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.34,.30,.78,12), MAT.plank);
    b.position.set(x, base+.39, z); b.castShadow = true; cabin.add(b);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(.345,.022,6,16), MAT.metal);
    hoop.rotation.x = Math.PI/2; hoop.position.set(x, base+.62, z); cabin.add(hoop);
    const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(.322,.020,6,16), MAT.metal);
    hoop2.rotation.x = Math.PI/2; hoop2.position.set(x, base+.22, z); cabin.add(hoop2);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(.325,.325,.045,12), MAT.logDk);
    lid.position.set(x, base+.79, z); cabin.add(lid);
    const bung = new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.05,8), MAT.logDk);
    bung.position.set(x + .18, base+.815, z + .12); bung.castShadow = true; cabin.add(bung);
  };
  // 桶摆到地台西侧、避开栏杆与柴堆（此前两只桶半陷进台板、还插进了柴堆）
  barrel(-3.5, 5.5);
  barrel(-2.7, 5.5);

  // 门廊长凳：河岸改造后这里抬成了河肩坡地——凳体按地形落凳（此前地面恒 0）
  const bGY = terrainH(HX + 1.75, HZ + 1.0);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7,.10,.42), MAT.plank);
  bench.position.set(HX + 1.75, .51 + bGY, HZ + 1.0); bench.castShadow = true; cabin.add(bench);
  [[-.7,0],[.7,0]].forEach(([dx])=>{
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.10,.46,.34), MAT.logDk);
    leg.position.set(HX + 1.75 + dx, .23 + bGY, HZ + 1.0); leg.castShadow = true; cabin.add(leg);
  });
  // 长凳横档：两条腿之间加一根低位拉档，凳子不再像两块板插在地上
  const stretcher = new THREE.Mesh(new THREE.BoxGeometry(1.5,.06,.06), MAT.logDk);
  stretcher.position.set(HX + 1.75, .16 + bGY, HZ + 1.0); stretcher.castShadow = true; cabin.add(stretcher);

  // 门边长明灯
  const arm = new THREE.Mesh(new THREE.BoxGeometry(.06,.06,.5), MAT.metal);
  arm.position.set(.95, 2.62, HZ + .12); cabin.add(arm);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(.30,.36,.30), MAT.metal);
  lantern.position.set(.95, 2.36, HZ + .38); cabin.add(lantern);
  // 灯笼骨架：四角立柱 + 锥顶 + 底座 + 挂环，夜里发光的不再是一个纯方块
  for (const dx of [-.14,.14]) for (const dz of [-.14,.14]){
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.026,.40,.026), MAT.metal);
    bar.position.set(.95+dx, 2.36, HZ+.38+dz); cabin.add(bar);
  }
  const lc = new THREE.Mesh(new THREE.ConeGeometry(.23,.13,4), MAT.metal);
  lc.position.set(.95, 2.60, HZ+.38); lc.rotation.y = Math.PI/4; cabin.add(lc);
  const lb = new THREE.Mesh(new THREE.BoxGeometry(.34,.05,.34), MAT.metal);
  lb.position.set(.95, 2.17, HZ+.38); cabin.add(lb);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.05,.012,6,10,Math.PI), MAT.metal);
  hook.position.set(.95, 2.69, HZ+.38); cabin.add(hook);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: new THREE.Color('#ffb14e'), emissiveIntensity: 0 }));
  bulb.position.copy(lantern.position); cabin.add(bulb);
  // 灯笼玻璃罩：半透明暖玻璃包住灯芯，夜里看到的是一团光而不是一个空框
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xffd9a0, transparent: true, opacity: .30, roughness: .12, metalness: 0,
    side: THREE.DoubleSide, emissive: new THREE.Color('#ffb14e'), emissiveIntensity: 0
  });
  const shade = new THREE.Mesh(new THREE.BoxGeometry(.255, .30, .255), shadeMat);
  shade.position.copy(lantern.position); cabin.add(shade);
  cabin.userData.shadeMat = shadeMat;
  // 挂灯绳：从雨棚臂端垂到灯笼挂环，挂接关系真实
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .16, 5), MAT.metal);
  rope.position.set(.95, 2.65, HZ + .375); cabin.add(rope);
  cabin.userData.bulb = bulb;
  cabin.userData.lanternPos = lantern.position.clone();

  // 门前脚垫（贴在地台面上，外移避开门槛石 —— 此前陷进台板还会与门槛石穿插）
  const matpad = new THREE.Mesh(new THREE.BoxGeometry(1.15,.035,.62), MAT.logDk);
  matpad.position.set(0, .658, HZ+.50); cabin.add(matpad);
  // 通往门廊的踏石小径：9 块不规则石板，把视觉引导线做实
  for (let i=0;i<9;i++){
    const zz = HZ + 3.4 + i*1.55;
    const xx = (i%2 ? .32 : -.28) + drnd(-.22,.22);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(drnd(.42,.56),drnd(.44,.60),.10,7), MAT.stone);
    st.position.set(xx, terrainH(xx,zz)+.045, zz);
    st.rotation.y = D()*Math.PI; st.scale.set(1,1,drnd(.72,.95));
    st.castShadow = true; cabin.add(st);
  }
}

/* =====================================================================
   8.5 极简内饰：门开/第一人称进屋可见 —— 木地板、壁炉（常明炭火）、餐桌凳、置物架。
   全部并入现有材质桶；唯一新材质是炭火自发光（点亮壁炉闪烁光）
   ===================================================================== */
{
  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.6, .06, 6.6), MAT.plank);
  floor.position.set(0, .575, 0); floor.receiveShadow = true;
  cabin.add(floor);

  // 壁炉：石砌炉体对准烟囱基座（chimney 2.0,-1.3），炉口朝门
  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.05, 1.15), MAT.stone);
  hearth.position.set(2.0, 1.09, -1.3); hearth.castShadow = true; hearth.receiveShadow = true;
  cabin.add(hearth);
  const firebox = new THREE.Mesh(new THREE.BoxGeometry(.66, .52, .26), MAT.logDk);
  firebox.position.set(2.0, .84, -.70); cabin.add(firebox);
  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x552211, emissive: new THREE.Color('#ff7a26'), emissiveIntensity: .8, roughness: 1
  });
  const coals = new THREE.Mesh(new THREE.BoxGeometry(.52, .12, .34), coalMat);
  coals.position.set(2.0, .66, -.75); cabin.add(coals);
  cabin.userData.coalMat = coalMat;
  const logStack = [];
  for (let i = 0; i < 3; i++)
    logStack.push(new THREE.CylinderGeometry(.05, .05, .44, 6)
      .rotateZ(Math.PI/2).translate(0, .10 + i*.09, 0));
  const logs = new THREE.Mesh(mergeGeometries(logStack, false), MAT.logDk);
  logs.position.set(2.0, .62, -.88); cabin.add(logs);

  // 餐桌（桌面 plank）+ 板凳 ×2（凳面 plank），腿统一 logDk 合并
  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.5, .06, .9), MAT.plank);
  tabletop.position.set(-1.8, 1.13, -.2); tabletop.castShadow = true; cabin.add(tabletop);
  const seatA = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .44), MAT.plank);
  seatA.position.set(-.85, .79, -.2); cabin.add(seatA);
  const seatB = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .44), MAT.plank);
  seatB.position.set(-2.55, .79, -.2); cabin.add(seatB);
  const legGeos = [];
  for (const [lx, lz] of [[-.66,-.36],[.66,-.36],[-.66,.36],[.66,.36]])
    legGeos.push(new THREE.BoxGeometry(.09, .52, .09).translate(-1.8+lx, .835, -.2+lz));
  for (const sx of [-.85, -2.55]) for (const sz of [-.34, 0, .34])
    legGeos.push(new THREE.BoxGeometry(.06, .22, .06).translate(sx, .685, -.2+sz));
  const legs = new THREE.Mesh(mergeGeometries(legGeos, false), MAT.logDk);
  cabin.add(legs);

  // 后墙置物架
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.2, .05, .3), MAT.plank);
  shelf.position.set(0, 2.12, -3.2); cabin.add(shelf);
  const brackets = new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(.05, .16, .26).translate(-.5, -.1, -3.2),
    new THREE.BoxGeometry(.05, .16, .26).translate(.5, -.1, -3.2),
  ], false), MAT.logDk);
  cabin.add(brackets);

  // 架上小物：三本旧书（互倚）+ 一只木杯 —— 并入 logDk/plank 材质桶，不新增 draw call
  cabin.add(new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(.055, .13, .26).rotateZ(-.14).translate(-.44, 2.21, -3.19),
    new THREE.BoxGeometry(.050, .11, .26).rotateZ(-.06).translate(-.37, 2.20, -3.16),
    new THREE.BoxGeometry(.046, .10, .26).rotateZ(.03).translate(-.31, 2.195, -3.19),
  ], false), MAT.logDk));
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.055, .045, .11, 8), MAT.plank);
  cup.position.set(.34, 2.20, -3.18); cabin.add(cup);

  // 壁炉火光：带阴影的聚光（照亮屋内并给家具落影）+ 近距无影填充光（distance 限 2.2 防穿墙光渗）
  const fireLight = new THREE.SpotLight(0xff9146, 0, 8, .95, .55, 1.6);
  fireLight.position.set(2.0, 1.15, -.95);
  fireLight.target.position.set(.2, .55, .3);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(256, 256);
  fireLight.shadow.camera.near = .3;
  fireLight.shadow.camera.far = 6;
  fireLight.shadow.bias = -.003;
  fireLight.shadow.normalBias = .02;
  scene.add(fireLight);
  scene.add(fireLight.target);
  const fireGlow = new THREE.PointLight(0xff9146, 0, 2.2, 2);
  fireGlow.position.set(2.0, .95, -.9);
  scene.add(fireGlow);
  cabin.userData.fireLight = fireLight;
  cabin.userData.fireGlow = fireGlow;

  // 交互代理：板凳×2 / 壁炉（隐形盒，射线可命中、零绘制）
  const proxy = (x, y, z, w, h, d, tag) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    m.position.set(x, y, z);
    m.visible = false;
    m.userData.keep = true;
    m.userData.tag = tag;
    cabin.add(m);
  };
  proxy(-.85, .82, -.2, .62, .38, .62, 'seatA');
  proxy(-2.55, .82, -.2, .62, .38, .62, 'seatB');
  proxy(2.0, .95, -.78, .84, .62, .52, 'fire');
  // 户外互动代理：门廊长凳可落座、门边灯笼可开关（均隐形盒，射线可命中、零绘制）
  proxy(HX + 1.75, .56, HZ + 1.0, 1.5, .30, .44, 'seatC');
  proxy(.95, 2.36, HZ + .38, .42, .52, .42, 'lantern');
  window.__fireState = { on: true, level: 1, fuel: .6 };   // 炉火开关（level 渐变驱动炭火/灯光/炊烟；fuel 阶段15：燃料 0→1，燃尽自动熄火）
  window.__lanternState = { on: true };          // 门边灯笼开关（默认亮，夜里可见）
}

cabin.traverse(o => { if (o.isMesh && !o.userData.noShadow){ o.castShadow = true; o.receiveShadow = true; } });

/* --- 静态几何合并：把几十个木头/板材按材质并成几个网格，减少绘制调用 --- */
{
  cabin.updateMatrixWorld(true);
  const buckets = new Map();
  cabin.traverse(o => {
    if (!o.isMesh) return;
    if (o.userData.keep) return;      // 门叶等需独立动画的网格不参与静态合并
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [] });
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    // 去掉各几何体自己的包围球，合并后重算
    g.boundingSphere = null;
    buckets.get(key).geos.push(g);
  });
  const merged = [];
  buckets.forEach(({ mat, geos }) => {
    const g = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (!g) return;
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true;
    merged.push(m);
  });
  // keep 顶层节点（门铰链组、交互代理）在清空前记录，合并后按原样挂回
  const keepers = cabin.children.filter(ch =>
    ch.userData.keep || (ch.children && ch.children.some(c => c.userData.keep)));
  while (cabin.children.length) cabin.remove(cabin.children[0]);
  merged.forEach(m => cabin.add(m));
  keepers.forEach(m => cabin.add(m));
  // 合并后把动画用的引用接回来（材质是同一份实例，改自发光仍然有效）
  cabin.traverse(o => {
    if (o.isMesh && o.material && o.material.emissive &&
        o.material.emissive.getHexString() === 'ffb14e') cabin.userData.bulb = o;
  });
  cabin.userData.bulb = cabin.userData.bulb || null;
}

/* --- 接地阴影：树根、墙脚、门廊附近的地面压暗，物体才不会"浮"在地上 --- */
{
  const pos = terGeo.attributes.position, col = terGeo.attributes.color;
  const HX0 = W_D / 2, HZ0 = W_W / 2;
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), z = pos.getZ(i);
    let occ = 0;
    // 树根
    for (let t = 0; t < treeSpots.length; t++){
      const tr = treeSpots[t];
      const d = Math.hypot(x - tr.x, z - tr.z);
      if (d < 5.5) occ = Math.max(occ, (1 - d / 5.5) * .62);
    }
    // 墙脚（矩形外扩距离）
    const dx = Math.max(0, Math.abs(x) - HX0 - .45);
    const dz = Math.max(0, Math.abs(z) - HZ0 - .45);
    const dh = Math.hypot(dx, dz);
    if (dh < 3.2) occ = Math.max(occ, (1 - dh / 3.2) * .55);
    // 门廊台面
    const dxp = Math.max(0, Math.abs(x) - (HX0 + 1.1));
    const dzp = Math.max(0, Math.abs(z - (HZ0 + 1.2)) - 1.2);
    const dp = Math.hypot(dxp, dzp);
    if (dp < 2.0) occ = Math.max(occ, (1 - dp / 2.0) * .40);

    if (occ > 0.001){
      const k = 1 - occ;
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
  }
  col.needsUpdate = true;
}

/* =====================================================================
   8.6 湖面：波纹法线 + 菲涅尔天空反射 + 日/月碎光 + 雨天涟漪。
   水面为湖心极坐标网格（角向 × 径向），外缘沿 lakeEdge 摆动收进岸线；
   睡莲/芦苇/岸石走实例化。材质与着色器自水塘版一字未改继承 ——
   rimR 的 uv 语义：本几何把「到岸距离比例 rr」同时写进 uv.x/uv.y，
   Chebyshev 公式不变即得纯正的径向边缘淡出（条带/圆盘水洼语义不受影响）
   ===================================================================== */
const waterU = {
  uTime: U.time,
  uDay: { value: 1 },
  uRain: { value: 0 },
  uSkyCol: { value: new THREE.Color('#9fc3d8') },
  uSunCol: { value: new THREE.Color('#fff3d6') },
  uSunDir: { value: new THREE.Vector3(.4,.7,.3) },
  uFogColor: { value: new THREE.Color('#b4c6c8') },
  uFogDensity: { value: .0055 },
  uDeep: { value: new THREE.Color('#12323a') },
  uShallow: { value: new THREE.Color('#2c5a44') },
};
/* 湖面极坐标网格：AR 角向 × RR 径向；rr = 0（湖心）→ 1（岸线内收 .05）。
   顶点 uv = (.5-.5rr, .5-.5rr) → rimR = max(|u-.5|,|v-.5|)*2 恰等于 rr：
   湖心深色、岸边按比例淡出，与地形水位线交叠即成自然水陆交界 */
const waterGeo = (() => {
  const AR = 72, RR = 5;
  const pos = [], uvs = [], idx = [];
  for (let j = 0; j <= RR; j++){
    const rr = j / RR;
    for (let i = 0; i <= AR; i++){
      const a = i / AR * Math.PI * 2;
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const r = Math.max(.02, e - .05) * (rr || .001);   // 水缘略收进岸线以内
      pos.push(LAKE.x + Math.cos(a) * r, 0, LAKE.z + Math.sin(a) * r);
      uvs.push(.5 - rr * .5, .5 - rr * .5);
    }
  }
  for (let j = 0; j < RR; j++)
    for (let i = 0; i < AR; i++){
      const a = j * (AR + 1) + i, b = a + AR + 1;
      idx.push(a, a + 1, b,  a + 1, b + 1, b);   // 绕序朝 +Y（从上看为正面）
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
})();
const water = new THREE.Mesh(
  waterGeo,
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: waterU,
    vertexShader: `
      varying vec2 vUv; varying vec3 vWPos; varying vec4 vReflUv;
      uniform mat4 uTexM;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vReflUv = uTexM * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vWPos; varying vec4 vReflUv;
      uniform float uTime, uDay, uRain, uFogDensity, uReflMix;
      uniform vec3 uSkyCol, uSunCol, uSunDir, uFogColor, uDeep, uShallow;
      uniform sampler2D uRefl;
      void main(){
        vec2 p = vWPos.xz;
        float rimR = max(abs(vUv.x - .5), abs(vUv.y - .5)) * 2.0;
        float t = uTime;

        /* 三组正弦波纹的解析梯度 → 法线；雨天再叠两圈外扩涟漪 */
        float dx = cos(p.x*2.3 + t*1.35) * .37
                 + cos(p.x*4.7 - t*1.9 + p.y*2.6) * .33
                 + cos(p.x*8.9 + t*2.7 + p.y*5.1) * .31;
        float dz = cos(p.y*1.6 - t*1.05) * .22
                 + cos(p.y*3.9 + t*1.6 - p.x*3.3) * .27
                 + cos(p.y*7.3 - t*2.2 + p.x*6.7) * .26;
        if (uRain > .01){
          float r1 = length(p*2.6 - vec2(t*.30, t*.22));
          float r2 = length(p*3.4 + vec2(t*.24, -t*.31));
          float ring = (sin(r1*9.0) * exp(-abs(fract(r1*.5 - t*.35) - .5)*9.0)
                      + sin(r2*11.0) * exp(-abs(fract(r2*.43 + t*.31) - .5)*9.0)) * .75;
          dx += ring * 1.3; dz += ring * 1.2;
        }
        vec3 N = normalize(vec3(-dx*.13, 1.0, -dz*.13));
        vec3 V = normalize(cameraPosition - vWPos);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

        vec3 deep = uDeep * mix(.50, 1.0, uDay) * (1.0 - uRain*.30);
        vec3 shal = uShallow * mix(.50, 1.0, uDay) * (1.0 - uRain*.20);
        vec3 col = mix(deep, shal, smoothstep(.45, .95, rimR) * .55);

        vec3 R = reflect(-V, N);
        /* 反射色：auto 档用近似（天空色 + 山影压暗）；high/ultra 档混入 planar 实时倒影 */
        vec3 sky = uSkyCol * (1.0 - uRain*.45) * mix(.34, 1.0, smoothstep(-.02, .12, R.y));
        vec3 refl = sky;
        if (uReflMix > .5){
          vec2 ruv = vReflUv.xy / max(vReflUv.w, .0001);
          refl = mix(sky, texture2D(uRefl, ruv + N.xz * .05).rgb, .9);
        }
        col = mix(col, refl, clamp(.12 + fres*.72, 0.0, .88));

        float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 110.0);
        col += uSunCol * spec * mix(.35, 1.5, uDay) * (1.0 - uRain*.6);
        col += uSunCol * pow(max(dot(N, normalize(uSunDir))*.5+.5, 0.0), 24.0) * .05 * uDay;

        float alpha = .94 * (1.0 - smoothstep(.86, 1.0, rimR));

        float fd = length(vWPos - cameraPosition);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }`
  })
);
water.position.set(0, WATER_Y, 0);   // 网格顶点已是世界 XZ 坐标，只抬到水位
water.renderOrder = 1;
scene.add(water);

/* 雨天地面积水洼：复用水面材质（雨滴涟漪/高档 planar 倒影自动生效），
   wet 门控缩放淡入，晴天 visible=false 零开销。
   高度逐顶点贴合 terrainH + 1.5cm —— 此前固定 y=.015，而后两处地面在 .03/.61m，
   洼面整片埋进地形（深度测试挡掉），雨天实际只有一处可见 */
const puddles = [];
{
  const defs = [[2.6, 6.8, .75], [-1.9, 4.9, .6], [1.3, 12.1, .7]];
  for (const [px, pz, pr2] of defs){
    const pg = new THREE.CircleGeometry(pr2, 26).rotateX(-Math.PI/2);
    const pp = pg.attributes.position;
    for (let k = 0; k < pp.count; k++)
      pp.setY(k, terrainH(px + pp.getX(k), pz + pp.getZ(k)) + .015);
    pp.needsUpdate = true;
    const m = new THREE.Mesh(pg, water.material);
    m.position.set(px, 0, pz);
    m.renderOrder = 1;
    m.visible = false;
    scene.add(m);
    puddles.push(m);
  }
}

/* 睡莲叶：7 片漂在湖面开阔水区，贴水面微微浮动 */
{
  const padGeo = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI/2);
  const pads = new THREE.InstancedMesh(padGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a7038, roughness: .68, side: THREE.DoubleSide }), 7);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < 7; i++){
    const a = drnd(0, Math.PI * 2), rr = drnd(.30, .68);
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    const x = LAKE.x + Math.cos(a) * e * rr, z = LAKE.z + Math.sin(a) * e * rr;
    p.set(x, WATER_Y + .012 + Math.sin(i*2.1)*.008, z);
    q.setFromEuler(new THREE.Euler(drnd(-.03,.03), D()*Math.PI*2, drnd(-.03,.03)));
    const sc = drnd(.16, .27);
    s.set(sc, 1, sc*drnd(.85, 1.1));
    m.compose(p, q, s);
    pads.setMatrixAt(i, m);
    col.setHSL(drnd(.24,.30), drnd(.34,.5), drnd(.30,.42));
    pads.setColorAt(i, col);
  }
  pads.instanceMatrix.needsUpdate = true;
  if (pads.instanceColor) pads.instanceColor.needsUpdate = true;
  scene.add(pads);
}

/* 芦苇：环岸一丛丛的高草，用草贴图 + 风摆 */
{
  const reedMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.grass, alphaTest: .40, side: THREE.DoubleSide, roughness: .95, color: 0xa8c48c
  }), { key: 'reed', sway: .09, weight: 'uv.y' });
  const REED_N = 32;
  const reedGeo = new THREE.PlaneGeometry(1, 1); reedGeo.translate(0, .5, 0);
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, REED_N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < REED_N; i++){
    const a = D() * Math.PI * 2;
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    const off = drnd(.08, .55);
    const x = LAKE.x + Math.cos(a) * (e + off);
    const z = LAKE.z + Math.sin(a) * (e + off);
    p.set(x, terrainH(x, z) - .04, z);
    q.setFromEuler(new THREE.Euler(0, D()*Math.PI*2, 0));
    const sc = drnd(.9, 1.8);
    s.set(sc*drnd(.8, 1.2), sc, sc);
    m.compose(p, q, s);
    reeds.setMatrixAt(i, m);
    col.setHSL(drnd(.20,.26), drnd(.30,.5), drnd(.34,.52));
    reeds.setColorAt(i, col);
  }
  reeds.instanceMatrix.needsUpdate = true;
  if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
  scene.add(reeds);
}

/* 岸石：环湖一圈半埋的石头，压住水陆交界 */
{
  const ST_N = 18;
  const stGeo = new THREE.CylinderGeometry(.5, .62, .5, 7);
  const stones = new THREE.InstancedMesh(stGeo, MAT.stone, ST_N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < ST_N; i++){
    const a = (i / ST_N) * Math.PI * 2 + drnd(-.14, .14);   // 环湖均布 + 角向抖动
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    const rr = e + drnd(-.18, .5);   // 半埋在水陆交界
    const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
    p.set(x, terrainH(x, z) + .02, z);
    q.setFromEuler(new THREE.Euler(drnd(-.12,.12), D()*Math.PI*2, drnd(-.12,.12)));
    const sc = drnd(.30, .58);
    s.set(sc*drnd(.9,1.3), sc*drnd(.6,.95), sc);
    m.compose(p, q, s);
    stones.setMatrixAt(i, m);
  }
  stones.instanceMatrix.needsUpdate = true;
  stones.castShadow = true;
  scene.add(stones);
}

/* 散落山石：林间零散岩石，丰富地面质感与尺度参照（独立 D() 流，不消耗 R()） */
{
  const ROCK_N = 46;
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, MAT.stone, ROCK_N);
  rocks.castShadow = true; rocks.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < ROCK_N; i++){
    let x, z, tries = 0;
    do {
      const a = D() * Math.PI * 2, r = drnd(7, 52);
      x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
    } while ((inPond(x, z, 1.2) || (Math.abs(x) < 4.8 && z > -1 && z < 8.5) ||
              (z > 2 && z < 18 && Math.abs(x) < 2.2) || Math.hypot(x, z - 9) < 6.5) && tries < 12);
    p.set(x, terrainH(x, z) + .04, z);
    q.setFromEuler(new THREE.Euler(D() * 6.283, D() * 6.283, D() * 6.283));
    const sc = drnd(.25, .7);
    s.set(sc, sc * drnd(.5, .8), sc * drnd(.7, 1.0));
    m.compose(p, q, s);
    rocks.setMatrixAt(i, m);
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);
}

/* =====================================================================
   8.7 木栈桥码头（阶段15）：自西岸伸入开阔水 —— 板面甲板 + 桩柱码头 + 护栏 + 岸侧引坡。
   静态几何并 3 个网格（甲板+引坡 / 桩柱+纵梁 / 护栏），+3 draw call；
   桥尾（水端）是第 4 个钓位（DOCK_SPOT，月影鱼领地），FP 可走上甲板（fpGroundY/fpCollide）。
   一切由 lakeEdge/terrainH 确定性定位，同 seed 可复现。
   ===================================================================== */
const DOCK = { a: 3.02, deckY: WATER_Y + .42, wide: .75 };
const DOCK_SPOT = 3;    // 栈桥水端在 FISH_SPOTS 里的下标
{
  const ca = Math.cos(DOCK.a), sa = Math.sin(DOCK.a);
  DOCK.ca = ca; DOCK.sa = sa;
  const e = lakeEdge(LAKE.x + ca, LAKE.z + sa);
  DOCK.e = e;
  DOCK.rOut = e - 4.4;                     // 水端：自岸线伸入开阔水 4.4m
  DOCK.rIn  = e + .85;                     // 岸端：立在岸台上
  const L = DOCK.rIn - DOCK.rOut;          // 甲板本体 ~5.25m
  const cx = LAKE.x + ca * (DOCK.rOut + L / 2), cz = LAKE.z + sa * (DOCK.rOut + L / 2);
  DOCK.shoreY = terrainH(LAKE.x + ca * (DOCK.rIn + .6), LAKE.z + sa * (DOCK.rIn + .6));   // 引坡岸侧地面
  DOCK.yaw = Math.atan2(-ca, -sa);        // 甲板面朝湖心（与 FP 前向约定一致）
  DOCK.rampEnd = DOCK.rIn + 1.15;         // 引坡外缘
  const yawQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, DOCK.yaw, 0));
  const cosY = Math.cos(DOCK.yaw), sinY = Math.sin(DOCK.yaw);

  const dockPlankMat = new THREE.MeshStandardMaterial({
    map: TEX.plank, bumpMap: TEX.plankBump, bumpScale: .03, color: 0xb5a284, roughness: .95 });
  const dockDarkMat = new THREE.MeshStandardMaterial({ color: 0x5d4a35, roughness: .92 });
  const put = (m, cast = true) => {
    m.position.set(cx, DOCK.deckY, cz);
    m.quaternion.copy(yawQ);
    m.castShadow = cast; m.receiveShadow = true;
    world.add(m);
  };

  /* --- 甲板板面 + 引坡（板材质，1 个合并网格；局部系 +Z 朝水端、+X 横向） --- */
  const deckGeos = [];
  for (let i = 0; i < 14; i++)
    deckGeos.push(new THREE.BoxGeometry(DOCK.wide * 2, .07, L / 14 - .035)
      .translate(0, 0, -L / 2 + L * (i + .5) / 14));
  {  // 引坡：岸端一侧顺势落到岸地，角度自适应实际高差（岸台比甲板高/低都贴平）
    const rise = DOCK.shoreY - DOCK.deckY;
    const ramp = new THREE.BoxGeometry(DOCK.wide * 2, .06, 1.1);
    ramp.rotateX(Math.atan2(rise, 1.1));
    ramp.translate(0, rise / 2, -L / 2 - .55);
    deckGeos.push(ramp);
  }
  put(new THREE.Mesh(mergeGeometries(deckGeos, false), dockPlankMat));

  /* --- 桩柱 + 横撑（沉到湖床，深色木，1 个合并网格） --- */
  const pileGeos = [];
  const stations = [L/2 - .35, L/2 - 1.55, -L/2 + 1.55, -L/2 + .35];
  for (const zs of stations){
    pileGeos.push(new THREE.BoxGeometry(1.24, .10, .12).translate(0, -.16, zs));   // 桩间横撑
    for (const sx of [-.62, .62]){
      const wx = cx + sx * cosY + zs * sinY, wz = cz - sx * sinY + zs * cosY;   // 局部 XZ → 世界
      const depth = Math.max(.5, DOCK.deckY - terrainH(wx, wz) + .12);
      pileGeos.push(new THREE.CylinderGeometry(.05, .07, 1, 7).translate(0, -.5, 0)
        .scale(1, depth, 1).translate(sx, -.02, zs));
    }
  }
  put(new THREE.Mesh(mergeGeometries(pileGeos, false), dockDarkMat));

  /* --- 护栏：两侧立柱 + 双横杆 + 水端端横杆（岸端留口给引坡，1 个合并网格） --- */
  const railGeos = [];
  for (const zR of [L/2 - .12, L/4, 0, -L/4, -L/2 + .65])
    for (const sx of [-DOCK.wide, DOCK.wide])
      railGeos.push(new THREE.CylinderGeometry(.030, .045, .95, 6).translate(0, .475, 0).translate(sx, 0, zR));
  for (const yy of [.95, .50])
    for (const sx of [-DOCK.wide, DOCK.wide])
      railGeos.push(new THREE.BoxGeometry(.05, .05, L - .25).translate(sx, yy, .1));
  railGeos.push(new THREE.BoxGeometry(DOCK.wide * 2 + .1, .06, .06).translate(0, .95, L/2 - .12));   // 水端端横杆
  // 细立柱/横杆不投影：省两张阴影图里的重复绘制，桩柱（pileMesh）保留投影
  put(new THREE.Mesh(mergeGeometries(railGeos, false), dockDarkMat), false);
}
/* 栈桥局部坐标：r=径向（水端 rOut → 岸端 rIn），s=横向偏移。甲板/引坡上返回可站立高度 */
function dockLocal(x, z){
  const dx = x - LAKE.x, dz = z - LAKE.z;
  return [dx * DOCK.ca + dz * DOCK.sa, -dx * DOCK.sa + dz * DOCK.ca];
}
function dockGroundY(x, z){
  const [r, s] = dockLocal(x, z);
  if (r < DOCK.rOut - .45 || r > DOCK.rampEnd || Math.abs(s) > 1.15) return null;
  if (r <= DOCK.rIn) return DOCK.deckY;
  const t = Math.min(1, (r - DOCK.rIn) / (DOCK.rampEnd - DOCK.rIn));   // 引坡：甲板 → 岸地
  return DOCK.deckY + (DOCK.shoreY - DOCK.deckY) * t;
}

/* =====================================================================
   8.8 采集与柴火（阶段15 · 新玩法）：柴火 / 浆果 / 蘑菇三类可采集物 + 壁炉燃料系统。
   布局走 D() 流（确定性）；采走隐没 120s 后重生；背包 localStorage 持久化。
   3 个 InstancedMesh（+3 draw call）；柴火给壁炉添燃料（燃尽自动熄火，需 E 添柴复燃）。
   ===================================================================== */
const FORAGE = {
  names: { wood: '柴火', berry: '浆果', mushroom: '蘑菇' },
  inv: { wood: 0, berry: 0, mushroom: 0, cooked: 0 },
  items: [], im: [],
  nextHint: 0,
};
window.__forage = FORAGE;
function loadBag(){
  try { return Object.assign({ wood: 0, berry: 0, mushroom: 0, cooked: 0 },
    JSON.parse(localStorage.getItem('jc-forage-v1')) || {}); }
  catch { return { wood: 0, berry: 0, mushroom: 0, cooked: 0 }; }
}
function saveBag(){
  try { localStorage.setItem('jc-forage-v1', JSON.stringify(FORAGE.inv)); } catch {}
}
const FORAGE_ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
{
  /* 顶点色烘焙进几何体：一个实例网格 = 一棵灌木/一根柴/一朵菇（+3 call 封顶） */
  const withColor = (geo, hex) => {
    const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++){ arr[i*3] = c.r; arr[i*3+1] = c.g; arr[i*3+2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  };
  const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
  const defs = [
    { type: 'wood', n: 8, geo: withColor(new THREE.CylinderGeometry(.085, .11, .5, 7).rotateZ(Math.PI / 2), 0x7a5b3d) },    { type: 'berry', n: 10, geo: mergeGeometries([
        withColor(new THREE.SphereGeometry(.17, 7, 5).translate(0, .12, 0), 0x4a6b35),
        withColor(new THREE.SphereGeometry(.14, 7, 5).translate(.12, .16, .05), 0x54763c),
        withColor(new THREE.SphereGeometry(.13, 7, 5).translate(-.11, .15, -.08), 0x466332),
        withColor(new THREE.SphereGeometry(.035, 6, 5).translate(.07, .24, .10), 0xc23b4e),
        withColor(new THREE.SphereGeometry(.035, 6, 5).translate(-.08, .22, .06), 0xd04a5c),
        withColor(new THREE.SphereGeometry(.035, 6, 5).translate(.02, .20, -.12), 0xc23b4e),
      ], false) },
    { type: 'mushroom', n: 12, geo: mergeGeometries([
        withColor(new THREE.CylinderGeometry(.045, .065, .2, 6).translate(0, .10, 0), 0xe8dcc8),
        withColor(new THREE.SphereGeometry(.15, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, .20, 0), 0xb5432f),
      ], false) },
  ];
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V4 = new THREE.Vector3(), P4 = new THREE.Vector3();
  /* 通用排除：落水 / 出界 / 插进树干 / 落在栈桥下；屋旁活动区排除对「柴堆旁柴火」放宽（柴堆本就挨着小屋西侧） */
  const badCommon = (x, z) =>
    inPond(x, z, .9) || Math.hypot(x, z) > 58 ||
    treeSpots.some(t => Math.hypot(x - t.x, z - t.z) < .6 * t.w) || dockGroundY(x, z) !== null;
  const badCabin = (x, z) =>
    (Math.abs(x) < 4.6 && z > -1 && z < 7.5) || (z > 2 && z < 18 && Math.abs(x) < 2.2);
  for (const d of defs){
    const im = new THREE.InstancedMesh(d.geo, vcMat, d.n);
    // 小采集物不投影：3 个 IM 各省 sun/fire 两张阴影图的重复绘制（+3 call 封顶）
    const imIdx = FORAGE.im.length;
    for (let i = 0; i < d.n; i++){
      const tr = treeSpots[(D() * treeSpots.length) | 0];
      let x, z, tries = 0;
      do {
        if (d.type === 'wood' && i < 5){          // 柴堆（-4.45, 4.35）旁 5 根
          const a = D() * Math.PI * 2, r = drnd(.8, 1.9);
          x = -4.45 + Math.cos(a) * r; z = 4.35 + Math.sin(a) * r;
        } else if (d.type === 'wood'){            // 余 3 根散在小屋周边
          const a = D() * Math.PI * 2, r = drnd(5, 9);
          x = Math.cos(a) * r; z = Math.sin(a) * r;
        } else if (d.type === 'berry'){           // 浆果丛：树冠下 2.4–4m
          const a = D() * Math.PI * 2, r = drnd(2.4, 4.0);
          x = tr.x + Math.cos(a) * r; z = tr.z + Math.sin(a) * r;
        } else {                                    // 蘑菇：贴树干 0.9–1.7m
          const a = D() * Math.PI * 2, r = drnd(.9, 1.7);
          x = tr.x + Math.cos(a) * r; z = tr.z + Math.sin(a) * r;
        }
        tries++;
      } while ((badCommon(x, z) ||
                ((d.type === 'wood' && i < 5)
                  ? (Math.abs(x) < 3.6 && z > -1 && z < 6.2)    // 柴堆簇：只避开屋体/门廊
                  : badCabin(x, z))) && tries < 14);
      const y = terrainH(x, z);
      P4.set(x, y - .02, z);
      Q4.setFromEuler(new THREE.Euler(
        d.type === 'wood' ? drnd(-.10, .10) : 0, D() * Math.PI * 2,
        d.type === 'wood' ? drnd(-.12, .12) : 0));
      const sc = drnd(.85, 1.25);
      V4.set(sc, sc, sc);
      M4.compose(P4, Q4, V4);
      im.setMatrixAt(i, M4);
      FORAGE.items.push({ type: d.type, im: imIdx, slot: i, x, y, z, base: M4.clone(), hidden: false, respawn: 0 });
    }
    FORAGE.im.push(im);
    im.instanceMatrix.needsUpdate = true;
    world.add(im);
  }
  FORAGE.inv = loadBag();
  saveBag();
}
function forageNearest(p, range = 1.35){
  if (!FP.on) return null;
  let best = null, bd = range;
  for (const it of FORAGE.items){
    if (it.hidden) continue;
    const d = Math.hypot(p.x - it.x, p.z - it.z);
    if (d < bd){ bd = d; best = it; }
  }
  return best;
}
function collectForage(it){
  if (!it || it.hidden) return;
  it.hidden = true;
  it.respawn = U.time.value + 120;
  FORAGE.im[it.im].setMatrixAt(it.slot, FORAGE_ZERO);
  FORAGE.im[it.im].instanceMatrix.needsUpdate = true;
  FORAGE.inv[it.type]++;
  JOURNAL.forage[it.type]++; saveJournal(); renderJournal();   // 阶段16：日志累计采集
  saveBag(); renderBag();
  flashHint(`采到 <b>${FORAGE.names[it.type]}</b> · ×1${it.type === 'wood' ? ' —— 壁炉旁按 <b>E</b> 添柴' : ''}`);
}
function cookAtFire(){
  if (!FP.on) return;
  if (Math.hypot(FP.pos.x - 2.0, FP.pos.z + .78) > 1.9) return;   // 距壁炉代理
  const fs = window.__fireState, inv = FORAGE.inv;
  if (!fs.on || fs.fuel <= .03){ flashHint('壁炉未点火 —— <b>E</b> 点炉（需燃料或柴火）'); return; }
  if (inv.berry > 0){ inv.berry--; inv.cooked++; saveBag(); renderBag(); flashHint('烤好了 <b>浆果</b> ×1 —— 甜热正好'); }
  else if (inv.mushroom > 0){ inv.mushroom--; inv.cooked++; saveBag(); renderBag(); flashHint('烤好了 <b>蘑菇</b> ×1 —— 香气很野'); }
  else flashHint('炭火正旺，但没有可烤的东西 —— 去采点<b>浆果/蘑菇</b>（E）');
}
function updateForage(dt){
  let changed = false;
  for (const it of FORAGE.items){
    if (it.hidden && U.time.value >= it.respawn){
      it.hidden = false;
      FORAGE.im[it.im].setMatrixAt(it.slot, it.base);
      changed = true;
    }
  }
  if (changed) for (const im of FORAGE.im) im.instanceMatrix.needsUpdate = true;
  if (FP.on && U.time.value > FORAGE.nextHint){
    const it = forageNearest(FP.pos);
    if (it){ FORAGE.nextHint = U.time.value + 2.4; flashHint(`靠近了 <b>${FORAGE.names[it.type]}</b> · 按 <b>E</b> 采集`); }
  }
}

/* 水面睡莲点缀花：写进野花实例网格的最后 6 个槽，散布在湖面上与叶片相映 */
{
  const col = new THREE.Color();
  for (let i = 0; i < 6; i++){
    const idx = FLOWER_N - 6 + i;
    const a = drnd(0, Math.PI * 2), rr = drnd(.22, .60);
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    const x = LAKE.x + Math.cos(a) * e * rr, z = LAKE.z + Math.sin(a) * e * rr;
    flowers.setMatrixAt(idx, new THREE.Matrix4().makeTranslation(x, WATER_Y + .035, z));
    col.setHSL(drnd(.0, .10), drnd(.5, .8), drnd(.82, .95));
    flowers.setColorAt(idx, col);
  }
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
}

/* 水面涟漪：点击水塘/水洼生成扩散环（场景互动细节，池化复用，未激活零 draw call） */
const RIPPLE_N = 8;
const rippleGeo = new THREE.RingGeometry(.88, 1.0, 36).rotateX(-Math.PI / 2);
const ripples = [];
for (let i = 0; i < RIPPLE_N; i++){
  const mat = new THREE.MeshBasicMaterial({
    color: 0xdfe9ee, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(rippleGeo, mat);
  mesh.visible = false;
  mesh.renderOrder = 2;
  mesh.userData.age = -1;
  scene.add(mesh);
  ripples.push(mesh);
}
function spawnRipple(x, y, z){
  let slot = -1;
  for (let i = 0; i < RIPPLE_N; i++){
    if (ripples[i].userData.age < 0){ slot = i; break; }
  }
  if (slot < 0){
    let oldest = 0;
    for (let i = 1; i < RIPPLE_N; i++){
      if (ripples[i].userData.age > ripples[oldest].userData.age) oldest = i;
    }
    slot = oldest;
  }
  const r = ripples[slot];
  r.position.set(x, y, z);
  r.userData.age = 0;
  r.visible = true;
}
function updateRipples(dt){
  for (const r of ripples){
    if (r.userData.age < 0) continue;
    r.userData.age += dt;
    const k = r.userData.age / 1.4;
    if (k >= 1){ r.userData.age = -1; r.visible = false; continue; }
    const sc = .2 + k * 2.2;
    r.scale.set(sc, 1, sc);
    r.material.opacity = (1 - k) * (1 - k) * .55;
  }
}
function tryWaterAt(cx, cy, doorDist){
  _ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  _ray.setFromCamera(_ndc, camera);
  const hits = _ray.intersectObjects([water, ...puddles], false);
  if (!hits.length) return;
  const h = hits[0];
  if (doorDist !== null && doorDist < h.distance) return;   // 门更近时优先门
  spawnRipple(h.point.x, h.point.y, h.point.z);
}

/* ---- 水面 planar 实时倒影：仅 high/ultra 档启用；auto 档用近似天空反射，回归零影响 ---- */
const REFL_ON = QUALITY === 'high' || QUALITY === 'ultra';
const reflRT = REFL_ON ? new THREE.WebGLRenderTarget(256, 256, { depthBuffer: true, type: THREE.HalfFloatType }) : null;
const reflCam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .5, 400);
const reflTexM = new THREE.Matrix4();
const reflClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);   // 裁掉水面以下的一切
const _rF = new THREE.Vector3(), _rUp = new THREE.Vector3(), _rT = new THREE.Vector3();
waterU.uRefl = { value: reflRT ? reflRT.texture : null };
waterU.uReflMix = { value: REFL_ON ? 1 : 0 };
waterU.uTexM = { value: reflTexM };
function renderReflection(){
  // 镜面反射相机：位置/前向/上向按水面镜像，是一台合法的刚体相机（无绕序翻转问题）
  const cp = camera.position;
  reflCam.position.set(cp.x, 2*WATER_Y - cp.y, cp.z);
  camera.getWorldDirection(_rF); _rF.y = -_rF.y;
  _rUp.set(0,1,0).applyQuaternion(camera.quaternion); _rUp.y = -_rUp.y;
  _rT.copy(reflCam.position).add(_rF);
  reflCam.up.copy(_rUp);
  reflCam.fov = camera.fov; reflCam.aspect = camera.aspect;
  reflCam.lookAt(_rT);
  reflCam.updateProjectionMatrix();
  reflCam.updateMatrixWorld(true);
  reflTexM.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
  reflTexM.multiply(reflCam.projectionMatrix);
  reflTexM.multiply(reflCam.matrixWorldInverse);
  /* 相机子节点（鱼竿）与浮漂/鱼线是「贴脸道具」：进倒影会出现倒影里插着半截竿的穿帮，
     低画质档不跑反射所以此前无需处理；这里渲染反射 pass 期间临时藏起来 */
  const rodWas = rodGroup.visible, bobWas = bobber.visible, lineWas = fishLine.visible;
  rodGroup.visible = bobber.visible = fishLine.visible = false;
  const prev = renderer.getRenderTarget();
  renderer.clippingPlanes = [reflClip];
  renderer.setRenderTarget(reflRT);
  renderer.render(scene, reflCam);
  renderer.clippingPlanes = [];
  renderer.setRenderTarget(prev);
  rodGroup.visible = rodWas; bobber.visible = bobWas; fishLine.visible = lineWas;
}

/* =====================================================================
   8.7 生命感：蝴蝶（白天贴着花径扑翼）+ 远处飞鸟剪影
   翅膀扑动在顶点着色器里做（aSide 标记左右翼），CPU 每帧只写 14 个矩阵
   ===================================================================== */
function injectFlap(mat, key, freq, amp){
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; attribute float aSide;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 fw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 fw = vec3(0.0);
        #endif
        float ph = fw.x*1.7 + fw.z*1.1;
        float th = aSide * (${Number(amp).toFixed(3)}) * sin(uTime * (${Number(freq).toFixed(3)}) + ph);
        float st = sin(th), ct = cos(th);
        float y2 = transformed.y * ct - transformed.z * st;
        float z2 = transformed.y * st + transformed.z * ct;
        transformed.y = y2; transformed.z = z2;`);
  };
  mat.customProgramCacheKey = () => 'flap' + key;
  return mat;
}
function addSideAttr(geo, s){
  const n = geo.attributes.position.count;
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(new Float32Array(n).fill(s), 1));
  return geo;
}

/* --- 蝴蝶 --- */
const BUT_N = 9;
const butGeo = mergeGeometries([
  addSideAttr(new THREE.BoxGeometry(.15, .035, .035), 0),
  addSideAttr(new THREE.PlaneGeometry(.20, .13).rotateX(-Math.PI/2).translate(0, .02, .085), 1),
  addSideAttr(new THREE.PlaneGeometry(.20, .13).rotateX(-Math.PI/2).translate(0, .02, -.085), -1),
], false);
const butMat = injectFlap(new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: .75, metalness: 0, side: THREE.DoubleSide
}), 'b', 15.0, .85);
const butterflies = new THREE.InstancedMesh(butGeo, butMat, BUT_N);
butterflies.frustumCulled = false;
const butParams = [];
{
  const col = new THREE.Color();
  for (let i = 0; i < BUT_N; i++){
    let ax, az, tries = 0;
    do {
      const a = D()*Math.PI*2, r = drnd(4.6, 12.5);
      ax = Math.cos(a)*r; az = Math.sin(a)*r; tries++;
    } while ((Math.abs(ax) < 4.4 && Math.abs(az) < 4.6) && tries < 8);   // 不在屋子里飞
    butParams.push({
      x: ax, z: az,
      y: terrainH(ax, az) + drnd(.7, 1.6),
      cr: drnd(.7, 2.2), sp: drnd(.5, 1.0) * (D() < .5 ? 1 : -1), ph: D()*6.283,
      s: drnd(.55, .95),
    });
    col.setHSL(D() < .45 ? drnd(.04,.09) : (D() < .5 ? drnd(.11,.15) : drnd(.55,.62)),
               drnd(.55,.85), drnd(.55,.68));
    butterflies.setColorAt(i, col);
  }
  if (butterflies.instanceColor) butterflies.instanceColor.needsUpdate = true;
  scene.add(butterflies);
}

/* --- 飞鸟：远处大圈盘旋的深色剪影 --- */
const BIRD_N = 5;
const birdGeo = new THREE.BufferGeometry();
birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([
  -.14,0,0,   .14,0,0,   .05,0,.035,
  -.14,0,0,   .05,0,-.035, .14,0,0,
  0,.01,.03,  .55,.05,.10,  .36,.05,.38,
  0,.01,-.03, .55,.05,-.10, .36,.05,-.38,
], 3));
birdGeo.setAttribute('aSide', new THREE.Float32BufferAttribute(
  [0,0,0, 0,0,0, 1,1,1, -1,-1,-1], 1));
const birdMat = injectFlap(new THREE.MeshBasicMaterial({
  color: 0x23262a, side: THREE.DoubleSide
}), 'r', 8.0, .5);
const birds = new THREE.InstancedMesh(birdGeo, birdMat, BIRD_N);
birds.frustumCulled = false;
const birdParams = [];
for (let i = 0; i < BIRD_N; i++){
  birdParams.push({
    r: drnd(26, 44), h: drnd(15, 26), sp: drnd(.10, .17), ph: D()*6.283, s: drnd(1.0, 1.5),
  });
}
scene.add(birds);

/* --- 蜻蜓：水塘上方低飞的细长身体 + 四片长翼，白天在水面上点水 --- */
const DRF_N = 6;
const drfGeo = mergeGeometries([
  addSideAttr(new THREE.BoxGeometry(.03, .16, .018), 0),
  addSideAttr(new THREE.PlaneGeometry(.30, .075).rotateX(-Math.PI/2).translate(0, .03, .05), 1),
  addSideAttr(new THREE.PlaneGeometry(.30, .075).rotateX(-Math.PI/2).translate(0, .03, -.05), -1),
  addSideAttr(new THREE.PlaneGeometry(.26, .06).rotateX(-Math.PI/2).translate(0, .02, .045), 1),
  addSideAttr(new THREE.PlaneGeometry(.26, .06).rotateX(-Math.PI/2).translate(0, .02, -.045), -1),
], false);
const drfMat = injectFlap(new THREE.MeshStandardMaterial({
  color: 0x9fb8c4, roughness: .55, metalness: .1, side: THREE.DoubleSide, transparent: true, opacity: .9
}), 'drf', 22.0, .55);
const dragonflies = new THREE.InstancedMesh(drfGeo, drfMat, DRF_N);
dragonflies.frustumCulled = false;
const drfParams = [];
for (let i = 0; i < DRF_N; i++){
  drfParams.push({
    a0: drnd(0, Math.PI * 2),                              // 巡游弧心角（绕湖岸）
    da: drnd(.5, 1.3) * (D() < .5 ? 1 : -1),               // 弧幅（rad，正负=绕行方向）
    rr: drnd(.55, .95),                                    // 半径偏好（岸线比例）
    h: drnd(.3, 1.1),
    sp: drnd(.25, .55), ph: D()*6.283, s: drnd(.6, 1.0),
  });
}
scene.add(dragonflies);

const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler();
const _cp = new THREE.Vector3(), _cs = new THREE.Vector3();
function updateCritters(t, dayK, wet){
  const bf = dayK * (1 - wet);            // 蝴蝶雨天躲起来
  if (bf > .02){
    butterflies.visible = true;
    for (let i = 0; i < BUT_N; i++){
      const b = butParams[i];
      const a = t*b.sp + b.ph;
      _cp.set(b.x + Math.cos(a)*b.cr, b.y + Math.sin(t*1.6 + b.ph*2.7)*.35, b.z + Math.sin(a)*b.cr);
      _ce.set(Math.sin(t*1.3 + b.ph)*.25, -(a + Math.PI/2) + (b.sp < 0 ? Math.PI : 0), Math.sin(t*2.0 + b.ph)*.3);
      _cq.setFromEuler(_ce);
      const s = Math.max(.001, b.s * bf);   // 淡出时钳到非零，避免尺度 0 的退化矩阵
      _cs.set(s, s, s);
      _cm.compose(_cp, _cq, _cs);
      butterflies.setMatrixAt(i, _cm);
    }
    butterflies.instanceMatrix.needsUpdate = true;
  } else butterflies.visible = false;

  if (dayK > .25 && wet < .3){
    birds.visible = true;
    for (let i = 0; i < BIRD_N; i++){
      const b = birdParams[i];
      const a = t*b.sp + b.ph;
      _cp.set(Math.cos(a)*b.r, b.h + Math.sin(t*.7 + b.ph)*1.4, Math.sin(a)*b.r);
      _ce.set(0, -(a + Math.PI/2), Math.sin(t*.5 + b.ph)*.22);
      _cq.setFromEuler(_ce);
      const s = Math.max(.001, b.s * Math.min(1, (dayK - .25) / .5));
      _cs.set(s, s, s);
      _cm.compose(_cp, _cq, _cs);
      birds.setMatrixAt(i, _cm);
    }
    birds.instanceMatrix.needsUpdate = true;
  } else birds.visible = false;

  /* 蜻蜓：湖岸上方盘旋，白天可见、雨天隐藏 */
  const dfK = dayK * (1 - wet);
  if (dfK > .02){
    dragonflies.visible = true;
    for (let i = 0; i < DRF_N; i++){
      const d = drfParams[i];
      const a = d.a0 + Math.sin(t * d.sp * .35 + d.ph) * d.da;   // 绕岸弧来回低飞
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const rr = e * (d.rr + Math.sin(t * .5 + d.ph) * .10);
      _cp.set(LAKE.x + Math.cos(a) * rr, WATER_Y + d.h + Math.sin(t*1.3 + d.ph)*.18, LAKE.z + Math.sin(a) * rr);
      _ce.set(0, -(a + Math.PI/2), Math.sin(t*1.7 + d.ph)*.3);
      _cq.setFromEuler(_ce);
      const s = Math.max(.001, d.s * dfK);
      _cs.set(s, s, s);
      _cm.compose(_cp, _cq, _cs);
      dragonflies.setMatrixAt(i, _cm);
    }
    dragonflies.instanceMatrix.needsUpdate = true;
  } else dragonflies.visible = false;
}

/* =====================================================================
   8.8 雨丝：LineSegments 全 GPU 动画（落下 / 复位 / 风斜 / 距离衰减），
   包围盒跟随相机；雨天才可见，晴天零成本（visible=false）
   ===================================================================== */
const RAIN_N = 720;
const rainGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(RAIN_N * 6);
  const seed = new Float32Array(RAIN_N * 2);
  const endA = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++){
    const x = (D() - .5) * 44, y = D() * 24, z = (D() - .5) * 44, s = D();
    pos[i*6]   = x;          pos[i*6+1] = y; pos[i*6+2] = z;
    pos[i*6+3] = x;          pos[i*6+4] = y; pos[i*6+5] = z;
    seed[i*2] = s; seed[i*2+1] = s;
    endA[i*2] = 0; endA[i*2+1] = 1;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(endA, 1));
}
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {
    uTime: U.time,
    uRain: { value: 0 },
    uSlant: { value: .16 },
    uCol: { value: new THREE.Color('#cdd9dd') },
    uOpacity: { value: .30 },
  },
  vertexShader: `
    attribute float aSeed; attribute float aEnd;
    uniform float uTime, uRain, uSlant, uOpacity;
    varying float vA;
    void main(){
      vec3 p = position;
      p.xz += cameraPosition.xz;
      float len = .62 + aSeed*.75;
      float fall = uTime * (16.0 + aSeed*6.0);
      float rel = mod(p.y - fall, 24.0);
      p.y = rel + cameraPosition.y - 7.0;
      if (aEnd > .5){ p.y += len; p.x += len*uSlant; p.z += len*.07; }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float fadeTop = smoothstep(0.0, 3.5, rel);
      float fadeBot = 1.0 - smoothstep(18.0, 24.0, rel);
      vA = uRain * uOpacity * fadeTop * fadeBot * exp(0.045 * mv.z);
    }`,
  fragmentShader: `
    uniform vec3 uCol; varying float vA;
    void main(){
      if (vA < .004) discard;
      gl_FragColor = vec4(uCol, vA);
    }`
});
const rainFx = new THREE.LineSegments(rainGeo, rainMat);
rainFx.frustumCulled = false;
rainFx.visible = false;
scene.add(rainFx);

/* 闪电束：从高空劈下的锯齿 ribbon（面向相机的三角带，上粗下细），按周期号确定性散布 */
const BOLT_SEG = 12;
const boltGeo = new THREE.BufferGeometry();
{
  const verts = new Float32Array((BOLT_SEG + 1) * 2 * 3);
  boltGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  const idx = [];
  for (let i = 0; i < BOLT_SEG; i++){
    const a = i*2, b = a+1, c = a+2, d = a+3;
    idx.push(a, b, c, b, d, c);
  }
  boltGeo.setIndex(idx);
}
const boltMat = new THREE.MeshBasicMaterial({
  color: 0xdfe9ff, transparent: true, opacity: 0,
  blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});
const boltFx = new THREE.Mesh(boltGeo, boltMat);
boltFx.frustumCulled = false;
boltFx.visible = false;
scene.add(boltFx);
const _bDir = new THREE.Vector3(), _bSide = new THREE.Vector3(), _bPos = new THREE.Vector3();
const _spine = [], _view = new THREE.Vector3(), _tan = new THREE.Vector3(), _perp = new THREE.Vector3();
function updateBoltFx(flash){
  if (flash < .05){ boltFx.visible = false; return; }
  boltFx.visible = true;
  boltMat.opacity = Math.min(1, flash * 1.8);
  // 周期号 → 黄金角方位：每道闪的位置确定且不重复
  const cycle = FLASH_AT > 0
    ? Math.floor(U.time.value)
    : Math.floor(Math.max(0, U.time.value - 30) / 17);
  const seedA = cycle * 2.39996;
  camera.getWorldDirection(_bDir); _bDir.y = 0; _bDir.normalize();
  _bSide.set(-_bDir.z, 0, _bDir.x);
  _bPos.copy(camera.position).addScaledVector(_bDir, 72).addScaledVector(_bSide, Math.sin(seedA) * 24);
  const branch = Math.sin(cycle * 17.7) * 7;
  // 主干脊线
  _spine.length = 0;
  for (let i = 0; i <= BOLT_SEG; i++){
    const k = i / BOLT_SEG;
    const wob = 2.4 * (1 - k * .45);
    _spine.push([
      _bPos.x + Math.sin(k*9.1 + seedA) * wob + branch * k,
      46 - k * 36,
      _bPos.z + Math.cos(k*7.3 + seedA) * wob,
    ]);
  }
  // 沿脊线铺 ribbon：宽度上粗下细，横向始终大致面向相机
  const pos = boltGeo.attributes.position;
  for (let i = 0; i <= BOLT_SEG; i++){
    const k = i / BOLT_SEG;
    const p = _spine[i];
    const n = _spine[Math.min(i + 1, BOLT_SEG)];
    _tan.set(n[0]-p[0], n[1]-p[1], n[2]-p[2]).normalize();
    _view.set(p[0]-camera.position.x, p[1]-camera.position.y, p[2]-camera.position.z).normalize();
    _perp.crossVectors(_tan, _view).normalize();
    const w = .42 * (1 - k * .62) * (.8 + .2 * Math.sin(k*31 + seedA));
    pos.setXYZ(i*2,   p[0] + _perp.x*w, p[1] + _perp.y*w, p[2] + _perp.z*w);
    pos.setXYZ(i*2+1, p[0] - _perp.x*w, p[1] - _perp.y*w, p[2] - _perp.z*w);
  }
  pos.needsUpdate = true;
}

/* 落水管出水 + 雨棚前缘滴水：雨天 6 处滴水 + 6 处地面水花，一个 Points 搞定；晴天不可见。
   每颗水滴带 aFall（落地行程）：管口短行程，雨棚前缘一路落到地面。
   管口坐标与屋顶落水管管脚（PIPE_X / 管底 .30）严格同位 —— 此前 4 个口里有 2 个悬在半空、z 还差 5cm */
const dripGeo = new THREE.BufferGeometry();
{
  const mouths = [];                                  // [x, y, z, 落地行程]
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    mouths.push([sx * (HX + 1.30), .30, sz * (HZ + .80), .27]);       // 落水管口（管底 .30 → 地面 .03）
  mouths.push([-2.0, 3.24, 6.30, 3.21], [2.0, 3.24, 6.30, 3.21]);     // 雨棚前缘（棚外沿 y≈3.26）
  const total = mouths.length * 8;
  const pos = new Float32Array(total * 3);
  const ph = new Float32Array(total);
  const tp = new Float32Array(total);
  const fl = new Float32Array(total);
  let i = 0;
  mouths.forEach(([mx, my, mz, mf]) => {
    for (let k = 0; k < 7; k++){
      pos[i*3] = mx + (D() - .5) * .05;
      pos[i*3+1] = my;
      pos[i*3+2] = mz + (D() - .5) * .05;
      ph[i] = D(); tp[i] = 0; fl[i] = mf; i++;
    }
    // 落地水花（管口/雨棚缘都落到地面 y≈.03）
    pos[i*3] = mx; pos[i*3+1] = .03; pos[i*3+2] = mz;
    ph[i] = D(); tp[i] = 1; fl[i] = mf; i++;
  });
  dripGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dripGeo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  dripGeo.setAttribute('aType', new THREE.BufferAttribute(tp, 1));
  dripGeo.setAttribute('aFall', new THREE.BufferAttribute(fl, 1));
}
const dripMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {
    uTime: U.time,
    uWet: { value: 0 },
    uPix: { value: pr },
    uCol: { value: new THREE.Color('#a9c6d4') },
  },
  vertexShader: `
    attribute float aPhase; attribute float aType; attribute float aFall;
    uniform float uTime, uWet, uPix;
    varying float vA;
    void main(){
      vec3 p = position;
      if (aType < .5){
        float life = mod(uTime*1.7 + aPhase*7.0, 1.0);
        p.y -= life * aFall;
        vA = uWet * (1.0 - life) * .85;
        gl_PointSize = uPix * 3.4;
      } else {
        float pulse = abs(sin(uTime*5.0 + aPhase*9.0));
        p.y += .02;
        vA = uWet * .5 * (.35 + .65 * pulse);
        gl_PointSize = uPix * (4.5 + 3.0 * pulse);
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vA *= exp(0.10 * mv.z);
    }`,
  fragmentShader: `
    uniform vec3 uCol; varying float vA;
    void main(){
      if (vA < .004) discard;
      gl_FragColor = vec4(uCol, vA);
    }`
});
const dripFx = new THREE.Points(dripGeo, dripMat);
dripFx.frustumCulled = false;
dripFx.visible = false;
scene.add(dripFx);

/* 壁炉火焰：炉膛内的火苗精灵（additive 橙→黄），__fireState.level 门控，熄火不可见 */
const FLAME_N = 22;
const flameGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(FLAME_N * 3), ph = new Float32Array(FLAME_N);
  for (let i = 0; i < FLAME_N; i++){
    pos[i*3]   = 2.0 + (D() - .5) * .30;
    pos[i*3+1] = .70;
    pos[i*3+2] = -.78 + (D() - .5) * .16;
    ph[i] = D();
  }
  flameGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  flameGeo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
}
const flameMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: U.time, uLevel: { value: 1 }, uPix: { value: pr } },
  vertexShader: `
    attribute float aPhase;
    uniform float uTime, uLevel, uPix;
    varying float vA; varying float vLife;
    void main(){
      float life = fract(uTime * (1.6 + aPhase * .9) + aPhase * 7.0);
      vec3 p = position;
      p.y += life * .34;
      p.x += sin(life * 9.0 + aPhase * 31.0) * .05;
      p.z += cos(life * 7.0 + aPhase * 17.0) * .04;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uPix * (7.0 + 5.0 * life) * (1.0 - life * .35);
      vA = uLevel * sin(life * 3.1415) * (.55 + .45 * sin(uTime * 11.0 + aPhase * 40.0));
      vLife = life;
    }`,
  fragmentShader: `
    varying float vA; varying float vLife;
    void main(){
      if (vA < .01) discard;
      vec3 c = mix(vec3(1.0, .38, .08), vec3(1.0, .85, .35), vLife);
      gl_FragColor = vec4(c, vA);
    }`
});
const flameFx = new THREE.Points(flameGeo, flameMat);
flameFx.frustumCulled = false;
scene.add(flameFx);

/* =====================================================================
   9. 灯光
   ===================================================================== */
const sun = new THREE.DirectionalLight(0xfff2d8, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(QCFG.shadow, QCFG.shadow);
sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.bias = -0.0009;
sun.shadow.normalBias = .035;
scene.add(sun);
scene.add(sun.target);

const hemi = new THREE.HemisphereLight(0xa8c6e0, 0x2a2f1c, .75);
const amb = new THREE.AmbientLight(0xb8c8d8, 0);
scene.add(amb);
scene.add(hemi);

/* 无阴影的补光：把森林底层的死黑提起来，不破坏主光方向 */
const fill = new THREE.DirectionalLight(0xcfe0d8, 0);
fill.position.set(-14, 9, 16);
scene.add(fill);

const roomLightA = new THREE.PointLight(0xffb45e, 0, 9, 2);
roomLightA.position.set(-1.1, 2.1, 0);
scene.add(roomLightA);
const roomLightB = new THREE.PointLight(0xffb45e, 0, 9, 2);
roomLightB.position.set(1.4, 2.1, -.8);
scene.add(roomLightB);
const lanternLight = new THREE.PointLight(0xffb14e, 0, 11, 2);
scene.add(lanternLight);

/* 夜晚的地面溢光（月光） */
const moonFill = new THREE.DirectionalLight(0x8fb4e8, 0);
scene.add(moonFill);

/* =====================================================================
   10. 粒子：浮尘 / 萤火虫 / 炊烟
   ===================================================================== */
function dustLayer(count, size, box, color, opacity){
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count*3), ph = new Float32Array(count);
  for (let i=0;i<count;i++){
    pos[i*3]   = rnd(-box.x, box.x);
    pos[i*3+1] = rnd(0, box.y);
    pos[i*3+2] = rnd(-box.z, box.z);
    ph[i] = R()*6.28;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(ph,1));
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{
      uTime:U.time, uMap:{value:TEX.dot}, uSize:{value:size},
      uColor:{value:new THREE.Color(color)}, uOpacity:{value:opacity},
      uPix:{value: renderer.getPixelRatio()}
    },
    vertexShader:`
      attribute float aPhase;
      uniform float uTime, uSize, uPix;
      varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime*.34 + aPhase)*1.7;
        p.y += sin(uTime*.52 + aPhase*1.7)*.62 + mod(uTime*.10 + aPhase, 1.0)*.5;
        p.z += cos(uTime*.29 + aPhase*1.3)*1.7;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPix * (18.0 / -mv.z);
        vA = .35 + .65*abs(sin(uTime*.7 + aPhase));
      }`,
    fragmentShader:`
      uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity;
      varying float vA;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(uColor, t.a * uOpacity * vA);
      }`
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  mat.userData.pts = pts;   // 供调用方改写分布（如萤火虫聚塘）
  return mat;
}
const dustMat = dustLayer(420, 5, { x: 26, y: 9, z: 26 }, 0xffeccd, .085);

/* 萤火虫：夜里才亮，走自己的闪烁曲线 */
const fireMat = dustLayer(90, 3.4, { x: 24, y: 5.0, z: 24 }, 0xd8ff9d, 0);
fireMat.uniforms.uOpacity.value = 0;
/* 萤火虫聚湖：30% 绕湖面上空（萤火虫喜水），其余保持林间散布。
   只改写 30% 的坐标且全走 D() 流 —— R() 消费数与布局流不变 */
{
  const pa = fireMat.userData.pts.geometry.attributes.position;
  for (let i = 0; i < pa.count; i++){
    if (D() >= .30) continue;
    const a = drnd(0, Math.PI * 2), rr = drnd(.15, 1.02);
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    pa.setXYZ(i,
      LAKE.x + Math.cos(a) * e * rr,
      WATER_Y + .35 + D() * .9,
      LAKE.z + Math.sin(a) * e * rr);
  }
  pa.needsUpdate = true;
}

/* =====================================================================
   10.6 鱼群 + 钓鱼小游戏（张力对抗）
   鱼：InstancedMesh 绕湖心弧线巡游（尾摆走顶点着色器 injectWag，CPU 每帧只写矩阵）；
   钓点：3 个隐形交互代理 + 小旗标记杆；鱼竿/鱼线/浮漂为第一人称相机子节点；
   张力条与鱼获图鉴走纯 DOM，记录存 localStorage。
   游玩随机（咬钩时机/鱼种/重量）刻意用 Math.random —— 不占 R()/D() 布局流，
   对 A/B 回归零影响；鱼群巡游参数仍走 D() 确定性流。
   ===================================================================== */
function injectWag(mat, key, freq, amp){
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; attribute float aSide;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 fw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 fw = vec3(0.0);
        #endif
        float ph = fw.x*1.7 + fw.z*1.1;
        float th = aSide * (${Number(amp).toFixed(3)}) * sin(uTime * (${Number(freq).toFixed(3)}) + ph);
        float st = sin(th), ct = cos(th);
        float x2 = transformed.x * ct - transformed.z * st;
        float z2 = transformed.x * st + transformed.z * ct;
        transformed.x = x2; transformed.z = z2;`);
  };
  mat.customProgramCacheKey = () => 'wag' + key;
  return mat;
}

/* 鱼种表：k=咬钩概率，w=重量区间 kg，col=图鉴/实体色；rare=条件稀有鱼（k=0，不进基础池，只在合适条件被 rollFish 选中） */
const FISH_KINDS = [
  { name: '翠鳞柳叶鱼', w: [.2, .9],  k: .44, col: 0x5f9450 },
  { name: '红鳍鲤',     w: [.9, 2.6], k: .30, col: 0xb35c3a },
  { name: '斑纹鲈',     w: [1.4, 3.8], k: .18, col: 0x50718f },
  { name: '金影鲌',     w: [2.6, 6.2], k: .08, col: 0xc9a44e },
  /* 阶段15 条件稀有鱼 */
  { name: '月影鱼', w: [3.8, 7.6], k: 0, col: 0x9db8d6, rare: true,
    hint: '晴夜月明 · 只在木栈桥尽头咬钩' },
  { name: '雨鲤', w: [3.0, 6.4], k: 0, col: 0xd98a4a, rare: true,
    hint: '落雨时才浮起觅食 · 雨天任意钓位' },
  /* 阶段16 第三种条件稀有鱼：雾天（此前雾是「死天气」——只压画面、无玩法回报） */
  { name: '雾隐鳗', w: [2.4, 5.2], k: 0, col: 0x7d9484, rare: true,
    hint: '雾起时浮出湖心觅食 · 雾天任意钓位' },
];

/* --- 鱼群 --- */
const FISH_N = 15;   // 基础 12 + 稀有 3（月影鱼/雨鲤/雾隐鳗，只在条件满足时现身；共用一个 IM，不加 call）
const fishGeo = mergeGeometries([
  addSideAttr(new THREE.SphereGeometry(.5, 8, 6).scale(.42, .5, 1.5), 0),                     // 身（鼻朝 +z）
  addSideAttr(new THREE.PlaneGeometry(.30, .28).rotateY(Math.PI/2).translate(0, 0, -.92), 1),  // 尾鳍
  addSideAttr(new THREE.PlaneGeometry(.30, .28).rotateY(Math.PI/2).translate(0, 0, -.92), -1),
  addSideAttr(new THREE.PlaneGeometry(.46, .16).rotateX(-Math.PI/2).translate(0, .12, -.05), 0), // 背鳍
], false);
const fishMat = injectWag(new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: .5, metalness: .12, side: THREE.DoubleSide,
  transparent: true, opacity: .92
}), 'fish', 7.5, .5);
const fishes = new THREE.InstancedMesh(fishGeo, fishMat, FISH_N);
fishes.frustumCulled = false;
const fishParams = [];
{
  const col = new THREE.Color();
  for (let i = 0; i < FISH_N; i++){
    if (i === FISH_N - 3)   // 月影鱼：在栈桥方向的开阔水慢速巡游（只有晴夜现身）
      fishParams.push({ a0: DOCK.a, da: .50, rr: .42, sp: drnd(.3, .5),
                        ph: D()*6.283, s: 1.05, dep: .14, rare: 'moon' });
    else if (i === FISH_N - 2)   // 雨鲤：湖心偏浅巡游（只有雨天现身）
      fishParams.push({ a0: drnd(0, Math.PI * 2), da: drnd(.55, 1.5), rr: .40,
                        sp: drnd(.35, .8), ph: D()*6.283, s: 1.10, dep: .12, rare: 'rain' });
    else if (i === FISH_N - 1)   // 雾隐鳗：南岸开阔水大范围慢游（只有雾天现身；灰绿低对比，融进雾里）
      fishParams.push({ a0: 2.30, da: .90, rr: .52, sp: drnd(.22, .34),
                        ph: D()*6.283, s: 1.22, dep: .16, rare: 'fog' });
    else
      fishParams.push({
        a0: drnd(0, Math.PI * 2),   // 巡游弧心角
        da: drnd(.55, 1.5),         // 绕弧半幅（rad）
        rr: drnd(.30, .78),         // 半径偏好（岸线比例，湖心开阔水巡游）
        sp: drnd(.35, .8),          // 角速度
        ph: D()*6.283,
        s: drnd(.42, .8),           // 体型
        dep: drnd(.10, .24),        // 巡游深度（水面下）
      });
    const f = fishParams[i];
    if (f.rare){
      col.setHex(f.rare === 'moon' ? 0x9db8d6 : f.rare === 'rain' ? 0xd98a4a : 0x7d9484);
    } else {
      const kr = D(); let acc = 0, kind = FISH_KINDS[0];
      for (let ki = 0; ki < 4; ki++){ acc += FISH_KINDS[ki].k; if (kr <= acc){ kind = FISH_KINDS[ki]; break; } }
      col.setHex(kind.col).offsetHSL(drnd(-.02,.02), drnd(-.08,.08), drnd(-.06,.06));
    }
    fishes.setColorAt(i, col);
  }
  if (fishes.instanceColor) fishes.instanceColor.needsUpdate = true;
  scene.add(fishes);
}
/* 条件稀有鱼：月影鱼＝晴夜（月盘未被雨雾洗掉）且在栈桥尽头才咬钩；雨鲤＝落雨时浮起觅食；
   雾隐鳗（阶段16）＝雾天浮出湖心——让「雾」这个天气状态也有玩法身份，而非只压画面 */
function fishCond(){
  return {
    moon: S.day < .35 && S.fog < .35 && S.rain < .3,
    rain: S.rain > .55,
    fog:  S.fog > .55 && S.rain < .5,   // 雾天（雨雾过渡窗内双条件交叉时以 rain 优先分支为准）
  };
}
function updateFish(t){
  const c = fishCond();
  for (let i = 0; i < FISH_N; i++){
    const f = fishParams[i];
    const per = f.da * 2;
    const ph2 = (t * f.sp * .85 + f.ph) % per;
    const tri = ph2 < f.da ? ph2 : per - ph2;      // 三角波：到「弧端」调头
    const dir = ph2 < f.da ? 1 : -1;
    const a = f.a0 - f.da + tri;
    const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
    const rr = e * Math.max(.18, f.rr);
    const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
    _cp.set(x, WATER_Y - f.dep + Math.sin(t*1.1 + f.ph)*.03, z);
    _ce.set(Math.sin(t*1.6 + f.ph)*.12, dir > 0 ? -a : -a + Math.PI, dir > 0 ? .20 : -.20);
    _cq.setFromEuler(_ce);
    let sc = f.s;
    if (f.rare === 'moon' && !c.moon) sc = 0;      // 条件不满足：缩为 0 隐没
    else if (f.rare === 'rain' && !c.rain) sc = 0;
    else if (f.rare === 'fog' && !c.fog) sc = 0;
    _cs.setScalar(Math.max(.001, sc));
    _cm.compose(_cp, _cq, _cs);
    fishes.setMatrixAt(i, _cm);
  }
  fishes.instanceMatrix.needsUpdate = true;
}

/* --- 钓点：角度参数化派生（临湖旗杆）+ 栈桥水端（deck 上），代理盒供射线交互 --- */
const FISH_SPOTS = [
  { a: 3.55,  off: .55 },   // 西南岸（离门廊/小径最近）
  { a: 2.60,  off: .60 },   // 南岸
  { a: -2.65, off: .55 },   // 北岸
  { a: DOCK.a, off: -(DOCK.e - DOCK.rOut) + .35, dock: true },   // 木栈桥水端（站在甲板上，off 为负＝伸向水面）
];
for (const s of FISH_SPOTS){
  const e = lakeEdge(LAKE.x + Math.cos(s.a), LAKE.z + Math.sin(s.a));
  s.x = LAKE.x + Math.cos(s.a) * (e + s.off);
  s.z = LAKE.z + Math.sin(s.a) * (e + s.off);
  s.y = s.dock ? DOCK.deckY : terrainH(s.x, s.z);
  s.yaw = Math.atan2(-(LAKE.x - s.x), -(LAKE.z - s.z));   // 面向湖心（FP 前向 = (-sin yaw, -cos yaw)）
}
window.__fishSpots = FISH_SPOTS;

const fishGroup = new THREE.Group();
{
  const pg = new THREE.BoxGeometry(.9, 1.5, .9), pm = new THREE.MeshBasicMaterial();
  FISH_SPOTS.forEach((s, i) => {
    const m = new THREE.Mesh(pg, pm);
    m.position.set(s.x, s.y + .75, s.z);
    m.visible = false;
    m.userData.keep = true;
    m.userData.tag = 'fish' + i;
    fishGroup.add(m);
  });
  scene.add(fishGroup);
}
/* 钓位标记杆：一根细杆 + 小旗（旗面朝河），玩家能一眼找到钓位 */
{
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(.028, .045, 1.05, 6).translate(0, .52, 0),
    new THREE.PlaneGeometry(.30, .20).translate(.19, .88, 0),
  ], false);
  const marks = new THREE.InstancedMesh(poleGeo, inject(new THREE.MeshStandardMaterial({
    color: 0xc9b48a, roughness: .8, side: THREE.DoubleSide
  }), { key: 'mark', sway: .05, weight: 'uv.y' }), FISH_SPOTS.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  FISH_SPOTS.forEach((s, i) => {
    p.set(s.x, s.y, s.z);
    q.setFromEuler(new THREE.Euler(0, s.side === -1 ? 0 : Math.PI, 0));
    m.compose(p, q, sv);
    marks.setMatrixAt(i, m);
  });
  marks.instanceMatrix.needsUpdate = true;
  marks.castShadow = true;
  scene.add(marks);
}

/* --- 鱼竿 / 鱼线 / 浮漂（第一人称相机子节点；线为世界坐标 Line 逐帧重算） --- */
scene.add(camera);   // 鱼竿挂在相机下：相机必须入场景图，子节点才会渲染
const rodGroup = new THREE.Group();
{
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.011, .02, 1.75, 6),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: .65 }));
  rod.geometry.translate(0, .875, 0);
  rodGroup.add(rod);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(.042, .042, .05, 10),
    new THREE.MeshStandardMaterial({ color: 0x3d3a36, roughness: .4, metalness: .5 }));
  reel.rotation.z = Math.PI/2; reel.position.set(.02, .3, .04);
  rodGroup.add(reel);
}
const rodTip = new THREE.Object3D();
rodTip.position.set(0, 1.72, 0);
rodGroup.add(rodTip);
rodGroup.position.set(.30, -.34, -.52);
rodGroup.rotation.x = -.15;
rodGroup.visible = false;
camera.add(rodGroup);

const bobber = new THREE.Group();
{
  const top = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd94b32, roughness: .4 }));
  top.position.y = .035;
  const bot = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: .4 }));
  bot.position.y = -.03; bot.scale.y = .8;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .17, 6),
    new THREE.MeshStandardMaterial({ color: 0xd94b32, roughness: .5 }));
  stick.position.y = .11;
  bobber.add(top, bot, stick);
}
bobber.visible = false;
scene.add(bobber);

const lineGeo = new THREE.BufferGeometry();
lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
const fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8e8e8, transparent: true, opacity: .55 }));
fishLine.frustumCulled = false;
fishLine.visible = false;
scene.add(fishLine);

/* --- 钓鱼状态机：idle → cast → float ⇄ bite → fight → caught/lost --- */
const FS = {
  state: 'idle',        // idle | cast | float | bite | fight | caught | lost
  spot: null,
  spotIdx: 0,
  t: 0,                 // 状态内计时
  biteAt: 0,            // 本次等待的咬钩时刻
  hold: false,          // 空格/左键按住 = 收线
  fish: null,           // { kind, weight, pull, stamina, surge }
  reel: 0,              // 收线进度 0..1
  tension: 0,           // 张力 0..1.25
  slackT: 0,            // 张力过低持续计时
  ripT: 0,              // 挣扎涟漪计时
  bobberTo: new THREE.Vector3(),
};
window.__fishingState = FS;

function startFishing(i){
  const s = FISH_SPOTS[i];
  FS.spot = s; FS.spotIdx = i;
  FP.yaw = s.yaw; FP.pitch = -.10;
  FS.state = 'cast'; FS.t = 0;
  const dx = -Math.sin(s.yaw), dz = -Math.cos(s.yaw);
  let best = null;
  for (let d = 1.2; d <= 4.8; d += .2){
    const px = s.x + dx*d, pz = s.z + dz*d;
    if (pondDist(px, pz) < lakeEdge(px, pz) - .15) best = [px, pz];
    else if (best) break;
  }
  if (!best){   // 兜底：沿钓点角向投到湖心 60% 半径处
    const e = lakeEdge(LAKE.x + Math.cos(s.a), LAKE.z + Math.sin(s.a));
    best = [LAKE.x + Math.cos(s.a) * e * .6, LAKE.z + Math.sin(s.a) * e * .6];
  }
  FS.bobberTo.set(best[0], WATER_Y + .03, best[1]);
  const c = fishCond();
  if (c.moon && i === DOCK_SPOT) flashHint('抛竿… 月光落在水上，<b>月影鱼</b>可能现身');
  else if (c.rain) flashHint('抛竿… 雨落湖面，<b>雨鲤</b>可能浮起觅食');
  else flashHint('抛竿… 等鱼咬钩');
}
function cancelFishing(msg){
  const was = FS.state !== 'idle';
  FS.state = 'idle'; FS.hold = false; FS.fish = null;
  rodGroup.visible = false; bobber.visible = false; fishLine.visible = false;
  el.fishui.classList.remove('on');
  if (was && msg) flashHint(msg);
}
/* 基础池 = 前 4 种（稀有鱼 k=0 不参与）；条件满足时先掷稀有鱼：
   月影鱼＝晴夜且钓位是栈桥水端（16%），雨鲤＝雨天任意钓位（18%） */
function rollFish(spotIdx = 0){
  const c = fishCond();
  let kind = null;
  if (c.moon && spotIdx === DOCK_SPOT && Math.random() < .16) kind = FISH_KINDS[4];
  else if (c.rain && Math.random() < .18) kind = FISH_KINDS[5];
  else if (c.fog && Math.random() < .14) kind = FISH_KINDS[6];   // 雾隐鳗：雾天 14%（预掷 k=0，基础池分布零扰动）
  if (!kind){
    const r = Math.random();
    let acc = 0;
    for (let ki = 0; ki < 4; ki++){ acc += FISH_KINDS[ki].k; if (r <= acc){ kind = FISH_KINDS[ki]; break; } }
    if (!kind) kind = FISH_KINDS[0];
  }
  const weight = Math.round((kind.w[0] + Math.random()*(kind.w[1]-kind.w[0])) * 10) / 10;
  return { kind, weight,
    pull: .5 + weight * .14 + (kind.w[1] > 4 ? .18 : 0),
    stamina: 1,
    surge: kind.rare ? .55 : (kind.w[1] > 4 ? .8 : .45) };
}
function endFight(win, msg){
  if (win){
    const k = FS.fish.kind, wgt = FS.fish.weight;
    const rec = loadDex();
    const e = rec[k.name] || { n: 0, best: 0 };
    e.n++; if (wgt > e.best) e.best = wgt;
    rec[k.name] = e; saveDex(rec);
    FS.state = 'caught'; FS.t = 0;
    const celebrated = journalMilestones();   // 小屋日志：图鉴统计派生自 rec，集齐庆祝只播一次
    if (celebrated) flashHint(`图鉴<b>集齐</b>！<b>${k.name}</b> · ${wgt.toFixed(1)}kg —— 你已成为<b>湖主</b>（按 <b>J</b> 看日志）`);
    else if (k.rare) flashHint(`稀有钓获！<b>${k.name}</b> · ${wgt.toFixed(1)}kg —— ${k.hint}（按 <b>G</b> 看图鉴）`);
    else flashHint(`钓到了 <b>${k.name}</b> · ${wgt.toFixed(1)}kg（按 G 看图鉴）`);
  } else {
    FS.state = 'lost'; FS.t = 0;
    flashHint(msg);
  }
  FS.hold = false;
  el.fishui.classList.remove('on');
}
function updateFishUI(){
  const on = FS.state === 'bite' || FS.state === 'fight';
  el.fishui.classList.toggle('on', on);
  if (!on) return;
  if (FS.state === 'bite'){
    el.fishtip.innerHTML = '<b>咬钩了！</b>按住 <b>空格 / 左键</b> 收线';
  } else {
    const f = FS.fish;
    el.fishtip.innerHTML = `<b>${f.kind.name}</b> · ${f.weight.toFixed(1)}kg —— 张力保在<b>绿区</b>：过红断线，过蓝脱钩`;
    const tp = Math.max(0, Math.min(1, FS.tension / 1.15)) * 100;
    el.fishfill.style.width = tp + '%';
    el.fishfill.style.background = FS.tension > .8 ? '#d95b3a'
      : FS.tension < .16 ? '#5f87a8' : 'linear-gradient(90deg,#7fae56,#c9d05a)';
  }
}
function updateLine(){
  const show = FS.state !== 'idle' && FP.on && bobber.visible;
  fishLine.visible = show;
  if (!show) return;
  rodTip.getWorldPosition(_cp);
  const pa = lineGeo.attributes.position;
  const slack = FS.state === 'fight' ? .10 + (1 - Math.min(1, FS.tension)) * .45
              : FS.state === 'bite' ? .28
              : .5 - Math.min(.35, FS.t * .1);
  for (let k = 0; k < 24; k++){
    const t = k / 23;
    const sag = Math.sin(t * Math.PI) * slack;
    pa.setXYZ(k,
      _cp.x + (bobber.position.x - _cp.x) * t,
      _cp.y + (bobber.position.y - _cp.y) * t - sag,
      _cp.z + (bobber.position.z - _cp.z) * t);
  }
  pa.needsUpdate = true;
}
function updateFishing(dt){
  const active = FS.state !== 'idle';
  rodGroup.visible = active && FP.on;
  if (!active) return;
  if (!FP.on){ cancelFishing('离开第一人称，收竿了'); return; }
  FS.t += dt;
  if (FS.state === 'cast'){
    const k = Math.min(1, FS.t / .7);
    rodGroup.rotation.x = -.15 - Math.sin(k * Math.PI) * .5;
    bobber.visible = true;
    bobber.position.lerpVectors(rodTip.getWorldPosition(_cp), FS.bobberTo, k);
    bobber.position.y += Math.sin(k * Math.PI) * 1.1;
    if (k >= 1){
      FS.state = 'float'; FS.t = 0;
      FS.biteAt = 2.5 + Math.random() * 5.5;
      spawnRipple(FS.bobberTo.x, WATER_Y, FS.bobberTo.z);
    }
  } else if (FS.state === 'float'){
    rodGroup.rotation.x = -.15;
    const nib = Math.sin(FS.t * 2.3 + FS.spot.z) > .93 ? -(Math.sin(FS.t * 2.3 + FS.spot.z) - .93) * .5 : 0;
    bobber.position.set(FS.bobberTo.x, FS.bobberTo.y + Math.sin(U.time.value * 1.7) * .02 + nib, FS.bobberTo.z);
    if (FS.t >= FS.biteAt){
      FS.state = 'bite'; FS.t = 0;
      spawnRipple(FS.bobberTo.x, WATER_Y, FS.bobberTo.z);
      flashHint('<b>咬钩了！</b>按住 空格/左键 收线');
    }
  } else if (FS.state === 'bite'){
    bobber.position.set(FS.bobberTo.x, FS.bobberTo.y - Math.min(.09, FS.t * .25), FS.bobberTo.z);
    if (FS.hold){
      FS.fish = rollFish(FS.spotIdx);
      FS.state = 'fight'; FS.t = 0;
      FS.reel = .12; FS.tension = .32; FS.slackT = 0; FS.ripT = 0;
    } else if (FS.t > 1.4){
      FS.state = 'float'; FS.t = 0;
      FS.biteAt = 2.5 + Math.random() * 5.5;
      flashHint('鱼跑了… 继续等');
    }
  } else if (FS.state === 'fight'){
    const f = FS.fish;
    const surge = 1 + f.surge * Math.max(0, Math.sin(FS.t * 1.7));
    if (FS.hold){
      FS.reel += dt * (.15 + .06 * f.stamina);
      FS.tension += dt * f.pull * surge * .9;
      f.stamina -= dt * .12;
    } else {
      FS.tension -= dt * .5;
      FS.reel = Math.max(0, FS.reel - dt * .025);
    }
    FS.tension = Math.max(0, Math.min(1.25, FS.tension));
    FS.ripT += dt;
    if (FS.ripT > .8){ FS.ripT = 0; spawnRipple(bobber.position.x, WATER_Y, bobber.position.z); }
    bobber.position.set(
      FS.bobberTo.x + Math.sin(FS.t * 2.6) * .35 * FS.tension + Math.sin(FS.t * 7.3) * .06,
      FS.bobberTo.y - Math.min(.06, FS.tension * .05),
      FS.bobberTo.z + Math.cos(FS.t * 2.1) * .3 * FS.tension);
    if (FS.tension >= 1.05) endFight(false, '啪——线断了！');
    else if (FS.tension < .08){
      FS.slackT += dt;
      if (FS.slackT > 1.6) endFight(false, '线太松，鱼脱钩游走了…');
    } else FS.slackT = 0;
    if (FS.state === 'fight' && FS.reel >= 1) endFight(true);
  } else {   // caught / lost：浮漂停 2.2s 后自动重新等咬钩
    bobber.position.set(FS.bobberTo.x, FS.bobberTo.y + Math.sin(U.time.value * 1.7) * .02, FS.bobberTo.z);
    if (FS.t > 2.2){
      FS.state = 'float'; FS.t = 0;
      FS.biteAt = 2.5 + Math.random() * 5.5;
    }
  }
  updateLine();
  updateFishUI();
}

/* --- 鱼获图鉴：localStorage 持久化 --- */
function loadDex(){
  try { return JSON.parse(localStorage.getItem('jc-fishing-v1')) || {}; } catch { return {}; }
}
function saveDex(d){
  try { localStorage.setItem('jc-fishing-v1', JSON.stringify(d)); } catch {}
}

/* --- 小屋日志（阶段16 meta 层）：天数 / 累计采集 / 点火次数存日志本身；
   鱼获与烤食从图鉴 / 背包实时派生（单一数据源，避免双写不同步）。J 键开面板。 --- */
const JOURNAL_KEY = 'jc-journal-v1';
function loadJournal(){
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(JOURNAL_KEY)); } catch {}
  if (!saved || typeof saved !== 'object') saved = {};
  return {
    days: (saved.days > 1 ? Math.floor(saved.days) : 1),
    forage: Object.assign({ wood: 0, berry: 0, mushroom: 0 }, saved.forage || {}),
    fires: saved.fires | 0,
    celebrated: !!saved.celebrated,   // 图鉴集齐庆祝只播一次
  };
}
const JOURNAL = loadJournal();
function saveJournal(){
  try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(JOURNAL)); } catch {}
}
/* 里程碑：图鉴全 7 种集齐 → 庆祝一次；返回本次是否触发庆祝（供钓获提示合并文案） */
function journalMilestones(){
  const rec = loadDex();
  const known = FISH_KINDS.filter(k => rec[k.name]).length;
  let fired = false;
  if (known === FISH_KINDS.length && !JOURNAL.celebrated){
    JOURNAL.celebrated = true; saveJournal(); fired = true;
  }
  renderJournal();
  return fired;
}
function toggleDex(){
  el.fishdex.classList.toggle('on');
  if (el.fishdex.classList.contains('on')) renderDex();
}
function renderDex(){
  const rec = loadDex();
  el.fishdexList.innerHTML = FISH_KINDS.map(k => {
    const e = rec[k.name];
    const dot = '#' + k.col.toString(16).padStart(6, '0');
    const tail = e ? `${e.n} 尾 · 最大 ${e.best.toFixed(1)}kg`
                   : (k.rare ? `稀有 · ${k.hint}` : '尚未钓到');
    return `<div class="row${e ? (k.rare ? ' rare' : '') : (k.rare ? ' unknown rare' : ' unknown')}"><i style="background:${dot}"></i>` +
      `<b>${e ? k.name : '？？？'}</b><span>${tail}</span></div>`;
  }).join('');
}


/* =====================================================================
   10.5 体积光柱：雾天从树冠缝隙斜下来的几束光
   加性混合的锥体，不参与光照/阴影，只在起雾时淡入
   ===================================================================== */
let shaftMat = null;
{
  shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {
      uTime: U.time,
      uOpacity: { value: 0 },
      uWarm: { value: 1.0 },
      uCol: { value: new THREE.Color(0xfff1d2) },
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vNrm;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNrm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uOpacity, uWarm;
      uniform vec3 uCol;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vNrm;
      void main(){
        if (uOpacity < .002) discard;

        // 沿高度淡出：顶端最亮，越往下越散
        float yFade = smoothstep(0.0, 0.62, vUv.y) * (1.0 - smoothstep(.82, 1.0, vUv.y) * .35);
        // 按视角衰减：正对镜头处最实，轮廓处自然虚（比按 UV 切更自然）
        vec3 V = normalize(cameraPosition - vWorld);
        float edge = pow(clamp(abs(dot(normalize(vNrm), V)), 0.0, 1.0), 1.4);
        // 缓慢流动的纹理，避免一整根死板的锥
        float n = .68 + .32 * sin(vWorld.y * 1.7 - uTime * .55 + vUv.x * 5.3)
                       * sin(vWorld.z * .8 + uTime * .27);
        float a = uOpacity * yFade * edge * n;
        vec3 c = mix(vec3(.72, .82, 1.0), uCol, uWarm);
        gl_FragColor = vec4(c * a, a);
      }`
  });

  // 位置：小屋前上方几束，从树冠斜着打下来
  const shafts = [
    { x:  4.2, z:  5.0, h: 11.0, rTop: .55, rBot: 2.9, tilt: .30, dir:  1.0 },
    { x: -3.4, z:  1.6, h:  9.5, rTop: .42, rBot: 2.2, tilt: .22, dir: -1.0 },
    { x:  6.8, z: -1.2, h:  8.5, rTop: .38, rBot: 1.9, tilt: .26, dir:  1.0 },
    { x: -1.0, z:  7.4, h: 10.0, rTop: .50, rBot: 2.6, tilt: .34, dir: -1.0 },
  ];
  for (const s of shafts) {
    const geo = new THREE.CylinderGeometry(s.rTop, s.rBot, s.h, 14, 1, true);
    const m = new THREE.Mesh(geo, shaftMat);
    m.position.set(s.x, s.h * .5 - 1.2, s.z);
    m.rotation.z = s.tilt * s.dir;
    m.rotation.x = s.tilt * .45;
    m.renderOrder = 3;
    world.add(m);
  }
}

/* 炊烟 */
const smokeMat = (()=>{
  const count = 130;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count*3), ph = new Float32Array(count);
  for (let i=0;i<count;i++){ pos[i*3]=rnd(-.2,.2); pos[i*3+1]=0; pos[i*3+2]=rnd(-.2,.2); ph[i]=R(); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(ph,1));
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.NormalBlending,
    uniforms:{ uTime:U.time, uMap:{value:TEX.dot}, uPix:{value:renderer.getPixelRatio()},
               uWind:U.wind, uOpacity:{value:.34} },
    vertexShader:`
      attribute float aPhase; uniform float uTime, uPix, uWind; varying float vA;
      void main(){
        float life = fract(uTime*.10 + aPhase);
        vec3 p = position;
        float rise = life*6.2;
        p.y += rise;
        p.x += sin(life*7.0 + aPhase*9.0)*1.15*life + uWind*life*1.35;
        p.z += cos(life*6.0 + aPhase*7.0)*1.15*life;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPix * (14.0 + life*90.0) * (10.0 / -mv.z);
        vA = sin(life*3.1415) * (1.0 - life*.35);
      }`,
    fragmentShader:`
      uniform sampler2D uMap; uniform float uOpacity; varying float vA;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vec3(.72,.72,.70), t.a * vA * uOpacity);
      }`
  });
  const pts = new THREE.Points(geo, mat);
  pts.position.copy(cabin.userData.chimney);
  pts.frustumCulled = false;
  scene.add(pts);
  return mat;
})();

/* =====================================================================
   11. 后期处理（Bloom + 自定义调色）
   ===================================================================== */
const composer = new EffectComposer(renderer);

/* 场景先渲染到自己的 target（带深度纹理 + MSAA），景深只读它。
   尺寸必须与 composer 一致：否则场景在进后期链之前就被上/下采样糊掉了。 */
const rtSize = () => [Math.max(1, Math.floor(innerWidth * pr)), Math.max(1, Math.floor(innerHeight * pr))];
const [RT_W0, RT_H0] = rtSize();
const sceneRT = new THREE.WebGLRenderTarget(RT_W0, RT_H0, {
  type: THREE.HalfFloatType,
  samples: SAMPLES,                 // WebGL2 多重采样：几何边缘抗锯齿
  depthBuffer: true,
  stencilBuffer: false,
});
sceneRT.texture.minFilter = THREE.LinearFilter;
sceneRT.texture.magFilter = THREE.LinearFilter;
const depthTex = new THREE.DepthTexture(RT_W0, RT_H0);
depthTex.type = THREE.UnsignedIntType;
depthTex.minFilter = THREE.NearestFilter;
depthTex.magFilter = THREE.NearestFilter;
sceneRT.depthTexture = depthTex;

/* pass 1：Resolve —— 把场景 RT 搬进后期链，并在同一 pass 内完成可选景深。
   关掉景深时只有一次纹理采样，不再像旧版那样平白多一次全屏读写。 */
const ResolveShader = {
  uniforms: {
    tDiffuse: { value: null },      // composer 每帧写入；本 shader 不读它
    tScene:  { value: null },      // 构造后手动指向 sceneRT.texture
    tDepth:  { value: null },
    uNear: { value: camera.near },
    uFar:  { value: camera.far },
    uFocus: { value: 18 },
    uAperture: { value: 1.0 },
    uMaxR: { value: .016 },
    uDof:  { value: 0 },
    uDebug: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tScene, tDepth;
    uniform float uNear, uFar, uFocus, uAperture, uMaxR, uDof, uDebug;
    varying vec2 vUv;
    void main(){
      if (uDof < .5 && uDebug < .5){ gl_FragColor = vec4(texture2D(tScene, vUv).rgb, 1.0); return; }

      float z = texture2D(tDepth, vUv).x;
      float dep = (2.0 * uNear * uFar) / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear));
      if (uDebug > 1.5){ gl_FragColor = vec4(vec3(clamp(dep / 40.0, 0.0, 1.0)), 1.0); return; }

      // 近处强、远处弱的不对称焦外过渡
      float band = 4.4;
      float over = max(abs(dep - uFocus) - band, 0.0);
      float coc = pow(clamp(over / 18.0, 0.0, 1.0), 1.25);
      if (dep > uFocus) coc *= .18;
      coc *= 1.0 - smoothstep(150.0, 300.0, dep);
      coc = clamp(coc * uAperture, 0.0, 1.0);
      if (uDebug > .5 && uDebug < 1.5){ gl_FragColor = vec4(coc, coc*0.15, 0.0, 1.0); return; }

      vec3 col = texture2D(tScene, vUv).rgb;
      if (uDof > .5 && coc > .02){
        float rad = coc * uMaxR;
        vec3 acc = col;
        for (int i = 0; i < 12; i++){
          float a = float(i) * 2.39996323;
          float r = sqrt((float(i) + .5) / 12.0) * rad;
          acc += texture2D(tScene, vUv + vec2(cos(a), sin(a)) * r).rgb;
        }
        col = acc / 13.0;
      }
      gl_FragColor = vec4(col, 1.0);
    }`
};
const resolvePass = new ShaderPass(ResolveShader);
resolvePass.uniforms.tScene.value = sceneRT.texture;
resolvePass.uniforms.tDepth.value = depthTex;
composer.addPass(resolvePass);

/* 兼容层：B 键 / ?dof=1 / 旧调试脚本仍可操作 dofPass.enabled 与 dofPass.uniforms */
const dofPass = {
  get enabled(){ return resolvePass.uniforms.uDof.value > .5; },
  set enabled(v){ resolvePass.uniforms.uDof.value = v ? 1 : 0; },
  uniforms: resolvePass.uniforms,
};
dofPass.enabled = Q.get('dof') === '1';

/* pass 2：Bloom —— 收紧 radius、抬高阈值，只让真正的高光发光，不再把中间调糊成灰 */
const bloom = new UnrealBloomPass(new THREE.Vector2(RT_W0, RT_H0), .52, .34, .86);
composer.addPass(bloom);

/* pass 3：Composite —— 色散 + 亮度域锐化 + 调色 + 暗角 + 颗粒，一次全屏读写搞定。
   关键顺序：颗粒放在锐化之后，否则锐化会把刚加的噪点一起放大（旧版噪点来源）。 */
const CompositeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / RT_W0, 1 / RT_H0) },
    uStrength: { value: .16 },
    uVignette: { value: .82 },
    uGrain: { value: .020 },
    uDisp: { value: .0008 },
    uTime: U.time,
    uTint: { value: new THREE.Vector3(.02, .01, -.01) },
    uSat: { value: 1.06 },
    uContrast: { value: 1.07 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uVignette, uGrain, uTime, uSat, uContrast, uStrength, uDisp;
    uniform vec3 uTint;
    varying vec2 vUv;
    const vec3 LW = vec3(.299,.587,.114);
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv = vUv, d = uv - .5;
      float r2 = dot(d, d);

      // 色散：只在画面边缘、且幅度收敛到几乎不可见的程度
      vec2 off = d * r2 * uDisp;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;

      // 1.5px 半径的亮度域 unsharp：增强中频结构，对像素噪点不敏感
      if (uStrength > .001){
        vec2 t = uTexel * 1.5;
        vec3 n = texture2D(tDiffuse, uv + vec2(0.0, t.y)).rgb;
        vec3 s = texture2D(tDiffuse, uv - vec2(0.0, t.y)).rgb;
        vec3 e = texture2D(tDiffuse, uv + vec2(t.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, uv - vec2(t.x, 0.0)).rgb;
        float lap = dot(col, LW) - (dot(n,LW)+dot(s,LW)+dot(e,LW)+dot(w,LW)) * .25;
        col = max(col + clamp(lap, -.12, .12) * uStrength, vec3(0.0));
      }

      // 对比 + 饱和 + 分离色调
      col = (col - .5) * uContrast + .5;
      float l = dot(col, LW);
      col = mix(vec3(l), col, uSat);
      col += mix(vec3(-.012,.016,.030), vec3(.030,.014,-.012), smoothstep(.15,.85,l)) + uTint;

      // 暗角
      float v = smoothstep(.96, .28, length(d) * 1.16);
      col *= mix(1.0, v, uVignette * .55);

      // 颗粒放最后：不会被锐化放大
      float g = h(uv * vec2(1920.,1080.) + fract(uTime) * 137.0) - .5;
      col += g * uGrain;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`
};
const compositePass = new ShaderPass(CompositeShader);
composer.addPass(compositePass);

/* pass 4：色调映射 + sRGB 输出 */
composer.addPass(new OutputPass());

/* =====================================================================
   12. 相机控制（第三人称环绕 / 第一人称行走）
   ===================================================================== */
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 2.15, 0);
orbit.enableDamping = true;
orbit.dampingFactor = .06;
orbit.minDistance = 6;
orbit.maxDistance = 34;
orbit.maxPolarAngle = Math.PI * .495;
orbit.minPolarAngle = .22;
orbit.enablePan = false;

const FP_DIST = Math.max(1.2, Math.min(4.5, parseFloat(Q.get('fpdist')) || 2.3));   // 肩后相机距离
/* 角色朝向缓动（nyc roam 同款）：只朝移动方向转身，镜头不跟转 —— 想看正面停步把鼠标绕过去 */
function angleLerp(cur, tgt, k){
  let d = tgt - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * Math.min(1, k);
}
const FP = {
  yaw: 0, pitch: 0, speed: 3.4, keys: new Set(), on: false,
  pos: new THREE.Vector3(0, 0, 10),
  avatar: null, moving: false, running: false,   // 人物模型（NYC 模板移植）
  dist: FP_DIST, camD: 0,                        // 肩后相机：期望距离 / 实际生效距离（贴墙收缩）
  head: Math.PI,                                 // 角色朝向（与镜头 yaw 解耦）
};

/* --- 人物（移植自 new-york-city）：伽罗人体 + Mixamo 动作烘焙到骨骼 ---
 * 阶段16 惰性加载：引擎/资源两个经典脚本不再在 HTML 里预加载（CDN 版省去启动时
 * 下载+解析 7.5MB base64），只在**首次进入第一人称**时按需注入并解码：
 *   - CDN 版（index-cdn.html）：injectScript 动态拉 data/avatar-engine.js + avatar-assets.js；
 *   - 离线版（index.html）：构建时两脚本已内联、启动即定义好 window.NYC_AVATAR /
 *     window.AVATAR_ASSETS（单文件承诺不变），此处只跳过注入、仍首进 FP 才 atob 解码；
 * 加载期间第一人称退化为纯相机模式（既有降级路径，碰撞/钓鱼零影响）。
 * 第一人称 = 相机仍是头（碰撞/贴地/钓鱼全走原 FP 管线），模型同步显示在 FP.pos，
 * 头/发网格按材质隐藏，行走播放烘焙的 Walk/Run 骨骼动画（含裙摆物理链摆动）。 */
let avatarBusy = false;
async function initAvatar(){
  try {
    if (!window.NYC_AVATAR || !window.AVATAR_ASSETS) return;
    const b64u8 = (b64) => {
      const bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
      for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i) & 0xff;
      return u8.buffer;
    };
    const A = window.AVATAR_ASSETS;
    const avatar = await window.NYC_AVATAR.loadAvatar({
      body: b64u8(A.body),
      clips: { idle: b64u8(A.clips.idle), walk: b64u8(A.clips.walk), run: b64u8(A.clips.run) },
      height: 1.72,
      hideHead: false,   // 肩后相机下头部可见；相机贴近时由 updateFP 动态藏头
    });
    avatar.group.visible = FP.on;
    scene.add(avatar.group);
    FP.avatar = avatar;
  } catch (err) {
    console.warn('人物模型加载失败（第一人称退化为纯相机模式）', err);
  }
}
function injectScript(src){
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('人物脚本加载失败：' + src));
    document.head.appendChild(s);
  });
}
/* 首进第一人称触发（enterFP / ?view=fp 启动路径都走这里；幂等，加载期间重复调用直接返回） */
async function ensureAvatar(){
  if (FP.avatar || avatarBusy) return;
  avatarBusy = true;
  try {
    if (!window.NYC_AVATAR) await injectScript('data/avatar-engine.js');
    if (!window.AVATAR_ASSETS) await injectScript('data/avatar-assets.js');
    window.NYC_AVATAR?.setLoader?.(GLTFLoader);   // 动态注入后重新注入 loader（CDN 版启动时引擎还不存在）
    await initAvatar();
  } catch (err) {
    console.warn('人物模型惰性加载失败（第一人称保持纯相机模式）', err);
  }
  avatarBusy = false;
}
/* 位置/朝向/步态跟随：由 updateFP 在相机定位后调用（可见性由相机距离决定） */
function syncAvatarPose(dt){
  const a = FP.avatar;
  if (!a || !a.group.visible) return;
  a.group.position.set(FP.pos.x, fpGroundY(FP.pos.x, FP.pos.z), FP.pos.z);
  a.group.rotation.y = FP.head;   // 朝移动方向转身后的角色朝向（与镜头解耦）
  a.setLocomotion(FP.moving ? (FP.running ? 'run' : 'walk') : 'idle');
  a.update(dt);
}

function enterFP(){
  S.view = 'fp'; FP.on = true;
  orbit.enabled = false;
  FP.pos.set(0, 0, 10.5);
  FP.yaw = 0; FP.pitch = -.03;
  FP.head = FP.yaw + Math.PI;   // 出生背对镜头朝小屋
  if (FP.avatar) FP.avatar.group.visible = true;
  else ensureAvatar();          // 阶段16 惰性加载：首进才注入/解码人物（纯相机兜底，加载完自动上身）
  camera.position.set(FP.pos.x, terrainH(FP.pos.x, FP.pos.z) + 1.66, FP.pos.z);
  camera.fov = 62; camera.updateProjectionMatrix();
  if (!NOLOCK) renderer.domElement.requestPointerLock?.();
  syncUI();
}
function leaveFP(){
  FP.on = false; S.view = 'tp';
  cancelFishing('离开第一人称，收竿了');
  if (FP.avatar) FP.avatar.group.visible = false;
  document.exitPointerLock?.();
  orbit.enabled = true;
  camera.fov = 46; camera.updateProjectionMatrix();
  camera.position.set(11.6, 3.55, 14.8);
  orbit.target.set(0, 2.15, 0);
  syncUI();
}

renderer.domElement.addEventListener('click', () => {
  if (FP.on && !NOLOCK && document.pointerLockElement !== renderer.domElement)
    renderer.domElement.requestPointerLock?.();
});

/* --- 门交互：点击门板开关；第一人称锁定时用 E 键对准准星开门 --- */
const DEFAULT_HINT = '拖拽旋转 · 滚轮推拉 · 昼夜天气自动轮转<br>V 切换视角 · E 开门/落座/垂钓/采集 · B 景深 · G 鱼获图鉴 · J 小屋日志 · M 环境音<br>咬钩按住 空格/左键 收线 · 柴火 E 采集、壁炉旁 E 添柴、F 烤食 · 稀有鱼：晴夜月影鱼 / 雨天雨鲤 / 雾天雾隐鳗';
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
let _pdXY = null;
function flashHint(html){
  const h = document.getElementById('hint');
  if (!h) return;
  h.innerHTML = html;
  clearTimeout(window.__hintT);
  window.__hintT = setTimeout(() => { if (h) h.innerHTML = DEFAULT_HINT; }, 1200);
}
function toggleDoor(){
  window.__doorState.target = window.__doorState.target ? 0 : 1;
  flashHint(window.__doorState.target ? '门：<b>开</b>' : '门：<b>关</b>');
}
/* --- 屋内驻留：坐凳 / 起身 / 壁炉点火 --- */
const SEAT = { on: null, eye: new THREE.Vector3(), stand: new THREE.Vector3() };
function toggleSeat(tag){
  if (SEAT.on === tag){ standUp(); return; }
  let sp, st, eyeY = 1.6;
  if (tag === 'seatA'){ sp = [-.85, -.2]; st = [-.85, .80]; }
  else if (tag === 'seatB'){ sp = [-2.55, -.2]; st = [-2.45, .80]; }
  else { sp = [HX + 1.75, HZ + 1.0]; st = [HX + 1.75 - .9, HZ + 1.0]; eyeY = 1.32 + terrainH(HX + 1.75, HZ + 1.0); }  // 门廊长凳：河岸地形（起身点向西迈步，东侧已是河床）
  SEAT.on = tag;
  SEAT.eye.set(sp[0], eyeY, sp[1]);              // 坐姿视线
  SEAT.stand.set(st[0], 0, st[1]);   // 起身点：向长凳旁侧迈步
  flashHint('已落座 · <b>WASD / E</b> 起身');
}
function standUp(){
  if (!SEAT.on) return;
  FP.pos.copy(SEAT.stand);
  SEAT.on = null;
  flashHint('已起身');
}
/* 阶段15：壁炉 = 燃料系统。熄火时：有燃料直接点 / 有柴火添一根再点 / 都没有则提示去采集。
   点燃时：有柴火加燃料（火更旺），没有柴火则熄火 */
function toggleFire(){
  const fs = window.__fireState;
  const inv = FORAGE.inv;
  if (!fs.on){
    if (fs.fuel > .06){
      fs.on = true;
      JOURNAL.fires++; saveJournal(); renderJournal();   // 阶段16：日志累计点火
      flashHint('壁炉：<b>点燃</b>');
    } else if (inv.wood > 0){
      inv.wood--; fs.fuel = .5; fs.on = true;
      JOURNAL.fires++; saveJournal(); renderJournal();
      saveBag(); renderBag();
      flashHint('添入 <b>柴火</b> ×1 · 壁炉<b>点燃</b>（燃料 +50%）');
    } else {
      flashHint('壁炉冷着，也没有柴火 —— 去采点<b>柴火</b>（E）再回来添');
    }
    return;
  }
  if (inv.wood > 0){
    inv.wood--; fs.fuel = Math.min(1, fs.fuel + .5);
    saveBag(); renderBag();
    flashHint('添入 <b>柴火</b> ×1 · 火烧得<b>更旺</b>（燃料 +50%）');
  } else {
    fs.on = false;
    flashHint('没有柴火可添了 · 壁炉：<b>熄火</b>');
  }
}
function toggleLantern(){
  window.__lanternState.on = !window.__lanternState.on;
  flashHint(window.__lanternState.on ? '灯笼：<b>亮</b>' : '灯笼：<b>熄</b>');
}
function tryDoorAt(cx, cy){
  _ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  _ray.setFromCamera(_ndc, camera);
  const targets = [cabin.userData.door];
  for (const ch of cabin.children) if (ch.userData.tag) targets.push(ch);
  for (const ch of fishGroup.children) if (ch.userData.tag) targets.push(ch);   // 钓点代理
  const hit = _ray.intersectObjects(targets, true)[0];
  if (!hit) return null;
  const tag = hit.object.userData.tag;
  if (tag === 'seatA' || tag === 'seatB' || tag === 'seatC'){
    if (!FP.on){ flashHint('按 <b>V</b> 进入第一人称后再落座'); return hit.distance; }
    toggleSeat(tag);
  } else if (tag === 'fire'){
    if (!FP.on){ flashHint('按 <b>V</b> 进入第一人称后再点壁炉'); return hit.distance; }
    toggleFire();
  } else if (tag && tag.slice(0, 4) === 'fish'){
    if (!FP.on){ flashHint('按 <b>V</b> 进入第一人称后再垂钓'); return hit.distance; }
    if (hit.distance > 3.2){ flashHint('走近旗杆再抛竿'); return hit.distance; }
    if (FS.state !== 'idle') cancelFishing('收竿了');
    else startFishing(+tag.slice(4));
  } else if (tag === 'lantern'){
    toggleLantern();
  } else toggleDoor();
  return hit.distance;
}
renderer.domElement.addEventListener('pointerdown', e => {
  _pdXY = [e.clientX, e.clientY];
  if (FP.on && (FS.state === 'bite' || FS.state === 'fight')) FS.hold = true;
});
renderer.domElement.addEventListener('pointerup', e => {
  FS.hold = false;
  if (!_pdXY) return;
  const dx = e.clientX - _pdXY[0], dy = e.clientY - _pdXY[1];
  _pdXY = null;
  if (dx*dx + dy*dy > 25) return;                    // 拖拽视角不算点门
  if (FP.on && document.pointerLockElement) return;  // 锁定态用 E 键
  const dDist = tryDoorAt(e.clientX, e.clientY);
  tryWaterAt(e.clientX, e.clientY, dDist);           // 点水面起涟漪（门更近时优先门）
});
document.addEventListener('mousemove', (e) => {
  if (!FP.on) return;
  if (document.pointerLockElement !== renderer.domElement) return;   // 必须锁定才转视角（含测试模式）
  FP.yaw   -= e.movementX * .0022;
  FP.pitch -= e.movementY * .0022;
  FP.pitch = Math.max(-1.15, Math.min(.95, FP.pitch));
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyV') { FP.on ? leaveFP() : enterFP(); }
  if (e.code === 'KeyE') {
    if (FS.state !== 'idle') cancelFishing('收竿了');
    else if (SEAT.on) { standUp(); }
    else {
      // 钓点优先按距离判定：玩家常站在代理盒内，射线由内向外命中的是被剔除的背面
      let ni = -1, nd = 1.7;
      FISH_SPOTS.forEach((s, i) => {
        const d = Math.hypot(FP.pos.x - s.x, FP.pos.z - s.z);
        if (d < nd){ nd = d; ni = i; }
      });
      if (ni >= 0) startFishing(ni);
      else {
        const it = forageNearest(FP.pos);   // 阶段15：采集优先（物件比门/壁炉代理更近才生效）
        if (it) collectForage(it);
        else tryDoorAt(innerWidth / 2, innerHeight / 2);
      }
    }
  }
  if (e.code === 'KeyG') toggleDex();
  if (e.code === 'KeyJ') toggleJournal();   // 阶段16：小屋日志
  if (e.code === 'Space' && (FS.state === 'bite' || FS.state === 'fight')) {
    FS.hold = true;
    e.preventDefault();
  }
  if (FP.on && FS.state !== 'idle' &&
      (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD')) {
    cancelFishing('走动收竿');   // 钓鱼时按移动键直接收竿
  }
  if (FP.on && SEAT.on &&
      (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD')) {
    standUp();   // 坐着时按移动键直接起身
  }
  if (e.code === 'KeyB') {                       // B：开关景深，方便对比
    dofPass.enabled = !dofPass.enabled;
    const h = document.getElementById('hint');
    if (h) h.innerHTML = dofPass.enabled
      ? '景深：<b>开</b>'
      : '景深：<b>关</b>';
    clearTimeout(window.__hintT);
    window.__hintT = setTimeout(() => {
      if (h) h.innerHTML = DEFAULT_HINT;
    }, 1400);
  }
  if (e.code === 'KeyF') cookAtFire();            // F：壁炉旁烤食（浆果/蘑菇）
  if (e.code === 'KeyM') audioToggleMute();       // M：程序化环境音静音开关
  FP.keys.add(e.code);
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') FS.hold = false;
  FP.keys.delete(e.code);
});
addEventListener('blur', () => FP.keys.clear());

/* --- FP 地面高度：两级台阶 / 门廊地台 / 屋内地板 / 木栈桥甲板+引坡 都可以走上去 --- */
function fpGroundY(x, z){
  const dy = dockGroundY(x, z);          // 栈桥优先（甲板上站 .77m，引坡顺势落到岸地）
  if (dy !== null) return dy;
  if (Math.abs(x) < 4.1){
    if (Math.abs(x) < 1.05){   // 台阶只有 2m 宽 —— 此前整条走廊都被垫高，台阶两侧草地上站着隐形高台
      if (z > 6.6 && z <= 7.2) return .26;                    // 第二级台阶
      if (z > 6.0 && z <= 6.6) return .44;                    // 第一级台阶
    }
    if (z >= HZ && z <= 6.02) return .55;                   // 门廊地台
    if (Math.abs(x) < 3.2 && Math.abs(z) < 3.62) return .55;   // 屋内地板（含门洞段）
  }
  return terrainH(x, z);
}
/* --- FP 碰撞：外墙按圆木半径算（外表面 HX/HZ + LOG_R），门洞放行，树干/立柱推挤 --- */
const FP_R = .3;
const FP_WX = HX + LOG_R;          // 3.17：侧墙外表面
const FP_WZ = HZ + LOG_R;          // 3.77：前/后墙外表面
const FP_IN_X = HX - LOG_R - FP_R; // 2.53：屋内 x 自由半径
const FP_IN_Z = HZ - LOG_R - FP_R; // 3.13：屋内 z 自由半径
/* 家具与道具碰撞半径（已含 FP_R）：此前屋内可以直穿壁炉/餐桌/板凳，室外可穿长凳/柴堆/木桶 */
const FP_PROPS = [
  [ 2.0, -1.3, 1.15],            // 壁炉炉体（含炉口外凸段）
  [-1.8,  -.2, 1.10],            // 餐桌
  [ -.85, -.2,  .72],            // 板凳 A
  [-2.55, -.2,  .72],            // 板凳 B
  [ HX + 1.75, HZ + 1.0, .85],   // 门廊长凳
  [-HX - 1.45, HZ + .75, .95],   // 柴堆
  [-3.5,  5.5, .70],             // 木桶 ×2（地台西侧）
  [-2.7,  5.5, .70],
];
function fpCollide(px0, pz0, x, z){
  const wasIn = Math.abs(px0) < FP_WX - .05 && Math.abs(pz0) < FP_WZ - .05;
  const blocked = Math.abs(x) < FP_WX + FP_R && Math.abs(z) < FP_WZ + FP_R;
  const throughDoor = window.__doorState.open > .6 && Math.abs(x) < .4 && z > HZ - .6;
  if (blocked && !throughDoor){
    if (wasIn){
      // 屋内活动：不许穿墙，贴内壁即止
      x = Math.min(Math.max(x, -FP_IN_X), FP_IN_X);
      z = Math.min(Math.max(z, -FP_IN_Z), FP_IN_Z);
    } else {
      const dxp = FP_WX + FP_R - Math.abs(x), dzp = FP_WZ + FP_R - Math.abs(z);
      if (dxp < dzp) x = Math.sign(x || 1) * (FP_WX + FP_R);
      else           z = Math.sign(z || 1) * (FP_WZ + FP_R);
    }
  }
  for (const t of treeSpots){
    const dx = x - t.x, dz = z - t.z;
    const d = Math.hypot(dx, dz), rr = .42 * t.w + FP_R;
    if (d < rr && d > 1e-4){ x = t.x + dx/d*rr; z = t.z + dz/d*rr; }
  }
  for (const sx of [-1, 1]){
    const dx = x - sx*(HX + .95), dz = z - (HZ + 2.28);
    const d = Math.hypot(dx, dz), rr = .22 + FP_R;
    if (d < rr && d > 1e-4){ x = sx*(HX+.95) + dx/d*rr; z = (HZ+2.28) + dz/d*rr; }
  }
  for (const [px, pz, pr2] of FP_PROPS){
    const dx = x - px, dz = z - pz;
    const d = Math.hypot(dx, dz);
    if (d < pr2 && d > 1e-4){ x = px + dx/d*pr2; z = pz + dz/d*pr2; }
  }
  /* 栈桥护栏：甲板两侧限位（岸端引坡口放宽），水端端杆挡住（不许从水侧穿入/跌入湖） */
  {
    const ddx = x - LAKE.x, ddz = z - LAKE.z;
    const rr = ddx * DOCK.ca + ddz * DOCK.sa;
    const ss = -ddx * DOCK.sa + ddz * DOCK.ca;
    if (rr > DOCK.rOut - .35 && rr < DOCK.rampEnd && Math.abs(ss) < 1.35){
      const cr = Math.max(rr, DOCK.rOut + .18);
      const lim = rr > DOCK.rIn ? 1.05 : .45;
      const cs = Math.min(Math.max(ss, -lim), lim);
      x = LAKE.x + DOCK.ca * cr - DOCK.sa * cs;
      z = LAKE.z + DOCK.sa * cr + DOCK.ca * cs;
    }
  }
  return [x, z];
}

const _fpDir = new THREE.Vector3(), _fpCam = new THREE.Vector3(), _lanternOff = new THREE.Vector3(0, -.1, .1);
/* --- 肩后跟随相机：锚点=头（地面+1.58m），绕 yaw/pitch 弧线摆到人物后上方；
       有效性：屋外相机不进屋、屋内相机不出屋、不入地、不插树干；收缩到 <0.5m 自动退化为
       眼高第一人称并隐藏人物（钓鱼时鱼竿/浮漂挂在相机上，也走这条退化路径） --- */
function fpCamFree(x, y, z, inside){
  const inBox = Math.abs(x) < FP_WX && Math.abs(z) < FP_WZ && y > .5 && y < WALL_TOP + 1.05;
  if (inside) return inBox;                        // 屋内：相机留在屋内
  if (inBox) return false;                         // 屋外：相机不进屋（穿墙）
  for (const t of treeSpots){
    if (Math.hypot(x - t.x, z - t.z) < .5 * t.w + .2 && y < terrainH(t.x, t.z) + t.h * t.w + 1.2) return false;
  }
  if (y < terrainH(x, z) + .3) return false;       // 不入地
  return true;
}
function fpShoulderPos(out, dist){
  const ay = fpGroundY(FP.pos.x, FP.pos.z) + 1.58;
  const cp = Math.cos(FP.pitch), sp = Math.sin(FP.pitch);
  const dx = Math.sin(FP.yaw) * cp, dy = .10 - sp, dz = Math.cos(FP.yaw) * cp;   // 后上方（.10 微抬给头部留画幅）
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const inside = Math.abs(FP.pos.x) < FP_WX - .05 && Math.abs(FP.pos.z) < FP_WZ - .05;
  for (const k of [1, .8, .62, .46, .32, .2, .12]){
    const px = FP.pos.x + ux * dist * k, py = ay + uy * dist * k, pz = FP.pos.z + uz * dist * k;
    if (fpCamFree(px, py, pz, inside)){ out.set(px, py, pz); return dist * k; }
  }
  out.set(FP.pos.x, ay + .12, FP.pos.z);
  return .12;
}
function updateFP(dt){
  if (!FP.on) return;
  if (SEAT.on){
    // 坐姿：视线缓动到凳位 + 呼吸起伏/轻晃头，WASD 起身（keydown 处理）；坐姿隐藏人物（无坐姿动画）
    if (FP.avatar) FP.avatar.group.visible = false;
    camera.position.lerp(SEAT.eye, 1 - Math.pow(.0005, dt));
    camera.position.y += Math.sin(U.time.value * 1.5) * .012;
    camera.rotation.set(0,0,0);
    camera.rotateY(FP.yaw + Math.sin(U.time.value * .4) * .02);
    camera.rotateX(FP.pitch);
    return;
  }
  const f = (FP.keys.has('KeyW')?1:0) - (FP.keys.has('KeyS')?1:0);
  const s = (FP.keys.has('KeyD')?1:0) - (FP.keys.has('KeyA')?1:0);
  const run = FP.keys.has('ShiftLeft') ? 2.0 : 1;
  FP.moving = !!(f || s);
  FP.running = FP.moving && run > 1;
  if (f || s){
    // 相机相对移动 + 角色朝移动方向转身（镜头 yaw 不跟转，绕到面前可看正面）
    const mx = -Math.sin(FP.yaw)*f + Math.cos(FP.yaw)*s;
    const mz = -Math.cos(FP.yaw)*f - Math.sin(FP.yaw)*s;
    const ml = Math.hypot(mx, mz) || 1;
    FP.head = angleLerp(FP.head, Math.atan2(mx/ml, mz/ml), dt * 12);
    const px0 = FP.pos.x, pz0 = FP.pos.z;
    const dir = _fpDir.set(mx/ml, 0, mz/ml).multiplyScalar(FP.speed * run * dt);
    FP.pos.add(dir);
    const r = Math.hypot(FP.pos.x, FP.pos.z);
    if (r > 62){ FP.pos.multiplyScalar(62/r); }
    const [cx, cz] = fpCollide(px0, pz0, FP.pos.x, FP.pos.z);
    FP.pos.set(cx, 0, cz);
  }
  // 相机：肩后跟随；钓鱼时回眼高第一人称（鱼竿/浮漂/鱼线以相机为锚，肩后位会脱节）
  if (FS.state !== 'idle'){
    _fpCam.set(FP.pos.x, fpGroundY(FP.pos.x, FP.pos.z) + 1.66, FP.pos.z);
    FP.camD = 0;
  } else {
    FP.camD = fpShoulderPos(_fpCam, FP.dist);
  }
  camera.position.lerp(_fpCam, 1 - Math.pow(.0001, dt));
  camera.rotation.set(0,0,0);
  camera.rotateY(FP.yaw);
  camera.rotateX(FP.pitch);
  // 人物可见性：贴到眼高（<0.5m）藏全身；肩后可见，太贴墙（<0.9m）动态藏头防糊脸
  const a = FP.avatar;
  if (a){
    a.group.visible = FP.camD >= .5;
    if (a.group.visible && a.setHeadVisible) a.setHeadVisible(FP.camD > .9);
  }
  syncAvatarPose(dt);
}

/* =====================================================================
   13. 昼夜 / 雾气：所有参数从 S 插值
   ===================================================================== */
const COL = {
  dayTop:    new THREE.Color('#1d5c9c'),
  dayHor:    new THREE.Color('#bcd6e6'),
  dayBot:    new THREE.Color('#6b7658'),
  nightTop:  new THREE.Color('#050a16'),
  nightHor:  new THREE.Color('#16263c'),
  nightBot:  new THREE.Color('#0a1018'),
  sunDay:    new THREE.Color('#fff3d6'),
  sunNight:  new THREE.Color('#9fc3f2'),
  fogDay:    new THREE.Color('#b4c6c8'),
  fogNight:  new THREE.Color('#13202c'),
  hemiSkyD:  new THREE.Color('#a9c8e4'),
  hemiGndD:  new THREE.Color('#38401f'),
  hemiSkyN:  new THREE.Color('#16263f'),
  hemiGndN:  new THREE.Color('#0a0d10'),
};
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();

function applyState(dt){
  // 平滑趋近目标
  const k = 1 - Math.pow(.0025, dt);
  S.day += (TARGET.day - S.day) * k;
  S.fog += (TARGET.fog - S.fog) * k;
  S.rain += (TARGET.rain - S.rain) * k;
  const d = S.day, f = S.fog, wet = S.rain;

  /* 黄金时刻权重：昼夜过渡中段（d≈0.42）≈1，四个主场景 d=0/1 时≈0，不影响回归指标 */
  const gold = Math.exp(-((d - .42) * (d - .42)) / (.16 * .16));

  // 太阳/月亮方位：正午高悬，晨昏（d≈0.4~0.5）贴近地平线 —— 黄金时刻才有掠射暖光和长影。
  // 方位角在黄金时刻摆到默认机位正前方（视线方向），让落日盘/暖辉/长影都落进画面
  const el = Math.max(.12, Math.pow(d, 1.6) * .72);
  const az = THREE.MathUtils.lerp(2.5, 1.05, d) + gold * 2.2;
  const dist = 46;
  sun.position.set(Math.cos(az)*Math.cos(el)*dist, Math.sin(el)*dist, Math.sin(az)*Math.cos(el)*dist);
  sun.target.position.set(0, 1.2, 0);
  sun.target.updateMatrixWorld();

  sun.color.copy(tmpC.copy(COL.sunNight).lerp(COL.sunDay, d));
  sun.intensity = THREE.MathUtils.lerp(.42, 3.05, d) * (1 - f*.32) * (1 - wet*.52);
  if (gold > .003){
    sun.color.lerp(tmpC2.set('#ff9d4a'), gold * .75);
  }

  hemi.color.copy(tmpC.copy(COL.hemiSkyN).lerp(COL.hemiSkyD, d));
  hemi.groundColor.copy(tmpC2.copy(COL.hemiGndN).lerp(COL.hemiGndD, d));
  if (gold > .003) hemi.color.lerp(tmpC.set('#d8a468'), gold * .30);
  hemi.intensity = THREE.MathUtils.lerp(1.10, 1.75, d) * (1 - f*.18) * (1 - wet*.10);
  fill.intensity = THREE.MathUtils.lerp(.30, .95, d) * (1 - f*.25) * (1 - wet*.30);
  amb.intensity = THREE.MathUtils.lerp(.10, .38, d) * (1 - f*.30) * (1 - wet*.15);

  moonFill.intensity = (1 - d) * 2.2 * (1 - wet*.8);
  moonFill.position.copy(skyUniforms.uMoonDir.value).multiplyScalar(60);   // 月光方位与天上月盘对齐（此前两者指向不同天区）

  // 雾
  const dens = THREE.MathUtils.lerp(.0055, .023, f) * THREE.MathUtils.lerp(1.0, 1.25, 1-d) + wet*.007;
  scene.fog.density = dens;
  scene.fog.color.copy(tmpC.copy(COL.fogNight).lerp(COL.fogDay, d));
  if (f > .001) scene.fog.color.lerp(tmpC2.set('#e7eee6'), f*.18*(d));
  if (wet > .001) scene.fog.color.lerp(tmpC2.set(d > .5 ? '#9aa8ab' : '#0d141b'), wet*.30);
  if (gold > .003) scene.fog.color.lerp(tmpC.set('#c8a274'), gold*.38);

  // 天空
  skyUniforms.uTop.value.copy(tmpC.copy(COL.nightTop).lerp(COL.dayTop, d));
  skyUniforms.uHorizon.value.copy(tmpC.copy(COL.nightHor).lerp(COL.dayHor, d));
  skyUniforms.uBot.value.copy(tmpC.copy(COL.nightBot).lerp(COL.dayBot, d));
  skyUniforms.uSunDir.value.copy(sun.position).normalize();
  skyUniforms.uSunCol.value.copy(sun.color);
  skyUniforms.uGold.value = gold;
  if (gold > .003) skyUniforms.uHorizon.value.lerp(tmpC.set('#e8a25c'), gold*.55);
  skyUniforms.uSunPow.value = THREE.MathUtils.lerp(.06, 1.0, d) * (1 - wet*.78);
  skyUniforms.uStars.value = Math.pow(1 - d, 1.3) * (1 - wet);
  skyUniforms.uHaze.value = .10 + f * .52 + wet*.10;                       // 只贴地平线，不再洗白整片天
  skyUniforms.uCloud.value = THREE.MathUtils.lerp(.30, .72, d) + f * .16 + wet*.40;
  skyUniforms.uDay.value = d;
  for (let i=0;i<ridgeGroup.userData.meshes.length;i++){
    const mc = ridgeGroup.userData.meshes[i].material.color;
    mc.copy(RIDGE_NIGHT[i]).lerp(RIDGE_DAY[i], d);
    if (f > .001) mc.lerp(scene.fog.color, f*.42);
  }

  // 窗光 / 灯笼 / 萤火
  const nightK = 1 - d;
  MAT.glass.emissiveIntensity = nightK * 1.25 +
    window.__fireState.level * .45 * (.35 + .65 * nightK);   // 炉火映窗：黄昏也能看到窗内暖光
  roomLightA.intensity = nightK * 19;
  roomLightB.intensity = nightK * 12;
  const lanOn = window.__lanternState.on ? 1 : 0;   // 灯笼开关：熄灭时灯光与灯芯一起暗下
  lanternLight.intensity = nightK * 13 * lanOn;
  lanternLight.position.copy(cabin.userData.lanternPos).add(_lanternOff);
  if (cabin.userData.bulb){
    cabin.userData.bulb.material.emissiveIntensity = nightK * 1.5 * lanOn;
  }
  if (cabin.userData.shadeMat){
    cabin.userData.shadeMat.emissiveIntensity = nightK * .8 * lanOn;
  }
  fireMat.uniforms.uOpacity.value = Math.pow(nightK, 1.4) * .95 * (1 - wet);
  dustMat.uniforms.uOpacity.value = (.035 + .10 * d) * (1 - f*.35) * (1 - wet*.75);
  smokeMat.uniforms.uOpacity.value = (.16 + .22 * nightK) * (1 - wet*.45) * (.30 + .70 * window.__fireState.level);

  // Bloom：夜里放宽阈值让灯笼/窗光晕开，白天收紧，避免中间调整片发灰
  bloom.strength  = THREE.MathUtils.lerp(.60, .42, d);
  bloom.threshold = THREE.MathUtils.lerp(.72, .86, d);
  bloom.radius    = .34;
  compositePass.uniforms.uGrain.value = THREE.MathUtils.lerp(.020, .012, d);
  compositePass.uniforms.uSat.value   = THREE.MathUtils.lerp(1.02, 1.07, d);
  compositePass.uniforms.uTint.value.set(
    THREE.MathUtils.lerp(-.004, .014, d),
    THREE.MathUtils.lerp(.006, .008, d),
    THREE.MathUtils.lerp(.016, -.006, d)
  );
  compositePass.uniforms.uTint.value.x += gold*.018;   // 黄金时刻整体加暖
  compositePass.uniforms.uTint.value.z -= gold*.014;
  // 收紧 Bloom 后中间调会变暗，补一点曝光找回通透感（ACES 会压住高光，不会烧白）
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.46, 1.16, d);
  // 阵风：多正弦平滑叠加（不再是一根恒定风），雨天风更大
  {
    const tg = U.time.value;
    const gust = 1 + .28*Math.sin(tg*.23) + .18*Math.sin(tg*.61 + 2.1) + .10*Math.sin(tg*1.07 + .7);
    U.wind.value = Math.max(.4, THREE.MathUtils.lerp(.6, 1.15, d) * gust * (1 + wet*.45));
  }

  /* 体积光柱：只在起雾时出现，晴天关掉（天光不够散射） */
  if (shaftMat) {
    const dayK = Math.pow(d, 1.5);
    shaftMat.uniforms.uOpacity.value = f * (.14 + .40 * dayK);
    shaftMat.uniforms.uWarm.value = THREE.MathUtils.lerp(.35, 1.0, d);   // 夜里偏冷一点
  }

  /* 景深：第三人称把焦点锁在小屋，第一人称看前方 ~6.5 米
     起雾时景深收一点——雾已经把远近揉开了，再糊会腻 */
  const focusDist = FP.on ? 6.5 : camera.position.distanceTo(orbit.target);
  const du = dofPass.uniforms;
  du.uFocus.value += (focusDist - du.uFocus.value) * Math.min(1, dt * 5);
  du.uMaxR.value = THREE.MathUtils.lerp(.011, .007, f);
  du.uAperture.value = THREE.MathUtils.lerp(1.0, .78, f);

  /* ---- 雨天联动：湿面反光 / 雨丝 / 水面 / 生命隐藏 ---- */
  {
    // 湿面：roughness 拉低，太阳高光变锐，深色微润
    const rw = (base, wetV) => base + (wetV - base) * wet;
    MAT.roof.roughness     = rw(.84, .38);
    MAT.plank.roughness    = rw(.88, .46);
    MAT.log.roughness      = rw(.90, .55);
    MAT.logDk.roughness    = rw(.92, .52);
    MAT.stone.roughness    = rw(.95, .60);
    MAT.endgrain.roughness = rw(.94, .55);
    groundMat.roughness    = rw(.96, .55);

    // 雨丝
    rainMat.uniforms.uRain.value = wet;
    rainMat.uniforms.uSlant.value = .08 + Math.abs(U.wind.value) * .09;
    rainMat.uniforms.uCol.value.set(d > .5 ? '#cdd9dd' : '#8fa6bd');
    rainMat.uniforms.uOpacity.value = d > .5 ? .38 : .26;
    rainFx.visible = wet > .02;

    // 落水管滴水 + 地面水花
    dripMat.uniforms.uWet.value = wet;
    dripFx.visible = wet > .15;

    // 积水洼：随雨势缩放淡入（水塘倒影裁剪面在其上方，互不干扰）
    for (const pd of puddles){
      const k = Math.max(0, Math.min(1, (wet - .25) / .5));
      pd.visible = k > .02;
      const s = .35 + .65 * k;
      pd.scale.set(s, 1, s);
    }

    // 水面
    waterU.uDay.value = d;
    waterU.uRain.value = wet;
    waterU.uSunDir.value.copy(skyUniforms.uSunDir.value);
    waterU.uSunCol.value.copy(sun.color);
    waterU.uSkyCol.value.copy(skyUniforms.uHorizon.value).lerp(skyUniforms.uTop.value, .45);
    waterU.uFogColor.value.copy(scene.fog.color);
    waterU.uFogDensity.value = scene.fog.density;

    /* 雷闪：确定性相位。?flashat=N → t∈[N,N+3) 强制闪窗（回归截图用）；
       否则 t>30s 后每 17s 一次 0.28s 双脉冲 —— verify 的 settle 窗口内永不触发，回归零干扰 */
    let flash = 0;
    if (wet > .4){
      const tg2 = U.time.value;
      const env = (x, w) => (x > 0 && x < w) ? Math.sin(x / w * Math.PI) : 0;
      if (FLASH_AT > 0){
        const u = tg2 - FLASH_AT;
        if (u > 0 && u < 3.0) flash = (0.55 + 0.45*Math.sin(u*57)) * env(u, 3.0);
      } else if (tg2 > 30){
        const ft = (tg2 - 30) % 17;
        flash = env(ft - 4.2, .28) + .55*env(ft - 4.75, .22);
      }
    }
    skyUniforms.uFlash.value = flash;
    hemi.intensity += flash * 3.2;
    amb.intensity  += flash * 1.6;
    updateBoltFx(flash);

    // 生命感：白天出来活动，雨天/夜里消失
    updateCritters(U.time.value, d, wet);
  }
}

/* =====================================================================
   14. UI
   ===================================================================== */
const el = {
  dock: null, hint: document.getElementById('hint'),
  frame: document.getElementById('frame'), boot: document.getElementById('boot'),
  fade: document.getElementById('fade'),
  fishui: document.getElementById('fishui'), fishtip: document.getElementById('fishtip'),
  fishfill: document.getElementById('fishfill'), fishdex: document.getElementById('fishdex'),
  fishdexList: document.getElementById('fishdexList'),
  journal: document.getElementById('journal'), jlist: document.getElementById('jlist'),
  bag: document.getElementById('bagui'),
  bagWood: document.getElementById('bagWood'),
  bagBerry: document.getElementById('bagBerry'),
  bagMush: document.getElementById('bagMush'),
  bagCook: document.getElementById('bagCook'),
};
function syncUI(){}   // 兼容保留：旧调用点不再操作按钮
/* 阶段15 背包（柴火/浆果/蘑菇/烤食），localStorage 持久化；全空时整块隐藏 */
function renderBag(){
  if (!el.bag) return;
  const i = FORAGE.inv;
  el.bag.classList.toggle('on', i.wood + i.berry + i.mushroom + i.cooked > 0);
  el.bagWood.querySelector('b').textContent = i.wood;
  el.bagBerry.querySelector('b').textContent = i.berry;
  el.bagMush.querySelector('b').textContent = i.mushroom;
  el.bagCook.querySelector('b').textContent = i.cooked;
}
renderBag();
/* 阶段16 小屋日志：J 键开关面板；天数/累计采集/点火存 JOURNAL，鱼获·烤食从图鉴/背包派生 */
function toggleJournal(){
  el.journal.classList.toggle('on');
  if (el.journal.classList.contains('on')) renderJournal();
}
function renderJournal(){
  if (!el.jlist) return;
  const rec = loadDex();
  const i = FORAGE.inv, f = JOURNAL.forage;
  const nFish = Object.values(rec).reduce((a, e) => a + (e.n | 0), 0);
  const best  = Object.values(rec).reduce((a, e) => Math.max(a, e.best | 0), 0);
  const rareN = FISH_KINDS.filter(k => k.rare && rec[k.name]).reduce((a, k) => a + rec[k.name].n, 0);
  const known = FISH_KINDS.filter(k => rec[k.name]).length;
  const complete = known === FISH_KINDS.length;
  el.jlist.innerHTML =
    `<div class="row"><b>第 ${JOURNAL.days} 天</b><span>小屋留宿</span></div>` +
    `<div class="row${complete ? ' complete' : ''}"><b>${known}/${FISH_KINDS.length} 种 · ${nFish} 尾</b><span>最大 ${best.toFixed(1)}kg${rareN ? ' · 稀有 ' + rareN : ''}</span></div>` +
    `<div class="row"><b>采 ${f.wood + f.berry + f.mushroom}</b><span>柴 ${f.wood} · 浆果 ${f.berry} · 蘑菇 ${f.mushroom} · 袋中 ${i.wood + i.berry + i.mushroom}</span></div>` +
    `<div class="row"><b>烤 ${i.cooked} · 点炉 ${JOURNAL.fires}</b><span>炉火噼啪</span></div>` +
    (complete ? '<div class="badge">图鉴集齐 · 雾湖之主的称号已录入日志</div>' : '');
}
renderJournal();

/* --- 被动环境调度（明日之后式）：昼夜轮番交替 + 晴/雾/雨随机轮转，全渐变无跳变 ---
   WEATHER_STATES 权重与停驻时长沿用旧自动天气表；昼夜 DAY_LEN 秒一轮（半轮一次昼夜翻转）。
   envoff=1（verify 锁定场景）或 cycle=N（旧演示参数接管 day）时调度冻结 */
const WEATHER_STATES = [
  { fog: 0, rain: 0, hold: [150, 280], w: 4, name: '晴朗' },
  { fog: 1, rain: 0, hold: [ 95, 170], w: 3, name: '起雾' },
  { fog: 0, rain: 1, hold: [ 85, 150], w: 3, name: '落雨' },
];
const DAY_LEN = CYCLE > 0 ? CYCLE : (parseFloat(Q.get('dlen')) || 480);   // 8 分钟一昼夜；?cycle=N / ?dlen=N 覆盖
const weatherAuto = {
  on: !ENVOFF, idx: 0, next: Infinity,
  dayOn: !ENVOFF, dayNext: Infinity,
};
function weatherPick(){
  const pool = WEATHER_STATES.map((s, i) => ({ s, i })).filter(p => p.i !== weatherAuto.idx);
  let r = W() * pool.reduce((a, p) => a + p.s.w, 0);
  for (const p of pool){ r -= p.s.w; if (r <= 0) return p.i; }
  return pool[pool.length - 1].i;
}
function weatherApply(i, first){
  weatherAuto.idx = i;
  const st = WEATHER_STATES[i];
  TARGET.fog = st.fog; TARGET.rain = st.rain;
  const secs = WMIN || (st.hold[0] + W() * (st.hold[1] - st.hold[0]));
  weatherAuto.next = U.time.value + secs;
  if (!first && !NOLOCK) flashHint(`天气变化：<b>${st.name}</b>`);
}
/* 昼夜轮番：到达切换点在 0/1 之间翻转（TARGET 渐变过渡，黄金时刻曲线照常生效）。
   小屋日志（阶段16）：每次黎明（翻到白天）+1 天。
   修复：旧代码提示「天黑了/天亮了」映射反了（新值=0 是夜晚却提示天亮了），顺正。 */
function dayNightApply(){
  TARGET.day = TARGET.day >= .5 ? 0 : 1;
  const secs = WMIN ? Math.max(WMIN, DAY_LEN / 2) : DAY_LEN / 2;
  weatherAuto.dayNext = U.time.value + secs;
  if (TARGET.day >= .5){
    JOURNAL.days++; saveJournal(); renderJournal();
    if (!NOLOCK) flashHint(`天亮了 · <b>第 ${JOURNAL.days} 天</b>`);
  } else if (!NOLOCK) flashHint('天黑了');
}
function envTick(){   // 每帧调用；ENVOFF / CYCLE 模式下两路调度都被冻结
  if (weatherAuto.on && U.time.value >= weatherAuto.next) weatherApply(weatherPick());
  if (weatherAuto.dayOn && U.time.value >= weatherAuto.dayNext) dayNightApply();
}
/* 初始化：verify 场景（envoff=1）不轮转、保持 URL 指定昼夜天气；
   正常进入从当前天气起算停驻时长，第一次到期才轮转 */
weatherAuto.idx = TARGET.rain ? 2 : (TARGET.fog ? 1 : 0);
if (weatherAuto.on) weatherApply(weatherAuto.idx, true);
if (weatherAuto.dayOn){
  const half = WMIN ? Math.max(WMIN, DAY_LEN / 2) : DAY_LEN / 2;
  weatherAuto.dayNext = U.time.value + half;
}

/* =====================================================================
   14.5 程序化环境音（阶段15 · Web Audio 合成，零外部资源）
   三层：雨声（过滤白噪声循环，强度随 S.rain）／虫鸣（3 声道 4-5kHz
   正弦颤音，夜间+干燥时激活、立体声铺开）／壁炉（低频闷响 + 随机
   噼啪爆音调度器，随炉火 level/燃料/玩家距离）。
   首次点击/按键解锁（浏览器自动播放策略）；M 键静音；切后台挂起。
   ===================================================================== */
const AUDIO = {
  supported: !!(window.AudioContext || window.webkitAudioContext),
  ctx: null, master: null, noiseBuf: null,
  gain: { rain: null, cricket: null, fire: null },
  g: { rain: 0, cricket: 0, fire: 0 },      // JS 平滑后的当前层增益
  cricketV: [],                               // 每声道 { g, rate, burst, trillT, trillOn, burstT, burstOn }
  popNext: 0, muted: false,
};
window.__audio = AUDIO;
function audioUnlock(){
  if (!AUDIO.supported || AUDIO.ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    AUDIO.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = AUDIO.muted ? 0 : .5;
    master.connect(ctx.destination);
    AUDIO.master = master;
    const nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nbuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    AUDIO.noiseBuf = nbuf;
    /* --- 雨声：噪声 → 高通 300 → 低通 4200 → 增益 --- */
    const rain = ctx.createBufferSource(); rain.buffer = nbuf; rain.loop = true;
    const rh = ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 300;
    const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 4200;
    const rg = ctx.createGain(); rg.gain.value = 0;
    rain.connect(rh); rh.connect(rl); rl.connect(rg); rg.connect(master); rain.start();
    AUDIO.gain.rain = rg;
    /* --- 虫鸣：3 声道（4.15/4.48/4.83kHz），颤音/爆音门控由 JS 每帧写 gain（避开 Web Audio 参数钳制坑） --- */
    const cricks = ctx.createGain(); cricks.gain.value = 0; cricks.connect(master);
    AUDIO.gain.cricket = cricks;
    [[4150, -.6, 4.6, 1.9], [4480, 0, 3.7, 2.6], [4830, .55, 5.1, 2.2]].forEach(([f, pan, rate, burst]) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g);
      if (ctx.createStereoPanner){
        const p = ctx.createStereoPanner(); p.pan.value = pan;
        g.connect(p); p.connect(cricks);
      } else g.connect(cricks);
      o.start();
      AUDIO.cricketV.push({ g, rate, burst, trillT: 0, trillOn: false, burstT: Math.random() * burst, burstOn: true });
    });
    /* --- 壁炉：低频闷响（噪声低通 150）；噼啪爆音走 JS 调度器 --- */
    const fr = ctx.createBufferSource(); fr.buffer = nbuf; fr.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 150; fl.Q.value = .8;
    const fg = ctx.createGain(); fg.gain.value = 0;
    fr.connect(fl); fl.connect(fg); fg.connect(master); fr.start();
    AUDIO.gain.fire = fg;
    ctx.resume?.();
  } catch (err) {
    AUDIO.supported = false; AUDIO.ctx = null;
  }
}
function audioPop(){   // 壁炉噼啪：一小段噪声经高通后指数衰减
  const ctx = AUDIO.ctx;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = AUDIO.noiseBuf;
  src.playbackRate.value = .5 + Math.random() * 1.2;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass';
  hp.frequency.value = 2400 + Math.random() * 1400;
  const g = ctx.createGain();
  const dur = .04 + Math.random() * .1;
  g.gain.setValueAtTime(Math.max(.001, (.06 + Math.random() * .22) * AUDIO.g.fire), t);
  g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  src.connect(hp); hp.connect(g); g.connect(AUDIO.master);
  src.start(t, Math.random() * 1.5, dur + .02);
}
function updateAudio(dt){
  if (!AUDIO.ctx) return;
  /* 状态联动目标：雨 / 夜间干燥虫鸣 / 壁炉（炉火 × 燃料 × 距离） */
  const rainT = Math.pow(S.rain, 1.4) * .55;
  const nightK = 1 - Math.min(1, Math.max(0, (S.day - .25) / .35));
  const dryK = 1 - Math.min(1, Math.max(0, (S.rain - .2) / .4));
  const cricketT = nightK * dryK * .22;
  const fs = window.__fireState;
  const fireK = Math.min(1, fs.fuel / .18);
  const prox = FP.on ? Math.max(0, 1 - Math.hypot(FP.pos.x - 2.0, FP.pos.z + .78) / 7) : .18;
  const fireT = fs.on ? fs.level * fireK * prox * .8 : 0;
  const k = Math.min(1, dt * 1.6);
  AUDIO.g.rain += (rainT - AUDIO.g.rain) * k;
  AUDIO.g.cricket += (cricketT - AUDIO.g.cricket) * k;
  AUDIO.g.fire += (fireT - AUDIO.g.fire) * k;
  AUDIO.gain.rain.gain.value = AUDIO.g.rain;
  AUDIO.gain.cricket.gain.value = AUDIO.g.cricket;
  AUDIO.gain.fire.gain.value = AUDIO.g.fire * .3;
  /* 虫鸣颤音门控 */
  for (const v of AUDIO.cricketV){
    v.trillT += dt; v.burstT += dt;
    if (v.trillT > 1 / v.rate){ v.trillT -= 1 / v.rate; v.trillOn = !v.trillOn; }
    if (v.burstT > v.burst + 1.1){ v.burstT = 0; v.burstOn = !v.burstOn; v.burst = 1.6 + Math.random() * 1.6; }
    const on = AUDIO.g.cricket > .015 && v.burstOn;
    v.g.gain.value = on ? (v.trillOn ? .5 : .04) : 0;
  }
  /* 壁炉爆音调度（前瞻 0.12s，速率随火量自然稀疏） */
  if (AUDIO.g.fire > .02){
    if (AUDIO.popNext < AUDIO.ctx.currentTime + .12){
      audioPop();
      AUDIO.popNext = AUDIO.ctx.currentTime + .05 + Math.random() * (.3 - Math.min(.26, AUDIO.g.fire));
    }
  } else AUDIO.popNext = AUDIO.ctx.currentTime + .2;
}
function audioToggleMute(){
  if (!AUDIO.supported){ flashHint('此设备不支持 Web Audio'); return; }
  audioUnlock();
  if (!AUDIO.ctx) return;
  AUDIO.muted = !AUDIO.muted;
  AUDIO.master.gain.value = AUDIO.muted ? 0 : .5;
  flashHint(AUDIO.muted ? '环境音：<b>关</b>' : '环境音：<b>开</b>（雨声 / 虫鸣 / 壁炉）');
}
AUDIO.unlock = audioUnlock;   // 探针可直接解锁（页面路径靠首次交互）
/* 首次交互解锁（幂等：解锁后调用是零开销早退） */
addEventListener('pointerdown', audioUnlock);
addEventListener('keydown', audioUnlock);
document.addEventListener('visibilitychange', () => {
  if (!AUDIO.ctx) return;
  if (document.hidden) AUDIO.ctx.suspend?.();
  else AUDIO.ctx.resume?.();
});

/* =====================================================================
   15. 主循环
   ===================================================================== */
let frames = 0;

/* 自适应分辨率：带滞回的双阈值，不再来回抖；下限抬高，不再为帧率把画面压糊 */
let accMs = 0, accN = 0, hot = 0, cool = 0;
function applyPixelRatio(v){
  pr = Math.max(MIN_PR, Math.min(MAX_PR, v));
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);

  // 场景 RT / 深度纹理必须与 composer 同步，否则就是上采样糊
  const [w, h] = rtSize();
  sceneRT.setSize(w, h);
  depthTex.image.width = w; depthTex.image.height = h;
  depthTex.needsUpdate = true;

  // 锐化补偿：pr 越低补得越多，基础量只留一点点
  compositePass.uniforms.uTexel.value.set(1 / w, 1 / h);
  compositePass.uniforms.uStrength.value = Math.min(.62, .16 + Math.max(0, (1 / pr - 1) * 1.25));

  // 粒子点大小跟随像素比（旧版只在初始化时取一次，改分辨率后会失配）
  for (const m of [dustMat, fireMat, smokeMat, dripMat, flameMat]) {
    if (m && m.uniforms && m.uniforms.uPix) m.uniforms.uPix.value = pr;
  }
}
applyPixelRatio(pr);
window.__perf = {
  fps: 0, pr: () => pr, quality: QUALITY, samples: SAMPLES,
  sceneCalls: 0, totalCalls: 0, triangles: 0,
};

/* 帧率吃紧时优先降 MSAA 而不是继续压分辨率：保住结构清晰度比省几个像素更重要 */
function setMSAA(n){
  if (sceneRT.samples === n) return;
  sceneRT.samples = n;
  sceneRT.dispose();                 // three 会重建多重采样 framebuffer 与深度附件
  window.__perf.samples = n;
  scene.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m.alphaTest > 0) m.alphaToCoverage = n > 0;
  });
}

function adaptQuality(dtMs){
  accMs += dtMs; accN++;
  if (accN < 45) return;
  const avg = accMs / accN;
  accMs = 0; accN = 0;
  window.__perf.fps = Math.round(1000 / avg);
  if (FORCED_PR || QUALITY !== 'auto') return;     // 锁定档位不自适应
  if (avg > 24)      { hot++; cool = 0; }
  else if (avg < 15) { cool++; hot = 0; }
  else               { hot = 0; cool = 0; }

  if (hot >= 2) {
    if (pr > MIN_PR + .011)       { applyPixelRatio(pr - .08); }
    else if (sceneRT.samples > 2) { setMSAA(2); }
    else if (sceneRT.samples > 0) { setMSAA(0); }
    hot = 0;
  } else if (cool >= 3) {
    if (pr < MAX_PR - .011)             { applyPixelRatio(pr + .06); }
    else if (sceneRT.samples < SAMPLES) { setMSAA(Math.min(SAMPLES, sceneRT.samples === 0 ? 2 : 4)); }
    cool = 0;
  }
}

/* 页面切到后台时停掉整条渲染链，省电省 GPU；回来时丢弃累计时间避免大 dt 跳变。
   自动化测试（?nolock=1）不暂停，保证截图与 FPS 采样稳定。 */
const PAUSE_ON_HIDDEN = !NOLOCK;
let paused = false;
document.addEventListener('visibilitychange', () => {
  paused = PAUSE_ON_HIDDEN && document.hidden;
  if (!paused) clock.getDelta();
});

function loop(){
  if (paused) { requestAnimationFrame(loop); return; }
  const dt = Math.min(clock.getDelta(), .05);
  U.time.value += dt;
  if (CYCLE > 0) TARGET.day = .5 + .5 * Math.sin(U.time.value * Math.PI * 2 / CYCLE);
  else envTick();                    // 被动环境：昼夜轮番 + 随机天气（envoff 时内部冻结）
  renderer.info.reset();        // autoReset=false：按帧手动清零，统计才准

  applyState(dt);
  {
    // 门开合动画 + 壁炉炭火（开关渐变 level 联动炭火/聚光/填充/炊烟）
    const ds = window.__doorState;
    ds.open += (ds.target - ds.open) * Math.min(1, dt * 4.5);
    cabin.userData.door.rotation.y = 1.6 * ds.open;
    const fs = window.__fireState;
    fs.level += ((fs.on ? 1 : 0) - fs.level) * Math.min(1, dt * 2.2);
    /* 阶段15 燃料：满燃料烧约 2.5 分钟；燃尽自动熄火（可 E 添柴复燃） */
    if (fs.on){
      fs.fuel = Math.max(0, fs.fuel - dt / 150);
      if (fs.fuel <= 0){
        fs.on = false;
        if (!NOLOCK) flashHint('壁炉燃料烧尽，火灭了 —— 去采<b>柴火</b>（E）再回来添');
      }
    }
    const fuelK = Math.min(1, fs.fuel / .18);   // 燃料低时火焰先衰减（光/火苗/炭红联动）
    const flick = (.68 + .22*Math.sin(U.time.value*9.3) + .10*Math.sin(U.time.value*23.7)) * fs.level * (.35 + .65 * fuelK);
    cabin.userData.fireLight.intensity = 26 * flick;
    cabin.userData.fireGlow.intensity = 2.6 * flick;
    cabin.userData.coalMat.emissiveIntensity = .15 + .95*flick;
    // 火苗粒子跟随火势
    flameMat.uniforms.uLevel.value = fs.level * fuelK;
    flameFx.visible = fs.level > .03 && fuelK > .02;
  }
  updateRipples(dt);   // 水面涟漪扩散（点击生成，未激活零开销）
  updateFP(dt);
  updateFish(U.time.value);   // 鱼群巡游（确定性，无论是否钓鱼都在游；稀有鱼按条件现身）
  updateFishing(dt);          // 钓鱼状态机（idle 时零开销直接返回）
  updateForage(dt);           // 采集物重生 + 靠近提示
  updateAudio(dt);            // 程序化环境音（雨/虫鸣/壁炉，未解锁时零开销）
  if (!FP.on && !window.__lockCam) {
    orbit.update();
    /* 相机防陷入：环绕目标在屋内，不能用射线（会先命中自家墙）；
       改为点实体检测——相机陷入墙体/树干时沿目标方向步进拉出（叶层前景不参与） */
    if (camInsideSolid(camera.position)){
      const dir = _occDir.copy(camera.position).sub(orbit.target).normalize();
      for (let k = 0; k < 8 && camInsideSolid(camera.position); k++){
        camera.position.addScaledVector(dir, Math.min(1.2, camera.position.distanceTo(orbit.target) * .18));
      }
    }
  }

  sky.position.copy(camera.position);
  if (REFL_ON) renderReflection();
  if (window.__composerOff) {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  } else {
    // 先把场景画进带 MSAA + 深度的自有 target，再交给后期链
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);
    window.__perf.sceneCalls = renderer.info.render.calls;
    window.__perf.triangles = renderer.info.render.triangles;
    renderer.setRenderTarget(null);
    composer.render();
  }
  window.__perf.totalCalls = renderer.info.render.calls;

  if (frames > 40) adaptQuality(dt * 1000);

  if (++frames === 4){
    el.boot.classList.add('off');
    el.fade.classList.add('off');
    el.hint.classList.add('on');
    el.frame.classList.add('on');
  }
  if (frames === 30) window.__READY = true;

  requestAnimationFrame(loop);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyPixelRatio(pr);          // renderer / composer / sceneRT / uniforms 一处统一处理
});

const _occDir = new THREE.Vector3();
/* 相机是否陷入实体（屋体 AABB 含屋顶 / 树干圆柱）——只用于防穿模，不做遮挡拉进 */
function camInsideSolid(p){
  if (Math.abs(p.x) < FP_WX && Math.abs(p.z) < FP_WZ && p.y > .45 && p.y < WALL_TOP + 1.1) return true;
  for (const t of treeSpots){
    if (Math.hypot(p.x - t.x, p.z - t.z) < .45 * t.w + .18 &&
        p.y < terrainH(t.x, t.z) + t.h * t.w + 1.2) return true;
  }
  return false;
}

syncUI();
// 无条件初始化一次，让首帧就是正确的状态
S.day = TARGET.day; S.fog = TARGET.fog;
applyState(.016);
if (TARGET.view === 'fp') enterFP();   // ?view=fp：直接以第一人称启动（enterFP 内惰性触发人物加载）
loop();

/* 供截图测试用：旧脚本用的 gradePass / sharpenPass 名字指向合并后的 compositePass */
window.__scene = {
  scene, camera, renderer, S, TARGET, orbit, THREE, composer, bloom,
  gradePass: compositePass, sharpenPass: compositePass, compositePass,
  dofPass, resolvePass, sceneRT, depthTex,
  sky, skyUniforms, ridgeGroup, TEX,
  fp: FP, ripples, water, puddles, cabin,
  enterFP, leaveFP, initAvatar, ensureAvatar, syncAvatarPose,
  tryWaterAt, tryDoorAt, spawnRipple,
  /* 湖泊/钓鱼/天气调试导出：探针脚本断言用 */
  LAKE, WATER_Y, lakeEdge, pondDist, terrainH, terrainBase, inPond,
  weatherAuto, weatherStates: WEATHER_STATES, dayNightApply,
  fishing: window.__fishingState, fishSpots: window.__fishSpots, fishDexOpen: () => toggleDex(),
  /* 阶段15 导出：栈桥 / 条件稀有鱼 / 采集燃料 / 程序化环境音 */
  dock: DOCK, dockGroundY, fpGroundY, fpCollide,
  fishCond, rollFish, fishes, fishParams, fishKinds: FISH_KINDS,
  forage: FORAGE, collectForage, cookAtFire, forageNearest, toggleFire,
  audio: AUDIO,
  /* 阶段16 导出：小屋日志（天数/累计采集/点火/庆祝标志）+ 惰性人物 */
  journal: JOURNAL, journalToggle: () => toggleJournal(), journalMilestones,
};
