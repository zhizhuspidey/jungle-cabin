import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* =====================================================================
   可采集资产：柴火 / 浆果丛 / 蘑菇 + 高亮光点与聚焦光环
   严格保持 D() / hashy() 调用顺序
   ===================================================================== */
export function buildForageAssets({ world, scene, renderer, TEX, U, D, drnd, inPond, treeSpots, dockGroundY, terrainH }) {
  const FORAGE = {
    names: { wood: '柴火', berry: '浆果', mushroom: '蘑菇' },
    glowCol: { wood: 0xffb45c, berry: 0xff5f6d, mushroom: 0x9ff0d8 },
    inv: { wood: 0, berry: 0, mushroom: 0, cooked: 0, flies: 0, gold: 0 },
    items: [], im: [],
    nextHint: 0, wT: 0,
    hl: null,
    near: null,
    glowDY: 1.06,
  };
  window.__forage = FORAGE;

  const hashy = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  function loadBag() {
    try {
      return Object.assign({ wood: 0, berry: 0, mushroom: 0, cooked: 0, flies: 0, gold: 0 },
        JSON.parse(localStorage.getItem('jc-forage-v1')) || {});
    } catch {
      return { wood: 0, berry: 0, mushroom: 0, cooked: 0, flies: 0, gold: 0 };
    }
  }
  function saveBag() {
    try { localStorage.setItem('jc-forage-v1', JSON.stringify(FORAGE.inv)); } catch {}
  }
  const FORAGE_ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  {
    const withColor = (geo, hex) => {
      const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo;
    };
    const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
    const berryParts = [
      withColor(new THREE.CylinderGeometry(.018, .030, .40, 5).translate(.03, .20, 0), 0x5c452e),
      withColor(new THREE.CylinderGeometry(.013, .022, .34, 5).rotateZ(.46).translate(.21, .30, .10), 0x4e3a26),
      withColor(new THREE.CylinderGeometry(.012, .020, .30, 5).rotateZ(-.52).translate(-.20, .28, -.08), 0x513c28),
      withColor(new THREE.SphereGeometry(.32, 9, 7).translate(0, .50, 0), 0x3f5c2b),
      withColor(new THREE.SphereGeometry(.25, 8, 6).translate(.29, .40, .11), 0x496838),
      withColor(new THREE.SphereGeometry(.24, 8, 6).translate(-.27, .39, -.11), 0x385227),
      withColor(new THREE.SphereGeometry(.21, 7, 6).translate(.06, .70, -.15), 0x446230),
    ];
    for (let b = 0; b < 14; b++) {
      const a = b * 2.39996 + .6;
      const rr = .28 + (b % 3) * .07;
      const yy = .38 + (b % 6) * .058;
      berryParts.push(withColor(
        new THREE.SphereGeometry(.072 * (b % 4 === 0 ? 1.1 : .9), 7, 5)
          .translate(Math.cos(a) * rr, yy, Math.sin(a) * rr),
        b % 3 === 0 ? 0xff5f72 : b % 3 === 1 ? 0xef3d55 : 0xd62c45));
    }
    const berryGeo = mergeGeometries(berryParts, false);
    disposeGeos(berryParts);

    const mushParts = [
      withColor(new THREE.CylinderGeometry(.045, .065, .2, 6).translate(0, .10, 0), 0xe8dcc8),
      withColor(new THREE.SphereGeometry(.15, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, .20, 0), 0xb5432f),
    ];
    const mushGeo = mergeGeometries(mushParts, false);
    disposeGeos(mushParts);

    const defs = [
      { type: 'wood', n: 8, geo: withColor(new THREE.CylinderGeometry(.085, .11, .5, 7).rotateZ(Math.PI / 2), 0x7a5b3d) },
      { type: 'berry', n: 10, geo: berryGeo },
      { type: 'mushroom', n: 12, geo: mushGeo },
    ];
    const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V4 = new THREE.Vector3(), P4 = new THREE.Vector3();
    const badCommon = (x, z) =>
      inPond(x, z, .9) || Math.hypot(x, z) > 58 ||
      treeSpots.some(t => Math.hypot(x - t.x, z - t.z) < .6 * t.w) || dockGroundY(x, z) !== null;
    const badCabin = (x, z) =>
      (Math.abs(x) < 4.6 && z > -1 && z < 7.5) || (z > 2 && z < 18 && Math.abs(x) < 2.2);
    const SPOT = {
      berry: { x: -18, z: 22, r: 14 },
      mushroom: { x: 18, z: 12, r: 16 },
    };
    const treesAround = sp => treeSpots.filter(t => Math.hypot(t.x - sp.x, t.z - sp.z) < sp.r);
    const nearTrees = treeSpots
      .map(t => ({ t, d: Math.hypot(t.x, t.z) }))
      .filter(o => o.d > 10.5 && o.d < 40)
      .sort((a, b) => a.d - b.d)
      .map(o => o.t);
    const berryPool = treesAround(SPOT.berry);
    const mushPool = treesAround(SPOT.mushroom);
    const BERRY_HOME = (nearTrees.length ? nearTrees : treeSpots).slice(0, 5);
    const BERRY_TREES = berryPool.length >= 3 ? berryPool : (nearTrees.length >= 4 ? nearTrees : treeSpots);
    const MUSH_TREES = mushPool.length >= 3 ? mushPool : treeSpots;
    const placed = [];
    const tooClose = (x, z, gap) => placed.some(o => Math.hypot(x - o.x, z - o.z) < gap);
    for (const d of defs) {
      const im = new THREE.InstancedMesh(d.geo, vcMat, d.n);
      const imIdx = FORAGE.im.length;
      for (let i = 0; i < d.n; i++) {
        const j = D();
        const tr = d.type === 'berry'
          ? (i < 3 ? BERRY_HOME[i % BERRY_HOME.length]
            : BERRY_TREES[((j * BERRY_TREES.length) | 0) % BERRY_TREES.length])
          : d.type === 'mushroom'
            ? MUSH_TREES[((j * MUSH_TREES.length) | 0) % MUSH_TREES.length]
            : treeSpots[((j * treeSpots.length) | 0) % treeSpots.length];
        let x, z, tries = 0;
        do {
          if (d.type === 'wood' && i < 5) {
            const a = D() * Math.PI * 2, r = drnd(.8, 1.9);
            x = -4.45 + Math.cos(a) * r; z = 4.35 + Math.sin(a) * r;
          } else if (d.type === 'wood') {
            const a = D() * Math.PI * 2, r = drnd(5, 9);
            x = Math.cos(a) * r; z = Math.sin(a) * r;
          } else if (d.type === 'berry') {
            const a = D() * Math.PI * 2, r = drnd(2.0, 3.2);
            x = tr.x + Math.cos(a) * r; z = tr.z + Math.sin(a) * r;
          } else {
            const a = D() * Math.PI * 2, r = drnd(.9, 1.7);
            x = tr.x + Math.cos(a) * r; z = tr.z + Math.sin(a) * r;
          }
          tries++;
        } while ((badCommon(x, z) ||
          ((d.type === 'wood' && i < 5)
            ? (Math.abs(x) < 3.6 && z > -1 && z < 6.2)
            : badCabin(x, z)) ||
          (!(d.type === 'wood' && i < 5) && tooClose(x, z, d.type === 'mushroom' ? 1.2 : 2.1))
        ) && tries < 24);
        if (d.type !== 'wood' && (badCommon(x, z) || badCabin(x, z))) {
          for (let k = 0; k < 24; k++) {
            const a = hashy(i * 3.7 + 1.3 + k * .71) * Math.PI * 2;
            const r = 11 + hashy(i * 5.1 + 2.2 + k * 1.37) * 7;
            const cx = Math.cos(a) * r, cz = Math.sin(a) * r + 4;
            if (!badCommon(cx, cz) && !badCabin(cx, cz)) { x = cx; z = cz; break; }
          }
        }
        const y = terrainH(x, z);
        P4.set(x, y - .02, z);
        Q4.setFromEuler(new THREE.Euler(
          d.type === 'wood' ? drnd(-.10, .10) : 0, D() * Math.PI * 2,
          d.type === 'wood' ? drnd(-.12, .12) : 0));
        const sc = drnd(.85, 1.25);
        V4.set(sc, sc, sc);
        M4.compose(P4, Q4, V4);
        im.setMatrixAt(i, M4);
        placed.push({ x, z });
        FORAGE.items.push({ type: d.type, im: imIdx, slot: i, idx: FORAGE.items.length, x, y, z, base: M4.clone(), hidden: false, respawn: 0 });
      }
      FORAGE.im.push(im);
      im.instanceMatrix.needsUpdate = true;
      world.add(im);
    }
    FORAGE.inv = loadBag();
    saveBag();
  }
  FORAGE.items.forEach((it, i) => { it.ready = true; it.roll = hashy(i + 1); it.wHidden = false; });

  // 采集物高亮光点与聚焦光环
  {
    const N = FORAGE.items.length;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const ph = new Float32Array(N);
    const c = new THREE.Color();
    FORAGE.items.forEach((it, i) => {
      pos[i * 3] = it.x; pos[i * 3 + 1] = it.y + FORAGE.glowDY; pos[i * 3 + 2] = it.z;
      c.setHex(FORAGE.glowCol[it.type]);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      ph[i] = D() * 6.283;
      it.glowPhase = ph[i];
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: U.time, uMap: { value: TEX.dot },
        uPix: { value: renderer.getPixelRatio() },
        uDay: { value: 1 },
        uGain: { value: 1 },
        uReach: { value: 1 },
      },
      vertexShader: `
        attribute vec3 aColor; attribute float aPhase;
        uniform float uTime, uPix, uDay, uGain, uReach;
        varying vec3 vC; varying float vA;
        void main(){
          vec3 p = position;
          p.y += sin(uTime * 1.5 + aPhase) * .065;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          float pulse = .58 + .42 * sin(uTime * 1.9 + aPhase);
          float far = 46.0 * uReach;
          float distK = smoothstep(far, 14.0 * uReach, dist) * smoothstep(.55, 2.7, dist);
          gl_PointSize = uPix * (4.4 + 3.0 * pulse) * distK
                       * clamp(20.0 / max(dist, 1.0), .45, 1.7);
          vC = aColor;
          vA = pulse * distK * uGain * mix(.52, 1.0, 1.0 - uDay);
          if (gl_PointSize < .5) vA = 0.0;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vC; varying float vA;
        void main(){
          if (vA < .004) discard;
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vC, t.a * t.a * vA);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 2;
    scene.add(pts);

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const fMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: U.time, uMap: { value: TEX.dot },
        uPix: { value: renderer.getPixelRatio() },
        uColor: { value: new THREE.Color(0xffc46a) },
        uDay: { value: 1 },
        uGain: { value: 1 },
      },
      vertexShader: `
        uniform float uTime, uPix;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          float pulse = .5 + .5 * sin(uTime * 3.2);
          gl_PointSize = (34.0 + 10.0 * pulse) * uPix * clamp(9.0 / max(dist, 1.0), .5, 1.6);
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform float uTime, uDay, uGain; uniform vec3 uColor;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          float soft = smoothstep(1.0, .15, r) * smoothstep(.02, .42, r) * .85
                     + smoothstep(.35, .0, r) * .55;
          float pulse = .72 + .28 * sin(uTime * 3.2);
          float dayK = mix(1.0, .92, uDay);
          gl_FragColor = vec4(uColor, soft * pulse * uGain * dayK);
        }`,
    });
    const fPts = new THREE.Points(fGeo, fMat);
    fPts.frustumCulled = false; fPts.renderOrder = 3; fPts.visible = false;
    scene.add(fPts);

    FORAGE.hl = { pts, mat, geo, fPts, fMat, fGeo };
  }

  return { FORAGE, FORAGE_ZERO, hashy, loadBag, saveBag };
}
