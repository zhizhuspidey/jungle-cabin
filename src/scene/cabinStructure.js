import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* 局部随机流（mulberry32）：新增零件只用它，绝不消耗 app.html 的 D()/drnd()，
   否则门廊道具 / 植被 / 湖岸的随机序列会整体错位 */
function makeLocalRandom(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 世界尺度 UV：按 Box 六个面的真实尺寸铺贴图（tile = 贴图一个周期对应的米数）；
   repU/repV 抵消贴图自身的 repeat，避免纹理被二次拉伸；swapY 让甲板/地板的木板顺着 X 方向走 */
export function worldUV(geo, w, h, d, tile, repU = 1, repV = 1, swapY = false) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    const swap = swapY && (f === 2 || f === 3);
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      const u = uv.getX(i) * su / tile / repU, v = uv.getY(i) * sv / tile / repV;
      if (swap) uv.setXY(i, v, u); else uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/* =====================================================================
   小屋建筑主体：石基 / 圆木墙 / 门窗 / 屋顶 / 天沟落水管 / 烟囱 / 前廊
   ===================================================================== */
export function buildCabinStructure({ cabin, MAT }) {
  const W_W = 7.2, W_D = 6.0, W_H = 3.0;     // 墙宽 / 进深 / 檐高
  const LOG_R = .17, LOG_GAP = .34;
  const HX = W_D / 2, HZ = W_W / 2, WALL_TOP = .55 + W_H;
  const DECK_TOP = .58;                       // 室内地板 / 前廊甲板顶面（对齐 fpGroundY 的 .55）
  const STONE_TILE = 1.5, PLANK_TILE = 1.2;   // 贴图一个周期对应的真实米数
  const EAVE_Y = WALL_TOP + .14, EAVE_Z = HZ + .72, RIDGE_Y = 5.34;
  const run = EAVE_Z, rise = RIDGE_Y - EAVE_Y;
  const ang = Math.atan2(rise, run), slopeLen = Math.hypot(run, rise);
  const rwX = HX * 2 + 1.5, th = .22;
  const LR = makeLocalRandom(0x2f6e2b1);
  const lrnd = (a, b) => a + LR() * (b - a);

  /* ---------- UV 工具 ---------- */
  /* 把 Box 的 0..1 UV 映射到贴图里指定的一格：细长零件只取一条木板 / 一块石头，不出现板缝与灰缝 */
  function cellUV(geo, u0, u1, v0, v1) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    uv.needsUpdate = true;
    return geo;
  }
  const boardUV = (geo, board, len) => cellUV(geo, board * .25 + .02, board * .25 + .23, 0, len / PLANK_TILE);
  /* 石贴图：6 行错缝块石、x 向每 82px 一块（repeat.x=2，u 要先除以 2）；随机挑一格给一块面石 */
  function stoneCellUV(geo) {
    const r = (lrnd(0, 6) | 0), k = (lrnd(0, 5) | 0), off = (r % 2) ? 48 : 0;
    const u0 = (k * 82 + off + 5) / 512 / 2, u1 = ((k + 1) * 82 + off + 5) / 512 / 2;
    return cellUV(geo, u0, u1, 1 - (r + 1) / 6, 1 - r / 6);
  }

  function addBox(w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    if (shadow) { m.castShadow = true; m.receiveShadow = true; }
    cabin.add(m);
    return m;
  }
  /* 世界尺度 UV 的盒子：石基 / 甲板 / 台阶 / 烟囱等大面 */
  function addBoxUV(w, h, d, mat, x, y, z, tile, repU = 1, repV = 1, swapY = false) {
    const m = new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile, repU, repV, swapY), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    cabin.add(m);
    return m;
  }

  /* =====================================================================
     石基：宽高写反是旧版致命 bug —— 旧 X=W_W+.7=7.9（右侧外凸近 1m）、Z=W_D+.7=6.7（前后墙悬空）
     ===================================================================== */
  const BASE_X = W_D + .56, BASE_Y = .56, BASE_Z = W_W + .56;
  addBoxUV(BASE_X, BASE_Y, BASE_Z, MAT.stone, 0, BASE_Y / 2, 0, STONE_TILE, 2, 1);
  {
    const geos = [];
    const courseH = BASE_Y / 2;
    const sides = [
      { nx: 1, nz: 0, len: BASE_Z, off: BASE_X / 2 },
      { nx: -1, nz: 0, len: BASE_Z, off: BASE_X / 2 },
      { nx: 0, nz: 1, len: BASE_X, off: BASE_Z / 2 },
      { nx: 0, nz: -1, len: BASE_X, off: BASE_Z / 2 },
    ];
    /* 外表面错缝块石：两层错缝、随机出挑 2~5.5cm，每块面石单独锁定贴图里的一块石头 */
    for (const s of sides) {
      for (let c = 0; c < 2; c++) {
        let p = -s.len / 2 + (c ? .23 : 0);
        while (p < s.len / 2 - .06) {
          const w = Math.min(lrnd(.42, .78), s.len / 2 - p);
          const out = lrnd(.018, .055), t = out + .04, ctr = s.off + (out - .04) / 2;
          const g = new THREE.BoxGeometry(s.nx ? t : w - .025, courseH - .025, s.nz ? t : w - .025);
          stoneCellUV(g);
          g.translate(s.nx ? s.nx * ctr : p + w / 2, c * courseH + courseH / 2, s.nz ? s.nz * ctr : p + w / 2);
          geos.push(g);
          p += w;
        }
      }
    }
    /* 压顶石条：压在石基外沿（前面被门廊甲板盖住，不做），略微外挑；后墙那排收在两侧压顶之间，避免转角共面 */
    for (const s of [sides[0], sides[1], sides[3]]) {
      const p0 = s.nx ? -s.len / 2 - .03 : -(s.off - .13);
      const p1 = s.nx ? HZ - .05 : s.off - .13;
      let p = p0;
      while (p < p1 - .06) {
        const w = Math.min(lrnd(.50, .95), p1 - p);
        const g = new THREE.BoxGeometry(s.nx ? .16 : w - .02, .07, s.nz ? .16 : w - .02);
        stoneCellUV(g);
        const ctr = s.off - .05;
        g.translate(s.nx ? s.nx * ctr : p + w / 2, BASE_Y + .035, s.nz ? s.nz * ctr : p + w / 2);
        geos.push(g);
        p += w;
      }
    }
    const m = new THREE.Mesh(mergeGeometries(geos, false), MAT.stone);
    disposeGeos(geos);
    m.castShadow = true; m.receiveShadow = true;
    cabin.add(m);
  }

  /* =====================================================================
     圆木墙：侧墙（山墙端）与前后墙（檐口端）错开半根圆木，四角马鞍口交叉探出 22cm
     ===================================================================== */
  const NOTCH = .22;
  const END_X = HX + LOG_R + NOTCH, END_Z = HZ + LOG_R + NOTCH;
  const CAP_GEO = new THREE.CircleGeometry(LOG_R * 1.04, 12);
  const CAP_FWD = new THREE.Vector3(0, 0, 1);
  function logRow(len, x, y, z, rotY) {
    const g = new THREE.CylinderGeometry(LOG_R, LOG_R, len, 10, 1, true);   // 端面由 endgrain 圆片封口
    /* 十棱柱的棱面比外接圆矮 5%：圆木按 LOG_GAP 排布时相邻两根之间会留 1.7cm 的漏光缝，
       这里只把竖向（局部 x，旋转后即世界 y）撑大 6% 让上下两根咬合 3mm，墙厚方向保持 ±3.17 不变 */
    g.scale(1.06, 1, 1);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * len / W_W);  // 木纹密度按长度归一
    uv.needsUpdate = true;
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
  const doorW = 1.05, doorH = 2.15;
  const DOOR_HALF = doorW / 2 + .11;
  const DOOR_TOP = .55 + doorH + .11;
  const WIN_HALF = .70, WIN_Y0 = 1.42, WIN_Y1 = 2.48;

  const rows = Math.floor((W_H + .2) / LOG_GAP);
  for (let i = 0; i < rows; i++) {
    const yS = .55 + LOG_R + i * LOG_GAP;      // 侧墙（x = ±HX）
    const yF = yS - LOG_GAP / 2;               // 前后墙（z = ±HZ）整体下沉半根，四角正好错层咬合

    if (yS > WIN_Y0 && yS < WIN_Y1) {
      const segZ = END_Z - WIN_HALF;
      [-1, 1].forEach(sx => {
        logRow(segZ, sx * HX, yS, -(WIN_HALF + segZ / 2), Math.PI / 2);
        logRow(segZ, sx * HX, yS, (WIN_HALF + segZ / 2), Math.PI / 2);
      });
    } else {
      logRow(END_Z * 2, -HX, yS, 0, Math.PI / 2);
      logRow(END_Z * 2, HX, yS, 0, Math.PI / 2);
    }

    logRow(END_X * 2, 0, yF, -HZ, 0);

    if (yF < DOOR_TOP) {
      const segX = END_X - DOOR_HALF;
      logRow(segX, -(DOOR_HALF + segX / 2), yF, HZ, 0);
      logRow(segX, (DOOR_HALF + segX / 2), yF, HZ, 0);
    } else {
      logRow(END_X * 2, 0, yF, HZ, 0);
    }
  }

  /* =====================================================================
     门：开在真正的前墙上（z = +HZ），带门框、门槛；门扇 = 竖板凹凸拼接 + Z 字加固条 + 铁艺合页/门环
     ===================================================================== */
  {
    const frameMat = MAT.logDk;
    addBox(.16, doorH + .18, .13, frameMat, -doorW / 2 - .08, .55 + doorH / 2, HZ + .11);
    addBox(.16, doorH + .18, .13, frameMat, doorW / 2 + .08, .55 + doorH / 2, HZ + .11);
    addBox(doorW + .34, .34, .44, frameMat, 0, .55 + doorH + .06, HZ);
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-doorW / 2, 0, HZ + .01);      // 铰链轴 (-.525, 0, 3.61)
    const leafH = doorH - .115, leafY = .67 + leafH / 2;
    {
      const PW = doorW / 5, plankGeos = [];
      for (let i = 0; i < 5; i++) {
        const g = boardUV(new THREE.BoxGeometry(PW, leafH, i % 2 ? .074 : .09), i % 4, leafH);
        plankGeos.push(g.translate(-doorW / 2 + PW * (i + .5), 0, 0));   // 板面前后错开 8mm，形成凹凸拼缝
      }
      const doorLeaf = new THREE.Mesh(mergeGeometries(plankGeos, false), MAT.plank);
      disposeGeos(plankGeos);
      doorLeaf.position.set(doorW / 2, leafY, -.03);
      doorLeaf.castShadow = true; doorLeaf.receiveShadow = true;
      doorLeaf.userData.keep = true;
      doorGroup.add(doorLeaf);
    }
    {
      /* Z 字加固：上下两道横档 + 中间斜撑（斜撑比横档薄 4mm，避免共面闪烁） */
      const zf = .029, dy = leafH - .46, dx = doorW - .10;
      const braceGeos = [
        boardUV(new THREE.BoxGeometry(dx, .12, .028), 1, dx).translate(doorW / 2, leafY + leafH / 2 - .17, zf),
        boardUV(new THREE.BoxGeometry(dx, .12, .028), 3, dx).translate(doorW / 2, leafY - leafH / 2 + .17, zf),
        boardUV(new THREE.BoxGeometry(Math.hypot(dx, dy), .10, .024), 2, Math.hypot(dx, dy))
          .rotateZ(Math.atan2(dy, dx)).translate(doorW / 2, leafY, zf - .002),
      ];
      const brace = new THREE.Mesh(mergeGeometries(braceGeos, false), MAT.logDk);
      disposeGeos(braceGeos);
      brace.castShadow = true; brace.receiveShadow = true;
      brace.userData.keep = true;
      doorGroup.add(brace);
    }
    cabin.add(doorGroup);
    cabin.userData.door = doorGroup;
    window.__doorState = { open: 0, target: 0 };
    {
      const hwGeos = [];
      for (const yy of [.67 + .32, .67 + leafH - .30]) {
        hwGeos.push(new THREE.BoxGeometry(.34, .07, .03).translate(.17, yy, .032));            // 合页铁片（带厚度）
        hwGeos.push(new THREE.CylinderGeometry(.022, .022, .11, 8).translate(.012, yy, .022)); // 合页轴筒
        for (const dx of [.09, .19, .29])
          hwGeos.push(new THREE.SphereGeometry(.013, 8, 6).translate(dx, yy, .049));           // 铆钉
      }
      const RX = doorW - .17, RY = 1.50;
      hwGeos.push(new THREE.CylinderGeometry(.042, .046, .016, 10).rotateX(Math.PI / 2).translate(RX, RY + .05, .023)); // 门环底座
      hwGeos.push(new THREE.TorusGeometry(.058, .011, 6, 16).translate(RX, RY - .008, .040));                          // 门环
      const hw = new THREE.Mesh(mergeGeometries(hwGeos, false), MAT.metal);
      disposeGeos(hwGeos);
      hw.userData.noShadow = true;
      hw.userData.keep = true;
      doorGroup.add(hw);
    }
    addBox(doorW + .58, .09, .18, MAT.logDk, 0, .55 + doorH + .22, HZ + .10);
    addBox(doorW + .42, .10, .30, MAT.stone, 0, .615, HZ);
  }

  /* =====================================================================
     窗（两侧各一）：窗洞 y∈[1.57,2.59]、|z|<.70 —— 四边包套压条把洞沿全部压住，
     消除旧版左右 5.5cm / 上方 13cm 的漏缝；玻璃双面半透明，进屋也能看见
     ===================================================================== */
  const WIN_HOLE_Y0 = 1.57, WIN_HOLE_Y1 = 2.59, WIN_CY = 1.95;
  function window_(x, ry) {
    const g = new THREE.Group();
    const fr = MAT.logDk;
    const hw = WIN_HALF, y0 = WIN_HOLE_Y0 - WIN_CY, y1 = WIN_HOLE_Y1 - WIN_CY, cy = (y0 + y1) / 2;
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); g.add(m); return m; };
    /* 洞口内衬：四边贯穿墙厚，把圆木断口与窗框之间的缝全部堵死 */
    const lin = [
      new THREE.BoxGeometry(hw * 2 + .08, .09, .38).translate(0, y1 - .01, 0),
      new THREE.BoxGeometry(hw * 2 + .08, .09, .38).translate(0, y0 + .01, 0),
      new THREE.BoxGeometry(.09, y1 - y0, .38).translate(-hw - .01, cy, 0),
      new THREE.BoxGeometry(.09, y1 - y0, .38).translate(hw + .01, cy, 0),
      /* 立体窗格木棂：两竖一横，正反两面都露头 */
      new THREE.BoxGeometry(.045, y1 - y0, .07).translate(-hw / 3, cy, 0),
      new THREE.BoxGeometry(.045, y1 - y0, .07).translate(hw / 3, cy, 0),
      new THREE.BoxGeometry(hw * 2, .045, .07).translate(0, cy, 0),
      /* 外立面压条：压住洞口四沿与圆木之间的缝 */
      new THREE.BoxGeometry(hw * 2 + .22, .11, .05).translate(0, y1 + .045, .195),
      new THREE.BoxGeometry(hw * 2 + .22, .11, .05).translate(0, y0 - .045, .195),
      new THREE.BoxGeometry(.11, y1 - y0 + .20, .05).translate(-hw - .055, cy, .195),
      new THREE.BoxGeometry(.11, y1 - y0 + .20, .05).translate(hw + .055, cy, .195),
      /* 窗台托架 */
      new THREE.BoxGeometry(.06, .20, .10).translate(-hw - .10, y0 - .20, .10),
      new THREE.BoxGeometry(.06, .20, .10).translate(hw + .10, y0 - .20, .10),
    ];
    const linMesh = new THREE.Mesh(mergeGeometries(lin, false), fr);
    disposeGeos(lin);
    g.add(linMesh);
    const glass = add(new THREE.PlaneGeometry(hw * 2 - .02, y1 - y0 - .02), MAT.glass, 0, cy, 0);
    glass.userData.noCast = true;
    add(worldUV(new THREE.BoxGeometry(hw * 2 + .30, .08, .30), hw * 2 + .30, .08, .30, PLANK_TILE), MAT.plank, 0, y0 - .14, .13);   // 窗台板
    const hood = add(new THREE.BoxGeometry(hw * 2 + .36, .07, .30), MAT.roof, 0, y1 + .17, .16);                                        // 窗楣
    hood.rotation.x = .16;
    g.position.set(x, WIN_CY, 0); g.rotation.y = ry;
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    cabin.add(g);
    return glass;
  }
  window_(-W_D / 2 - .01, -Math.PI / 2);
  window_(W_D / 2 + .01, Math.PI / 2);

  /* =====================================================================
     山墙：竖向企口木板，严格收在前后墙中线 ±HZ 以内（旧版三角一直伸到檐口 ±EAVE_Z），
     顶沿贴着屋面板底；复用共享材质 MAT.gable + TEX.plank
     ===================================================================== */
  {
    const geos = [];
    const N = 24, bw = HZ * 2 / N, yb = WALL_TOP - .15;
    const roofUnder = z => RIDGE_Y - rise * Math.abs(z) / run - .13;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const z0 = -HZ + i * bw;
        const g = new THREE.BoxGeometry(.06, 1, bw);
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let k = 0; k < p.count; k++) {
          const z = z0 + p.getZ(k) + bw / 2;
          p.setY(k, p.getY(k) > 0 ? roofUnder(z) : yb);
          uv.setXY(k, (i % 4) * .25 + .02 + uv.getX(k) * .21, p.getY(k) / PLANK_TILE);
        }
        g.computeVertexNormals();
        g.translate(sx * (HX + .11), 0, z0 + bw / 2);
        geos.push(g);
      }
    }
    const m = new THREE.Mesh(mergeGeometries(geos, false), MAT.gable);
    disposeGeos(geos);
    m.castShadow = true; m.receiveShadow = true;
    cabin.add(m);
    /* 檐口封板：前后墙圆木顶（3.44）到屋面板底之间的空档 */
    for (const sgn of [1, -1])
      addBox(HX * 2 + LOG_R * 2, .40, .17, MAT.logDk, 0, 3.64, sgn * (HZ + .085));
  }

  /* =====================================================================
     屋顶
     ===================================================================== */
  {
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

    {
      /* 博风板（屋檐两端封檐板）+ 檐口封板 + 立体屋脊瓦盖 */
      const geos = [];
      for (const sx of [-1, 1]) for (const sgn of [1, -1]) {
        const g = new THREE.BoxGeometry(.05, th + .02, slopeLen + .30);
        g.rotateX(sgn * ang);
        g.translate(sx * (rwX / 2 + .025), (RIDGE_Y + EAVE_Y) / 2 - .01, sgn * run / 2);
        geos.push(g);
      }
      for (const sgn of [1, -1]) {
        const g = new THREE.BoxGeometry(rwX + .10, .16, .05);
        g.translate(0, 3.43, sgn * (EAVE_Z + .26));          // 压在椽子尾端，不遮天沟
        geos.push(g);
      }
      for (const sgn of [1, -1]) {                            // 压脊板：两片顺着坡面盖住屋脊缝
        const g = new THREE.BoxGeometry(rwX + .06, .05, .36);
        g.rotateX(sgn * ang);
        g.translate(0, RIDGE_Y + .08, sgn * .17);
        geos.push(g);
      }
      const trim = new THREE.Mesh(mergeGeometries(geos, false), MAT.logDk);
      disposeGeos(geos);
      trim.castShadow = true; trim.receiveShadow = true;
      cabin.add(trim);
      const tileGeos = [];
      const TL = .58, TN = 14;
      for (let i = 0; i < TN; i++) {
        const g = new THREE.CylinderGeometry(.125, .125, TL, 6, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
        const r = (i % 2) ? 1.08 : 1;
        g.scale(r, r, r);
        g.translate(-rwX / 2 + TL / 2 - .02 + i * (rwX - TL + .04) / (TN - 1), RIDGE_Y + .10, 0);
        tileGeos.push(g);
      }
      const tiles = new THREE.Mesh(mergeGeometries(tileGeos, false), MAT.roof);
      disposeGeos(tileGeos);
      tiles.castShadow = true; tiles.receiveShadow = true;
      cabin.add(tiles);
    }

    /* 天沟 + 落水管：管脚延伸落地，底部 30cm 处接排水弯头，出水口与 app.html 的 dripGeo 滴水坐标
       (±4.30, .30, ±4.40) 严格同位；弯头下方设承水石槽接住滴水 */
    const PIPE_X = HX + 1.30, PIPE_Z = EAVE_Z + .08, FOOT_Z = PIPE_Z - .18;
    const MOUTH_Y = .30;
    {
      const metal = [], stone = [];
      for (const sgn of [1, -1]) {
        const gutter = new THREE.CylinderGeometry(.075, .075, PIPE_X * 2 + .1, 7).rotateZ(Math.PI / 2);
        gutter.translate(0, EAVE_Y - .05, sgn * (EAVE_Z + .06));
        metal.push(gutter);
        for (const sx of [-1, 1]) {
          const px = sx * PIPE_X, pz = sgn * FOOT_Z;
          metal.push(new THREE.CylinderGeometry(.045, .045, 3.44, 6).translate(px, 1.72, pz));            // 竖管直到地面
          metal.push(new THREE.CylinderGeometry(.075, .085, .07, 8).translate(px, .035, pz));            // 管脚
          metal.push(new THREE.CylinderGeometry(.045, .045, .23, 6).rotateX(sgn * Math.PI / 4)
            .translate(px, 3.52, sgn * (FOOT_Z + .08)));                                                 // 鹅颈接天沟
          metal.push(new THREE.SphereGeometry(.058, 8, 6).translate(px, MOUTH_Y, pz));                   // 排水弯头
          metal.push(new THREE.CylinderGeometry(.045, .045, .15, 6).rotateX(Math.PI / 2)
            .translate(px, MOUTH_Y, sgn * (FOOT_Z + .075)));                                             // 弯头出水短管
          metal.push(new THREE.CylinderGeometry(.062, .062, .03, 8).rotateX(Math.PI / 2)
            .translate(px, MOUTH_Y, sgn * (FOOT_Z + .145)));                                             // 出水口
          /* 承水石槽：U 形浅槽，内底 y=.03 正好接住 dripGeo 的落地水花 */
          const tz = sgn * (PIPE_Z + .17);
          stone.push(stoneCellUV(new THREE.BoxGeometry(.30, .03, .48)).translate(px, .015, tz));
          stone.push(stoneCellUV(new THREE.BoxGeometry(.36, .12, .06)).translate(px, .06, sgn * (PIPE_Z - .07)));
          stone.push(stoneCellUV(new THREE.BoxGeometry(.36, .12, .06)).translate(px, .06, sgn * (PIPE_Z + .41)));
          stone.push(stoneCellUV(new THREE.BoxGeometry(.06, .12, .42)).translate(px - .15, .06, tz));
          stone.push(stoneCellUV(new THREE.BoxGeometry(.06, .12, .42)).translate(px + .15, .06, tz));
        }
      }
      const mm = new THREE.Mesh(mergeGeometries(metal, false), MAT.metal);
      disposeGeos(metal);
      mm.castShadow = true; mm.receiveShadow = true;
      cabin.add(mm);
      const sm = new THREE.Mesh(mergeGeometries(stone, false), MAT.stone);
      disposeGeos(stone);
      sm.castShadow = true; sm.receiveShadow = true;
      cabin.add(sm);
    }

    const chX = 2.0, chZ = -1.3;
    const roofAt = RIDGE_Y - rise * (Math.abs(chZ) / run);
    const chY0 = WALL_TOP - .1, chY1 = roofAt + .48;
    addBoxUV(.62, chY1 - chY0, .62, MAT.stone, chX, (chY0 + chY1) / 2, chZ, STONE_TILE, 2, 1);
    addBoxUV(.80, .14, .80, MAT.stone, chX, chY1 + .06, chZ, STONE_TILE, 2, 1);
    const flue = new THREE.Mesh(new THREE.BoxGeometry(.36, .05, .36), MAT.logDk);
    flue.position.set(chX, chY1 + .145, chZ); cabin.add(flue);
    for (const [dx, dz, w, dd] of [[0, -.36, .86, .08], [0, .36, .86, .08], [-.36, 0, .08, .86], [.36, 0, .08, .86]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w, .10, dd), MAT.logDk);
      rim.position.set(chX + dx, chY1 + .16, chZ + dz); rim.castShadow = true; cabin.add(rim);
    }
    cabin.userData.chimney = new THREE.Vector3(chX, chY1 + .25, chZ);
  }

  /* =====================================================================
     前廊
     ===================================================================== */
  {
    const deckDepth = 2.4, deckZ = HZ + deckDepth / 2;
    const POST_X = HX + .95, POST_Z = HZ + deckDepth - .12;      // (±3.95, 5.88) 对齐 fpCollide
    const BEAM_Y = 3.20, BEAM_BOT = BEAM_Y - .05;                // 雨棚横梁贴着棚底
    addBoxUV(HX * 2 + 2.2, .12, deckDepth, MAT.plank, 0, DECK_TOP - .06, deckZ, PLANK_TILE, 1, 1, true);
    addBoxUV(2.0, .44, .6, MAT.plank, 0, .22, 6.3, PLANK_TILE, 1, 1, true);     // 台阶严格 z∈[6.0,6.6]
    addBoxUV(2.0, .26, .6, MAT.plank, 0, .13, 6.9, PLANK_TILE, 1, 1, true);     // 台阶严格 z∈[6.6,7.2]
    /* 封边：贴在地台外沿（与地台前后共面会 Z-fighting，这里整体外移 6cm） */
    addBoxUV(HX * 2 + 2.32, .12, .06, MAT.plank, 0, DECK_TOP - .06, HZ + deckDepth + .03, PLANK_TILE);
    for (const sgn of [-1, 1])
      addBoxUV(.06, .12, deckDepth, MAT.plank, sgn * (HX + 1.13), DECK_TOP - .06, deckZ, PLANK_TILE);
    /* 台阶两侧封板：两块在 z 上互不重叠（6.0~6.6 / 6.6~7.2），且整体落在 |x|>1.0 外侧 */
    for (const sgn of [-1, 1]) {
      addBoxUV(.05, .44, .6, MAT.plank, sgn * 1.025, .22, 6.3, PLANK_TILE);
      addBoxUV(.05, .26, .6, MAT.plank, sgn * 1.025, .13, 6.9, PLANK_TILE);
    }
    /* 地台下方：承重石墩 + 横梁 */
    addBoxUV(8.0, .14, .16, MAT.logDk, 0, .39, 5.84, PLANK_TILE);
    for (const sgn of [-1, 1]) {
      addBoxUV(.16, .14, 1.90, MAT.logDk, sgn * 3.90, .39, 4.80, PLANK_TILE);
      for (const pz of [5.84, 4.60]) {
        const pier = stoneCellUV(new THREE.BoxGeometry(.38, .34, .38));
        const pm = new THREE.Mesh(pier, MAT.stone);
        pm.position.set(sgn * 3.90, .15, pz); pm.castShadow = true; pm.receiveShadow = true;
        cabin.add(pm);
      }
    }
    {
      const pier = stoneCellUV(new THREE.BoxGeometry(.38, .34, .38));
      const pm = new THREE.Mesh(pier, MAT.stone);
      pm.position.set(0, .15, 5.84); pm.castShadow = true; pm.receiveShadow = true;
      cabin.add(pm);
    }
    /* 木桶垫板 / 门前踏板：cabinProps 的木桶与脚垫按甲板顶 .64 摆放，甲板降到 .58 后由这两块垫板托住 */
    addBoxUV(1.62, .06, .84, MAT.plank, -3.10, .61, 5.50, PLANK_TILE);
    addBoxUV(1.30, .06, .72, MAT.plank, 0, .61, HZ + .50, PLANK_TILE);

    [-1, 1].forEach(sgn => {
      const postH = BEAM_BOT - DECK_TOP;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(.10, .11, postH, 8), MAT.log);
      c.position.set(sgn * POST_X, DECK_TOP + postH / 2, POST_Z);
      c.castShadow = true; cabin.add(c);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(.17, .19, .16, 8), MAT.stone);
      foot.position.set(sgn * POST_X, DECK_TOP + .08, POST_Z);
      foot.castShadow = true; cabin.add(foot);
      /* 立柱 → 横梁的斜撑（原来那两根悬在半空） */
      const brace = new THREE.Mesh(new THREE.BoxGeometry(.71, .09, .09), MAT.logDk);
      brace.position.set(sgn * (POST_X - .275), BEAM_BOT - .225, POST_Z);
      brace.rotation.z = -sgn * .686;
      brace.castShadow = true; cabin.add(brace);
      /* 墙 → 雨棚的斜撑 */
      const wb = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, .74), MAT.logDk);
      wb.position.set(sgn * (HX - .1), 3.20, HZ + .475);
      wb.rotation.x = -.742;
      wb.castShadow = true; cabin.add(wb);
    });
    [-1, 1].forEach(sgn => {
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(boardUV(new THREE.BoxGeometry(.07, .62, .07), i % 4, .62), MAT.plank);
        b.position.set(sgn * POST_X, DECK_TOP + .31, HZ + .35 + i * .42);
        b.castShadow = true; cabin.add(b);
      }
      const rail = new THREE.Mesh(worldUV(new THREE.BoxGeometry(.09, .09, deckDepth - .3), .09, .09, deckDepth - .3, PLANK_TILE), MAT.plank);
      rail.position.set(sgn * POST_X, DECK_TOP + .665, deckZ);
      rail.castShadow = true; cabin.add(rail);
    });
    const awn = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 1.9, .14, deckDepth + .55), MAT.roof);
    awn.position.set(0, WALL_TOP - .10, deckZ + .08);
    awn.rotation.x = .13;
    awn.castShadow = true; cabin.add(awn);
    /* 雨棚横梁：准确搭接两根门廊立柱（原来悬在 z=5.10，与立柱 z=5.88 错开 0.78m） */
    const awnBeam = new THREE.Mesh(new THREE.BoxGeometry(POST_X * 2 + .20, .10, .10), MAT.logDk);
    awnBeam.position.set(0, BEAM_Y, POST_Z);
    awnBeam.castShadow = true; cabin.add(awnBeam);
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
