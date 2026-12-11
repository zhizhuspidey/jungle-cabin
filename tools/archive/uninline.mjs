// 从离线单文件反向生成 CDN 版（预览面板用），并保留离线版
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'D:/projects/jungle-cabin/index.html';
const html = readFileSync(SRC, 'utf8');

const START = '<script>/* three.js r160';
const s = html.indexOf(START);
if (s < 0) { console.error('找不到内联库块'); process.exit(1); }
const e = html.indexOf('</script>', s) + '</script>'.length;

const importmap = `<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
} }
</script>`;

const imports = `import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';`;

let out = html.slice(0, s) + importmap + html.slice(e);

// 把解构行换回 import
const destruct = /const \{ THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass, OrbitControls, mergeGeometries \} = window\.__LIBS;\n/;
if (!destruct.test(out)) { console.error('找不到解构行'); process.exit(1); }
out = out.replace(destruct, imports + '\n');

// 启动提示恢复成联网说明
out = out.replace('初始化失败 · 请用 Chrome / Edge 打开，并按 F12 看控制台报错',
  '加载较慢或失败 · 需要联网从 CDN 取 three.js<br>请检查网络后刷新页面');

writeFileSync('D:/projects/jungle-cabin/index-cdn.html', out, 'utf8');
writeFileSync('D:/projects/jungle-cabin/index-offline.html', html, 'utf8');
writeFileSync('D:/projects/jungle-cabin/index.html', out, 'utf8');   // 默认给 CDN 版（预览面板可用）

console.log('CDN 版:', (out.length / 1024).toFixed(0), 'KB');
console.log('离线版:', (html.length / 1024).toFixed(0), 'KB');