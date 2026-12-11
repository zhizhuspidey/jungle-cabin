// A/B 对比报告：优化前（同种子 legacy）vs 优化后（final）
// 用法：node tools/compare.mjs   → 控制台表格 + reports/compare.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const ROOT = 'D:/projects/jungle-cabin';
const PA = `${ROOT}/reports/legacy.json`;
const PB = `${ROOT}/reports/final.json`;
if (!existsSync(PA) || !existsSync(PB)) {
  console.error('缺少报告：请先运行 npm run baseline 与 npm run verify');
  process.exit(1);
}
const A = JSON.parse(readFileSync(PA, 'utf8'));
const B = JSON.parse(readFileSync(PB, 'utf8'));
const g = (c, ...ks) => ks.reduce((o, k) => (o == null ? o : o[k]), c);
const fmt = (v, n = 2) => (typeof v === 'number' ? v.toFixed(n) : String(v ?? '-'));
const delta = (a, b) => (typeof a === 'number' && typeof b === 'number' && a !== 0
  ? `${((b - a) / a * 100) >= 0 ? '+' : ''}${((b - a) / a * 100).toFixed(1)}%` : '-');

const rows = B.cases.map(bc => {
  const ac = A.cases.find(c => c.name === bc.name) || {};
  return {
    name: bc.name,
    fps:      [g(ac, 'stat', 'fps'),      g(bc, 'stat', 'fps')],
    pr:       [g(ac, 'stat', 'pr'),       g(bc, 'stat', 'pr')],
    passes:   [g(ac, 'stat', 'passes'),   g(bc, 'stat', 'passes')],
    sceneCalls:[g(ac, 'stat', 'sceneCalls') ?? g(ac, 'stat', 'calls'), g(bc, 'stat', 'sceneCalls') ?? g(bc, 'stat', 'calls')],
    samples:  [g(ac, 'stat', 'sceneRT', 2) ?? 0, g(bc, 'stat', 'sceneRT', 2) ?? 0],
    edge:     [g(ac, 'metrics', 'subject', 'edge'),     g(bc, 'metrics', 'subject', 'edge')],
    structure:[g(ac, 'metrics', 'structure', 'edge'),   g(bc, 'metrics', 'structure', 'edge')],
    noise:    [g(ac, 'metrics', 'subject', 'noise'),    g(bc, 'metrics', 'subject', 'noise')],
    luma:     [g(ac, 'metrics', 'subject', 'luma'),     g(bc, 'metrics', 'subject', 'luma')],
    clip:     [g(ac, 'metrics', 'full', 'clipPct'),     g(bc, 'metrics', 'full', 'clipPct')],
    errors:   [(ac.errors || []).length, (bc.errors || []).length],
  };
});

const cols = [
  ['场景', 'name', null], ['FPS', 'fps', 0], ['像素比', 'pr', 2], ['后期pass', 'passes', 0],
  ['场景draw', 'sceneCalls', 0], ['MSAA', 'samples', 0],
  ['主体edge', 'edge', 2], ['结构struct', 'structure', 2], ['噪点noise', 'noise', 2],
  ['亮度luma', 'luma', 1], ['过曝%', 'clip', 2], ['报错', 'errors', 0],
];

console.log(`\n=== A/B：${A.tag}（优化前·同种子） → ${B.tag}（优化后） ===`);
console.log(`视口 ${B.viewport.join('x')} · 对照页 ${A.file} / ${B.file}\n`);
for (const [label, key, digits] of cols) {
  if (key === 'name') { console.log(label.padEnd(12) + rows.map(r => r.name.padStart(13)).join('')); continue; }
  const line = rows.map(r => {
    const [a, b] = r[key];
    return `${digits === null ? '' : ''}${fmt(a, digits)}→${fmt(b, digits)}`.padStart(13);
  }).join('');
  console.log(label.padEnd(12) + line);
}
console.log('\n变化率（优化后相对优化前）：');
for (const r of rows) {
  console.log(`  ${r.name.padEnd(12)} FPS ${delta(...r.fps).padStart(7)}  ` +
    `pass ${delta(...r.passes).padStart(7)}  struct ${delta(...r.structure).padStart(7)}  ` +
    `noise ${delta(...r.noise).padStart(7)}  luma ${delta(...r.luma).padStart(7)}  err ${r.errors[1]}`);
}

const verdict = {
  passesReduced: rows.every(r => r.passes[1] < r.passes[0]),
  msaaOn: rows.every(r => r.samples[1] > 0),
  noErrors: rows.every(r => r.errors[1] === 0),
  avgFps: [rows.reduce((s, r) => s + (r.fps[0] || 0), 0) / rows.length,
           rows.reduce((s, r) => s + (r.fps[1] || 0), 0) / rows.length],
  avgNoise: [rows.reduce((s, r) => s + (r.noise[0] || 0), 0) / rows.length,
             rows.reduce((s, r) => s + (r.noise[1] || 0), 0) / rows.length],
  avgStructure: [rows.reduce((s, r) => s + (r.structure[0] || 0), 0) / rows.length,
                 rows.reduce((s, r) => s + (r.structure[1] || 0), 0) / rows.length],
};
console.log(`\n平均 FPS ${fmt(verdict.avgFps[0], 1)} → ${fmt(verdict.avgFps[1], 1)} (${delta(...verdict.avgFps)})`);
console.log(`平均噪点 ${fmt(verdict.avgNoise[0], 1)} → ${fmt(verdict.avgNoise[1], 1)} (${delta(...verdict.avgNoise)})`);
console.log(`平均结构 ${fmt(verdict.avgStructure[0], 1)} → ${fmt(verdict.avgStructure[1], 1)} (${delta(...verdict.avgStructure)})`);
console.log(`pass 减少 ${verdict.passesReduced ? 'PASS' : 'FAIL'} · MSAA 生效 ${verdict.msaaOn ? 'PASS' : 'FAIL'} · 零报错 ${verdict.noErrors ? 'PASS' : 'FAIL'}`);

writeFileSync(`${ROOT}/reports/compare.json`, JSON.stringify({ a: A.tag, b: B.tag, rows, verdict }, null, 2), 'utf8');
console.log('\n报告：reports/compare.json');
