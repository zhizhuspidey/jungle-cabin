import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* =====================================================================
   小屋建筑主体：石基 / 圆木墙 / 门窗 / 屋顶 / 天沟落水管 / 烟囱 / 前廊
   ===================================================================== */
export function buildCabinStructure({ cabin, MAT }) {
  const W_W = 7.2, W_D = 6.0, W_H = 3.0;     // 墙宽 / 进深 / 檐高
  const LOG_R = .17, LOG_GAP = .34;

  function addBox(w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    if (shadow) { m.castShadow = true; m.receiveShadow = true; }
    cabin.add(m);
    return m;
  }

  /* 石基 */
  addBox(W_W + .7, .55, W_D + .7, MAT.stone, 0, .27, 0);

  /* 四面墙：横向堆叠的圆木 */
  const CAP_GEO = new THREE.CircleGeometry(LOG_R * 1.04, 12);
  const CAP_FWD = new THREE.Vector3(0, 0, 1);
  function logRow(len, x, y, z, rotY) {
    const g = new THREE.CylinderGeometry(LOG_R, LOG_R, len, 10, 1);
    const m = new THREE.Mesh(g, MAT.log);
    m.rotation.z = Math.PI / 2; m.position.set(x, y, z); m.rotation.y = rotY;
    m.castShadow = true; m.receiveShadow = true;
    cabin.add(m);
    const axis = new THREE.Vector3(0, 1, 0).applyEuler(m.rotation).normalize();
    for (const sgn of [-1, 1]) {
      const cap = new THREE.Mesh(CAP_GEO, MAT.endgrain);
      cap.position.copy(m.position).addScaledVector(axis, sgn * (len / 2 + .006));
      cap.quaternion.setFromUnitVectors(CAP_FWD, axis.clone().multiplyScalar(sgn));
      cap.castShadow = true; cap.receiveShadow = true;
      cabin.add(cap);
    }
  }

  /* 尺寸基准（门窗开洞都靠它） */
  const HX = W_D / 2, HZ = W_W / 2, WALL_TOP = .55 + W_H;
  const doorW = 1.05, doorH = 2.15;
  const DOOR_HALF = doorW / 2 + .11;
  const DOOR_TOP = .55 + doorH + .11;
  const WIN_HALF = .70, WIN_Y0 = 1.42, WIN_Y1 = 2.48;

  const rows = Math.floor((W_H + .2) / LOG_GAP);
  for (let i = 0; i < rows; i++) {
    const y = .55 + LOG_R + i * LOG_GAP;

    if (y > WIN_Y0 && y < WIN_Y1) {
      const segZ = HZ - WIN_HALF;
      [-1, 1].forEach(sx => {
        logRow(segZ, sx * HX, y, -(WIN_HALF + segZ / 2), Math.PI / 2);
        logRow(segZ, sx * HX, y, (WIN_HALF + segZ / 2), Math.PI / 2);
      });
    } else {
      logRow(W_W, -HX, y, 0, Math.PI / 2);
      logRow(W_W, HX, y, 0, Math.PI / 2);
    }

    logRow(W_D, 0, y, -HZ, 0);

    if (y < DOOR_TOP) {
      const segX = HX - DOOR_HALF;
      logRow(segX, -(DOOR_HALF + segX / 2), y, HZ, 0);
      logRow(segX, (DOOR_HALF + segX / 2), y, HZ, 0);
    } else {
      logRow(W_D, 0, y, HZ, 0);
    }
  }

  /* 门：开在真正的前墙上（z = +HZ），带门框、门槛 */
  {
    const frameMat = MAT.logDk;
    addBox(.16, doorH + .18, .13, frameMat, -doorW / 2 - .08, .55 + doorH / 2, HZ + .11);
    addBox(.16, doorH + .18, .13, frameMat, doorW / 2 + .08, .55 + doorH / 2, HZ + .11);
    addBox(doorW + .34, .34, .44, frameMat, 0, .55 + doorH + .06, HZ);
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-doorW / 2, 0, HZ + .01);
    const leafH = doorH - .115;
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, leafH, .09), MAT.plank);
    doorLeaf.position.set(doorW / 2, .67 + leafH / 2, -.03);
    doorLeaf.castShadow = true; doorLeaf.receiveShadow = true;
    doorLeaf.userData.keep = true;
    doorGroup.add(doorLeaf);
    {
      const stripGeos = [];
      for (const dx of [-.31, 0, .31])
        stripGeos.push(new THREE.BoxGeometry(.08, leafH * .95, .11).translate(dx, 0, 0));
      const strips = new THREE.Mesh(mergeGeometries(stripGeos, false), MAT.logDk);
      disposeGeos(stripGeos);
      strips.position.set(doorW / 2, .67 + leafH / 2, .06);
      strips.castShadow = true;
      strips.userData.keep = true;
      doorGroup.add(strips);
    }
    cabin.add(doorGroup);
    cabin.userData.door = doorGroup;
    window.__doorState = { open: 0, target: 0 };
    {
      const hwGeos = [];
      for (const yy of [.67 + .32, .67 + leafH - .30]) {
        hwGeos.push(new THREE.BoxGeometry(.34, .075, .035).translate(.16, yy, .033));
        for (const dx of [-.11, .11])
          hwGeos.push(new THREE.SphereGeometry(.018, 8, 6).translate(.16 + dx, yy, .058));
      }
      hwGeos.push(new THREE.SphereGeometry(.055, 12, 10).translate(.885, 1.50, .10));
      const hw = new THREE.Mesh(mergeGeometries(hwGeos, false), MAT.metal);
      disposeGeos(hwGeos);
      hw.userData.noShadow = true;
      hw.userData.keep = true;
      doorGroup.add(hw);
    }
    addBox(doorW + .58, .09, .18, MAT.logDk, 0, .55 + doorH + .22, HZ + .10);
    addBox(doorW + .42, .10, .30, MAT.stone, 0, .615, HZ);
  }

  /* 窗（两侧各一，夜里透暖光） */
  function window_(x, z, ry) {
    const g = new THREE.Group();
    const w = 1.15, h = .95;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.glass);
    glass.position.set(0, 0, 0);
    glass.userData.noCast = true;
    g.add(glass);
    const fr = MAT.logDk;
    const t = .07;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2, t, .14), fr); top.position.y = h / 2; g.add(top);
    const bot = top.clone(); bot.position.y = -h / 2; g.add(bot);
    const lft = new THREE.Mesh(new THREE.BoxGeometry(t, h, .14), fr); lft.position.x = -w / 2; g.add(lft);
    const rgt = lft.clone(); rgt.position.x = w / 2; g.add(rgt);
    const mid = new THREE.Mesh(new THREE.BoxGeometry(t * .7, h, .12), fr); g.add(mid);
    const midh = new THREE.Mesh(new THREE.BoxGeometry(w, t * .7, .12), fr); g.add(midh);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + .30, .09, .28), MAT.plank);
    sill.position.set(0, -h / 2 - .09, .13); g.add(sill);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w + .34, .075, .26), MAT.roof);
    hood.position.set(0, h / 2 + .10, .11); hood.rotation.x = .16; g.add(hood);
    for (const sx of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(.06, .20, .10), fr);
      br.position.set(sx * (w / 2 + .10), -h / 2 - .20, .10); g.add(br);
    }
    g.position.set(x, 1.95, z); g.rotation.y = ry;
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    cabin.add(g);
    return glass;
  }
  window_(-W_D / 2 - .01, 0, -Math.PI / 2);
  window_(W_D / 2 + .01, 0, Math.PI / 2);

  /* 屋顶 */
  {
    const EAVE_Y = WALL_TOP + .14;
    const EAVE_Z = HZ + .72;
    const RIDGE_Y = 5.34;
    const run = EAVE_Z;
    const rise = RIDGE_Y - EAVE_Y;
    const ang = Math.atan2(rise, run);
    const slopeLen = Math.hypot(run, rise);
    const rwX = HX * 2 + 1.5;
    const th = .22;

    [1, -1].forEach(sgn => {
      const sgeo = new THREE.BoxGeometry(rwX, th, slopeLen + .28);
      const suv = sgeo.attributes.uv;
      for (let k = 0; k < suv.count; k++)
        suv.setXY(k, suv.getX(k) * rwX / 4.2, suv.getY(k) * (slopeLen + .28) / 4.2);
      suv.needsUpdate = true;
      const slab = new THREE.Mesh(sgeo, MAT.roof);
      slab.position.set(0, (RIDGE_Y + EAVE_Y) / 2, sgn * run / 2);
      slab.rotation.x = sgn * ang;
      slab.castShadow = true; slab.receiveShadow = true;
      cabin.add(slab);
    });

    for (let i = 0; i <= 13; i++) {
      const rx = -rwX / 2 + .38 + i * (rwX - .76) / 13;
      for (const sgn of [1, -1]) {
        const zMid = sgn * (HZ + (EAVE_Z - HZ) / 2 + .06);
        const raf = new THREE.Mesh(new THREE.BoxGeometry(.085, .10, EAVE_Z - HZ + .42), MAT.logDk);
        raf.position.set(rx, RIDGE_Y - rise * (Math.abs(zMid) / run) - .17, zMid);
        raf.rotation.x = sgn * ang;
        raf.castShadow = true; cabin.add(raf);
      }
    }

    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, rwX, 8), MAT.logDk);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.set(0, RIDGE_Y + .02, 0);
    ridge.castShadow = true; cabin.add(ridge);

    [HX - .02, -HX + .02].forEach(x => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        x, WALL_TOP - .05, -EAVE_Z, x, WALL_TOP - .05, EAVE_Z, x, RIDGE_Y - .06, 0,
      ], 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
        color: 0x7d6042, roughness: .90, side: THREE.DoubleSide,
      }));
      m.castShadow = true; m.receiveShadow = true; cabin.add(m);
    });

    const PIPE_X = HX + 1.30, PIPE_TOP = EAVE_Y - .13, PIPE_BOT = .30;
    [1, -1].forEach(sgn => {
      const gutter = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, PIPE_X * 2 + .1, 7), MAT.metal);
      gutter.rotation.z = Math.PI / 2;
      gutter.position.set(0, EAVE_Y - .05, sgn * (EAVE_Z + .06));
      gutter.castShadow = true; cabin.add(gutter);

      for (const sx of [-1, 1]) {
        const pipeH = PIPE_TOP - PIPE_BOT;
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, pipeH, 6), MAT.metal);
        pipe.position.set(sx * PIPE_X, PIPE_BOT + pipeH / 2, sgn * (EAVE_Z + .08));
        pipe.castShadow = true; cabin.add(pipe);
        const shoe = new THREE.Mesh(new THREE.CylinderGeometry(.062, .078, .09, 6), MAT.metal);
        shoe.position.set(sx * PIPE_X, PIPE_BOT + .045, sgn * (EAVE_Z + .08));
        shoe.castShadow = true; cabin.add(shoe);
      }
    });

    const chX = 2.0, chZ = -1.3;
    const roofAt = RIDGE_Y - rise * (Math.abs(chZ) / run);
    const chY0 = WALL_TOP - .1, chY1 = roofAt + .48;
    const ch = new THREE.Mesh(new THREE.BoxGeometry(.62, chY1 - chY0, .62), MAT.stone);
    ch.position.set(chX, (chY0 + chY1) / 2, chZ);
    ch.castShadow = true; ch.receiveShadow = true; cabin.add(ch);
    const chTop = new THREE.Mesh(new THREE.BoxGeometry(.80, .14, .80), MAT.stone);
    chTop.position.set(chX, chY1 + .06, chZ);
    chTop.castShadow = true; cabin.add(chTop);
    const flue = new THREE.Mesh(new THREE.BoxGeometry(.36, .05, .36), MAT.logDk);
    flue.position.set(chX, chY1 + .145, chZ); cabin.add(flue);
    for (const [dx, dz, w, dd] of [[0, -.36, .86, .08], [0, .36, .86, .08], [-.36, 0, .08, .86], [.36, 0, .08, .86]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w, .10, dd), MAT.logDk);
      rim.position.set(chX + dx, chY1 + .16, chZ + dz); rim.castShadow = true; cabin.add(rim);
    }
    cabin.userData.chimney = new THREE.Vector3(chX, chY1 + .25, chZ);
  }

  /* 前廊 */
  {
    const deckY = .55, deckDepth = 2.4;
    const deckZ = HZ + deckDepth / 2;
    addBox(HX * 2 + 2.2, .18, deckDepth, MAT.plank, 0, deckY, deckZ);
    addBox(2.0, .44, .7, MAT.plank, 0, .22, HZ + deckDepth + .35);
    addBox(2.0, .26, .7, MAT.plank, 0, .13, HZ + deckDepth + .85);
    [-1, 1].forEach(sgn => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(.10, .11, WALL_TOP - deckY + .10, 8), MAT.log);
      c.position.set(sgn * (HX + .95), (deckY + WALL_TOP) / 2, HZ + deckDepth - .12);
      c.castShadow = true; cabin.add(c);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(.17, .19, .16, 8), MAT.stone);
      foot.position.set(sgn * (HX + .95), deckY + .08, HZ + deckDepth - .12);
      foot.castShadow = true; cabin.add(foot);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(.10, .10, .72), MAT.logDk);
      brace.position.set(sgn * (HX + .95), WALL_TOP - .36, HZ + deckDepth - .52);
      brace.rotation.x = -.62; brace.castShadow = true; cabin.add(brace);
    });
    [-1, 1].forEach(sgn => {
      const deckTop = deckY + .09;
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(.07, .62, .07), MAT.plank);
        b.position.set(sgn * (HX + .95), deckTop + .31, HZ + .35 + i * .42);
        b.castShadow = true; cabin.add(b);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, deckDepth - .3), MAT.plank);
      rail.position.set(sgn * (HX + .95), deckTop + .665, deckZ);
      rail.castShadow = true; cabin.add(rail);
    });
    const awn = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 1.9, .14, deckDepth + .55), MAT.roof);
    awn.position.set(0, WALL_TOP - .10, deckZ + .08);
    awn.rotation.x = .13;
    awn.castShadow = true; cabin.add(awn);
    for (const sgn of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, .92), MAT.logDk);
      brace.position.set(sgn * (HX - .1), WALL_TOP - .42, deckZ + .34);
      brace.rotation.x = -.52; brace.rotation.z = sgn * .04;
      brace.castShadow = true; cabin.add(brace);
    }
    const awnBeam = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 1.7, .10, .10), MAT.logDk);
    awnBeam.position.set(0, WALL_TOP - .66, deckZ + .30);
    awnBeam.castShadow = true; cabin.add(awnBeam);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 2.2, .16, .06), MAT.plank);
    fascia.position.set(0, deckY, HZ + deckDepth - .03);
    fascia.castShadow = true; cabin.add(fascia);
    for (const sgn of [-1, 1]) {
      const sd = new THREE.Mesh(new THREE.BoxGeometry(.05, .44, 1.35), MAT.plank);
      sd.position.set(sgn * 1.02, .22, HZ + deckDepth + .35);
      sd.castShadow = true; cabin.add(sd);
      const sd2 = new THREE.Mesh(new THREE.BoxGeometry(.05, .26, 1.35), MAT.plank);
      sd2.position.set(sgn * 1.02, .13, HZ + deckDepth + .85);
      sd2.castShadow = true; cabin.add(sd2);
    }
  }

  return { W_W, W_D, W_H, LOG_R, LOG_GAP, HX, HZ, WALL_TOP, addBox };
}

/* =====================================================================
   投影标记 + 静态几何合并（按材质 + castShadow 分桶，并释放源几何体）
   ===================================================================== */
export function finalizeCabinGeometry({ cabin }) {
  cabin.traverse(o => {
    if (!o.isMesh || o.userData.noShadow) return;
    o.castShadow = !o.userData.noCast && !(o.material && o.material.transparent);
    o.receiveShadow = true;
  });

  cabin.updateMatrixWorld(true);
  const keepGeos = new Set();
  const srcGeos = new Set();
  cabin.traverse(o => {
    if (o.isMesh && o.userData.keep && o.geometry) keepGeos.add(o.geometry);
  });

  const buckets = new Map();
  cabin.traverse(o => {
    if (!o.isMesh) return;
    if (o.userData.keep) return;
    srcGeos.add(o.geometry);
    const key = o.material.uuid + (o.castShadow ? '|c' : '|n');
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, geos: [] });
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.boundingSphere = null;
    buckets.get(key).geos.push(g);
  });

  const merged = [];
  buckets.forEach(({ mat, cast, geos }) => {
    const g = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (geos.length > 1) disposeGeos(geos);
    if (!g) return;
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast; m.receiveShadow = true;
    merged.push(m);
  });

  const keepers = cabin.children.filter(ch =>
    ch.userData.keep || (ch.children && ch.children.some(c => c.userData.keep)));
  while (cabin.children.length) cabin.remove(cabin.children[0]);
  merged.forEach(m => cabin.add(m));
  keepers.forEach(m => cabin.add(m));

  for (const g of srcGeos) {
    if (!keepGeos.has(g)) g.dispose();
  }
}
