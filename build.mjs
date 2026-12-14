// 单一源文件 app.html（ESM 入口 + src/ 模块）
// 产物：index.html（离线单文件，内联 esbuild 打包产物 + lib-bundle）+ index-cdn.html（CDN 版，保留 importmap）
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import * as esbuild from 'esbuild';
import * as THREE from 'three';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = `${ROOT}/app.html`;
const BUNDLE = `${ROOT}/lib-bundle.js`;

const src = readFileSync(SRC, 'utf8');
const bundle = readFileSync(BUNDLE, 'utf8');

if (bundle.includes('</script')) { console.error('bundle 含 </script，需转义'); process.exit(1); }

const modMatch = src.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!modMatch) { console.error('app.html 缺少 <script type="module">'); process.exit(1); }
const modCode = modMatch[1];

const ADDON_MAP = {
  'three/addons/postprocessing/EffectComposer.js': 'EffectComposer',
  'three/addons/postprocessing/RenderPass.js': 'RenderPass',
  'three/addons/postprocessing/UnrealBloomPass.js': 'UnrealBloomPass',
  'three/addons/postprocessing/ShaderPass.js': 'ShaderPass',
  'three/addons/postprocessing/OutputPass.js': 'OutputPass',
  'three/addons/controls/OrbitControls.js': 'OrbitControls',
  'three/addons/loaders/GLTFLoader.js': 'GLTFLoader',
  'three/addons/utils/BufferGeometryUtils.js': 'mergeGeometries',
};

const threeExports = Object.keys(THREE).filter(k => k !== 'default');
const threeShim = [
  'const _T = window.__LIBS.THREE;',
  ...threeExports.map(k => `export const ${k} = _T.${k};`),
  'export default _T;',
].join('\n');

const offlineLibsPlugin = {
  name: 'offline-libs',
  setup(build) {
    build.onResolve({ filter: /^three(\/addons\/.*)?$/ }, args => ({
      path: args.path,
      namespace: 'offline-lib',
    }));
    build.onLoad({ filter: /.*/, namespace: 'offline-lib' }, args => {
      if (args.path === 'three') return { contents: threeShim, loader: 'js' };
      const sym = ADDON_MAP[args.path];
      if (!sym) throw new Error(`未收录的 three addon 路径：${args.path}`);
      return { contents: `export const ${sym} = window.__LIBS.${sym};`, loader: 'js' };
    });
  },
};

// 1) 离线版：将 app.html 的 module 脚本 + src/ 模块 + window.__LIBS shim 打包为单段内联脚本
const offlineRes = await esbuild.build({
  stdin: { contents: modCode, resolveDir: ROOT, sourcefile: 'app-entry.mjs', loader: 'js' },
  bundle: true,
  format: 'esm',
  write: false,
  plugins: [offlineLibsPlugin],
});
const offlineJs = offlineRes.outputFiles[0].text;
if (offlineJs.includes('</script')) { console.error('打包产物含 </script，需转义'); process.exit(1); }

// 2) CDN 版：将 ./src/* 内联打包，保留 three / three/addons/* 外部 import 与 importmap
const cdnRes = await esbuild.build({
  stdin: { contents: modCode, resolveDir: ROOT, sourcefile: 'app-entry.mjs', loader: 'js' },
  bundle: true,
  format: 'esm',
  external: ['three', 'three/addons/*'],
  write: false,
});
const cdnJs = cdnRes.outputFiles[0].text;
if (cdnJs.includes('</script')) { console.error('CDN 打包产物含 </script，需转义'); process.exit(1); }

// 组装 index.html（离线单文件）
let html = src.replace(/[ \t]*<script type="importmap">[\s\S]*?<\/script>\s*\n/, '');
const engineSrc = readFileSync(`${ROOT}/data/avatar-engine.js`, 'utf8');

// 人物模型资源为可选件：因版权原因不入库（见 NOTICE.md）。
// 缺失时构建照常成功，产物不含人物，首次进入第一人称自动退化为纯相机模式。
let assetsSrc = '';
try {
  assetsSrc = readFileSync(`${ROOT}/data/avatar-assets.js`, 'utf8');
} catch {
  console.warn('提示：未找到 data/avatar-assets.js，本次构建不含人物模型（第一人称将退化为纯相机模式）');
}

if (engineSrc.includes('</script') || assetsSrc.includes('</script')) {
  console.error('avatar 脚本含 </script，需转义'); process.exit(1);
}
if (!html.includes('<canvas id="app"></canvas>')) {
  console.error('app.html 缺少 <canvas id="app"></canvas>，无法内联人物脚本'); process.exit(1);
}
html = html.replace('<canvas id="app"></canvas>', () =>
  `<canvas id="app"></canvas>\n` +
  `<script>/* 人物引擎（内联以便离线打开） */\n${engineSrc}\n</script>\n` +
  (assetsSrc
    ? `<script>/* 人物 base64 资源（内联以便离线打开；应用首进第一人称时才解码） */\n${assetsSrc}\n</script>`
    : ''));

html = html.replace(
  /<script type="module">[\s\S]*?<\/script>/,
  () => `<script>/* three.js r160 + addons，内联以便离线打开 */\n${bundle}\n</script>\n\n<script type="module">\n${offlineJs}\n</script>`
);
html = html.replace('加载较慢或失败 · 需要联网从 CDN 取 three.js<br>请检查网络后刷新页面',
  '初始化失败 · 请用 Chrome / Edge 打开，并按 F12 看控制台报错');

// 组装 index-cdn.html（CDN 单文件）
const cdnHtml = src.replace(
  /<script type="module">[\s\S]*?<\/script>/,
  () => `<script type="module">\n${cdnJs}\n</script>`
);

writeFileSync(`${ROOT}/index.html`, html, 'utf8');
writeFileSync(`${ROOT}/index-cdn.html`, cdnHtml, 'utf8');

/* 产物校验 */
const cdnImports = (cdnJs.match(/^import\s/gm) || []).length;
const offlineImports = (offlineJs.match(/^import\s/gm) || []).length;
const problems = [];
if (offlineImports > 0)                     problems.push(`离线版残留 ${offlineImports} 行 import`);
if (html.includes('type="importmap"'))      problems.push('离线版残留 importmap');
if (!html.includes('window.__LIBS'))        problems.push('离线版缺少内联库');
if (!html.includes('<script type="module">')) problems.push('离线版缺少 module 脚本');
if (!cdnHtml.includes('type="importmap"'))  problems.push('CDN 版缺少 importmap');
if (cdnImports < 8)                         problems.push(`CDN 版 ESM import 行数异常：${cdnImports}`);
if (cdnJs.includes('./src/'))               problems.push('CDN 版残留未内联的 ./src/ 导入');
if (problems.length) {
  console.error('构建校验失败：\n  ' + problems.join('\n  '));
  process.exit(1);
}

console.log(`源文件 ${(src.length / 1024).toFixed(0)} KB | CDN 内联 ${(cdnHtml.length / 1024).toFixed(0)} KB | 离线 ${(html.length / 1024).toFixed(0)} KB`);
console.log('构建校验：PASS（离线版无外部依赖，CDN 版保留 importmap）');
