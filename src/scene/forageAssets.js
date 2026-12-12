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
    /* 新增几何细节专用局部 PRNG：绝不消耗 D() / drnd() 布局流 */
    let _pState = 0x2f6e2b1;
    const PR = () => {
      _pState = (_pState + 0x6D2B79F5) | 0;
      let t = Math.imul(_pState ^ (_pState >>> 15), 1 | _pState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const prnd = (a, b) => a + PR() * (b - a);

    const withColor = (geo, hex) => {
      const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo;
    };
    /* 沿折线生成锥形管（平行输运标架 + 解析法线），供分枝骨架使用 */
    const tube = (pts, radii, radial) => {
      const n = pts.length, row = radial + 1;
      const pos = [], nor = [], uv = [], idx = [];
      const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
        if (i === 0) { N.set(1, 0, 0); if (Math.abs(T.x) > .9) N.set(0, 0, 1); }
        N.addScaledVector(T, -N.dot(T)).normalize();
        B.crossVectors(T, N);
        for (let k = 0; k <= radial; k++) {
          const ang = k / radial * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
          const nx = N.x * ca + B.x * sa, ny = N.y * ca + B.y * sa, nz = N.z * ca + B.z * sa;
          nor.push(nx, ny, nz);
          pos.push(pts[i].x + nx * radii[i], pts[i].y + ny * radii[i], pts[i].z + nz * radii[i]);
          uv.push(k / radial, i / (n - 1));
        }
      }
      for (let i = 0; i < n - 1; i++)
        for (let k = 0; k < radial; k++) {
          const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    };
    /* 把一张叶卡的 uv 重映射进贴图的一个分区，并整体平移旋转 */
    const remapUV = (g, u0, u1, v0, v1) => {
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + (u1 - u0) * uv.getX(k), v0 + (v1 - v0) * uv.getY(k));
      return g;
    };

    /* --- 浆果丛：分枝骨架 + 交叉叶卡 + 光泽浆果串（单位高约 0.9m，实例缩放 0.85~1.25） --- */
    const leafCards = [], solidParts = [];
    const STEM_N = 5;
    for (let k = 0; k < STEM_N; k++) {
      const a = k / STEM_N * Math.PI * 2 + prnd(-.32, .32);
      const H = prnd(.56, .82), R = prnd(.17, .29);
      const pts = [], radii = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4, e = Math.pow(t, 1.25);
        pts.push(new THREE.Vector3(Math.cos(a) * R * e, H * (t - .20 * t * t), Math.sin(a) * R * e));
        radii.push(.021 - .013 * t);
      }
      solidParts.push(withColor(tube(pts, radii, 5), 0x4a3826));
      /* 叶卡：沿枝 3 张，枝梢再压 1 张，叶面大致朝上并带随机倾角 */
      for (const t of [.40, .66, .90, 1.0]) {
        const fi = Math.min(3.999, t * 4), i0 = Math.floor(fi);
        const p = pts[i0].clone().lerp(pts[i0 + 1], fi - i0);
        const s = prnd(.25, .34);
        const g = new THREE.PlaneGeometry(s, s);
        g.rotateX(-Math.PI / 2 + prnd(-.55, .45));
        g.rotateY(prnd(0, Math.PI * 2));
        g.translate(p.x + prnd(-.04, .04), p.y + prnd(-.02, .05), p.z + prnd(-.04, .04));
        leafCards.push(withColor(g, new THREE.Color().setHSL(prnd(.24, .30), prnd(.30, .45), prnd(.46, .60)).getHex()));
      }
      /* 浆果串：枝梢下沿垂挂 4 颗 */
      const tip = pts[4];
      for (let b = 0; b < 4; b++) {
        const ba = b * 1.57 + prnd(0, 1.1), br = prnd(.030, .058);
        solidParts.push(withColor(
          new THREE.SphereGeometry(prnd(.030, .042), 7, 5).translate(
            tip.x + Math.cos(ba) * br, tip.y - .035 - b * .024, tip.z + Math.sin(ba) * br),
          b % 3 === 0 ? 0xc81e3c : b % 3 === 1 ? 0x9c1530 : 0xe2405c));
      }
    }
    /* 丛心补叶：3 张交叉叶卡把中心填满，丛顶约 0.9m */
    for (let k = 0; k < 3; k++) {
      const s = prnd(.34, .40);
      const g = new THREE.PlaneGeometry(s, s);
      g.translate(0, s * .5, 0);
      g.rotateX(prnd(-.22, .22));
      g.rotateY(k / 3 * Math.PI + prnd(-.2, .2));
      g.translate(0, .52, 0);
      leafCards.push(withColor(g, new THREE.Color().setHSL(prnd(.24, .30), prnd(.30, .45), prnd(.48, .62)).getHex()));
    }
    const leafGeo = mergeGeometries(leafCards, false);
    const solidGeo = mergeGeometries(solidParts, false);
    disposeGeos(leafCards); disposeGeos(solidParts);
    /* 分组：0 = 叶卡（alphaTest 叶片贴图），1 = 枝干 + 浆果（低粗糙度光泽） */
    const berryGeo = mergeGeometries([leafGeo, solidGeo], true);
    leafGeo.dispose(); solidGeo.dispose();
    const berryLeafMat = new THREE.MeshStandardMaterial({
      map: TEX.leaf, alphaTest: .42, side: THREE.DoubleSide, roughness: .86, metalness: 0, vertexColors: true,
    });
    const berryFruitMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .26, metalness: 0,
    });

    /* --- 可采集蘑菇：LatheGeometry 弯曲菌柄 + 菌环 + 褶皱菌褶底面 + 斑点伞盖 --- */
    const mushParts = [];
    {
      const lathe = (profile, segs) => new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), segs);
      const stem = remapUV(lathe([[.050, 0], [.056, .02], [.045, .07], [.038, .13], [.035, .19], [.037, .235]], 10), .80, .97, .05, .95);
      const ring = remapUV(lathe([[.038, .190], [.058, .182], [.038, .174]], 10), .80, .97, .05, .95);
      const gills = remapUV(lathe([[.037, .232], [.152, .212]], 16), .80, .97, .05, .95);
      const cap = remapUV(lathe([[.154, .208], [.158, .222], [.142, .250], [.106, .278], [.060, .294], [0, .302]], 14), .01, .74, .05, .95);
      withColor(stem, 0xf2e9da);
      withColor(ring, 0xe6d9c2);
      withColor(cap, 0xffffff);
      /* 菌褶：沿周向交替明暗，叠出放射状褶皱（LatheGeometry 顶点序 = 周向段 × 剖面点数） */
      const gp = gills.attributes.position, gc = new Float32Array(gp.count * 3);
      for (let i = 0; i < gp.count; i++) {
        const seg = (i / 2) | 0;
        const dark = seg % 2 === 0 ? .74 : 1.0;
        gc[i * 3] = dark; gc[i * 3 + 1] = dark * .95; gc[i * 3 + 2] = dark * .86;
      }
      gills.setAttribute('color', new THREE.BufferAttribute(gc, 3));
      mushParts.push(stem, ring, gills, cap);
    }
    const mushGeo = mergeGeometries(mushParts, false);
    disposeGeos(mushParts);
    {
      /* 菌柄弯曲：越往上越偏，伞盖跟着歪向一侧（比装饰蘑菇的直筒更野生） */
      const p = mushGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = p.getY(i) / .302, k2 = k * k;
        p.setXYZ(i, p.getX(i) + .050 * k2, p.getY(i) - .012 * k2, p.getZ(i) + .018 * k2);
      }
      mushGeo.computeVertexNormals();
    }
    const mushMat = new THREE.MeshStandardMaterial({
      map: TEX.shroom, vertexColors: true, roughness: .60, metalness: 0, side: THREE.DoubleSide,
    });

    /* --- 散落柴火：带树皮的劈柴（弧面树皮 + 两个顺纹劈面 + 两端木心断面）+ 枯枝 --- */
    const woodParts = [];
    {
      const L = .50, R = .095, arc = 2.4, segs = 6;
      const pos = [], nor = [], uv = [], idx = [];
      const push = (x, y, z, nx, ny, nz, u, v) => {
        pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v);
        return pos.length / 3 - 1;
      };
      const x0 = -L / 2, x1 = L / 2;
      const ring = [];
      for (let i = 0; i <= segs; i++) {                     // 树皮弧面
        const a = -arc / 2 + arc * i / segs, cy = Math.cos(a), cz = Math.sin(a), u = .03 + .44 * i / segs;
        ring.push([push(x0, cy * R, cz * R, 0, cy, cz, u, .05), push(x1, cy * R, cz * R, 0, cy, cz, u, .95), a, cy, cz]);
      }
      for (let i = 0; i < segs; i++) idx.push(ring[i][0], ring[i][1], ring[i + 1][0], ring[i][1], ring[i + 1][1], ring[i + 1][0]);
      for (const end of [0, segs]) {                        // 两个顺纹劈面
        const [, , a, cy, cz] = ring[end], sgn = end === 0 ? -1 : 1;
        const ny = -Math.sin(a) * sgn, nz = Math.cos(a) * sgn;
        const p0 = push(x0, 0, 0, 0, ny, nz, .54, .05), p1 = push(x1, 0, 0, 0, ny, nz, .54, .45);
        const p2 = push(x0, cy * R, cz * R, 0, ny, nz, .96, .05), p3 = push(x1, cy * R, cz * R, 0, ny, nz, .96, .45);
        idx.push(p0, p1, p2, p1, p3, p2);
      }
      for (const [x, nx] of [[x0, -1], [x1, 1]]) {          // 两端木心断面（扇形）
        const c = push(x, 0, 0, nx, 0, 0, .75, .75), fan = [];
        for (let i = 0; i <= segs; i++) {
          const a = -arc / 2 + arc * i / segs, cy = Math.cos(a), cz = Math.sin(a);
          fan.push(push(x, cy * R, cz * R, nx, 0, 0, .75 + cz * .19, .75 + (cy - .55) * .19));
        }
        for (let i = 0; i < segs; i++) idx.push(c, fan[i], fan[i + 1]);
      }
      const log = new THREE.BufferGeometry();
      log.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      log.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      log.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      log.setIndex(idx);
      log.rotateX(-.62);                                      // 侧躺：一侧劈面朝天，树皮弧面露在侧面
      log.translate(0, .05, 0);
      woodParts.push(log);
      const twig = (r0, r1, len, yaw, tx, ty, tz) => remapUV(
        new THREE.CylinderGeometry(r0, r1, len, 6).rotateZ(Math.PI / 2).rotateY(yaw).translate(tx, ty, tz),
        .03, .47, .05, .95);
      woodParts.push(twig(.026, .034, .40, .52, .05, .035, .17));
      woodParts.push(twig(.011, .016, .34, -.74, -.04, .028, -.15));
      woodParts.push(twig(.009, .013, .26, .28, .12, .095, -.06));
    }
    const woodGeo = mergeGeometries(woodParts, false);
    disposeGeos(woodParts);
    const woodMat = new THREE.MeshStandardMaterial({
      map: TEX.firewood, roughness: .92, metalness: 0, side: THREE.DoubleSide,
    });

    const defs = [
      { type: 'wood', n: 8, geo: woodGeo, mat: woodMat },
      { type: 'berry', n: 10, geo: berryGeo, mat: [berryLeafMat, berryFruitMat] },
      { type: 'mushroom', n: 12, geo: mushGeo, mat: mushMat },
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
      const im = new THREE.InstancedMesh(d.geo, d.mat, d.n);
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
