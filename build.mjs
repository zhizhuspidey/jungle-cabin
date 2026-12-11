// 单一源文件 app.html（CDN 版，体积小、好改）
// 产物：index.html（预览面板用，需联网）+ index-offline.html（双击打开，离线可用）
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'D:/projects/jungle-cabin/app.html';
const BUNDLE = 'D:/projects/jungle-cabin/lib-bundle.js';

const src = readFileSync(SRC, 'utf8');
const bundle = readFileSync(BUNDLE, 'utf8');

if (bundle.includes('</script')) { console.error('bundle 含 </script，需转义'); process.exit(1); }

// 2) index-offline.html = 去掉 importmap，内联 bundle
let html = src.replace(/[ \t]*<script type="importmap">[\s\S]*?<\/script>\s*\n/, '');
const importCount = (html.match(/^import .*$/gm) || []).length;
html = html.replace(/^import .*$/gm, '');

// 2.5) 人物引擎与 base64 资源也内联（离线单文件 promise：不依赖 data/ 目录）。
// 阶段16 惰性加载：app.html 不再预置两个 <script src>，离线版改为内联注入在 canvas 之后
// （经典脚本随解析立即执行、定义 window.NYC_AVATAR / AVATAR_ASSETS 全局；解码仍由应用在
// 首次进入第一人称时触发 —— 纯观赏用户省下 5.6MB 二进制解码与 GLTF 解析）
const engineSrc = readFileSync('D:/projects/jungle-cabin/data/avatar-engine.js', 'utf8');
const assetsSrc = readFileSync('D:/projects/jungle-cabin/data/avatar-assets.js', 'utf8');
if (engineSrc.includes('</script') || assetsSrc.includes('</script')) {
  console.error('avatar 脚本含 </script，需转义'); process.exit(1);
}
if (!html.includes('<canvas id="app"></canvas>')) {
  console.error('app.html 缺少 <canvas id="app"></canvas>，无法内联人物脚本'); process.exit(1);
}
html = html.replace('<canvas id="app"></canvas>', () =>
  `<canvas id="app"></canvas>\n` +
  `<script>/* 人物引擎（内联以便离线打开） */\n${engineSrc}\n</script>\n` +
  `<script>/* 人物 base64 资源（内联以便离线打开；应用首进第一人称时才解码） */\n${assetsSrc}\n</script>`);

const destructure = 'const { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass, OrbitControls, GLTFLoader, mergeGeometries } = window.__LIBS;\n';
const marker = '<script type="module">';
const injected = `<script>/* three.js r160 + addons，内联以便离线打开 */\n${bundle}\n</script>\n\n<script type="module">\n${destructure}`;
// 必须用函数式替换：bundle 里的 $& 会被当成占位符
html = html.replace(marker, () => injected);
html = html.replace('加载较慢或失败 · 需要联网从 CDN 取 three.js<br>请检查网络后刷新页面',
  '初始化失败 · 请用 Chrome / Edge 打开，并按 F12 看控制台报错');

writeFileSync('D:/projects/jungle-cabin/index.html', html, 'utf8');      // 主交付：离线、秒开
writeFileSync('D:/projects/jungle-cabin/index-cdn.html', src, 'utf8');   // 备用：CDN 版

/* 产物校验：离线版必须去掉 importmap、内联库完整；CDN 版必须保留 importmap */
const problems = [];
if (importCount < 8)                       problems.push(`ESM import 行数异常：${importCount}`);
if (html.includes('type="importmap"'))     problems.push('离线版残留 importmap');
if (!html.includes('window.__LIBS'))       problems.push('离线版缺少内联库');
if (!html.includes('<script type="module">')) problems.push('离线版缺少 module 脚本');
if (!src.includes('type="importmap"'))     problems.push('CDN 版缺少 importmap');
if (problems.length) {
  console.error('构建校验失败：\n  ' + problems.join('\n  '));
  process.exit(1);
}

console.log(`源文件 ${(src.length/1024).toFixed(0)} KB | 移除 import ${importCount} 行`);
console.log(`index.html ${(html.length/1024).toFixed(0)} KB（离线） | index-cdn.html ${(src.length/1024).toFixed(0)} KB（CDN）`);
console.log('构建校验：PASS（离线版无外部依赖，CDN 版保留 importmap）');