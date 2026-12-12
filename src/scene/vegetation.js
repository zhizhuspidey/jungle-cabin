import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rockProto } from './lakeAndDock.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* 局部随机流：新增几何细节专用，绝不消耗 R() / D()（布局流与装饰流序列必须逐点可比） */
let _vState = 0x2545f491;
function VL(){
  _vState = (_vState + 0x6D2B79F5) | 0;
  let t = Math.imul(_vState ^ (_vState >>> 15), 1 | _vState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const vrnd = (a, b) => a + VL() * (b - a);

/* 沿折线生成锥形管：平行输运标架 + 解析法线（接缝处不出现明暗断裂） */
function tubeAlong(pts, radii, radial, v0 = 0, v1 = 1) {
  const n = pts.length, row = radial + 1;
  const pos = [], nor = [], uv = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    if (i === 0) {
      N.set(1, 0, 0);
      if (Math.abs(T.x) > .9) N.set(0, 0, 1);
    }
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N);
    const t = i / (n - 1);
    for (let k = 0; k <= radial; k++) {
      const ang = k / radial * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = N.x * ca + B.x * sa, ny = N.y * ca + B.y * sa, nz = N.z * ca + B.z * sa;
      nor.push(nx, ny, nz);
      pos.push(pts[i].x + nx * radii[i], pts[i].y + ny * radii[i], pts[i].z + nz * radii[i]);
      uv.push(k / radial, v0 + (v1 - v0) * t);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* 树干原型：微弯主干 + 2~3 根二级分叉（单位高度 1，实例按 (w,h,w) 拉伸） */
function trunkProto(variant) {
  const parts = [];
  const N = 5, pts = [], radii = [];
  const bx = vrnd(.14, .30) * (variant === 1 ? -1 : 1), bz = vrnd(.10, .24);
  const p1 = vrnd(0, 6.28), p2 = vrnd(0, 6.28);
  const at = (t) => new THREE.Vector3(
    bx * (Math.sin(t * 2.7 + p1) - Math.sin(p1)),
    t,
    bz * (Math.sin(t * 3.3 + p2) - Math.sin(p2)));
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(at(t));
    radii.push((.40 - .24 * Math.pow(t, .85)) * (1 + .32 * Math.exp(-t * 13)));   // 根部外扩
  }
  parts.push(tubeAlong(pts, radii, 9, 0, 1));
  const NF = variant === 0 ? 2 : 3;
  for (let f = 0; f < NF; f++) {
    const t0 = vrnd(.40, .70), a = f / NF * Math.PI * 2 + vrnd(-.55, .55);
    const out = vrnd(.42, .72), up = vrnd(.15, .28);
    const o = at(t0), M = 3, fp = [], fr = [];
    for (let i = 0; i <= M; i++) {
      const s = i / M, e = Math.pow(s, .78);
      fp.push(new THREE.Vector3(
        o.x + Math.cos(a) * out * e,
        o.y + up * (.7 * s + .3 * s * s),
        o.z + Math.sin(a) * out * e));
      fr.push(.115 * (1 - s * .84));
    }
    /* 分叉的 v 区间与主干在分叉点对齐：风摆位移量在接合处连续 */
    parts.push(tubeAlong(fp, fr, 4, t0, Math.min(1, t0 + .28)));
  }
  const g = mergeGeometries(parts, false);
  disposeGeos(parts);
  return g;
}

/* 体积叶簇：n 片带弧度的叶卡绕球面分布，法线烘焙为球面径向（整团受光柔和），
   正反两面共用同一法线并各建一份绕序，FrontSide 下不翻转、不露背 */
function leafClusterProto(n, cardR, cardS, tilt) {
  const pos = [], nor = [], uv = [], idx = [];
  const NX = 1, NY = 2;
  const d = new THREE.Vector3(), nrm = new THREE.Vector3(), u = new THREE.Vector3(), r = new THREE.Vector3();
  const u2 = new THREE.Vector3(), r2 = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const y = 1 - (k + .5) / n * 1.35;                       // 顶部偏密
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const th = k * 2.39996 + vrnd(-.35, .35);
    d.set(Math.cos(th) * rad, y, Math.sin(th) * rad);
    nrm.set(d.x + vrnd(-1, 1) * tilt, d.y + vrnd(-.6, 1) * tilt, d.z + vrnd(-1, 1) * tilt).normalize();
    u.set(0, 1, 0).addScaledVector(nrm, -nrm.y);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0).addScaledVector(nrm, -nrm.x);
    u.normalize();
    r.crossVectors(u, nrm).normalize();
    const roll = vrnd(-.6, .6), cr = Math.cos(roll), sr = Math.sin(roll);
    u2.copy(u).multiplyScalar(cr).addScaledVector(r, sr);
    r2.copy(r).multiplyScalar(cr).addScaledVector(u, -sr);
    c.copy(d).multiplyScalar(cardR);
    const base = pos.length / 3;
    for (let j = 0; j <= NY; j++) {
      const v = j / NY, bulge = cardS * .26 * (1 - (2 * v - 1) ** 2);   // 沿法线外鼓成弧面
      for (let i = 0; i <= NX; i++) {
        const s = i / NX;
        p.copy(c).addScaledVector(r2, (s - .5) * cardS).addScaledVector(u2, (v - .5) * cardS).addScaledVector(nrm, bulge);
        pos.push(p.x, p.y, p.z);
        p.y += .12; p.normalize();                                     // 球面法线，略偏上
        nor.push(p.x, p.y, p.z);
        uv.push(s, v);
      }
    }
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const a = base + j * (NX + 1) + i, b = a + 1, cc = a + NX + 1, dd = cc + 1;
        idx.push(a, b, cc, b, dd, cc, a, cc, b, b, cc, dd);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* 交叉簇：n 片绕 Y 轴交叉的面片，顶部外倾带弧度；法线朝上偏置，正反两面同法线 */
function crossCardProto(n, w, h, bend, segs = 2) {
  const pos = [], nor = [], uv = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0), fn = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const th = k / n * Math.PI + vrnd(-.14, .14);
    const ca = Math.cos(th), sa = Math.sin(th);
    const base = pos.length / 3;
    for (let j = 0; j <= segs; j++) {
      const v = j / segs, out = bend * v * v, drop = -bend * .30 * v * v;
      for (let i = 0; i <= 1; i++) {
        const lx = (i - .5) * w;
        pos.push(lx * ca - out * sa, v * h + drop * h, lx * sa + out * ca);
        uv.push(i, v);
        fn.set(-sa, 0, ca).multiplyScalar(.35).addScaledVector(up, .9).normalize();
        nor.push(fn.x, fn.y, fn.z);
      }
    }
    for (let j = 0; j < segs; j++) {
      const a = base + j * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d, a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* 板根：贴干处高、向外陡降后贴地的弯曲肋条（局部 x=外展 0..1，y=高，z=半厚） */
function rootRibProto() {
  const N = 5, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const yT = Math.pow(1 - t, 1.75);                 // 脊线：贴干最高，向外凹形下滑
    const ht = (.30 * (1 - t * .74) + .05);            // 半厚：贴干厚、尖端薄
    const sd = Math.sin(t * Math.PI) * .10;            // 侧向微弯
    const yB = -.34, yM = yT * .42 + yB * .58;
    pos.push(t, yT, sd, t, yM, sd + ht * .62, t, yB, sd + ht, t, yB, sd - ht, t, yM, sd - ht * .62);
    uv.push(t * 1.3, 1, t * 1.3, .55, t * 1.3, 0, t * 1.3, 0, t * 1.3, .55);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 5, b = a + 5;
    for (let k = 0; k < 4; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* 倒木：树皮筒身 + 两端木心断面 + 断枝；实例沿轴向拉伸，断枝截面按 1/2.7 预压抵消拉伸 */
function fallLogProto() {
  const SQUASH = 1 / 2.7;
  const bodyParts = [new THREE.CylinderGeometry(.20, .26, 1, 9, 2, true)];
  for (let i = 0; i < 2; i++) {
    const a = vrnd(0, 6.28), y = vrnd(-.32, .32), len = vrnd(.18, .30);
    const s = new THREE.CylinderGeometry(.026, .044, len, 5, 1);
    s.translate(0, len / 2, 0); s.rotateZ(-Math.PI / 2); s.rotateY(a);
    s.scale(1, SQUASH, 1);
    s.translate(Math.cos(a) * .12, y, -Math.sin(a) * .12);
    bodyParts.push(s);
  }
  const body = mergeGeometries(bodyParts, false);
  disposeGeos(bodyParts);
  const capParts = [
    new THREE.CircleGeometry(.20, 12).rotateX(-Math.PI / 2).translate(0, .5, 0),
    new THREE.CircleGeometry(.26, 12).rotateX(Math.PI / 2).translate(0, -.5, 0),
  ];
  const caps = mergeGeometries(capParts, false);
  disposeGeos(capParts);
  const g = mergeGeometries([body, caps], true);   // 分组：0=树皮筒身 1=木心断面
  body.dispose(); caps.dispose();
  return g;
}

/* 地形法线（有限差分，不消耗任何随机流） */
function terrainNormal(x, z, out, terrainH) {
  const e = .35;
  out.set(terrainH(x - e, z) - terrainH(x + e, z), 2 * e, terrainH(x, z - e) - terrainH(x, z + e)).normalize();
  return out;
}

/* =====================================================================
   植被与细节层：乔木 / 树冠 / 叶卡 / 灌木 / 蕨 / 前景 / 树枝板根 / 草 / 落叶 / 蘑菇 / 垂藤 / 苔藓 / 野花 / 树桩 / 倒木
   严格保持 R() 与 D() 随机流调用顺序不变
   ===================================================================== */
export function buildVegetation({ world, TEX, inject, R, rnd, D, drnd, LAKE, lakeEdge, inPond, terrainH }) {
  /* --- 树 --- */
  const TRUNK_N = 54;
  const TRUNK_K = 3;
  const trunkMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.bark, bumpMap: TEX.barkBump, bumpScale: .055, color: 0x9a8f7d, roughness: .95, metalness: 0,
  }), { key: 'bark', sway: .022 });
  const trunkMeshes = [0, 1, 2].map((v) => {
    const im = new THREE.InstancedMesh(trunkProto(v), trunkMat, Math.ceil(TRUNK_N / TRUNK_K));
    im.castShadow = true; im.receiveShadow = true;
    return im;
  });

  const treeSpots = [];
  for (let i = 0; i < TRUNK_N; i++) {
    let x, z, tries = 0;
    do {
      const a = R() * Math.PI * 2, r = rnd(9, 78);
      x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
    } while ((Math.hypot(x, z - 11) < 6 || (z > 1 && Math.abs(x) < 8 && Math.hypot(x, z) < 24)) && tries < 40);
    if (inPond(x, z, 1.4)) {
      const dx = x - LAKE.x, dz = z - LAKE.z;
      const d = Math.hypot(dx, dz) || 1e-4;
      const e = lakeEdge(x, z) + 1.8;
      x = LAKE.x + dx / d * e;
      z = LAKE.z + dz / d * e;
    }
    const h = rnd(7, 15), w = rnd(.75, 1.5);
    treeSpots.push({ x, z, h, w, rot: R() * Math.PI * 2 });
  }
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    treeSpots.forEach((t, i) => {
      p.set(t.x, terrainH(t.x, t.z) - .3, t.z);
      q.setFromEuler(new THREE.Euler(0, t.rot, 0));
      sc.set(t.w, t.h, t.w);
      m.compose(p, q, sc);
      trunkMeshes[i % TRUNK_K].setMatrixAt((i / TRUNK_K) | 0, m);
    });
    for (const im of trunkMeshes) { im.instanceMatrix.needsUpdate = true; world.add(im); }
  }

  /* --- 树冠团（体积叶簇） --- */
  const CANOPY_N = 210, CP2_N = 260;
  /* 旧二十面体树冠的顶点扰动在此处消耗了 240 次 R()；按相同次数空转，
     后面叶卡/灌木的 R() 序列才不会错位（treeSpots 已在上方生成，不受影响） */
  {
    const old = new THREE.IcosahedronGeometry(1, 1);
    const burn = old.attributes.position.count;
    old.dispose();
    for (let i = 0; i < burn; i++) R();
  }
  const canopyMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.canopy, alphaTest: .38, side: THREE.FrontSide, roughness: .9, metalness: 0, color: 0x9cb46e,
  }), { key: 'canopy', sway: .06, weight: 'uv.y' });
  /* 大冠团与小冠团共用同一原型与材质，合并成 1 个 InstancedMesh（省一次 draw call） */
  const canopies = new THREE.InstancedMesh(leafClusterProto(6, .46, 1.32, .55), canopyMat, CANOPY_N + CP2_N);
  canopies.castShadow = true; canopies.receiveShadow = true;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < CANOPY_N; i++) {
      const t = treeSpots[i % treeSpots.length];
      const rr = rnd(0, 3.1);
      const px = t.x + Math.cos(rr) * rnd(0, 2.4);
      const pz = t.z + Math.sin(rr) * rnd(0, 2.4);
      const py = terrainH(t.x, t.z) + t.h * rnd(.62, 1.02);
      p.set(px, py, pz);
      q.setFromEuler(new THREE.Euler(rnd(0, 1), rnd(0, 6.3), rnd(0, 1)));
      const s = rnd(1.5, 3.3);
      sc.set(s, s * rnd(.65, .95), s);
      m.compose(p, q, sc);
      canopies.setMatrixAt(i, m);
      col.setHSL(rnd(.20, .29), rnd(.30, .48), rnd(.34, .58));
      canopies.setColorAt(i, col);
    }
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  }
  world.add(canopies);

  /* --- 叶卡 --- */
  const CARD_N = 1500;
  const cardGeo = new THREE.PlaneGeometry(1, 1);
  cardGeo.translate(0, .5, 0);
  const cardMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.leaf, transparent: false, alphaTest: .42, side: THREE.DoubleSide,
    roughness: .88, metalness: 0, color: 0xdfe8d2,
  }), { key: 'card', sway: .13, weight: 'uv.y' });
  const cards = new THREE.InstancedMesh(cardGeo, cardMat, CARD_N);
  cards.castShadow = false;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const colC = new THREE.Color();
    for (let i = 0; i < CARD_N; i++) {
      const t = treeSpots[(R() * treeSpots.length) | 0];
      const a = R() * Math.PI * 2, r = rnd(0, 3.6);
      const px = t.x + Math.cos(a) * r, pz = t.z + Math.sin(a) * r;
      const py = terrainH(t.x, t.z) + rnd(1.2, t.h * 1.05);
      p.set(px, py, pz);
      q.setFromEuler(new THREE.Euler(rnd(-.5, .5), rnd(0, 6.3), rnd(-.5, .5)));
      const s = rnd(.8, 2.1);
      sc.set(s, s * rnd(.8, 1.25), s);
      m.compose(p, q, sc); cards.setMatrixAt(i, m);
      colC.setHSL(rnd(.20, .30), rnd(.26, .50), rnd(.40, .66));
      cards.setColorAt(i, colC);
    }
    cards.instanceMatrix.needsUpdate = true;
    if (cards.instanceColor) cards.instanceColor.needsUpdate = true;
  }
  world.add(cards);

  /* --- 灌木层（3 面交叉弧形簇） --- */
  const BUSH_N = 620;
  const bushMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.leaf, alphaTest: .42, side: THREE.FrontSide, roughness: .9, color: 0xc8d8b8,
  }), { key: 'bush', sway: .07, weight: 'uv.y' });
  const bushes = new THREE.InstancedMesh(crossCardProto(3, 1, 1, .22), bushMat, BUSH_N);
  bushes.castShadow = false;
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < BUSH_N; i++) {
      const a = R() * Math.PI * 2, r = rnd(6, 46);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x, z - 9) < 6.2 || (z > 1 && Math.abs(x) < 5.5 && r < 21) || inPond(x, z, 1.0)) { i--; continue; }
      p.set(x, terrainH(x, z) - .1, z);
      q.setFromEuler(new THREE.Euler(rnd(-.2, .2), rnd(0, 6.3), rnd(-.2, .2)));
      const s = rnd(.7, 1.9);
      sc.set(s, s * rnd(.7, 1.2), s);
      m.compose(p, q, sc); bushes.setMatrixAt(i, m);
    }
    bushes.instanceMatrix.needsUpdate = true;
  }
  world.add(bushes);

  /* --- 蕨类（3 面交叉弧形簇） --- */
  const FERN_N = 300;
  const fernMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.fern, alphaTest: .40, side: THREE.FrontSide, roughness: .92, color: 0xcfdcbe,
  }), { key: 'fern', sway: .05, weight: 'uv.y' });
  const ferns = new THREE.InstancedMesh(crossCardProto(3, 1.5, 1.5, .30), fernMat, FERN_N);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < FERN_N; i++) {
      const a = R() * Math.PI * 2, r = rnd(4.5, 30);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (z > 2 && z < 17.5 && Math.abs(x) < 1.9 || inPond(x, z, .8)) { i--; continue; }
      p.set(x, terrainH(x, z) - .05, z);
      q.setFromEuler(new THREE.Euler(0, rnd(0, 6.3), 0));
      const s = rnd(.6, 1.5);
      sc.set(s, s, s);
      m.compose(p, q, sc); ferns.setMatrixAt(i, m);
    }
    ferns.instanceMatrix.needsUpdate = true;
  }
  world.add(ferns);

  /* --- 前景遮挡 --- */
  {
    const fgMat = inject(new THREE.MeshStandardMaterial({
      map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide,
      roughness: .95, color: 0x5c6f4c,
    }), { key: 'fg', sway: .04, weight: 'uv.y' });
    const spots = [
      [10.2, 1.5, 7.9, 2.6], [4.9, 1.1, 12.5, 2.4],
      [9.4, 2.9, 8.6, 2.2], [3.6, 2.6, 11.3, 2.0],
    ];
    const fg = new THREE.InstancedMesh(cardGeo, fgMat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    spots.forEach(([x, y, z, s], i) => {
      p.set(x, y, z);
      q.setFromEuler(new THREE.Euler(rnd(-.3, .3), rnd(0, 6.3), rnd(-.3, .3)));
      sc.set(s, s * rnd(.9, 1.2), s);
      m.compose(p, q, sc); fg.setMatrixAt(i, m);
    });
    fg.instanceMatrix.needsUpdate = true;
    world.add(fg);
  }

  /* --- 7.5 细节层：树枝 / 板根 / 小冠团 / 草丛 / 落叶 / 蘑菇 / 垂藤（全走 D() 流） --- */
  {
    const M = new THREE.Matrix4(), Qq = new THREE.Quaternion(), V = new THREE.Vector3(), P = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    const putColor = (im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };

    const BR_N = TRUNK_N * 3;
    const branchGeo = new THREE.CylinderGeometry(.026, .075, 1, 5, 1); branchGeo.translate(0, .5, 0);
    const branches = new THREE.InstancedMesh(branchGeo, trunkMat, BR_N);
    branches.castShadow = true;
    for (let i = 0; i < BR_N; i++) {
      const t = treeSpots[i % TRUNK_N];
      const a = D() * Math.PI * 2, tilt = drnd(.42, .90);
      const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt) * drnd(.55, 1.05), Math.sin(a) * Math.sin(tilt)).normalize();
      const len = drnd(1.8, 4.2) * (t.h / 11);
      P.set(t.x, terrainH(t.x, t.z) + t.h * drnd(.48, .90), t.z);
      Qq.setFromUnitVectors(UP, dir);
      V.set(t.w * drnd(.55, .95), len, t.w * drnd(.55, .95));
      M.compose(P, Qq, V); branches.setMatrixAt(i, M);
    }
    putColor(branches); world.add(branches);

    /* 板根：从树干约 0.9m 处向下向外扎入地面（terrainH - .15），按坡度剪切贴合地形 */
    const rootMat = inject(new THREE.MeshStandardMaterial({
      map: TEX.bark, bumpMap: TEX.barkBump, bumpScale: .055, color: 0x8d8270, roughness: .95, metalness: 0,
    }), { key: 'bark', sway: 0 });
    const RT_N = TRUNK_N * 4;
    const roots = new THREE.InstancedMesh(rootRibProto(), rootMat, RT_N);
    roots.castShadow = true;
    for (let i = 0; i < RT_N; i++) {
      const t = treeSpots[i % TRUNK_N];
      const a = (i / RT_N) * Math.PI * 2 + drnd(-.3, .3);
      const reach = drnd(.8, 1.7) * t.w;
      const lift = t.w * drnd(.7, 1.2);
      const bulk = t.w * drnd(.7, 1.2);
      const ca = Math.cos(a), sa = Math.sin(a);
      const bx = t.x + ca * .16, bz = t.z + sa * .16, by = terrainH(t.x, t.z) - .15;
      const k = (terrainH(bx + ca * reach, bz + sa * reach) - .15 - by) / reach;   // 尖端落到该处地面
      const sy = lift * .95, sz = bulk * .5;
      M.set(
        ca * reach, 0, -sa * sz, bx,
        k * reach, sy, 0, by,
        sa * reach, 0, ca * sz, bz,
        0, 0, 0, 1);
      roots.setMatrixAt(i, M);
    }
    putColor(roots); world.add(roots);

    /* 小冠团：并入 canopies 的实例尾部（索引 CANOPY_N 起），随机流与原来完全一致 */
    {
      const col = new THREE.Color();
      for (let i = 0; i < CP2_N; i++) {
        const t = treeSpots[(D() * TRUNK_N) | 0];
        const a = D() * Math.PI * 2, r = drnd(.9, 2.9);
        P.set(t.x + Math.cos(a) * r, terrainH(t.x, t.z) + t.h * drnd(.68, .98) + drnd(-.35, .45), t.z + Math.sin(a) * r);
        Qq.setFromEuler(new THREE.Euler(drnd(0, 1), drnd(0, 6.3), drnd(0, 1)));
        const s = drnd(.45, 1.25);
        V.set(s, s * drnd(.6, .95), s);
        M.compose(P, Qq, V); canopies.setMatrixAt(CANOPY_N + i, M);
        col.setHSL(drnd(.19, .28), drnd(.32, .52), drnd(.40, .64));
        canopies.setColorAt(CANOPY_N + i, col);
      }
      putColor(canopies);
    }

    const grassMat = inject(new THREE.MeshStandardMaterial({
      map: TEX.grass, alphaTest: .40, side: THREE.FrontSide, roughness: .95, color: 0xb9cf96,
    }), { key: 'grass', sway: .10, weight: 'uv.y' });
    const GRASS_N = 1100;
    /* 草实例最多：2 片交叉即可覆盖任意视角，把三角形与 alpha 过绘压在预算内 */
    const grasses = new THREE.InstancedMesh(crossCardProto(2, 1, 1, .26), grassMat, GRASS_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < GRASS_N; i++) {
        let x, z, tries = 0;
        do {
          const a = D() * Math.PI * 2, r = drnd(3.8, 54);
          x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
        } while ((Math.hypot(x, z) < 4.2 || (Math.abs(x) < 4.6 && z > -1 && z < 7.5) ||
          (z > 2 && z < 18 && Math.abs(x) < 2.0) || inPond(x, z, 1.0)) && tries < 12);
        P.set(x, terrainH(x, z) - .06, z);
        Qq.setFromEuler(new THREE.Euler(0, D() * Math.PI * 2, 0));
        const s = drnd(.42, 1.15);
        V.set(s * drnd(.7, 1.3), s, s);
        M.compose(P, Qq, V); grasses.setMatrixAt(i, M);
        col.setHSL(drnd(.20, .30), drnd(.30, .55), drnd(.34, .58));
        grasses.setColorAt(i, col);
      }
    }
    putColor(grasses); world.add(grasses);

    /* 落叶：不规则多叶 alpha 小簇，按地形法线贴坡 */
    const LIT_N = 460;
    const litGeo = new THREE.PlaneGeometry(.46, .46); litGeo.rotateX(-Math.PI / 2);
    const litter = new THREE.InstancedMesh(litGeo,
      new THREE.MeshStandardMaterial({
        map: TEX.litter, alphaTest: .45, color: 0xffffff, roughness: 1, side: THREE.DoubleSide,
      }), LIT_N);
    {
      const col = new THREE.Color();
      const nrm = new THREE.Vector3(), yawQ = new THREE.Quaternion();
      for (let i = 0; i < LIT_N; i++) {
        const a = D() * Math.PI * 2, r = drnd(3.5, 48);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (inPond(x, z, .8)) { i--; continue; }
        P.set(x, terrainH(x, z) + .03, z);
        Qq.setFromUnitVectors(UP, terrainNormal(x, z, nrm, terrainH));
        Qq.multiply(yawQ.setFromAxisAngle(UP, D() * Math.PI * 2));
        const s = drnd(.5, 1.7); V.set(s, 1, s);
        M.compose(P, Qq, V); litter.setMatrixAt(i, M);
        col.setHSL(D() < .55 ? drnd(.07, .11) : drnd(.20, .28), drnd(.18, .42), drnd(.20, .42));
        litter.setColorAt(i, col);
      }
    }
    putColor(litter); world.add(litter);

    /* 装饰蘑菇：矮胖圆顶伞盖的小簇（与 forageAssets 的高柄红底白斑可采蘑菇拉开辨识度） */
    const mushParts = [];
    const mushOne = (h, cr, x, z, tilt) => {
      mushParts.push(
        new THREE.CylinderGeometry(cr * .24, cr * .32, h, 5, 1, true).translate(0, h * .5, 0),
        new THREE.SphereGeometry(cr, 7, 4, 0, Math.PI * 2, 0, Math.PI * .46)
          .scale(1, .62, 1).translate(0, h * .86 - cr * .08, 0));
      const n = mushParts.length;
      for (let i = n - 2; i < n; i++) mushParts[i].rotateZ(tilt).translate(x, 0, z);
    };
    mushOne(.120, .092, 0, 0, 0);
    mushOne(.082, .062, .118, .052, -.22);
    mushOne(.064, .050, -.080, .090, .26);
    const mushGeo = mergeGeometries(mushParts, false);
    disposeGeos(mushParts);
    const MUSH_N = 72;
    const mush = new THREE.InstancedMesh(mushGeo,
      new THREE.MeshStandardMaterial({ color: 0xe8d8c0, roughness: .85 }), MUSH_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < MUSH_N; i++) {
        const a = D() * Math.PI * 2, r = drnd(4.5, 30);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (inPond(x, z, .7)) { i--; continue; }
        P.set(x, terrainH(x, z) - .01, z);
        Qq.setFromEuler(new THREE.Euler(0, D() * 6.283, 0));
        const s = drnd(.7, 1.6); V.set(s, s, s);
        M.compose(P, Qq, V); mush.setMatrixAt(i, M);
        col.setHSL(drnd(.02, .10), drnd(.25, .55), drnd(.45, .70));
        mush.setColorAt(i, col);
      }
    }
    putColor(mush); world.add(mush);

    const VINE_N = 30;
    const vineGeo = new THREE.CylinderGeometry(.012, .022, 1, 4); vineGeo.translate(0, -.5, 0);
    const vines = new THREE.InstancedMesh(vineGeo,
      new THREE.MeshStandardMaterial({ color: 0x3c4a2c, roughness: .95 }), VINE_N);
    const vineTop = [];
    for (let i = 0; i < VINE_N; i++) {
      const t = treeSpots[(D() * TRUNK_N) | 0];
      const a = D() * Math.PI * 2, r = drnd(1.2, 3.4);
      const len = drnd(1.8, 5.2);
      P.set(t.x + Math.cos(a) * r, terrainH(t.x, t.z) + t.h * drnd(.72, 1.0), t.z + Math.sin(a) * r);
      vineTop.push([P.x, P.y, P.z, len]);
      Qq.setFromEuler(new THREE.Euler(drnd(-.10, .10), D() * 6.283, drnd(-.10, .10)));
      V.set(1, len, 1); M.compose(P, Qq, V); vines.setMatrixAt(i, M);
    }
    putColor(vines); world.add(vines);

    const VL_N = VINE_N * 4;
    const vineLeaves = new THREE.InstancedMesh(cardGeo, cardMat, VL_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < VL_N; i++) {
        const [x, y, z, len] = vineTop[(i / 4) | 0];
        P.set(x + drnd(-.15, .15), y - len * drnd(.15, .95), z + drnd(-.15, .15));
        Qq.setFromEuler(new THREE.Euler(drnd(-.4, .4), D() * 6.283, drnd(-.4, .4)));
        const s = drnd(.28, .62); V.set(s, s * drnd(.8, 1.2), s);
        M.compose(P, Qq, V); vineLeaves.setMatrixAt(i, M);
        col.setHSL(drnd(.22, .30), drnd(.30, .50), drnd(.34, .54));
        vineLeaves.setColorAt(i, col);
      }
    }
    putColor(vineLeaves); world.add(vineLeaves);
  }

  /* --- 7.6 植被补充细节：苔藓 / 野花 / 树桩 / 倒木 --- */
  const FLOWER_N = 166;   // 睡莲花的 6 个槽位已改由 lakeAndDock 自行管理
  let flowers;
  {
    const M2 = new THREE.Matrix4(), Q2 = new THREE.Quaternion(), V2 = new THREE.Vector3(), P2 = new THREE.Vector3();
    const putC = (im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };

    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2b, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const MOSS_N = 46;   // 槽位数与实际写入数一致：不再有未初始化实例堆在原点
    const mossGeo = new THREE.IcosahedronGeometry(1, 0);
    {
      const p = mossGeo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .38);
      mossGeo.computeVertexNormals();
    }
    const moss = new THREE.InstancedMesh(mossGeo, mossMat, MOSS_N);
    for (let i = 0; i < MOSS_N; i++) {
      const t = treeSpots[(D() * TRUNK_N) | 0];
      const a = D() * Math.PI * 2, r = drnd(.3, .95) * t.w;
      P2.set(t.x + Math.cos(a) * r, terrainH(t.x, t.z) - .02, t.z + Math.sin(a) * r);
      Q2.setFromEuler(new THREE.Euler(drnd(-.2, .2), D() * 6.283, drnd(-.2, .2)));
      const s = drnd(.28, .58) * t.w;
      V2.set(s, s * .7, s);
      M2.compose(P2, Q2, V2);
      moss.setMatrixAt(i, M2);
    }
    putC(moss); world.add(moss);

    /* 野花：细茎 + 两片基叶 + 5 瓣花冠 + 花心（轻量合并体；顶点色只区分茎叶与花瓣，实例色染花冠） */
    const tintGeo = (geo, hex) => {
      const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo;
    };
    const blade = (w, l, lift, hex, yaw, y) => tintGeo(
      new THREE.CircleGeometry(1, 4).scale(w, l * .5, 1).translate(0, l * .5, 0)
        .rotateX(-Math.PI / 2 + lift).rotateY(yaw).translate(0, y, 0), hex);
    const STEM_H = .21;
    const flowerParts = [
      tintGeo(new THREE.CylinderGeometry(.0045, .006, STEM_H, 5, 1, true).translate(0, STEM_H * .5, 0), 0x8fd45e),
      blade(.030, .110, .30, 0x7cc24a, .55, .010),
      blade(.026, .095, .34, 0x86cc50, .55 + Math.PI, .014),
      tintGeo(new THREE.SphereGeometry(.014, 5, 3).scale(1, .7, 1).translate(0, STEM_H + .006, 0), 0xffe08a),
    ];
    for (let k = 0; k < 5; k++) flowerParts.push(blade(.026, .082, .42, 0xffffff, k * Math.PI * 2 / 5, STEM_H));
    const flowerGeo = mergeGeometries(flowerParts, false);
    disposeGeos(flowerParts);
    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: .8, side: THREE.DoubleSide, vertexColors: true,
    });
    flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < FLOWER_N; i++) {
        let x, z;
        for (let tries = 0; tries < 12; tries++) {
          const a = D() * Math.PI * 2, r = drnd(5, 40);
          x = Math.cos(a) * r; z = Math.sin(a) * r;
          if (!((Math.abs(x) < 4.6 && z > -1 && z < 8) || (z > 2 && z < 18 && Math.abs(x) < 2.0) ||
            inPond(x, z, .8) || Math.hypot(x, z - 9) < 6.2)) break;
        }
        P2.set(x, terrainH(x, z) - .01, z);
        Q2.setFromEuler(new THREE.Euler(0, D() * 6.283, 0));
        V2.set(1, 1, 1);
        M2.compose(P2, Q2, V2);
        flowers.setMatrixAt(i, M2);
        col.setHSL(drnd(.0, .10), drnd(.4, .7), drnd(.75, .92));
        flowers.setColorAt(i, col);
      }
    }
    putC(flowers); world.add(flowers);

    const STUMP_N = 4;
    const stumpGeo = new THREE.CylinderGeometry(.26, .32, .55, 8, 1).translate(0, .275, 0);
    {
      const p = stumpGeo.attributes.position;
      const cols = new Float32Array(p.count * 3).fill(1);
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > .5) { cols[i * 3] = .55; cols[i * 3 + 1] = .40; cols[i * 3 + 2] = .24; }
      }
      stumpGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    }
    const stumpMat = new THREE.MeshStandardMaterial({
      map: TEX.log, bumpMap: TEX.logBump, bumpScale: .045,
      color: 0xc0a57e, roughness: .92, vertexColors: true,
    });
    const stumps = new THREE.InstancedMesh(stumpGeo, stumpMat, STUMP_N);
    stumps.receiveShadow = true;
    {
      const defs = [[-5.2, 3.2], [5.6, 2.4], [-3.4, -4.5], [7.2, -1.5]];
      for (let i = 0; i < STUMP_N; i++) {
        const [sx, sz] = defs[i];
        const x = sx + drnd(-.4, .4), z = sz + drnd(-.4, .4);
        P2.set(x, terrainH(x, z) + .02, z);
        Q2.setFromEuler(new THREE.Euler(0, D() * 6.283, 0));
        const s = drnd(.8, 1.2);
        V2.set(s, s, s);
        M2.compose(P2, Q2, V2);
        stumps.setMatrixAt(i, M2);
      }
    }
    putC(stumps); world.add(stumps);

    const fallLogMat = new THREE.MeshStandardMaterial({
      map: TEX.bark, bumpMap: TEX.barkBump, bumpScale: .05, color: 0x8a7a62, roughness: .95,
    });
    const fallEndMat = new THREE.MeshStandardMaterial({ map: TEX.endgrain, color: 0xc9b08a, roughness: .94 });
    const FALL_N = 3;
    const fallLogs = new THREE.InstancedMesh(fallLogProto(), [fallLogMat, fallEndMat], FALL_N);
    fallLogs.receiveShadow = true;
    {
      const defs = [[-7.5, 5.5], [8.5, 2.0], [-6.0, -6.0]];
      for (let i = 0; i < FALL_N; i++) {
        const [fx, fz] = defs[i];
        const x = fx + drnd(-.5, .5), z = fz + drnd(-.5, .5);
        const len = drnd(2.2, 3.2);
        P2.set(x, terrainH(x, z) + .20, z);
        Q2.setFromEuler(new THREE.Euler(drnd(-.12, .12), D() * 6.283, Math.PI / 2 + drnd(-.1, .1)));
        V2.set(1, len, 1);   // 长度沿圆柱自身轴向：倒木恢复水平（此前误把 len 放在径向）
        M2.compose(P2, Q2, V2);
        fallLogs.setMatrixAt(i, M2);
      }
    }
    putC(fallLogs); world.add(fallLogs);
  }

  /* reflKeep：轻量化倒影里直接画树冠团（带透明贴图）；reflBake：树干与木屋一起烘进倒影代理网格 */
  return { treeSpots, FLOWER_N, flowers, reflKeep: [canopies], reflBake: trunkMeshes };
}

/* 散落山石：在岸石之后、栈桥/采集物之前调用以保持 D() 序列 */
export function buildScatteredRocks({ scene, MAT, D, drnd, inPond, terrainH }) {
  const ROCK_N = 46;
  const rocks = new THREE.InstancedMesh(rockProto(1, 0x5eed21), MAT.mossRock, ROCK_N);
  rocks.castShadow = true; rocks.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < ROCK_N; i++) {
    let x, z, tries = 0;
    do {
      const a = D() * Math.PI * 2, r = drnd(7, 52);
      x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
    } while ((inPond(x, z, 1.2) || (Math.abs(x) < 4.8 && z > -1 && z < 8.5) ||
      (z > 2 && z < 18 && Math.abs(x) < 2.2) || Math.hypot(x, z - 9) < 6.5) && tries < 12);
    p.set(x, terrainH(x, z) + .04, z);
    q.setFromEuler(new THREE.Euler(D() * 6.283, D() * 6.283, D() * 6.283));
    const sc = drnd(.25, .7);
    s.set(sc, sc * drnd(.5, .8), sc * drnd(.7, 1.0));
    m.compose(p, q, s);
    rocks.setMatrixAt(i, m);
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);
}
