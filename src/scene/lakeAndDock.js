import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* =====================================================================
   1. 湖面、雨天水洼、睡莲叶、芦苇、岸石
   ===================================================================== */
export function buildLakeSurfaceAndShore({ scene, TEX, MAT, U, inject, LAKE, WATER_Y, lakeEdge, terrainH, D, drnd }) {
  const waterU = {
    uTime: U.time,
    uDay: { value: 1 },
    uRain: { value: 0 },
    uSkyCol: { value: new THREE.Color('#9fc3d8') },
    uSunCol: { value: new THREE.Color('#fff3d6') },
    uSunDir: { value: new THREE.Vector3(.4, .7, .3) },
    uFogColor: { value: new THREE.Color('#b4c6c8') },
    uFogDensity: { value: .0055 },
    uDeep: { value: new THREE.Color('#12323a') },
    uShallow: { value: new THREE.Color('#2c5a44') },
  };
  const waterGeo = (() => {
    const AR = 72, RR = 5;
    const pos = [], uvs = [], idx = [];
    for (let j = 0; j <= RR; j++) {
      const rr = j / RR;
      for (let i = 0; i <= AR; i++) {
        const a = i / AR * Math.PI * 2;
        const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
        const r = Math.max(.02, e - .05) * (rr || .001);
        pos.push(LAKE.x + Math.cos(a) * r, 0, LAKE.z + Math.sin(a) * r);
        uvs.push(.5 - rr * .5, .5 - rr * .5);
      }
    }
    for (let j = 0; j < RR; j++)
      for (let i = 0; i < AR; i++) {
        const a = j * (AR + 1) + i, b = a + AR + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  })();
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: waterU,
      vertexShader: `
        varying vec2 vUv; varying vec3 vWPos; varying vec4 vReflUv;
        uniform mat4 uTexM;
        void main(){
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          vReflUv = uTexM * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec3 vWPos; varying vec4 vReflUv;
        uniform float uTime, uDay, uRain, uFogDensity, uReflMix;
        uniform vec3 uSkyCol, uSunCol, uSunDir, uFogColor, uDeep, uShallow;
        uniform sampler2D uRefl;
        void main(){
          vec2 p = vWPos.xz;
          float rimR = max(abs(vUv.x - .5), abs(vUv.y - .5)) * 2.0;
          float t = uTime;

          float dx = cos(p.x*2.3 + t*1.35) * .37
                   + cos(p.x*4.7 - t*1.9 + p.y*2.6) * .33
                   + cos(p.x*8.9 + t*2.7 + p.y*5.1) * .31;
          float dz = cos(p.y*1.6 - t*1.05) * .22
                   + cos(p.y*3.9 + t*1.6 - p.x*3.3) * .27
                   + cos(p.y*7.3 - t*2.2 + p.x*6.7) * .26;
          if (uRain > .01){
            float r1 = length(p*2.6 - vec2(t*.30, t*.22));
            float r2 = length(p*3.4 + vec2(t*.24, -t*.31));
            float ring = (sin(r1*9.0) * exp(-abs(fract(r1*.5 - t*.35) - .5)*9.0)
                        + sin(r2*11.0) * exp(-abs(fract(r2*.43 + t*.31) - .5)*9.0)) * .75;
            dx += ring * 1.3; dz += ring * 1.2;
          }
          vec3 N = normalize(vec3(-dx*.13, 1.0, -dz*.13));
          vec3 V = normalize(cameraPosition - vWPos);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          vec3 deep = uDeep * mix(.50, 1.0, uDay) * (1.0 - uRain*.30);
          vec3 shal = uShallow * mix(.50, 1.0, uDay) * (1.0 - uRain*.20);
          float shoreWave = sin(p.x*1.7 + p.y*1.3 + t*.55) * .025 + cos(p.x*3.1 - p.y*2.4 - t*.40) * .015;
          float rim = clamp(rimR + shoreWave, 0.0, 1.0);
          vec3 col = mix(deep, shal, smoothstep(.42, .94, rim) * .62);

          float caustic = pow(max(0.0, sin(p.x*4.2 + t*1.35) * cos(p.y*4.5 - t*1.05)), 3.0)
                        * smoothstep(.35, .82, rim) * (1.0 - smoothstep(.85, .98, rim));
          col += uSunCol * caustic * uDay * (1.0 - uRain*.65) * .09;

          vec3 R = reflect(-V, N);
          vec3 sky = uSkyCol * (1.0 - uRain*.45) * mix(.34, 1.0, smoothstep(-.02, .12, R.y));
          vec3 refl = sky;
          if (uReflMix > .5){
            vec2 ruv = vReflUv.xy / max(vReflUv.w, .0001);
            refl = mix(sky, texture2D(uRefl, ruv + N.xz * .05).rgb, .9);
          }
          col = mix(col, refl, clamp(.14 + fres*.72, 0.0, .88));

          float foam = smoothstep(.82, .90, rim) * (1.0 - smoothstep(.90, .98, rim));
          col = mix(col, uSkyCol * .45 + vec3(.38), foam * .18 * mix(.45, 1.0, uDay));

          vec3 L = normalize(uSunDir);
          float spec = pow(max(dot(R, L), 0.0), 110.0);
          float sheen = pow(max(dot(R, L), 0.0), 26.0);
          col += uSunCol * (spec * mix(.35, 1.45, uDay) + sheen * .10 * mix(.3, 1.0, uDay)) * (1.0 - uRain*.6);
          col += uSunCol * pow(max(dot(N, L)*.5+.5, 0.0), 24.0) * .05 * uDay;

          float alpha = .94 * (1.0 - smoothstep(.86, 1.0, rimR));

          float fd = length(vWPos - cameraPosition);
          float fogF = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }`,
    })
  );
  water.position.set(0, WATER_Y, 0);
  water.renderOrder = 1;
  scene.add(water);

  const puddles = [];
  {
    const defs = [[2.6, 6.8, .75], [-1.9, 4.9, .6], [1.3, 12.1, .7]];
    for (const [px, pz, pr2] of defs) {
      const pg = new THREE.CircleGeometry(pr2, 26).rotateX(-Math.PI / 2);
      const pp = pg.attributes.position;
      for (let k = 0; k < pp.count; k++)
        pp.setY(k, terrainH(px + pp.getX(k), pz + pp.getZ(k)) + .015);
      pp.needsUpdate = true;
      const m = new THREE.Mesh(pg, water.material);
      m.position.set(px, 0, pz);
      m.renderOrder = 1;
      m.visible = false;
      scene.add(m);
      puddles.push(m);
    }
  }

  {
    const padGeo = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2);
    const pads = new THREE.InstancedMesh(padGeo,
      new THREE.MeshStandardMaterial({ color: 0x4a7038, roughness: .68, side: THREE.DoubleSide }), 7);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < 7; i++) {
      const a = drnd(0, Math.PI * 2), rr = drnd(.30, .68);
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const x = LAKE.x + Math.cos(a) * e * rr, z = LAKE.z + Math.sin(a) * e * rr;
      p.set(x, WATER_Y + .012 + Math.sin(i * 2.1) * .008, z);
      q.setFromEuler(new THREE.Euler(drnd(-.03, .03), D() * Math.PI * 2, drnd(-.03, .03)));
      const sc = drnd(.16, .27);
      s.set(sc, 1, sc * drnd(.85, 1.1));
      m.compose(p, q, s);
      pads.setMatrixAt(i, m);
      col.setHSL(drnd(.24, .30), drnd(.34, .5), drnd(.30, .42));
      pads.setColorAt(i, col);
    }
    pads.instanceMatrix.needsUpdate = true;
    if (pads.instanceColor) pads.instanceColor.needsUpdate = true;
    scene.add(pads);
  }

  {
    const reedMat = inject(new THREE.MeshStandardMaterial({
      map: TEX.grass, alphaTest: .40, side: THREE.DoubleSide, roughness: .95, color: 0xa8c48c,
    }), { key: 'reed', sway: .09, weight: 'uv.y' });
    const REED_N = 32;
    const reedGeo = new THREE.PlaneGeometry(1, 1); reedGeo.translate(0, .5, 0);
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, REED_N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < REED_N; i++) {
      const a = D() * Math.PI * 2;
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const off = drnd(.08, .55);
      const x = LAKE.x + Math.cos(a) * (e + off);
      const z = LAKE.z + Math.sin(a) * (e + off);
      p.set(x, terrainH(x, z) - .04, z);
      q.setFromEuler(new THREE.Euler(0, D() * Math.PI * 2, 0));
      const sc = drnd(.9, 1.8);
      s.set(sc * drnd(.8, 1.2), sc, sc);
      m.compose(p, q, s);
      reeds.setMatrixAt(i, m);
      col.setHSL(drnd(.20, .26), drnd(.30, .5), drnd(.34, .52));
      reeds.setColorAt(i, col);
    }
    reeds.instanceMatrix.needsUpdate = true;
    if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    scene.add(reeds);
  }

  {
    const ST_N = 18;
    const stGeo = new THREE.CylinderGeometry(.5, .62, .5, 7);
    const stones = new THREE.InstancedMesh(stGeo, MAT.stone, ST_N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < ST_N; i++) {
      const a = (i / ST_N) * Math.PI * 2 + drnd(-.14, .14);
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const rr = e + drnd(-.18, .5);
      const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
      p.set(x, terrainH(x, z) + .02, z);
      q.setFromEuler(new THREE.Euler(drnd(-.12, .12), D() * Math.PI * 2, drnd(-.12, .12)));
      const sc = drnd(.30, .58);
      s.set(sc * drnd(.9, 1.3), sc * drnd(.6, .95), sc);
      m.compose(p, q, s);
      stones.setMatrixAt(i, m);
    }
    stones.instanceMatrix.needsUpdate = true;
    stones.castShadow = true;
    scene.add(stones);
  }

  return { waterU, water, puddles };
}

/* =====================================================================
   2. 木栈桥码头
   ===================================================================== */
export function buildDock({ world, TEX, LAKE, WATER_Y, lakeEdge, terrainH }) {
  const DOCK = { a: 3.02, deckY: WATER_Y + .42, wide: .75 };
  const DOCK_SPOT = 3;
  {
    const ca = Math.cos(DOCK.a), sa = Math.sin(DOCK.a);
    DOCK.ca = ca; DOCK.sa = sa;
    const e = lakeEdge(LAKE.x + ca, LAKE.z + sa);
    DOCK.e = e;
    DOCK.rOut = e - 4.4;
    DOCK.rIn = e + .85;
    const L = DOCK.rIn - DOCK.rOut;
    const cx = LAKE.x + ca * (DOCK.rOut + L / 2), cz = LAKE.z + sa * (DOCK.rOut + L / 2);
    DOCK.shoreY = terrainH(LAKE.x + ca * (DOCK.rIn + .6), LAKE.z + sa * (DOCK.rIn + .6));
    DOCK.yaw = Math.atan2(-ca, -sa);
    DOCK.rampEnd = DOCK.rIn + 1.15;
    const yawQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, DOCK.yaw, 0));
    const cosY = Math.cos(DOCK.yaw), sinY = Math.sin(DOCK.yaw);

    const dockPlankMat = new THREE.MeshStandardMaterial({
      map: TEX.plank, bumpMap: TEX.plankBump, bumpScale: .03, color: 0xb5a284, roughness: .95,
    });
    const dockDarkMat = new THREE.MeshStandardMaterial({ color: 0x5d4a35, roughness: .92 });
    const put = (m, cast = true) => {
      m.position.set(cx, DOCK.deckY, cz);
      m.quaternion.copy(yawQ);
      m.castShadow = cast; m.receiveShadow = true;
      world.add(m);
    };

    const deckGeos = [];
    for (let i = 0; i < 14; i++)
      deckGeos.push(new THREE.BoxGeometry(DOCK.wide * 2, .07, L / 14 - .035)
        .translate(0, 0, -L / 2 + L * (i + .5) / 14));
    {
      const rise = DOCK.shoreY - DOCK.deckY;
      const ramp = new THREE.BoxGeometry(DOCK.wide * 2, .06, 1.1);
      ramp.rotateX(Math.atan2(rise, 1.1));
      ramp.translate(0, rise / 2, -L / 2 - .55);
      deckGeos.push(ramp);
    }
    put(new THREE.Mesh(mergeGeometries(deckGeos, false), dockPlankMat));
    disposeGeos(deckGeos);

    const pileGeos = [];
    const stations = [L / 2 - .35, L / 2 - 1.55, -L / 2 + 1.55, -L / 2 + .35];
    for (const zs of stations) {
      pileGeos.push(new THREE.BoxGeometry(1.24, .10, .12).translate(0, -.16, zs));
      for (const sx of [-.62, .62]) {
        const wx = cx + sx * cosY + zs * sinY, wz = cz - sx * sinY + zs * cosY;
        const depth = Math.max(.5, DOCK.deckY - terrainH(wx, wz) + .12);
        pileGeos.push(new THREE.CylinderGeometry(.05, .07, 1, 7).translate(0, -.5, 0)
          .scale(1, depth, 1).translate(sx, -.02, zs));
      }
    }
    put(new THREE.Mesh(mergeGeometries(pileGeos, false), dockDarkMat));
    disposeGeos(pileGeos);

    const railGeos = [];
    for (const zR of [L / 2 - .12, L / 4, 0, -L / 4, -L / 2 + .65])
      for (const sx of [-DOCK.wide, DOCK.wide])
        railGeos.push(new THREE.CylinderGeometry(.030, .045, .95, 6).translate(0, .475, 0).translate(sx, 0, zR));
    for (const yy of [.95, .50])
      for (const sx of [-DOCK.wide, DOCK.wide])
        railGeos.push(new THREE.BoxGeometry(.05, .05, L - .25).translate(sx, yy, .1));
    railGeos.push(new THREE.BoxGeometry(DOCK.wide * 2 + .1, .06, .06).translate(0, .95, L / 2 - .12));
    put(new THREE.Mesh(mergeGeometries(railGeos, false), dockDarkMat), false);
    disposeGeos(railGeos);
  }

  function dockLocal(x, z) {
    const dx = x - LAKE.x, dz = z - LAKE.z;
    return [dx * DOCK.ca + dz * DOCK.sa, -dx * DOCK.sa + dz * DOCK.ca];
  }
  function dockGroundY(x, z) {
    const [r, s] = dockLocal(x, z);
    if (r < DOCK.rOut - .45 || r > DOCK.rampEnd || Math.abs(s) > 1.15) return null;
    if (r <= DOCK.rIn) return DOCK.deckY;
    const t = Math.min(1, (r - DOCK.rIn) / (DOCK.rampEnd - DOCK.rIn));
    return DOCK.deckY + (DOCK.shoreY - DOCK.deckY) * t;
  }

  return { DOCK, DOCK_SPOT, dockLocal, dockGroundY };
}

/* =====================================================================
   3. 睡莲花 + 水面涟漪 + planar 实时倒影
   ===================================================================== */
export function buildLakeWaterFeatures({
  scene, renderer, camera, QUALITY, LAKE, WATER_Y, lakeEdge,
  waterU, water, puddles, flowers, FLOWER_N, D, drnd, getFishingVisuals,
}) {
  {
    const col = new THREE.Color();
    for (let i = 0; i < 6; i++) {
      const idx = FLOWER_N - 6 + i;
      const a = drnd(0, Math.PI * 2), rr = drnd(.22, .60);
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const x = LAKE.x + Math.cos(a) * e * rr, z = LAKE.z + Math.sin(a) * e * rr;
      flowers.setMatrixAt(idx, new THREE.Matrix4().makeTranslation(x, WATER_Y + .035, z));
      col.setHSL(drnd(.0, .10), drnd(.5, .8), drnd(.82, .95));
      flowers.setColorAt(idx, col);
    }
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  }

  const RIPPLE_N = 8;
  const rippleGeo = new THREE.RingGeometry(.88, 1.0, 36).rotateX(-Math.PI / 2);
  const ripples = [];
  for (let i = 0; i < RIPPLE_N; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdfe9ee, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 2;
    mesh.userData.age = -1;
    scene.add(mesh);
    ripples.push(mesh);
  }
  function spawnRipple(x, y, z) {
    let slot = -1;
    for (let i = 0; i < RIPPLE_N; i++) {
      if (ripples[i].userData.age < 0) { slot = i; break; }
    }
    if (slot < 0) {
      let oldest = 0;
      for (let i = 1; i < RIPPLE_N; i++) {
        if (ripples[i].userData.age > ripples[oldest].userData.age) oldest = i;
      }
      slot = oldest;
    }
    const r = ripples[slot];
    r.position.set(x, y, z);
    r.userData.age = 0;
    r.visible = true;
  }
  function updateRipples(dt) {
    for (const r of ripples) {
      if (r.userData.age < 0) continue;
      r.userData.age += dt;
      const k = r.userData.age / 1.4;
      if (k >= 1) { r.userData.age = -1; r.visible = false; continue; }
      const sc = .2 + k * 2.2;
      r.scale.set(sc, 1, sc);
      r.material.opacity = (1 - k) * (1 - k) * .55;
    }
  }
  const _wRay = new THREE.Raycaster(), _wNdc = new THREE.Vector2();
  function tryWaterAt(cx, cy, doorDist) {
    _wNdc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    _wRay.setFromCamera(_wNdc, camera);
    const hits = _wRay.intersectObjects([water, ...puddles], false);
    if (!hits.length) return;
    const h = hits[0];
    if (doorDist !== null && doorDist < h.distance) return;
    spawnRipple(h.point.x, h.point.y, h.point.z);
  }

  const REFL_ON = QUALITY === 'high' || QUALITY === 'ultra';
  const reflRT = REFL_ON ? new THREE.WebGLRenderTarget(256, 256, { depthBuffer: true, type: THREE.HalfFloatType }) : null;
  const reflCam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .5, 400);
  const reflTexM = new THREE.Matrix4();
  const reflClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
  const _rF = new THREE.Vector3(), _rUp = new THREE.Vector3(), _rT = new THREE.Vector3();
  waterU.uRefl = { value: reflRT ? reflRT.texture : null };
  waterU.uReflMix = { value: REFL_ON ? 1 : 0 };
  waterU.uTexM = { value: reflTexM };
  function renderReflection() {
    const cp = camera.position;
    reflCam.position.set(cp.x, 2 * WATER_Y - cp.y, cp.z);
    camera.getWorldDirection(_rF); _rF.y = -_rF.y;
    _rUp.set(0, 1, 0).applyQuaternion(camera.quaternion); _rUp.y = -_rUp.y;
    _rT.copy(reflCam.position).add(_rF);
    reflCam.up.copy(_rUp);
    reflCam.fov = camera.fov; reflCam.aspect = camera.aspect;
    reflCam.lookAt(_rT);
    reflCam.updateProjectionMatrix();
    reflCam.updateMatrixWorld(true);
    reflTexM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    reflTexM.multiply(reflCam.projectionMatrix);
    reflTexM.multiply(reflCam.matrixWorldInverse);
    const { rodGroup, bobber, fishLine } = getFishingVisuals();
    const rodWas = rodGroup.visible, bobWas = bobber.visible, lineWas = fishLine.visible;
    rodGroup.visible = bobber.visible = fishLine.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.clippingPlanes = [reflClip];
    renderer.setRenderTarget(reflRT);
    renderer.render(scene, reflCam);
    renderer.clippingPlanes = [];
    renderer.setRenderTarget(prev);
    rodGroup.visible = rodWas; bobber.visible = bobWas; fishLine.visible = lineWas;
  }

  return { ripples, spawnRipple, updateRipples, tryWaterAt, REFL_ON, renderReflection };
}

/* =====================================================================
   4. 鱼群 + 钓点旗杆/代理 + 鱼竿/浮漂/鱼线
   ===================================================================== */
export function buildFishingAssets({
  scene, camera, U, inject, S, LAKE, WATER_Y, lakeEdge, terrainH, DOCK, D, drnd, getFS,
}) {
  function addSideAttr(geo, s) {
    const n = geo.attributes.position.count;
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(new Float32Array(n).fill(s), 1));
    return geo;
  }
  function injectWag(mat, key, freq, amp) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; attribute float aSide;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 fw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 fw = vec3(0.0);
          #endif
          float ph = fw.x*1.7 + fw.z*1.1;
          float th = aSide * (${Number(amp).toFixed(3)}) * sin(uTime * (${Number(freq).toFixed(3)}) + ph);
          float st = sin(th), ct = cos(th);
          float x2 = transformed.x * ct - transformed.z * st;
          float z2 = transformed.x * st + transformed.z * ct;
          transformed.x = x2; transformed.z = z2;`);
    };
    mat.customProgramCacheKey = () => 'wag' + key;
    return mat;
  }

  const FISH_KINDS = [
    { name: '翠鳞柳叶鱼', w: [.2, .9],  k: .44, col: 0x5f9450 },
    { name: '红鳍鲤',     w: [.9, 2.6], k: .30, col: 0xb35c3a },
    { name: '斑纹鲈',     w: [1.4, 3.8], k: .18, col: 0x50718f },
    { name: '金影鲌',     w: [2.6, 6.2], k: .08, col: 0xc9a44e },
    { name: '月影鱼', w: [3.8, 7.6], k: 0, col: 0x9db8d6, rare: true, hint: '晴夜月明 · 只在木栈桥尽头咬钩' },
    { name: '雨鲤',   w: [3.0, 6.4], k: 0, col: 0xd98a4a, rare: true, hint: '落雨时才浮起觅食 · 雨天任意钓位' },
    { name: '雾隐鳗', w: [2.4, 5.2], k: 0, col: 0x7d9484, rare: true, hint: '雾起时浮出湖心觅食 · 雾天任意钓位' },
    { name: '萤影鱼', w: [.6, 1.8],  k: 0, col: 0x9fe8c8, rare: true, hint: '夜里灯笼亮着 · 钩上挂萤饵（Q）才咬钩' },
  ];

  const FISH_N = 16;
  const fishParts = [
    addSideAttr(new THREE.SphereGeometry(.5, 8, 6).scale(.42, .5, 1.5), 0),
    addSideAttr(new THREE.PlaneGeometry(.30, .28).rotateY(Math.PI / 2).translate(0, 0, -.92), 1),
    addSideAttr(new THREE.PlaneGeometry(.30, .28).rotateY(Math.PI / 2).translate(0, 0, -.92), -1),
    addSideAttr(new THREE.PlaneGeometry(.46, .16).rotateX(-Math.PI / 2).translate(0, .12, -.05), 0),
  ];
  const fishGeo = mergeGeometries(fishParts, false);
  disposeGeos(fishParts);
  const fishMat = injectWag(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: .5, metalness: .12, side: THREE.DoubleSide,
    transparent: true, opacity: .92,
  }), 'fish', 7.5, .5);
  const fishes = new THREE.InstancedMesh(fishGeo, fishMat, FISH_N);
  fishes.frustumCulled = false;
  const fishParams = [];
  {
    const col = new THREE.Color();
    for (let i = 0; i < FISH_N; i++) {
      if (i === FISH_N - 4)
        fishParams.push({ a0: DOCK.a, da: .50, rr: .42, sp: drnd(.3, .5), ph: D() * 6.283, s: 1.05, dep: .14, rare: 'moon' });
      else if (i === FISH_N - 3)
        fishParams.push({ a0: drnd(0, Math.PI * 2), da: drnd(.55, 1.5), rr: .40, sp: drnd(.35, .8), ph: D() * 6.283, s: 1.10, dep: .12, rare: 'rain' });
      else if (i === FISH_N - 2)
        fishParams.push({ a0: 2.30, da: .90, rr: .52, sp: drnd(.22, .34), ph: D() * 6.283, s: 1.22, dep: .16, rare: 'fog' });
      else if (i === FISH_N - 1)
        fishParams.push({ a0: DOCK.a + .45, da: .34, rr: .30, sp: drnd(.5, .9), ph: D() * 6.283, s: .66, dep: .07, rare: 'glow' });
      else
        fishParams.push({
          a0: drnd(0, Math.PI * 2),
          da: drnd(.55, 1.5),
          rr: drnd(.30, .78),
          sp: drnd(.35, .8),
          ph: D() * 6.283,
          s: drnd(.42, .8),
          dep: drnd(.10, .24),
        });
      const f = fishParams[i];
      if (f.rare) {
        col.setHex(f.rare === 'moon' ? 0x9db8d6 : f.rare === 'rain' ? 0xd98a4a
          : f.rare === 'fog' ? 0x7d9484 : 0x9fe8c8);
      } else {
        const kr = D(); let acc = 0, kind = FISH_KINDS[0];
        for (let ki = 0; ki < 4; ki++) { acc += FISH_KINDS[ki].k; if (kr <= acc) { kind = FISH_KINDS[ki]; break; } }
        col.setHex(kind.col).offsetHSL(drnd(-.02, .02), drnd(-.08, .08), drnd(-.06, .06));
      }
      fishes.setColorAt(i, col);
    }
    if (fishes.instanceColor) fishes.instanceColor.needsUpdate = true;
    scene.add(fishes);
  }

  function fishCond() {
    return {
      moon: S.day < .35 && S.fog < .35 && S.rain < .3,
      rain: S.rain > .55,
      fog: S.fog > .55 && S.rain < .5,
      glowfish: (1 - S.day) > .45 && window.__lanternState.on && window.__lanternState.fuel > .06,
    };
  }
  const _zeroM = new THREE.Matrix4().makeScale(.001, .001, .001);
  const _fp = new THREE.Vector3(), _fe = new THREE.Euler(), _fq = new THREE.Quaternion(),
    _fs = new THREE.Vector3(), _fm = new THREE.Matrix4();
  function updateFish(t) {
    const c = fishCond();
    const fs = getFS();
    for (let i = 0; i < FISH_N; i++) {
      const f = fishParams[i];
      let sc = f.s;
      if (f.rare === 'moon' && !c.moon) sc = 0;
      else if (f.rare === 'rain' && !c.rain) sc = 0;
      else if (f.rare === 'fog' && !c.fog) sc = 0;
      else if (f.rare === 'glow' && !(c.glowfish && fs.bait)) sc = 0;
      if (sc === 0) {
        if (!f._hidden) {
          f._hidden = true;
          fishes.setMatrixAt(i, _zeroM);
        }
        continue;
      }
      f._hidden = false;
      const per = f.da * 2;
      const ph2 = (t * f.sp * .85 + f.ph) % per;
      const tri = ph2 < f.da ? ph2 : per - ph2;
      const dir = ph2 < f.da ? 1 : -1;
      const a = f.a0 - f.da + tri;
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const rr = e * Math.max(.18, f.rr);
      const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
      _fp.set(x, WATER_Y - f.dep + Math.sin(t * 1.1 + f.ph) * .03, z);
      _fe.set(Math.sin(t * 1.6 + f.ph) * .12, dir > 0 ? -a : -a + Math.PI, dir > 0 ? .20 : -.20);
      _fq.setFromEuler(_fe);
      _fs.setScalar(sc);
      _fm.compose(_fp, _fq, _fs);
      fishes.setMatrixAt(i, _fm);
    }
    fishes.instanceMatrix.needsUpdate = true;
  }

  const FISH_SPOTS = [
    { a: 3.55, off: .55 },
    { a: 2.60, off: .60 },
    { a: -2.65, off: .55 },
    { a: DOCK.a, off: -(DOCK.e - DOCK.rOut) + .35, dock: true },
  ];
  for (const s of FISH_SPOTS) {
    const e = lakeEdge(LAKE.x + Math.cos(s.a), LAKE.z + Math.sin(s.a));
    s.x = LAKE.x + Math.cos(s.a) * (e + s.off);
    s.z = LAKE.z + Math.sin(s.a) * (e + s.off);
    s.y = s.dock ? DOCK.deckY : terrainH(s.x, s.z);
    s.yaw = Math.atan2(-(LAKE.x - s.x), -(LAKE.z - s.z));
  }
  window.__fishSpots = FISH_SPOTS;

  const fishGroup = new THREE.Group();
  {
    const pg = new THREE.BoxGeometry(.9, 1.5, .9), pm = new THREE.MeshBasicMaterial();
    FISH_SPOTS.forEach((s, i) => {
      const m = new THREE.Mesh(pg, pm);
      m.position.set(s.x, s.y + .75, s.z);
      m.visible = false;
      m.userData.keep = true;
      m.userData.tag = 'fish' + i;
      fishGroup.add(m);
    });
    scene.add(fishGroup);
  }
  {
    const poleParts = [
      new THREE.CylinderGeometry(.028, .045, 1.05, 6).translate(0, .52, 0),
      new THREE.PlaneGeometry(.30, .20).translate(.19, .88, 0),
    ];
    const poleGeo = mergeGeometries(poleParts, false);
    disposeGeos(poleParts);
    const marks = new THREE.InstancedMesh(poleGeo, inject(new THREE.MeshStandardMaterial({
      color: 0xc9b48a, roughness: .8, side: THREE.DoubleSide,
    }), { key: 'mark', sway: .05, weight: 'uv.y' }), FISH_SPOTS.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    FISH_SPOTS.forEach((s, i) => {
      p.set(s.x, s.y, s.z);
      q.setFromEuler(new THREE.Euler(0, s.side === -1 ? 0 : Math.PI, 0));
      m.compose(p, q, sv);
      marks.setMatrixAt(i, m);
    });
    marks.instanceMatrix.needsUpdate = true;
    marks.castShadow = true;
    scene.add(marks);
  }

  scene.add(camera);
  const rodGroup = new THREE.Group();
  {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.011, .02, 1.75, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: .65 }));
    rod.geometry.translate(0, .875, 0);
    rodGroup.add(rod);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(.042, .042, .05, 10),
      new THREE.MeshStandardMaterial({ color: 0x3d3a36, roughness: .4, metalness: .5 }));
    reel.rotation.z = Math.PI / 2; reel.position.set(.02, .3, .04);
    rodGroup.add(reel);
  }
  const rodTip = new THREE.Object3D();
  rodTip.position.set(0, 1.72, 0);
  rodGroup.add(rodTip);
  rodGroup.position.set(.30, -.34, -.52);
  rodGroup.rotation.x = -.15;
  rodGroup.visible = false;
  camera.add(rodGroup);

  const bobber = new THREE.Group();
  {
    const top = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd94b32, roughness: .4 }));
    top.position.y = .035;
    const bot = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: .4 }));
    bot.position.y = -.03; bot.scale.y = .8;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .17, 6),
      new THREE.MeshStandardMaterial({ color: 0xd94b32, roughness: .5 }));
    stick.position.y = .11;
    bobber.add(top, bot, stick);
  }
  bobber.visible = false;
  scene.add(bobber);

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
  const fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8e8e8, transparent: true, opacity: .55 }));
  fishLine.frustumCulled = false;
  fishLine.visible = false;
  scene.add(fishLine);

  return {
    FISH_KINDS, FISH_N, fishes, fishParams, fishCond, updateFish,
    FISH_SPOTS, fishGroup, rodGroup, rodTip, bobber, lineGeo, fishLine,
  };
}
