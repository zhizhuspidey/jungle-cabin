// 把 three.js 内联进 index.html，去掉 CDN 依赖
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HTML = 'D:/projects/jungle-cabin/index.html';
const BUNDLE = 'D:/projects/jungle-cabin/lib-bundle.js';
const BACKUP = 'D:/projects/jungle-cabin/index-cdn.html';

let html = readFileSync(HTML, 'utf8');
const bundle = readFileSync(BUNDLE, 'utf8');

if (!existsSync(BACKUP)) writeFileSync(BACKUP, html, 'utf8');

// 安全检查：bundle 里若出现 </script 会截断 HTML
if (bundle.includes('</script')) {
  console.error('⚠ bundle 内含 </script，需要转义处理');
  process.exit(1);
}

// 1) 去掉 importmap
const before = html.length;
html = html.replace(/[ \t]*<script type="importmap">[\s\S]*?<\/script>\s*\n/, '');
if (html.length === before) { console.error('⚠ 没找到 importmap'); process.exit(1); }

// 2) 去掉 ESM import 行
const importCount = (html.match(/^import .*$/gm) || []).length;
html = html.replace(/^import .*$/gm, '');
console.log(`移除 import 行: ${importCount}`);

// 3) 在 module 脚本前插入内联库，并在脚本开头解构
const destructure = `const { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass, OrbitControls, mergeGeometries } = window.__LIBS;\n`;
const marker = '<script type="module">';
if (!html.includes(marker)) { console.error('⚠ 没找到 module 脚本'); process.exit(1); }
const injected = `<script>/* three.js r160 + 用到的 addons，内联以便离线打开 */\n${bundle}\n</script>\n\n<script type="module">\n${destructure}`;
// 用函数替换，避免 bundle 里的 $& / $1 被当成占位符
html = html.replace(marker, () => injected);

// 4) 启动提示改成"本地加载失败"，不再是 CDN 文案
html = html.replace(/加载较慢或失败 · 需要联网从 CDN 取 three\.js<br>请检查网络后刷新页面/,
  '初始化失败 · 请用 Chrome / Edge 打开，并按 F12 看控制台报错');

writeFileSync(HTML, html, 'utf8');
console.log(`完成：${(before / 1024).toFixed(0)} KB → ${(html.length / 1024).toFixed(0)} KB`);