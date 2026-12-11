// 把伽罗人体与三段 Mixamo 动作 GLB 转成 base64，生成 data/avatar-assets.js
// （app.html 按文件名读取；离线构建时该文件内联进 index.html）
import { readFileSync, writeFileSync, statSync } from 'node:fs';

const HERO = 'D:/projects/new-york-city/data/models/hero';
const OUT = 'D:/projects/jungle-cabin/data/avatar-assets.js';

const b64 = (p) => readFileSync(p).toString('base64');

const body = b64(`${HERO}/galuo-hero-opt.glb`);
const idle = b64(`${HERO}/anim-idle.glb`);
const walk = b64(`${HERO}/anim-walk.glb`);
const run = b64(`${HERO}/anim-run.glb`);

const js = `/* 自动生成：node tools/make-avatar-embed.mjs —— 不要手改 */
/* 伽罗人体（galuo-hero-opt.glb，41.5k 三角面 / 178 关节 / 9 材质）+ Mixamo Idle/Walk/Run */
window.AVATAR_ASSETS = {
  body: "${body}",
  clips: { idle: "${idle}", walk: "${walk}", run: "${run}" }
};
`;
writeFileSync(OUT, js, 'utf8');

const kb = (s) => (s.length * 0.75 / 1024).toFixed(0);
console.log(`body ${kb(body)}KB(base64) | idle ${kb(idle)} | walk ${kb(walk)} | run ${kb(run)}`);
console.log(`输出 ${OUT} ${(statSync(OUT).size / 1024 / 1024).toFixed(2)} MB`);
