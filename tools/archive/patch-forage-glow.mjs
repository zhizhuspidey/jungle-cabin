// 阶段17 patch：用干净的光点高亮层替换草稿块（行 2590..2692）
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'D:/projects/jungle-cabin/app.html';
const L = readFileSync(P, 'utf8').split(/\r?\n/);
const a = 2589, b = 2691;
if (!L[a].startsWith('/* =') || !L[a + 1].includes('8.9') || !L[b].startsWith('}') || !L[b + 1].startsWith('function forageNearest')) {
  console.error('边界不符，拒绝写入'); process.exit(1);
}
const NEW = `/* =====================================================================
   8.9 采集物高亮（阶段17）：三类可采集物此前埋在草丛里，夜里几乎看不见。
   一个 Points 光点层搞定全部引导（1 次 draw call，不投影、不写深度）：
   · 颜色分类型：柴=琥珀 / 浆果=莓红 / 蘑菇=奶青，远处扫一眼就知道哪片林子有货；
   · 呼吸脉动 + 上下浮动，相位按物品错开，不会整片同步闪；
   · 距离淡出：>46m 消失（不糊地平线），<0.6m 淡出（不糊脸）；
   · 聚焦增强：走到 3.4m 内的那一件，光点放大 1.9 倍、亮度拉满
     （准星/提示/按 E 的「对象判定」共用 FORAGE.near，单一数据源）。
   白天压到 26% 亮度（不抢画面），夜里满亮——夜里才真正需要引导。
   光点位置只在有时序变化时写 attribute，静止时不产生 GPU 上行。 */
{
  const N = FORAGE.items.length;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const ph  = new Float32Array(N);
  const c = new THREE.Color();
  FORAGE.items.forEach((it, i) => {
    pos[i*3] = it.x; pos[i*3+1] = it.y + .58; pos[i*3+2] = it.z;   // 光点悬在物件上方
    c.setHex(FORAGE.glowCol[it.type]);
    col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
    ph[i] = D() * 6.283;              // 呼吸相位错开，避免整片同步闪
    it.glowPhase = ph[i];
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor',   new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aPhase',   new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: U.time, uMap: { value: TEX.dot },
      uPix:  { value: renderer.getPixelRatio() },
      uDay:  { value: 1 },      // 1 = 白天（压暗） 0 = 夜里（满亮）
      uGain: { value: 1 },      // 总开关（白天/雾/雨的综合衰减）
    },
    vertexShader: \`
      attribute vec3 aColor; attribute float aPhase;
      uniform float uTime, uPix, uDay, uGain;
      varying vec3 vC; varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime * 1.5 + aPhase) * .065;            // 上下浮动
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        float pulse = .58 + .42 * sin(uTime * 1.9 + aPhase);  // 呼吸
        // 聚焦不在这里做：聚焦物品单独用 FORAGE.hl.fPts 画一个放大光环（见下）
        float distK = smoothstep(46.0, 14.0, dist) * smoothstep(.35, 2.2, dist);
        gl_PointSize = uPix * (6.5 + 4.5 * pulse) * distK
                     * clamp(20.0 / max(dist, 1.0), .5, 2.0);
        vC = aColor;
        vA = pulse * distK * uGain * mix(.26, 1.0, 1.0 - uDay);
        if (gl_PointSize < .5) vA = 0.0;
      }\`,
    fragmentShader: \`
      uniform sampler2D uMap;
      varying vec3 vC; varying float vA;
      void main(){
        if (vA < .004) discard;
        vec4 t = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(vC, t.a * t.a * vA);   // 乘两次 = 光点更集中、边缘更软
      }\`
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  scene.add(pts);

  /* 聚焦光环：单独一个 Points（1 个点），贴在当前聚焦物品上方，放大并脉动。
     拆出来是因为「这一件」需要和整体一套完全不同的尺寸曲线，塞进同一个 attribute 会污染所有点。 */
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  const fMat = mat.clone();
  fMat.uniforms = THREE.UniformsUtils.clone(mat.uniforms);
  fMat.uniforms.uTime = U.time; fMat.uniforms.uMap = { value: TEX.dot };
  const fPts = new THREE.Points(fGeo, fMat);
  fPts.frustumCulled = false; fPts.renderOrder = 3; fPts.visible = false;
  scene.add(fPts);

  FORAGE.hl = { pts, mat, geo, fPts, fMat, fGeo };
}
`;
const out = [...L.slice(0, a), ...NEW.split('\n'), ...L.slice(b + 1)];
writeFileSync(P, out.join('\n'), 'utf8');
console.log('patched OK, lines', a + 1, '..', b + 1);
