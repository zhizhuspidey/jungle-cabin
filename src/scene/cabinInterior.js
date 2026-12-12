import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldUV } from './cabinStructure.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* ExtrudeGeometry 是非索引几何：补一个顺序索引，才能与 Box/Cylinder 一起进静态合并 */
function toIndexed(geo) {
  const n = geo.attributes.position.count, idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  geo.setIndex(idx);
  return geo;
}

/* 按主法线做平面投影 UV（单位：米 / tile）：顶面与前后立面的木纹都顺着 X 走 */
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

/* 倒角厚板：w×d 平面轮廓、厚 t、四周 45° 倒角 c，底面落在 y=0（外轮廓严格等于 w×d） */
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

/* 顶点色：书籍 / 陶器 / 草药共用一张顶点色材质，一次 draw call */
function paint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/* =====================================================================
   极简内饰 + 壁炉火光 + 室内/外交互代理盒 + 炉火/灯笼初始状态
   ===================================================================== */
export function buildCabinInterior({ cabin, scene, MAT, HX, HZ }) {
  /* 室内地板：5.86 × 7.06 严丝合缝卡进圆木内壁（旧版 6.6×6.6 四边穿墙且留缝），
     顶面 .58 对齐 fpGroundY；木板按真实世界尺寸铺贴（1.2m 一个贴图周期），板条顺着 X 方向 */
  const FL_X = HX * 2 - .14, FL_Z = HZ * 2 - .14;
  const floor = new THREE.Mesh(
    worldUV(new THREE.BoxGeometry(FL_X, .06, FL_Z), FL_X, .06, FL_Z, 1.2, 1, 1, true), MAT.plank);
  floor.position.set(0, .55, 0); floor.receiveShadow = true;
  cabin.add(floor);

  const FLOOR_Y = .58, STONE_TILE = 1.5, PLANK_TILE = 1.2;
  const stone = [], dark = [], plank = [], metal = [], tint = [];

  /* 石贴图 repeat=(2,1)：ExtrudeGeometry 的世界尺度 UV 要按 3m / 1.5m 一个周期折算 */
  const stoneUV = (geo) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 1.5);
    uv.needsUpdate = true;
    return geo;
  };
  const stoneBox = (w, h, d, x, y, z) =>
    worldUV(new THREE.BoxGeometry(w, h, d), w, h, d, STONE_TILE, 2, 1).translate(x, y, z);

  /* =====================================================================
     壁炉：拱券炉口 + 深色烟熏炉膛 + 木壁炉台 + 收口石砌烟道（直通车顶烟囱）
     中心 (2.0, -1.3)、炉口朝 +Z；炉膛净空 x∈[1.67,2.33] / z∈[-1.475,-0.725] /
     y∈[.61,1.38]（起拱 1.05），flameGeo (2.0,.70,-.78) 与炭床都落在膛内
     ===================================================================== */
  const FX = 2.0, FZ = -1.3, BODY_W = 1.3, BODY_H = 1.05, BODY_Y0 = .565;
  const FRONT_Z = FZ + .575, BACK_Z = FZ - .575, CAV_BACK = FRONT_Z - .75;
  const OW = .66, OY0 = .045, OY1 = .485;
  {
    const sh = new THREE.Shape();
    sh.moveTo(-BODY_W / 2, 0); sh.lineTo(BODY_W / 2, 0);
    sh.lineTo(BODY_W / 2, BODY_H); sh.lineTo(-BODY_W / 2, BODY_H); sh.closePath();
    const hole = new THREE.Path();                      // 炉口：直壁 + 半圆拱券
    hole.moveTo(-OW / 2, OY0); hole.lineTo(OW / 2, OY0); hole.lineTo(OW / 2, OY1);
    hole.absarc(0, OY1, OW / 2, 0, Math.PI, false);
    hole.lineTo(-OW / 2, OY0);
    sh.holes.push(hole);
    const g = toIndexed(new THREE.ExtrudeGeometry(sh, { depth: FRONT_Z - CAV_BACK, bevelEnabled: false, curveSegments: 12 }));
    stone.push(stoneUV(g).translate(FX, BODY_Y0, CAV_BACK));
    /* 炉体后段：封住拱洞后口，外表面与前段错开 5mm 避免共面闪烁 */
    stone.push(stoneBox(BODY_W, BODY_H, CAV_BACK - .005 - BACK_Z, FX, BODY_Y0 + BODY_H / 2, (BACK_Z + CAV_BACK - .005) / 2));
    /* 炉前石台：压住炉口下沿，向前探出 32cm */
    stone.push(stoneBox(1.5, .05, .34, FX, .59, FRONT_Z + .15));
  }
  {
    const cavH = OY1 - OY0, cavY = BODY_Y0 + OY0 + cavH / 2;
    dark.push(new THREE.BoxGeometry(OW, cavH, .02).translate(FX, cavY, CAV_BACK + .01));          // 烟熏后壁
    for (const s of [-1, 1])
      dark.push(new THREE.BoxGeometry(.02, cavH, .70).translate(FX + s * (OW / 2 - .012), cavY, CAV_BACK + .36));  // 烟熏侧壁
  }
  /* 收口式烟道：三级逐层内收，顶部 3.475 咬进烟囱底（3.45） */
  for (const [w, d, y0, y1] of [[1.00, .90, 1.615, 2.235], [.84, .78, 2.235, 2.855], [.70, .68, 2.855, 3.475]])
    stone.push(stoneBox(w, y1 - y0, d, FX, (y0 + y1) / 2, FZ));
  /* 厚木壁炉台 + 两枚托木 */
  plank.push(planarUV(new THREE.BoxGeometry(1.56, .13, .30), PLANK_TILE).translate(FX, 1.68, -0.71));
  for (const s of [-1, 1]) dark.push(new THREE.BoxGeometry(.12, .11, .20).translate(FX + s * .52, 1.557, -0.80));

  /* 铁艺炉栅：前后两道横档 + 托柴栅条 + 正面竖栅；火钳斜靠在炉体左前角 */
  for (const y of [.625, .725]) for (const z of [-.76, -1.06])
    metal.push(new THREE.BoxGeometry(.58, .022, .022).translate(FX, y, z));
  for (let i = 0; i < 6; i++)
    metal.push(new THREE.BoxGeometry(.02, .02, .30).translate(FX + (i - 2.5) * .1, .625, -.91));
  for (let i = 0; i < 7; i++)
    metal.push(new THREE.BoxGeometry(.016, .10, .016).translate(FX + (i - 3) * .08, .675, -.76));
  for (const s of [-1, 1])
    metal.push(new THREE.BoxGeometry(.016, .10, .016).translate(FX + s * .28, .675, -1.06));
  {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const UP = new THREE.Vector3(0, 1, 0);
    const rod = (r, a, b) => {
      const d = new THREE.Vector3().subVectors(b, a), len = d.length();
      const g = new THREE.CylinderGeometry(r, r, len, 6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
      return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    };
    metal.push(rod(.011, V(1.18, FLOOR_Y, -.60), V(1.33, 1.36, -.74)));       // 拨火棍
    metal.push(new THREE.TorusGeometry(.028, .007, 6, 12).translate(1.335, 1.39, -.745));
    metal.push(rod(.008, V(1.06, FLOOR_Y, -.66), V(1.26, 1.30, -.73)));       // 火钳两臂
    metal.push(rod(.008, V(1.10, FLOOR_Y, -.58), V(1.27, 1.30, -.72)));
  }

  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x552211, emissive: new THREE.Color('#ff7a26'), emissiveIntensity: .8, roughness: 1,
  });
  const coals = new THREE.Mesh(new THREE.BoxGeometry(.52, .12, .24), coalMat);
  coals.position.set(2.0, .66, -.92); cabin.add(coals);          // 炭床收进炉膛、落在栅条上
  cabin.userData.coalMat = coalMat;
  const logStack = [];
  for (let i = 0; i < 3; i++)
    logStack.push(new THREE.CylinderGeometry(.05, .05, .44, 6)
      .rotateZ(Math.PI / 2).translate(0, .10 + i * .09, 0));
  const logs = new THREE.Mesh(mergeGeometries(logStack, false), MAT.logDk);
  disposeGeos(logStack);
  logs.position.set(2.0, .62, -.88); cabin.add(logs);

  /* =====================================================================
     餐桌：桌面抬到地板 + 0.74（顶面 1.34），倒角拼板 + 裙边 + 四腿横撑
     ===================================================================== */
  const TX = -1.8, TZ = -.2, TOP_Y = 1.34, TOP_T = .06;
  plank.push(planarUV(chamferSlab(1.5, TOP_T, .9, .012), PLANK_TILE, .15).translate(TX, TOP_Y - TOP_T, TZ));
  {
    const LEG_H = TOP_Y - TOP_T - FLOOR_Y;
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      dark.push(new THREE.BoxGeometry(.09, LEG_H, .09).translate(TX + sx * .63, FLOOR_Y + LEG_H / 2, TZ + sz * .36));
    for (const sz of [-1, 1]) dark.push(new THREE.BoxGeometry(1.21, .10, .035).translate(TX, TOP_Y - .11, TZ + sz * .36));
    for (const sx of [-1, 1]) dark.push(new THREE.BoxGeometry(.035, .10, .72).translate(TX + sx * .63, TOP_Y - .11, TZ));
    for (const sx of [-1, 1]) dark.push(new THREE.BoxGeometry(.05, .05, .72).translate(TX + sx * .63, .72, TZ));
    dark.push(new THREE.BoxGeometry(1.21, .05, .05).translate(TX, .72, TZ));
  }
  /* 桌面小物：陶碗 / 小油灯 / 陶杯（静态，不发光） */
  tint.push(paint(lathe([[0, 0], [.05, 0], [.088, .045], [.082, .05], [.045, .014], [0, .014]], 12)
    .translate(TX + .18, TOP_Y, TZ - .12), 0xb5643c));
  tint.push(paint(lathe([[0, 0], [.045, 0], [.058, .028], [.046, .062], [.02, .075], [0, .075]], 10)
    .translate(TX - .25, TOP_Y, TZ + .10), 0x4a4038));
  tint.push(paint(new THREE.CylinderGeometry(.008, .008, .07, 6).rotateZ(1.1)
    .translate(TX - .21, TOP_Y + .06, TZ + .10), 0x4a4038));
  tint.push(paint(new THREE.CylinderGeometry(.035, .03, .08, 10)
    .translate(TX + .30, TOP_Y + .04, TZ + .22), 0xd8c9a8));

  /* =====================================================================
     板凳 A / B：座面抬到地板 + 0.44（顶面 1.04）；四条微外倾凳腿严格收在座面投影内
     （旧版三条腿排在 ±0.34，座面只有 ±0.22，外侧两条腿悬空戳出 12cm）
     ===================================================================== */
  const SEAT_Y = 1.04, SEAT_T = .05, SEAT_W = .44, SPLAY = .08, TOPO = .155;
  const LEG_L = SEAT_Y - SEAT_T - FLOOR_Y + .004;
  const LEG_OFF = TOPO + (LEG_L / 2) * Math.sin(SPLAY);
  for (const sx of [-.85, -2.55]) {
    plank.push(planarUV(chamferSlab(SEAT_W, SEAT_T, SEAT_W, .010), PLANK_TILE).translate(sx, SEAT_Y - SEAT_T, -.2));
    for (const ax of [-1, 1]) for (const az of [-1, 1]) {
      const g = new THREE.BoxGeometry(.05, LEG_L, .05);
      g.rotateZ(ax * SPLAY).rotateX(-az * SPLAY);
      dark.push(g.translate(sx + ax * LEG_OFF, FLOOR_Y + (LEG_L / 2) * Math.cos(SPLAY), -.2 + az * LEG_OFF));
    }
    for (const ax of [-1, 1]) dark.push(new THREE.BoxGeometry(.03, .03, .356).translate(sx + ax * .178, .70, -.2));
  }

  /* =====================================================================
     置物架：托架 Y 从 -0.1（埋进地下）修正到 2.02 贴住搁板底，z=-3.2 不越过内壁 -3.43
     ===================================================================== */
  const SHELF_Y = 2.12, SHELF_TOP = SHELF_Y + .025;
  plank.push(planarUV(new THREE.BoxGeometry(1.2, .05, .3), PLANK_TILE).translate(0, SHELF_Y, -3.2));
  for (const sx of [-.5, .5]) {
    dark.push(new THREE.BoxGeometry(.05, .16, .26).translate(sx, 2.02, -3.2));
    dark.push(new THREE.BoxGeometry(.04, .04, .30).rotateX(.75).translate(sx, 1.93, -3.2));   // 斜撑
  }
  /* 书籍：五册不同封面色、轻微倾斜；陶罐 / 陶杯 / 倒挂的干草药束 */
  for (const [w, h, d, x, tilt, col] of [
    [.055, .21, .26, -.50, .05, 0x7a2e2a], [.048, .19, .25, -.44, -.04, 0x2f4a5c],
    [.060, .22, .26, -.38, .02, 0x6b5a2e], [.045, .17, .24, -.32, -.08, 0x3d5a3a],
    [.052, .20, .25, -.25, .16, 0x8a5a3a],
  ]) tint.push(paint(new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, SHELF_TOP + h / 2 - .004, -3.19), col));
  tint.push(paint(lathe([[0, 0], [.05, 0], [.075, .05], [.07, .11], [.042, .14], [.048, .16], [0, .16]], 12)
    .translate(.04, SHELF_TOP, -3.2), 0xa9573a));
  tint.push(paint(new THREE.CylinderGeometry(.04, .032, .07, 10).translate(.24, SHELF_TOP + .035, -3.17), 0xd8c9a8));
  tint.push(paint(new THREE.ConeGeometry(.045, .20, 7).rotateX(Math.PI).translate(.38, 1.99, -3.15), 0x7d7a45));
  for (let i = 0; i < 3; i++)
    tint.push(paint(new THREE.CylinderGeometry(.006, .006, .22, 5).rotateZ((i - 1) * .12)
      .translate(.38 + (i - 1) * .02, 2.02, -3.15), 0x8a7a4a));

  /* 壁炉前的薄编织地毯：底面高出地板 2mm，避免与地板共面闪烁 */
  const rug = new THREE.Mesh(new THREE.BoxGeometry(1.5, .008, 1.0), MAT.rug);
  rug.position.set(1.85, FLOOR_Y + .006, .10);
  rug.userData.noCast = true;
  cabin.add(rug);

  const tintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 });
  const addMerged = (geos, mat) => {
    if (!geos.length) return;
    cabin.add(new THREE.Mesh(mergeGeometries(geos, false), mat));
    disposeGeos(geos);
  };
  addMerged(stone, MAT.stone); addMerged(dark, MAT.logDk);
  addMerged(plank, MAT.plank); addMerged(metal, MAT.metal); addMerged(tint, tintMat);

  /* 炉火聚光：挪到炉膛前部，光轴正对炉口穿出（原先埋在实心炉体里，整盏灯被自身挡住） */
  const fireLight = new THREE.SpotLight(0xff9146, 0, 8, .95, .55, 1.6);
  fireLight.position.set(2.0, 1.0, -.80);
  fireLight.target.position.set(.2, .55, .3);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(512, 512);
  fireLight.shadow.camera.near = .3;
  fireLight.shadow.camera.far = 6;
  fireLight.shadow.bias = -.003;
  fireLight.shadow.normalBias = .02;
  scene.add(fireLight);
  scene.add(fireLight.target);
  const fireGlow = new THREE.PointLight(0xff9146, 0, 2.2, 2);
  fireGlow.position.set(2.0, .95, -.9);
  scene.add(fireGlow);
  cabin.userData.fireLight = fireLight;
  cabin.userData.fireGlow = fireGlow;

  const proxy = (x, y, z, w, h, d, tag) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    m.position.set(x, y, z);
    m.visible = false;
    m.userData.keep = true;
    m.userData.tag = tag;
    cabin.add(m);
  };
  /* 代理盒上沿抬到座面 1.04 / 拱顶 1.38 之上，座面与拱券都能点到 */
  proxy(-.85, .88, -.2, .62, .46, .62, 'seatA');
  proxy(-2.55, .88, -.2, .62, .46, .62, 'seatB');
  proxy(2.0, 1.0, -.78, .84, .80, .52, 'fire');
  proxy(.95, 2.36, HZ + .38, .42, .52, .42, 'lantern');

  window.__fireState = { on: true, level: 1, fuel: .6 };
  window.__lanternState = {
    on: true, fuel: .8, level: 1, warned: false,
    tier: 1, reach: 1, hotT: 0, goldK: 0,
    litSeconds: 0,
    everDry: false,
  };
}
