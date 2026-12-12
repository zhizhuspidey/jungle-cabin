import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* =====================================================================
   小屋户外道具：柴堆 / 木桶 / 门廊长凳 / 镂空锻铁油灯 / 脚垫 / 踏石小径
   （门边灯笼为第 1 批成果，本文件内原样保留）
   ===================================================================== */

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* 局部随机流（mulberry32）：新增零件的抖动只用它，绝不消耗 app.html 的 R()/D()/drnd() */
function makeLocalRandom(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ExtrudeGeometry 是非索引几何：补一个顺序索引，才能与 Box/Cylinder 一起进静态合并 */
function toIndexed(geo) {
  const n = geo.attributes.position.count, idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  geo.setIndex(idx);
  return geo;
}

/* 按主法线做平面投影 UV（单位：米 / tile）：板条顺着长边走 */
function planarUV(geo, tile, uOff = 0, vOff = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getZ(i); v = p.getX(i); }
    else if (az >= ax) { u = p.getY(i); v = p.getX(i); }
    else { u = p.getZ(i); v = p.getY(i); }
    uv.setXY(i, (u + uOff) / tile, (v + vOff) / tile);
  }
  uv.needsUpdate = true;
  return geo;
}

/* 倒角厚板：w×d 平面轮廓、厚 t、四周 45° 倒角 c，底面落在 y=0 */
function chamferSlab(w, t, d, c) {
  const hw = w / 2, hd = d / 2;
  const sh = new THREE.Shape();
  sh.moveTo(-hw, -hd); sh.lineTo(hw, -hd); sh.lineTo(hw, hd); sh.lineTo(-hw, hd); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: t - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelOffset: -c,
    bevelSegments: 1, curveSegments: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, c, 0);
  return toIndexed(g);
}

const UP = new THREE.Vector3(0, 1, 0);

/* 沿 a→b 的方料：截面 w×d，长轴对准 a→b */
function beam(w, d, a, b) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

export function buildCabinProps({ cabin, MAT, HX, HZ, rnd, D, drnd, terrainH }) {
  const LR = makeLocalRandom(0x0c0ffee1);
  const lrnd = (a, b) => a + LR() * (b - a);
  const log = [], endGrain = [], plank = [], dark = [], metal = [], slab = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  /* =====================================================================
     柴堆：贴地（terrainH）+ 两端防滚木支架 + 劈开半圆木层 + 树桩与斜插切斧
     锚点 (-HX-1.45, HZ+.75)、碰撞半径 .95：新增零件全部落在半径 .9 以内
     ===================================================================== */
  const FIRE_X = -HX - 1.45, FIRE_Z = HZ + .75;
  const FY = terrainH(FIRE_X, FIRE_Z);
  const pileLog = [], pileEnd = [];
  for (let i = 0; i < 9; i++) {
    const jx = rnd(-.05, .05);                                   // ← R() 序列：必须保持 9 次、顺序不变
    const y = .12 + Math.floor(i / 3) * .20, z = (i % 3) * .22 - .22;
    pileLog.push(new THREE.CylinderGeometry(.10, .11, 1.0, 7).rotateZ(Math.PI / 2).translate(jx, y, z));
    for (const sgn of [-1, 1])
      pileEnd.push(new THREE.CircleGeometry(.105, 10).rotateY(sgn * Math.PI / 2).translate(jx + sgn * .502, y, z));
  }
  /* 堆顶：两截圆木 + 两片劈开的半圆木（平口朝上，露出新劈的木面），统一压在堆顶 .625 上 */
  for (let i = 0; i < 4; i++) {
    const split = i % 2 === 1, ry = .4 + i * .5;
    const px = FIRE_X + Math.sin(i * 1.3) * .22, pz = FIRE_Z + Math.cos(i * 1.3) * .18;
    if (split) {
      /* 半圆木的几何原点在平口面上：平口落在 .703，圆弧朝下正好贴住堆顶 */
      const py = FY + .703;
      const g = new THREE.CylinderGeometry(.078, .078, .86, 6, 1, false, Math.PI, Math.PI)
        .rotateZ(Math.PI / 2).rotateY(ry).translate(px, py, pz);
      log.push(g);
      plank.push(new THREE.PlaneGeometry(.86, .156).rotateX(-Math.PI / 2).rotateY(ry).translate(px, py, pz));
    } else {
      log.push(new THREE.CylinderGeometry(.075, .085, .86, 6)
        .rotateZ(Math.PI / 2).rotateY(ry).translate(px, FY + .705, pz));
    }
  }
  /* 防滚木支架：两端各打两根木桩 + 一道挡木横档 */
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1])
      pileLog.push(new THREE.CylinderGeometry(.030, .038, .56, 6).translate(sx * .545, .23, sz * .27));
    pileLog.push(new THREE.BoxGeometry(.045, .05, .62).translate(sx * .545, .095, 0));
  }
  const fire = new THREE.Group();
  fire.position.set(FIRE_X, FY, FIRE_Z);
  fire.rotation.y = .3;
  cabin.add(fire);
  const addMergedTo = (parent, geos, mat) => {
    if (!geos.length) return;
    parent.add(new THREE.Mesh(mergeGeometries(geos, false), mat));
    disposeGeos(geos);
  };
  addMergedTo(fire, pileLog, MAT.log);
  addMergedTo(fire, pileEnd, MAT.endgrain);

  /* 劈柴树桩 + 斜插的切斧 */
  const ST_X = FIRE_X - .04, ST_Z = FIRE_Z + .72;
  const SY = terrainH(ST_X, ST_Z), ST_H = .40;
  log.push(new THREE.CylinderGeometry(.19, .215, ST_H + .04, 10).translate(ST_X, SY + (ST_H - .04) / 2, ST_Z));
  endGrain.push(new THREE.CircleGeometry(.19, 10).rotateX(-Math.PI / 2).translate(ST_X, SY + ST_H, ST_Z));
  {
    const eye = V(ST_X + .03, SY + ST_H + .02, ST_Z - .02);
    const h = V(.52, .70, -.30).normalize();                       // 斧柄方向
    const b = V(0, -1, 0).addScaledVector(h, h.y).normalize();    // 斧刃方向（垂直于柄、指向木桩）
    const t = new THREE.Vector3().crossVectors(b, h);              // 右手系：b×h，保证基底行列式为正
    const head = new THREE.BoxGeometry(.17, .10, .028)
      .applyMatrix4(new THREE.Matrix4().makeBasis(b, h, t))
      .translate(eye.x + b.x * .055, eye.y + b.y * .055, eye.z + b.z * .055);
    const handle = new THREE.CylinderGeometry(.016, .020, .60, 6)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, h))
      .translate(eye.x + h.x * .29, eye.y + h.y * .29, eye.z + h.z * .29);
    metal.push(head); dark.push(handle);
  }

  /* =====================================================================
     木桶：LatheGeometry 中腹鼓肚桶身 + 四道铁箍（上下各一道带铆钉）+ 凹陷顶盖与桶塞
     ===================================================================== */
  const barrel = (x, z) => {
    const base = .64, H = .78, R0 = .285, RB = .36;
    const rr = (y) => R0 + (RB - R0) * Math.sin(Math.PI * y / H);
    const prof = [];
    for (let i = 0; i <= 8; i++) { const y = H * i / 8; prof.push(new THREE.Vector2(rr(y), y)); }
    prof.push(new THREE.Vector2(R0 - .03, H), new THREE.Vector2(R0 - .03, H - .045), new THREE.Vector2(0, H - .045));
    const body = new THREE.LatheGeometry(prof, 16);
    const uv = body.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * 3);   // 贴图横向重复 3 次 = 12 条桶板
    plank.push(body.translate(x, base, z));
    for (const hy of [.09, .19, .59, .69])
      metal.push(new THREE.TorusGeometry(rr(hy) + .006, .015, 6, 20).rotateX(Math.PI / 2).translate(x, base + hy, z));
    for (const hy of [.09, .69]) for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + .3, r = rr(hy) + .020;
      metal.push(new THREE.SphereGeometry(.014, 6, 4).translate(x + Math.cos(a) * r, base + hy, z + Math.sin(a) * r));
    }
    dark.push(new THREE.CylinderGeometry(.035, .035, .05, 8).translate(x + .13, base + H - .045 + .02, z + .09));
  };
  barrel(-3.5, 5.5);
  barrel(-2.7, 5.5);

  /* =====================================================================
     门廊长凳：倒角厚木坐板 + A 字斜撑木腿 + 卯榫端头
     ===================================================================== */
  const BX = HX + 1.75, BZ = HZ + 1.0;
  const bGY = terrainH(BX, BZ);
  const SEAT_TOP = bGY + .56, SEAT_T = .09;              // 坐高与旧版一致（坐姿眼高 1.32 + terrainH 依赖它）
  plank.push(planarUV(chamferSlab(1.7, SEAT_T, .42, .014), 1.2).translate(BX, SEAT_TOP - SEAT_T, BZ));
  for (const sx of [-1, 1]) {
    const lx = BX + sx * .62, topY = SEAT_TOP - SEAT_T + .012;
    for (const sz of [-1, 1]) {
      const fz = BZ + sz * .20, footY = Math.min(terrainH(lx, fz), bGY) - .04;
      dark.push(beam(.06, .075, V(lx, footY, fz), V(lx, topY, BZ + sz * .045)));
      dark.push(new THREE.BoxGeometry(.052, .034, .052).translate(lx, SEAT_TOP + .006, BZ + sz * .045));   // 卯榫出头
    }
    dark.push(new THREE.BoxGeometry(.05, .055, .34).translate(lx, bGY + .19, BZ));                        // A 字横档
  }
  dark.push(new THREE.BoxGeometry(1.19, .05, .055).translate(BX, bGY + .19, BZ));                          // 纵向拉档

  /* 门前脚垫：编织草垫 + 厚包边（底面 .6405 压在门廊垫板上） */
  const matpad = new THREE.Mesh(new THREE.BoxGeometry(1.05, .03, .52), MAT.woven);
  matpad.position.set(0, .655, HZ + .50);
  cabin.add(matpad);
  for (const [w, d, dx, dz] of [[1.15, .05, 0, -.285], [1.15, .05, 0, .285], [.05, .52, -.55, 0], [.05, .52, .55, 0]])
    dark.push(new THREE.BoxGeometry(w, .045, d).translate(dx, .6625, HZ + .50 + dz));

  /* =====================================================================
     踏石小径：不规则多边形挤出 + 倒角的扁平自然石板，随地形坡度倾斜
     （每块严格保持 drnd(-.22,.22) → drnd(.42,.56) → drnd(.44,.60) → D() → drnd(.72,.95) 的调用顺序）
     ===================================================================== */
  const N_UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
  for (let i = 0; i < 9; i++) {
    const zz = HZ + 3.4 + i * 1.55;
    const xx = (i % 2 ? .32 : -.28) + drnd(-.22, .22);
    const r1 = drnd(.42, .56), r2 = drnd(.44, .60);
    const rot = D() * Math.PI;
    const sz = drnd(.72, .95);
    const N = 7 + ((lrnd(0, 3)) | 0);
    const sh = new THREE.Shape();
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2 + lrnd(-.16, .16), r = r1 + (r2 - r1) * lrnd(0, 1);
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (k) sh.lineTo(px, py); else sh.moveTo(px, py);
    }
    sh.closePath();
    const g = toIndexed(new THREE.ExtrudeGeometry(sh, {
      depth: .05, bevelEnabled: true, bevelThickness: .025, bevelSize: .035, bevelOffset: -.035,
      bevelSegments: 2, curveSegments: 1,
    }));
    g.rotateX(-Math.PI / 2).translate(0, .025, 0);            // 轮廓落到 XZ，厚度沿 +Y，底面 y=0
    planarUV(g, 1.2);
    g.scale(1, 1, sz).rotateY(rot);
    const gy = terrainH(xx, zz), e = .4;
    const gx = THREE.MathUtils.clamp((terrainH(xx + e, zz) - terrainH(xx - e, zz)) / (2 * e), -.5, .5);
    const gz = THREE.MathUtils.clamp((terrainH(xx, zz + e) - terrainH(xx, zz - e)) / (2 * e), -.5, .5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(N_UP, nrm.set(-gx, 1, -gz).normalize()));
    slab.push(g.translate(xx, gy - .014, zz));
  }

  addMergedTo(cabin, log, MAT.log);
  addMergedTo(cabin, endGrain, MAT.endgrain);
  addMergedTo(cabin, plank, MAT.plank);
  addMergedTo(cabin, dark, MAT.logDk);
  addMergedTo(cabin, metal, MAT.metal);
  addMergedTo(cabin, slab, MAT.slab);

  /* 门边长明灯：镂空锻铁油灯（第 1 批成果，原样保留） */
  const LX = .95, LY = 2.36, LZ = HZ + .38;
  const iron = (geo) => { const m = new THREE.Mesh(geo, MAT.metal); cabin.add(m); return m; };

  iron(new THREE.BoxGeometry(.11, .26, .03)).position.set(LX, 2.50, HZ + .016);
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(LX, 2.50, HZ + .02),
    new THREE.Vector3(LX, 2.55, HZ + .11),
    new THREE.Vector3(LX, 2.69, HZ + .24),
    new THREE.Vector3(LX, 2.84, HZ + .34),
    new THREE.Vector3(LX, 2.905, LZ),
  ]);
  iron(new THREE.TubeGeometry(armCurve, 20, .014, 6, false));
  const curl = iron(new THREE.TorusGeometry(.052, .009, 6, 16, Math.PI * 1.6));
  curl.position.set(LX, 2.43, HZ + .075); curl.rotation.y = Math.PI / 2;

  for (let i = 0; i < 4; i++) {
    const link = iron(new THREE.TorusGeometry(.020, .0052, 6, 10));
    link.position.set(LX, 2.868 - i * .034, LZ);
    link.rotation.y = (i % 2) * Math.PI / 2;
    link.scale.set(1, 1.3, 1);
  }

  iron(new THREE.BoxGeometry(.27, .034, .27)).position.set(LX, LY - .165, LZ);
  for (const dx of [-.115, .115]) for (const dz of [-.115, .115])
    iron(new THREE.BoxGeometry(.020, .30, .020)).position.set(LX + dx, LY, LZ + dz);
  iron(new THREE.BoxGeometry(.27, .028, .27)).position.set(LX, LY + .16, LZ);
  const lcap = iron(new THREE.ConeGeometry(.205, .12, 4)); lcap.position.set(LX, LY + .234, LZ); lcap.rotation.y = Math.PI / 4;
  iron(new THREE.CylinderGeometry(.030, .046, .055, 8)).position.set(LX, LY + .32, LZ);
  iron(new THREE.CylinderGeometry(.050, .050, .012, 8)).position.set(LX, LY + .353, LZ);
  iron(new THREE.TorusGeometry(.024, .006, 6, 12)).position.set(LX, LY + .378, LZ);
  iron(new THREE.CylinderGeometry(.052, .036, .05, 10)).position.set(LX, LY - .12, LZ);

  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xffd9a0, transparent: true, opacity: .24, roughness: .05, metalness: 0,
    side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
    emissive: new THREE.Color('#ffb14e'), emissiveIntensity: 0,
  });
  const shade = new THREE.Mesh(new THREE.BoxGeometry(.205, .29, .205), shadeMat);
  shade.position.set(LX, LY, LZ);
  shade.userData.keep = true; shade.userData.noCast = true;
  cabin.add(shade);
  cabin.userData.shadeMat = shadeMat;

  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.036, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: new THREE.Color('#ffb14e'), emissiveIntensity: 0 }));
  bulb.scale.set(1, 1.75, 1);
  bulb.position.set(LX, LY - .03, LZ);
  bulb.userData.keep = true; bulb.userData.noCast = true;
  cabin.add(bulb);
  cabin.userData.bulb = bulb;
  cabin.userData.lanternPos = new THREE.Vector3(LX, LY, LZ);

  /* 长凳交互代理盒：上沿盖住坐板（bGY + .54），起身点仍在 x = BX - .9 */
  const seatC = new THREE.Mesh(new THREE.BoxGeometry(1.5, .30, .44), new THREE.MeshBasicMaterial());
  seatC.position.set(BX, bGY + .50, BZ);
  seatC.visible = false;
  seatC.userData.keep = true;
  seatC.userData.tag = 'seatC';
  cabin.add(seatC);
}
