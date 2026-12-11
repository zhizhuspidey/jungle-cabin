// 临时脚本：用第九阶段源码备份构建对照页（审计 draw call 增量用，跑完可删）
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync('D:/projects/jungle-cabin/backup/app.html.phase10-bak', 'utf8');
const bundle = readFileSync('D:/projects/jungle-cabin/lib-bundle.js', 'utf8');
let html = src.replace(/[ \t]*<script type="importmap">[\s\S]*?<\/script>\s*\n/, '');
html = html.replace(/^import .*$/gm, '');
const destructure = 'const { THREE, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass, OrbitControls, mergeGeometries } = window.__LIBS;\n';
const injected = '<script>/* inline */\n' + bundle + '</script>\n\n<script type="module">\n' + destructure;
html = html.replace('<script type="module">', () => injected);
writeFileSync('D:/projects/jungle-cabin/reports/index-pre10.html', html, 'utf8');
console.log('built', (html.length / 1024).toFixed(0), 'KB');
