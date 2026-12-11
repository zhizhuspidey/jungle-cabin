// 快速语法门：提取 app.html 的 module 脚本交给 esbuild 解析（不产出）
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const src = readFileSync('D:/projects/jungle-cabin/app.html', 'utf8');
const m = src.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!m){ console.error('未找到 module script'); process.exit(1); }
writeFileSync('D:/projects/jungle-cabin/app-module-check.mjs', m[1]);
const r = spawnSync('node', ['D:/projects/jungle-cabin/node_modules/esbuild/bin/esbuild',
  'D:/projects/jungle-cabin/app-module-check.mjs', '--bundle',
  '--external:three', '--external:three/addons', '--outfile=NUL'], { encoding: 'utf8' });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
process.exit(r.status);
