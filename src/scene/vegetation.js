import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* =====================================================================
   植被与细节层：乔木 / 树冠 / 叶卡 / 灌木 / 蕨 / 前景 / 树枝板根 / 草 / 落叶 / 蘑菇 / 垂藤 / 苔藓 / 野花 / 树桩 / 倒木
   严格保持 R() 与 D() 随机流调用顺序不变
   ===================================================================== */
export function buildVegetation({ world, TEX, inject, R, rnd, D, drnd, LAKE, lakeEdge, inPond, terrainH }) {
  /* --- 树 --- */
  const TRUNK_N = 54;
  const trunkGeo = new THREE.CylinderGeometry(.16, .40, 1, 7, 3, true);
  trunkGeo.translate(0, .5, 0);
  const trunkMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.bark, color: 0x9a8f7d, roughness: .95, metalness: 0,
  }), { key: 'bark', sway: .022 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TRUNK_N);
  trunks.castShadow = true; trunks.receiveShadow = true;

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
      trunks.setMatrixAt(i, m);
    });
    trunks.instanceMatrix.needsUpdate = true;
  }
  world.add(trunks);

  /* --- 树冠团 --- */
  const CANOPY_N = 210;
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const p = canopyGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      v.multiplyScalar(.82 + R() * .42);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    canopyGeo.computeVertexNormals();
  }
  const canopyMat = inject(new THREE.MeshStandardMaterial({
    color: 0x9cb46e, roughness: .92, flatShading: true, vertexColors: false,
  }), { key: 'canopy', sway: .06, weight: 'uv.y' });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, CANOPY_N);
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

  /* --- 灌木层 --- */
  const BUSH_N = 620;
  const bushGeo = new THREE.PlaneGeometry(1, 1); bushGeo.translate(0, .5, 0);
  const bushMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide, roughness: .9, color: 0xc8d8b8,
  }), { key: 'bush', sway: .07, weight: 'uv.y' });
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_N);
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

  /* --- 蕨类 --- */
  const FERN_N = 300;
  const fernGeo = new THREE.PlaneGeometry(1.5, 1.5); fernGeo.translate(0, .75, 0);
  const fernMat = inject(new THREE.MeshStandardMaterial({
    map: TEX.fern, alphaTest: .40, side: THREE.DoubleSide, roughness: .92, color: 0xcfdcbe,
  }), { key: 'fern', sway: .05, weight: 'uv.y' });
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, FERN_N);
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

    const RT_N = TRUNK_N * 4;
    const rootGeo = new THREE.CylinderGeometry(.03, .26, 1, 4, 1); rootGeo.translate(0, .5, 0);
    const roots = new THREE.InstancedMesh(rootGeo, trunkMat, RT_N);
    roots.castShadow = true;
    for (let i = 0; i < RT_N; i++) {
      const t = treeSpots[i % TRUNK_N];
      const a = (i / RT_N) * Math.PI * 2 + drnd(-.3, .3);
      const dir = new THREE.Vector3(Math.cos(a) * .86, .5, Math.sin(a) * .86).normalize();
      const len = drnd(.8, 1.7) * t.w;
      P.set(t.x + Math.cos(a) * .16, terrainH(t.x, t.z) - .12, t.z + Math.sin(a) * .16);
      Qq.setFromUnitVectors(UP, dir);
      V.set(t.w * drnd(.7, 1.2), len, t.w * drnd(.7, 1.2));
      M.compose(P, Qq, V); roots.setMatrixAt(i, M);
    }
    putColor(roots); world.add(roots);

    const CP2_N = 260;
    const cp2 = new THREE.InstancedMesh(canopyGeo, canopyMat, CP2_N);
    cp2.castShadow = true;
    {
      const col = new THREE.Color();
      for (let i = 0; i < CP2_N; i++) {
        const t = treeSpots[(D() * TRUNK_N) | 0];
        const a = D() * Math.PI * 2, r = drnd(.9, 2.9);
        P.set(t.x + Math.cos(a) * r, terrainH(t.x, t.z) + t.h * drnd(.68, .98) + drnd(-.35, .45), t.z + Math.sin(a) * r);
        Qq.setFromEuler(new THREE.Euler(drnd(0, 1), drnd(0, 6.3), drnd(0, 1)));
        const s = drnd(.45, 1.25);
        V.set(s, s * drnd(.6, .95), s);
        M.compose(P, Qq, V); cp2.setMatrixAt(i, M);
        col.setHSL(drnd(.19, .28), drnd(.32, .52), drnd(.40, .64));
        cp2.setColorAt(i, col);
      }
    }
    putColor(cp2); world.add(cp2);

    const grassMat = inject(new THREE.MeshStandardMaterial({
      map: TEX.grass, alphaTest: .40, side: THREE.DoubleSide, roughness: .95, color: 0xb9cf96,
    }), { key: 'grass', sway: .10, weight: 'uv.y' });
    const GRASS_N = 1100;
    const grassGeo = new THREE.PlaneGeometry(1, 1); grassGeo.translate(0, .5, 0);
    const grasses = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_N);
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

    const LIT_N = 460;
    const litGeo = new THREE.PlaneGeometry(.30, .30); litGeo.rotateX(-Math.PI / 2);
    const litter = new THREE.InstancedMesh(litGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide }), LIT_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < LIT_N; i++) {
        const a = D() * Math.PI * 2, r = drnd(3.5, 48);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (inPond(x, z, .8)) { i--; continue; }
        P.set(x, terrainH(x, z) + .025, z);
        Qq.setFromEuler(new THREE.Euler(0, D() * Math.PI * 2, 0));
        const s = drnd(.5, 1.7); V.set(s, 1, s);
        M.compose(P, Qq, V); litter.setMatrixAt(i, M);
        col.setHSL(D() < .55 ? drnd(.07, .11) : drnd(.20, .28), drnd(.18, .42), drnd(.20, .42));
        litter.setColorAt(i, col);
      }
    }
    putColor(litter); world.add(litter);

    const mushParts = [
      new THREE.CylinderGeometry(.045, .062, .24, 6).translate(0, .12, 0),
      new THREE.SphereGeometry(.17, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, .24, 0),
    ];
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
  const FLOWER_N = 172;
  let flowers;
  {
    const M2 = new THREE.Matrix4(), Q2 = new THREE.Quaternion(), V2 = new THREE.Vector3(), P2 = new THREE.Vector3();
    const putC = (im) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; };

    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2b, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const MOSS_N = 50;
    const mossGeo = new THREE.IcosahedronGeometry(1, 0);
    {
      const p = mossGeo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .38);
      mossGeo.computeVertexNormals();
    }
    const moss = new THREE.InstancedMesh(mossGeo, mossMat, MOSS_N);
    for (let i = 0; i < 46; i++) {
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

    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, side: THREE.DoubleSide });
    const flowerGeo = new THREE.IcosahedronGeometry(.045, 0);
    flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_N);
    {
      const col = new THREE.Color();
      for (let i = 0; i < FLOWER_N - 6; i++) {
        let x, z;
        for (let tries = 0; tries < 12; tries++) {
          const a = D() * Math.PI * 2, r = drnd(5, 40);
          x = Math.cos(a) * r; z = Math.sin(a) * r;
          if (!((Math.abs(x) < 4.6 && z > -1 && z < 8) || (z > 2 && z < 18 && Math.abs(x) < 2.0) ||
            inPond(x, z, .8) || Math.hypot(x, z - 9) < 6.2)) break;
        }
        P2.set(x, terrainH(x, z) + .04, z);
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

    const fallLogMat = new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x8a7a62, roughness: .95 });
    const FALL_N = 3;
    const fallGeo = new THREE.CylinderGeometry(.20, .26, 1, 8, 1);
    const fallLogs = new THREE.InstancedMesh(fallGeo, fallLogMat, FALL_N);
    fallLogs.receiveShadow = true;
    {
      const defs = [[-7.5, 5.5], [8.5, 2.0], [-6.0, -6.0]];
      for (let i = 0; i < FALL_N; i++) {
        const [fx, fz] = defs[i];
        const x = fx + drnd(-.5, .5), z = fz + drnd(-.5, .5);
        const len = drnd(2.2, 3.2);
        P2.set(x, terrainH(x, z) + .20, z);
        Q2.setFromEuler(new THREE.Euler(drnd(-.12, .12), D() * 6.283, Math.PI / 2 + drnd(-.1, .1)));
        V2.set(len, 1, 1);
        M2.compose(P2, Q2, V2);
        fallLogs.setMatrixAt(i, M2);
      }
    }
    putC(fallLogs); world.add(fallLogs);
  }

  return { treeSpots, FLOWER_N, flowers };
}

/* 散落山石：在岸石之后、栈桥/采集物之前调用以保持 D() 序列 */
export function buildScatteredRocks({ scene, MAT, D, drnd, inPond, terrainH }) {
  const ROCK_N = 46;
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, MAT.stone, ROCK_N);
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
