// 生成「优化前 + 同种子」对照页，供公平的 A/B 画质对比使用。
// 关键点：注入与新版完全相同的 mulberry32 种子流，并在纹理生成后重置，
// 这样旧版与新版树/叶/灌木/小屋的布局逐点一致，差异只来自渲染改动。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
let src = readFileSync(`${ROOT}/backup/app.html.bak`, 'utf8');
const bundle = readFileSync(`${ROOT}/lib-bundle.js`, 'utf8');
if (bundle.includes('</script')) throw new Error('bundle 含 </script，需转义');

// 1) 注入种子 PRNG（与 app.html 中定义逐字一致）
const anchor = "const NOLOCK = Q.has('nolock');";
const rng = `
const SEED = (Q.has('seed') ? (+Q.get('seed') >>> 0) : 0x1a2b3c4d) || 1;
let _rngState = SEED;
function R(){
  _rngState = (_rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(_rngState ^ (_rngState >>> 15), 1 | _rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}`;
if (!src.includes(anchor)) throw new Error('找不到 NOLOCK 锚点');
src = src.replace(anchor, anchor + rng);

// 2) 所有随机调用走 R()
src = src.replaceAll('Math.random()', 'R()');

// 3) 纹理生成后重置布局随机流
const texAnchor = `const TEX = {
  leaf: leafTexture(), fern: fernTexture(), dot: softDot(), bark: barkTexture(),
};`;
if (!src.includes(texAnchor)) throw new Error('找不到 TEX 锚点');
src = src.replace(texAnchor, texAnchor + '\n_rngState = SEED;');

// 4) 内联 three.js bundle，生成双击可开的离线对照页
src = src.replace(/[ \t]*<script type="importmap">[\s\S]*?<\/script>\s*\n/, '');
src = src.replace(/^import .*$/gm, '');
const destructure = 'const { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass, OrbitControls, mergeGeometries } = window.__LIBS;\n';
const injected = `<script>/* legacy + seeded */\n${bundle}\n</script>\n\n<script type="module">\n${destructure}`;
if (!src.includes('<script type="module">')) throw new Error('找不到 module 脚本');
src = src.replace('<script type="module">', () => injected);

mkdirSync(`${ROOT}/reports`, { recursive: true });
const out = `${ROOT}/reports/index-legacy.html`;
writeFileSync(out, src, 'utf8');
console.log(`生成 ${out}  (${(src.length / 1024).toFixed(0)} KB)`);
