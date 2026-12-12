import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* 独立局部 PRNG：新增岩石/甲板/荷花/缆桩细节一律走这里，绝不消耗 R() / D() 布局流 */
export function makePRNG(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function h3(i, j, k) {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
  const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), h = h3(ix + 1, iy + 1, iz + 1);
  const x0 = a + (b - a) * ux, x1 = c + (d - c) * ux, x2 = e + (f - e) * ux, x3 = g + (h - g) * ux;
  const y0 = x0 + (x1 - x0) * uy, y1 = x2 + (x3 - x2) * uy;
  return y0 + (y1 - y0) * uz;
}

/* 自然岩石原型：细分二十面体 → 3D 噪声位移 → 若干平面削切（扁平分层削面）→ 底部压平坐进地里。
   非索引几何 + computeVertexNormals 得到面法线：削面棱线清晰，淘汰 7 棱平顶圆柱墩与原生态 20 面体 */
export function rockProto(detail, seed) {
  const R = makePRNG(seed);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const p = geo.attributes.position;
  const ox = R() * 20, oy = R() * 20, oz = R() * 20;
  const cuts = [];
  const NC = 5 + ((R() * 3) | 0);
  for (let k = 0; k < NC; k++) {
    const a = R() * 6.2832, tilt = R() * 1.25;
    cuts.push({
      nx: Math.sin(tilt) * Math.cos(a), ny: Math.cos(tilt), nz: Math.sin(tilt) * Math.sin(a),
      d: .60 + R() * .28,
    });
  }
  const sx = .82 + R() * .36, sy = .70 + R() * .30, sz = .82 + R() * .36;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    x /= len; y /= len; z /= len;
    const n = vnoise3(x * 1.5 + ox, y * 1.5 + oy, z * 1.5 + oz) * .62
            + vnoise3(x * 3.4 + oz, y * 3.4 + ox, z * 3.4 + oy) * .38;
    const k = .74 + n * .56;
    x *= k * sx; y *= k * sy; z *= k * sz;
    for (const c of cuts) {
      const dot = x * c.nx + y * c.ny + z * c.nz;
      if (dot > c.d) { const e = dot - c.d; x -= c.nx * e; y -= c.ny * e; z -= c.nz * e; }
    }
    if (y < -.42) y = -.42 - (y + .42) * .12;
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/* 睡莲叶：带 V 形缺口的圆叶，外缘微翘；uv 平面映射，叶脉贴图直接铺满 */
function lilyPadProto() {
  const SEG = 28, NOTCH = .30;
  const pos = [0, 0, 0], uv = [.5, .5], nor = [0, 1, 0], idx = [];
  const ring = (r, y) => {
    for (let i = 0; i <= SEG; i++) {
      const a = NOTCH + (6.2832 - NOTCH * 2) * i / SEG;
      const cx = Math.cos(a), sz = Math.sin(a);
      pos.push(cx * r, y, sz * r);
      uv.push(.5 + cx * r * .5, .5 + sz * r * .5);
      nor.push(-cx * y * 4, 1, -sz * y * 4);
    }
  };
  ring(.56, 0); ring(1, .05);
  const r1 = 1, r2 = 1 + SEG + 1;
  for (let i = 0; i < SEG; i++) {
    idx.push(0, r1 + i + 1, r1 + i);
    idx.push(r1 + i, r1 + i + 1, r2 + i, r1 + i + 1, r2 + i + 1, r2 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
    nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
  }
  return g;
}

/* 睡莲花：三层花瓣（外层平展、内层抱拢）+ 黄色花心，花瓣沿长度方向外翻并带内凹 */
function lilyFlowerProto() {
  const parts = [];
  const petal = (az, len, wid, open, curl, cup, y0) => {
    const N = 4, pos = [], uv = [], idx = [];
    let r = .012, y = y0, a = open;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const w = wid * Math.sin(Math.PI * Math.pow(t, .72)) * (1 - .12 * t) + .002;
      const cy = y + cup * (1 - t) * .4;
      pos.push(-w, y, r, 0, cy, r - cup * .5 * Math.sin(Math.PI * t), w, y, r);
      uv.push(0, t, .5, t, 1, t);
      r += len / N * Math.sin(a); y += len / N * Math.cos(a); a += curl / N;
    }
    for (let i = 0; i < N; i++) {
      const b = i * 3, c = b + 3;
      idx.push(b, b + 1, c, b + 1, c + 1, c, b + 1, b + 2, c + 1, b + 2, c + 2, c + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.rotateY(az);
    const cols = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < cols.length; i += 3) {
      const t = (i / 3 % (N + 1)) / N;
      cols[i] = 1; cols[i + 1] = .96 - t * .16; cols[i + 2] = .94 - t * .10;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  };
  const layers = [
    [9, .118, .046, 1.18, .55, .012, .004],
    [8, .100, .040, .78, .48, .010, .012],
    [6, .078, .031, .36, .40, .008, .020],
  ];
  for (const [n, len, wid, open, curl, cup, y0] of layers)
    for (let k = 0; k < n; k++)
      parts.push(petal(k / n * 6.2832 + (n === 8 ? .39 : 0), len, wid, open, curl, cup, y0));
  const core = new THREE.SphereGeometry(.022, 8, 5).scale(1, .7, 1).translate(0, .026, 0);
  const cc = new Float32Array(core.attributes.position.count * 3);
  for (let i = 0; i < cc.length; i += 3) { cc[i] = 1; cc[i + 1] = .78; cc[i + 2] = .12; }
  core.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  parts.push(core);
  const g = mergeGeometries(parts, false);
  disposeGeos(parts);
  return g;
}

/* 钓点小旗：沿 -z 展开（实例 yaw 下 -z 指向湖心），旗尾收窄；uv.x = 离桩距离，供风摆加权 */
function pennantGeo(len, h, yc) {
  const NX = 6, NY = 2, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NY; j++) {
    const v = j / NY;
    for (let i = 0; i <= NX; i++) {
      const u = i / NX, hh = h * (1 - .42 * u);
      pos.push(0, yc + (v - .5) * hh, -len * u);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* 岸石材质：自然花岗岩 + 贴水湿润压暗 + 水线附近的青苔过渡（按世界高度与噪声在片元里叠） */
function makeShoreRockMaterial(TEX, WATER_Y) {
  const m = new THREE.MeshStandardMaterial({
    map: TEX.rock, bumpMap: TEX.rockBump, bumpScale: .09, color: 0xffffff, roughness: .93,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWaterY = { value: WATER_Y };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWPos = (modelMatrix * wp4).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; uniform float uWaterY;
        float rh21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float rvn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(rh21(i),rh21(i+vec2(1,0)),f.x), mix(rh21(i+vec2(0,1)),rh21(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float hgt = vWPos.y - uWaterY;
          float n = rvn(vWPos.xz*5.0)*.6 + rvn(vWPos.xz*13.0)*.4;
          float moss = smoothstep(.40, .05, hgt) * smoothstep(.30, .60, n);
          vec3 mossCol = mix(vec3(.13,.22,.07), vec3(.29,.42,.15), rvn(vWPos.xz*23.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, moss*.82);
          diffuseColor.rgb *= mix(1.0, .44, 1.0 - smoothstep(.02, .26 + n*.10, hgt));
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .30, 1.0 - smoothstep(.02, .26, vWPos.y - uWaterY));`);
  };
  m.customProgramCacheKey = () => 'shoreRock';
  return m;
}

/* 倒影代理：把木屋与树干烘成 1 个只对倒影相机可见的顶点色网格（world 空间，丢掉贴图）。
   auto 档 128² 的倒影里它与真身难以分辨，却把二十多次绘制压成 1 次；源几何体用完即释放 */
function buildReflProxy(roots, layer) {
  const parts = [], col = new THREE.Color(), mat4 = new THREE.Matrix4();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(o => {
      if (!o.isMesh || !o.visible || Array.isArray(o.material)) return;
      const m = o.material;
      if (!m.color || m.transparent || m.isShaderMaterial || m.alphaTest > 0) return;
      col.copy(m.color);
      if (m.map) col.multiplyScalar(.58);
      const n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < n; i++) {
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        if (!g.attributes.normal) g.computeVertexNormals();
        if (o.isInstancedMesh) { o.getMatrixAt(i, mat4); mat4.premultiply(o.matrixWorld); }
        else mat4.copy(o.matrixWorld);
        g.applyMatrix4(mat4);
        const cnt = g.attributes.position.count, c = new Float32Array(cnt * 3);
        for (let k = 0; k < cnt; k++) { c[k * 3] = col.r; c[k * 3 + 1] = col.g; c[k * 3 + 2] = col.b; }
        g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        for (const name of Object.keys(g.attributes))
          if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
        parts.push(g);
      }
    });
  }
  if (!parts.length) return null;
  const geo = mergeGeometries(parts, false);
  disposeGeos(parts);
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 }));
  mesh.layers.set(layer);
  mesh.matrixAutoUpdate = false;
  mesh.name = 'reflProxy';
  return mesh;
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
          /* 微浪：近岸收弱，给高光与倒影打碎出细碎层次（消除单色雾面塑料感） */
          float micro = mix(.30, 1.0, smoothstep(.55, .15, rimR));
          dx += (cos(p.x*17.0 + t*3.1 + p.y*11.0) * .13 + cos(p.x*29.0 - t*4.3 - p.y*23.0) * .09) * micro;
          dz += (cos(p.y*15.0 - t*2.7 + p.x*13.0) * .13 + cos(p.y*27.0 + t*3.9 - p.x*19.0) * .09) * micro;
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
          /* 岸边浅水：先透出湖床的暖黄绿，再向外过渡到深水色 */
          vec3 bed = shal * 1.30 + vec3(.030, .036, .012) * mix(.4, 1.0, uDay);
          float shallowK = smoothstep(.34, .95, rim);
          vec3 col = mix(deep, shal, shallowK * .55);
          col = mix(col, bed, smoothstep(.66, .98, rim) * .80);

          float caustic = pow(max(0.0, sin(p.x*4.2 + t*1.35) * cos(p.y*4.5 - t*1.05)), 3.0)
                        * smoothstep(.35, .82, rim) * (1.0 - smoothstep(.85, .98, rim));
          col += uSunCol * caustic * uDay * (1.0 - uRain*.65) * .11;

          vec3 R = reflect(-V, N);
          /* 天空反射分层：地平线亮、天顶略深，倒影不再是单一色块 */
          vec3 sky = uSkyCol * (1.0 - uRain*.45)
                    * mix(.34, 1.0, smoothstep(-.02, .12, R.y))
                    * mix(1.10, .84, smoothstep(.05, .70, R.y));
          vec3 refl = sky;
          if (uReflMix > .5){
            vec2 ruv = vReflUv.xy / max(vReflUv.w, .0001);
            refl = mix(sky, texture2D(uRefl, ruv + N.xz * .05).rgb, .9);
          }
          col = mix(col, refl, clamp(.16 + fres*.74, 0.0, .90));

          float foam = smoothstep(.82, .90, rim) * (1.0 - smoothstep(.90, .98, rim));
          col = mix(col, uSkyCol * .45 + vec3(.38), foam * .18 * mix(.45, 1.0, uDay));

          vec3 L = normalize(uSunDir);
          float spec = pow(max(dot(R, L), 0.0), 110.0);
          float sheen = pow(max(dot(R, L), 0.0), 26.0);
          float glint = pow(max(dot(R, L), 0.0), 420.0) * micro;
          col += uSunCol * (spec * mix(.35, 1.45, uDay) + sheen * .12 * mix(.3, 1.0, uDay)
                          + glint * mix(.30, 1.60, uDay)) * (1.0 - uRain*.6);
          col += uSunCol * pow(max(dot(N, L)*.5+.5, 0.0), 24.0) * .05 * uDay;

          /* 近岸渐透：边缘 alpha 压低，湖床与岸石自然透出来 */
          float alpha = mix(.95, .58, smoothstep(.70, .99, rimR));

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

  /* 三处积水洼合并为 1 个静态 Mesh：顶点烘进世界坐标，aCen 记录各自圆心，
     雨势缩放改在顶点着色器里绕各自圆心做（与湖面共享同一批 uniforms，不多占 draw call） */
  const puddleU = { ...waterU, uPuddleK: { value: .35 } };
  const puddleMesh = (() => {
    const defs = [[2.6, 6.8, .75], [-1.9, 4.9, .6], [1.3, 12.1, .7]];
    const geos = [];
    for (const [px, pz, pr2] of defs) {
      const pg = new THREE.CircleGeometry(pr2, 26).rotateX(-Math.PI / 2);
      const pp = pg.attributes.position;
      const cen = new Float32Array(pp.count * 3);
      for (let k = 0; k < pp.count; k++) {
        const lx = pp.getX(k), lz = pp.getZ(k);
        pp.setXYZ(k, px + lx, terrainH(px + lx, pz + lz) + .015, pz + lz);
        cen[k * 3] = px; cen[k * 3 + 1] = 0; cen[k * 3 + 2] = pz;
      }
      pg.setAttribute('aCen', new THREE.Float32BufferAttribute(cen, 3));
      geos.push(pg);
    }
    const g = mergeGeometries(geos, false);
    disposeGeos(geos);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: puddleU,
      vertexShader: water.material.vertexShader
        .replace('varying vec2 vUv;', 'attribute vec3 aCen; uniform float uPuddleK;\n        varying vec2 vUv;')
        .replace('vec4 wp = modelMatrix * vec4(position, 1.0);',
          'vec4 wp = modelMatrix * vec4(aCen + (position - aCen) * vec3(uPuddleK, 1.0, uPuddleK), 1.0);'),
      fragmentShader: water.material.fragmentShader,
    });
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 1;
    m.visible = false;
    scene.add(m);
    return m;
  })();
  const puddles = [puddleMesh];
  function setPuddleLevel(k) {
    puddleMesh.visible = k > .02;
    puddleU.uPuddleK.value = .35 + .65 * k;
  }

  const padSpots = [];
  {
    const PAD_N = 7, PAD_EXTRA = 7;
    const pads = new THREE.InstancedMesh(lilyPadProto(),
      new THREE.MeshStandardMaterial({ map: TEX.lilyPad, roughness: .62, side: THREE.DoubleSide }), PAD_N + PAD_EXTRA);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < PAD_N; i++) {
      const a = drnd(0, Math.PI * 2), rr = drnd(.30, .68);
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const x = LAKE.x + Math.cos(a) * e * rr, z = LAKE.z + Math.sin(a) * e * rr;
      padSpots.push([x, z]);
      p.set(x, WATER_Y + .012 + Math.sin(i * 2.1) * .008, z);
      q.setFromEuler(new THREE.Euler(drnd(-.03, .03), D() * Math.PI * 2, drnd(-.03, .03)));
      const sc = drnd(.16, .27);
      s.set(sc, 1, sc * drnd(.85, 1.1));
      m.compose(p, q, s);
      pads.setMatrixAt(i, m);
      col.setHSL(drnd(.24, .30), drnd(.34, .5), drnd(.30, .42));
      pads.setColorAt(i, col);
    }
    /* 追加叶盘：贴着已有叶盘成簇，走局部 PRNG */
    const PR = makePRNG(0x51ab3d);
    for (let i = PAD_N; i < PAD_N + PAD_EXTRA; i++) {
      const b = padSpots[(PR() * PAD_N) | 0];
      const a = PR() * Math.PI * 2, off = .26 + PR() * .30;
      let x = b[0] + Math.cos(a) * off, z = b[1] + Math.sin(a) * off;
      const pa = Math.atan2(z - LAKE.z, x - LAKE.x), pr = Math.hypot(x - LAKE.x, z - LAKE.z);
      const e = lakeEdge(LAKE.x + Math.cos(pa), LAKE.z + Math.sin(pa));
      if (pr > e * .88) { x = LAKE.x + Math.cos(pa) * e * .8; z = LAKE.z + Math.sin(pa) * e * .8; }
      p.set(x, WATER_Y + .010 + PR() * .006, z);
      q.setFromEuler(new THREE.Euler((PR() - .5) * .06, PR() * Math.PI * 2, (PR() - .5) * .06));
      const sc = .11 + PR() * .12;
      s.set(sc, 1, sc * (.85 + PR() * .25));
      m.compose(p, q, s);
      pads.setMatrixAt(i, m);
      col.setHSL(.24 + PR() * .06, .34 + PR() * .16, .30 + PR() * .12);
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
    const ST_N = 18, ST_EXTRA = 10;
    const stones = new THREE.InstancedMesh(rockProto(2, 0x2b7f11), makeShoreRockMaterial(TEX, WATER_Y), ST_N + ST_EXTRA);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    /* 前 18 块：D()/drnd() 的调用顺序与参数一字不改（布局流必须逐点可比） */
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
    /* 追加岸石：大小错落、贴水线摆放，只用局部 PRNG */
    const SR = makePRNG(0x77c1a5);
    for (let i = ST_N; i < ST_N + ST_EXTRA; i++) {
      const a = SR() * Math.PI * 2;
      const e = lakeEdge(LAKE.x + Math.cos(a), LAKE.z + Math.sin(a));
      const rr = e + (SR() - .42) * .62;
      const x = LAKE.x + Math.cos(a) * rr, z = LAKE.z + Math.sin(a) * rr;
      p.set(x, terrainH(x, z) + .01, z);
      q.setFromEuler(new THREE.Euler((SR() - .5) * .24, SR() * Math.PI * 2, (SR() - .5) * .24));
      const sc = .15 + SR() * .30;
      s.set(sc * (.9 + SR() * .4), sc * (.6 + SR() * .35), sc);
      m.compose(p, q, s);
      stones.setMatrixAt(i, m);
    }
    stones.instanceMatrix.needsUpdate = true;
    stones.castShadow = true;
    scene.add(stones);
  }

  return { waterU, water, puddles, puddleMesh, setPuddleLevel, padSpots };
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

    const DR = makePRNG(0x3c9a17);
    const tintGeo = (g, k) => {
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = k; c[i * 3 + 1] = k * .985; c[i * 3 + 2] = k * .955; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return g;
    };
    const dockPlankMat = new THREE.MeshStandardMaterial({
      map: TEX.plank, bumpMap: TEX.plankBump, bumpScale: .03, color: 0xb5a284, roughness: .95, vertexColors: true,
    });
    /* 桩与护栏：补上木纹与凹凸，淘汰纯色塑料感 */
    const dockDarkMat = new THREE.MeshStandardMaterial({
      map: TEX.log, bumpMap: TEX.logBump, bumpScale: .05, color: 0x86694c, roughness: .92,
    });
    const ropeMat = new THREE.MeshStandardMaterial({ map: TEX.rope, color: 0xd9c49c, roughness: .96 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x4b4f52, roughness: .42, metalness: .82 });
    const put = (m, cast = true) => {
      m.position.set(cx, DOCK.deckY, cz);
      m.quaternion.copy(yawQ);
      m.castShadow = cast; m.receiveShadow = true;
      world.add(m);
    };

    /* 甲板：板缝保留，逐板高低微抖动 + 逐板色差（局部 PRNG，不动 D()） */
    const deckGeos = [];
    for (let i = 0; i < 14; i++)
      deckGeos.push(tintGeo(new THREE.BoxGeometry(DOCK.wide * 2 - DR() * .016, .07, L / 14 - .035)
        .translate(0, (DR() - .5) * .012, -L / 2 + L * (i + .5) / 14), .86 + DR() * .22));
    {
      const rise = DOCK.shoreY - DOCK.deckY;
      const ramp = new THREE.BoxGeometry(DOCK.wide * 2, .06, 1.1);
      ramp.rotateX(Math.atan2(rise, 1.1));
      ramp.translate(0, rise / 2, -L / 2 - .55);
      deckGeos.push(tintGeo(ramp, .92));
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

    const railGeos = [];
    const railZ = [L / 2 - .12, L / 4, 0, -L / 4, -L / 2 + .65];
    for (const zR of railZ)
      for (const sx of [-DOCK.wide, DOCK.wide])
        railGeos.push(new THREE.CylinderGeometry(.030, .045, .95, 6).translate(0, .475, 0).translate(sx, 0, zR));
    for (const yy of [.95, .50])
      for (const sx of [-DOCK.wide, DOCK.wide])
        railGeos.push(new THREE.BoxGeometry(.05, .05, L - .25).translate(sx, yy, .1));
    railGeos.push(new THREE.BoxGeometry(DOCK.wide * 2 + .1, .06, .06).translate(0, .95, L / 2 - .12));

    /* 临水端细节：系船缆桩 + 缠绕麻绳 + 金属连接件 + 水中系船桩 */
    const ropeGeos = [], metalGeos = [];
    const endZ = L / 2 - .34, cleatX = DOCK.wide - .11;
    for (const sx of [-1, 1]) {
      const x = sx * cleatX;
      pileGeos.push(new THREE.CylinderGeometry(.040, .050, .24, 8).translate(x, .155, endZ));
      pileGeos.push(new THREE.CylinderGeometry(.017, .017, .21, 6).rotateZ(Math.PI / 2).translate(x, .245, endZ));
      metalGeos.push(new THREE.BoxGeometry(.15, .012, .15).translate(x, .041, endZ));
      for (const bz of [-.055, .055])
        metalGeos.push(new THREE.CylinderGeometry(.011, .011, .02, 6).translate(x, .052, endZ + bz));
      for (let k = 0; k < 3; k++)
        ropeGeos.push(new THREE.TorusGeometry(.052, .011, 6, 14).rotateX(Math.PI / 2).translate(x, .075 + k * .026, endZ));
    }
    /* 甲板上的盘绳 */
    for (let k = 0; k < 4; k++)
      ropeGeos.push(new THREE.TorusGeometry(.05 + k * .021, .011, 6, 16).rotateX(Math.PI / 2)
        .translate(cleatX - .10, .046 + (k % 2) * .006, endZ - .26));
    /* 护栏立柱脚的铁箍与端杆角码 */
    for (const zR of railZ)
      for (const sx of [-1, 1])
        metalGeos.push(new THREE.BoxGeometry(.075, .045, .075).translate(sx * (DOCK.wide - .012), .058, zR));
    for (const sx of [-1, 1])
      metalGeos.push(new THREE.BoxGeometry(.06, .09, .012).translate(sx * DOCK.wide, .95, L / 2 - .09));
    /* 水中系船桩 + 垂挂缆绳 */
    {
      const mx = -(DOCK.wide + .36), mz = L / 2 + .34;
      const wx = cx + mx * cosY + mz * sinY, wz = cz - mx * sinY + mz * cosY;
      const depth = Math.max(1.0, DOCK.deckY - terrainH(wx, wz) + .34);
      pileGeos.push(new THREE.CylinderGeometry(.055, .072, 1, 8).translate(0, .5, 0)
        .scale(1, depth, 1).translate(mx, .30 - depth, mz));
      for (let k = 0; k < 2; k++)
        ropeGeos.push(new THREE.TorusGeometry(.068, .012, 6, 14).rotateX(Math.PI / 2).translate(mx, .18 + k * .028, mz));
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-cleatX, .23, endZ),
        new THREE.Vector3(-cleatX - .16, .12, endZ + .14),
        new THREE.Vector3(mx + .10, .08, mz - .12),
        new THREE.Vector3(mx + .02, .20, mz - .02),
      ]);
      ropeGeos.push(new THREE.TubeGeometry(curve, 14, .011, 6, false));
    }

    /* 护栏与木桩同材质同纹理：并进同一批次（护栏因此也投影，符合直觉且少一次绘制） */
    put(new THREE.Mesh(mergeGeometries(pileGeos.concat(railGeos), false), dockDarkMat));
    disposeGeos(pileGeos); disposeGeos(railGeos);
    put(new THREE.Mesh(mergeGeometries(ropeGeos, false), ropeMat), false);
    disposeGeos(ropeGeos);
    put(new THREE.Mesh(mergeGeometries(metalGeos, false), metalMat), false);
    disposeGeos(metalGeos);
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
  waterU, water, puddles, padSpots, reflKeep, reflBake, D, drnd, getFishingVisuals,
}) {
  /* 睡莲花：独立 InstancedMesh，不再跨模块覆写 vegetation 的 flowers 尾部槽位。
     drnd() 的调用次数与顺序与旧实现完全一致（布局流逐点可比），只是结果写到自己的网格上 */
  {
    const LILY_N = 6;
    const lilies = new THREE.InstancedMesh(lilyFlowerProto(),
      new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: .55, side: THREE.DoubleSide,
      }), LILY_N);
    const col = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < LILY_N; i++) {
      const a = drnd(0, Math.PI * 2), rr = drnd(.22, .60);
      const h1 = drnd(.0, .10), s1 = drnd(.5, .8), l1 = drnd(.82, .95);
      const base = padSpots[i % padSpots.length];
      const off = .24 + rr * .20;                      // 贴着叶盘外缘开，不压叶心
      const x = base[0] + Math.cos(a) * off, z = base[1] + Math.sin(a) * off;
      p.set(x, WATER_Y + .020, z);
      q.setFromEuler(new THREE.Euler(0, a * 1.7, 0));
      const sc = .82 + rr * .55;
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      lilies.setMatrixAt(i, m);
      col.setHSL(.93 + h1 * .07, .16 + s1 * .34, .86 + (l1 - .82) * .8);
      lilies.setColorAt(i, col);
    }
    lilies.instanceMatrix.needsUpdate = true;
    if (lilies.instanceColor) lilies.instanceColor.needsUpdate = true;
    scene.add(lilies);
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

  /* 倒影：high/ultra = 256² 每帧全量；auto = 128² 隔帧轻量化，只画天空/地形/树冠 + 烘焙代理
     （木屋与树干烘成 1 个顶点色网格，靠图层裁剪，跳过草丛、落叶、野花、采集物、室内家具等细碎件） */
  const REFL_FULL = QUALITY === 'high' || QUALITY === 'ultra';
  const REFL_ON = true;
  const REFL_LAYER = 2;
  const reflRT = new THREE.WebGLRenderTarget(REFL_FULL ? 256 : 128, REFL_FULL ? 256 : 128,
    { depthBuffer: true, type: THREE.HalfFloatType });
  const reflCam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .5, 400);
  const reflTexM = new THREE.Matrix4();
  const reflClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
  const _rF = new THREE.Vector3(), _rUp = new THREE.Vector3(), _rT = new THREE.Vector3();
  waterU.uRefl = { value: reflRT.texture };
  waterU.uReflMix = { value: 1 };
  waterU.uTexM = { value: reflTexM };
  if (!REFL_FULL) {
    for (const o of reflKeep || []) o.traverse(c => c.layers.enable(REFL_LAYER));
    scene.traverse(o => { if (o.isLight) o.layers.enable(REFL_LAYER); });
    reflCam.layers.set(REFL_LAYER);
    const proxy = buildReflProxy(reflBake || [], REFL_LAYER);
    if (proxy) scene.add(proxy);
  }
  function setReflEnabled(on) { waterU.uReflMix.value = on ? 1 : 0; }
  let _reflTick = 0;
  function renderReflection() {
    if (!REFL_FULL && (_reflTick++ & 1) === 1) return;      // auto：隔帧更新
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
    /* 倒影 pass 不重绘阴影：auto 档只画部分图层，在这里重绘会把其余投影者的阴影抹掉 */
    const shNeeds = renderer.shadowMap.needsUpdate, shAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.needsUpdate = false; renderer.shadowMap.autoUpdate = false;
    const prev = renderer.getRenderTarget();
    renderer.clippingPlanes = [reflClip];
    renderer.setRenderTarget(reflRT);
    renderer.render(scene, reflCam);
    renderer.clippingPlanes = [];
    renderer.setRenderTarget(prev);
    renderer.shadowMap.needsUpdate = shNeeds; renderer.shadowMap.autoUpdate = shAuto;
    rodGroup.visible = rodWas; bobber.visible = bobWas; fishLine.visible = lineWas;
  }

  return { ripples, spawnRipple, updateRipples, tryWaterAt, REFL_ON, renderReflection, setReflEnabled };
}

/* =====================================================================
   4. 鱼群 + 钓点旗杆/代理 + 鱼竿/浮漂/鱼线
   ===================================================================== */
export function buildFishingAssets({
  scene, camera, U, inject, S, TEX, LAKE, WATER_Y, lakeEdge, terrainH, DOCK, D, drnd, getFS,
}) {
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
  /* 鱼身：Lathe 纺锤体转成沿 z（头朝 +z），左右压扁；aSide 自头向尾线性增大驱动 injectWag 摆尾 */
  const fishBody = new THREE.LatheGeometry([
    new THREE.Vector2(.030, -.80), new THREE.Vector2(.052, -.66), new THREE.Vector2(.110, -.50),
    new THREE.Vector2(.180, -.28), new THREE.Vector2(.235, -.02), new THREE.Vector2(.240, .14),
    new THREE.Vector2(.200, .38), new THREE.Vector2(.130, .58), new THREE.Vector2(.060, .70),
    new THREE.Vector2(.002, .78),
  ], 10).rotateX(Math.PI / 2).scale(.55, 1, 1);
  {
    const p = fishBody.attributes.position, n = p.count;
    const side = new Float32Array(n), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = p.getY(i), z = p.getZ(i);
      side[i] = THREE.MathUtils.clamp((.70 - z) / 1.50, 0, 1) * .55;
      const k = THREE.MathUtils.clamp((y + .10) / .30, 0, 1);          // 0 腹 → 1 背
      const dim = 1 - .28 * THREE.MathUtils.clamp((-.20 - z) / .60, 0, 1);
      col[i * 3] = (1.28 + (.58 - 1.28) * k) * dim;
      col[i * 3 + 1] = (1.26 + (.60 - 1.26) * k) * dim;
      col[i * 3 + 2] = (1.16 + (.68 - 1.16) * k) * dim;
    }
    fishBody.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    fishBody.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  /* 鳍片：手工三角面（x=0 竖直面内的分叉尾鳍 / 背鳍，两侧外张的胸鳍），aSide 越大摆幅越大 */
  const finGeo = (verts, tris, side, shade) => {
    const g = new THREE.BufferGeometry(), n = verts.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(verts.flatMap(() => shade), 3));
    g.setIndex(tris.flat());
    g.computeVertexNormals();
    return g;
  };
  const fishParts = [
    fishBody,
    /* 分叉尾鳍：上下两叶 + 中间缺刻 */
    finGeo([[0, .040, -.74], [0, -.040, -.74], [0, .200, -1.20], [0, -.200, -1.20], [0, 0, -.98]],
      [[0, 2, 4], [0, 4, 1], [1, 4, 3]], [.55, .55, 1, 1, .78], [.80, .80, .86]),
    /* 背鳍（顶点不超出鱼身包络，避免浅水鱼游动时背鳍刺出水面） */
    finGeo([[0, .200, .22], [0, .170, -.16], [0, .290, -.24]], [[0, 1, 2]], [.06, .20, .16], [.66, .68, .74]),
    /* 胸鳍（左右各一） */
    finGeo([[.095, -.050, .36], [.085, -.100, .16], [.270, -.160, .10]], [[0, 1, 2]], [.10, .16, .20], [.76, .76, .82]),
    finGeo([[-.095, -.050, .36], [-.085, -.100, .16], [-.270, -.160, .10]], [[0, 2, 1]], [.10, .16, .20], [.76, .76, .82]),
  ];
  const fishGeo = mergeGeometries(fishParts, false);
  disposeGeos(fishParts);
  const fishMat = injectWag(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: .5, metalness: .12, side: THREE.DoubleSide,
    transparent: true, opacity: .92, vertexColors: true,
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
  let _fishT = -1;
  function updateFish(t) {
    const c = fishCond();
    const fs = getFS();
    const dt = _fishT < 0 ? 0 : Math.min(.1, Math.max(0, t - _fishT));
    _fishT = t;
    let dirty = false;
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
          dirty = true;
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
      _fp.set(x, WATER_Y - f.dep - .05 + Math.sin(t * 1.1 + f.ph) * .03, z);
      _fe.set(Math.sin(t * 1.6 + f.ph) * .12, dir > 0 ? -a : -a + Math.PI, dir > 0 ? .20 : -.20);
      _fq.setFromEuler(_fe);
      _fs.setScalar(sc);
      _fm.compose(_fp, _fq, _fs);
      fishes.setMatrixAt(i, _fm);
      dirty = true;
    }
    if (dirty) fishes.instanceMatrix.needsUpdate = true;   // 全部隐没时不重复上传实例矩阵
    updateRodBend(t, dt, fs);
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
    /* 钓点标记：木桩 + 布质小旗。小旗沿 -z 展开，按 s.yaw 旋转后 -z 正好指向湖心
       （旧实现读的 s.side 已废弃、恒为 undefined，导致 4 面旗全朝同一方向）。
       4 根桩与 4 面旗烘成 1 个顶点色网格（1 次绘制）；旗面风摆由 uv.x 加权，
       相位取自烘焙后的世界坐标，因此各面旗不同步 */
    const FLAG_COL = [0xc94a3c, 0xe2a23e, 0x3f7fa8, 0xdcd6c4];
    const col = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      sv = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const paint = (g, hex) => {
      col.setHex(hex);
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { a[k * 3] = col.r; a[k * 3 + 1] = col.g; a[k * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
      return g;
    };
    const parts = [];
    FISH_SPOTS.forEach((s, i) => {
      p.set(s.x, s.y, s.z);
      q.setFromEuler(new THREE.Euler(0, s.yaw, 0));
      m.compose(p, q, sv);
      for (const g of [new THREE.CylinderGeometry(.024, .042, 1.16, 7).translate(0, .58, 0),
        new THREE.CylinderGeometry(.032, .032, .04, 7).translate(0, 1.16, 0)]) {
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, 0, 0);      // 桩身不随风摆
        parts.push(paint(g, 0x8a6a48).applyMatrix4(m));
      }
      parts.push(paint(pennantGeo(.40, .26, .98), FLAG_COL[i % FLAG_COL.length]).applyMatrix4(m));
    });
    const markGeo = mergeGeometries(parts, false);
    disposeGeos(parts);
    const markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86, side: THREE.DoubleSide });
    markMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.time;
      sh.uniforms.uWind = U.wind;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uWind;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float fph = position.x * .63 + position.z * .79;
          float fw = .11 * uWind * uv.x;
          transformed.x += (sin(uTime * 1.15 + fph) + .45 * sin(uTime * 2.3 + fph * 1.7)) * fw;
          transformed.z += (cos(uTime * .93 + fph * 1.31) + .4 * sin(uTime * 1.9 + fph * .7)) * fw * .8;`);
    };
    markMat.customProgramCacheKey = () => 'markFlag';
    scene.add(new THREE.Mesh(markGeo, markMat));
  }

  scene.add(camera);
  /* 第一人称鱼竿：软木握柄 + 渐细竿身（材质组 0）+ 金属轮座/绕线轮/把手/导环（材质组 1），
     合并为 1 个双材质网格；竿梢形变由顶点着色器按 position.y 加权，rodTip 同步同一公式 */
  const ROD_Y0 = .36, ROD_Y1 = 1.75, ROD_TIP_Y = 1.75;
  const rodBend = { value: new THREE.Vector2() };
  const rodGroup = new THREE.Group();
  {
    const paint = (g, r, gg, b) => {
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { a[k * 3] = r; a[k * 3 + 1] = gg; a[k * 3 + 2] = b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
      return g;
    };
    const blankR = y => .0155 + (.0045 - .0155) * (y - ROD_Y0) / (ROD_Y1 - ROD_Y0);
    const soft = [
      paint(new THREE.CylinderGeometry(.0195, .0225, .34, 12).translate(0, .17, 0), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.0045, .0155, ROD_Y1 - ROD_Y0, 8, 14, true)
        .translate(0, (ROD_Y0 + ROD_Y1) * .5, 0), .10, .10, .12),
    ];
    const metal = [
      paint(new THREE.CylinderGeometry(.0235, .0235, .022, 12).translate(0, -.011, 0), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.0205, .0205, .06, 12).translate(0, .37, 0), 1, 1, 1),
      paint(new THREE.BoxGeometry(.022, .028, .05).translate(0, .34, .035), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.044, .044, .042, 14).rotateZ(Math.PI / 2).translate(0, .32, .075), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.049, .049, .006, 14).rotateZ(Math.PI / 2).translate(.021, .32, .075), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.049, .049, .006, 14).rotateZ(Math.PI / 2).translate(-.021, .32, .075), 1, 1, 1),
      paint(new THREE.CylinderGeometry(.005, .005, .055, 6).rotateZ(Math.PI / 2).translate(.046, .32, .075), 1, 1, 1),
      paint(new THREE.SphereGeometry(.011, 8, 6).translate(.076, .32, .075), 1, 1, 1),
    ];
    for (const [y, rr] of [[.62, .013], [.90, .011], [1.16, .009], [1.40, .0075], [1.62, .006], [1.745, .005]]) {
      metal.push(paint(new THREE.TorusGeometry(rr, .0024, 6, 10).rotateX(Math.PI / 2)
        .translate(0, y, blankR(y) + rr * .8), 1, 1, 1));
    }
    const gA = mergeGeometries(soft, false), gB = mergeGeometries(metal, false);
    const rodGeo = mergeGeometries([gA, gB], true);
    disposeGeos(soft); disposeGeos(metal); gA.dispose(); gB.dispose();
    const bendRod = m => {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uRodBend = rodBend;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\n          uniform vec2 uRodBend;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          float rt = clamp((position.y - ${ROD_Y0.toFixed(3)}) / ${(ROD_Y1 - ROD_Y0).toFixed(3)}, 0.0, 1.0);
          float rw = rt * rt;
          transformed.x += uRodBend.x * rw;
          transformed.z += uRodBend.y * rw;
          transformed.y -= dot(uRodBend, uRodBend) * rt * rw * .945;`);
      };
      m.customProgramCacheKey = () => 'rodBend';
      return m;
    };
    const rodMat = bendRod(new THREE.MeshStandardMaterial({
      map: TEX.cork, vertexColors: true, roughness: .70, metalness: 0,
    }));
    const rodMetal = bendRod(new THREE.MeshStandardMaterial({
      color: 0xc4c7cc, roughness: .32, metalness: .85,
    }));
    rodGroup.add(new THREE.Mesh(rodGeo, [rodMat, rodMetal]));
  }
  const rodTip = new THREE.Object3D();
  rodTip.position.set(0, ROD_TIP_Y, 0);
  rodGroup.add(rodTip);
  rodGroup.position.set(.30, -.34, -.52);
  rodGroup.rotation.x = -.15;
  rodGroup.visible = false;
  camera.add(rodGroup);

  /* 溜鱼时按 FS.tension 让竿梢朝浮漂方向弯曲；rodTip 用同一公式更新，保证 updateLine() 的鱼线起点准确。
     同时随张力把整根竿前倾（app.html 只在 cast/float 写 rotation.x，fight 期间这里的值不会被覆盖） */
  const _bv = new THREE.Vector3();
  let _bend = 0;
  function updateRodBend(t, dt, fs) {
    const want = fs.state === 'fight' ? Math.min(1.25, fs.tension) : 0;
    if (dt > 0) _bend += (want - _bend) * Math.min(1, dt * 9);
    const k = Math.min(1, _bend);
    rodGroup.rotation.x = -.15 - .80 * k;
    const amt = _bend < 1e-4 ? 0 : _bend * (.30 + .06 * Math.sin(t * 9.0));
    if (amt === 0) {
      rodBend.value.set(0, 0);
      rodTip.position.set(0, ROD_TIP_Y, 0);
      return;
    }
    rodGroup.worldToLocal(_bv.copy(bobber.position));
    const ll = Math.hypot(_bv.x, _bv.z);
    if (ll > 1e-4) rodBend.value.set(_bv.x / ll * amt, _bv.z / ll * amt);
    else rodBend.value.set(0, -amt);
    rodTip.position.set(rodBend.value.x, ROD_TIP_Y - .945 * amt * amt, rodBend.value.y);
  }

  /* 浮漂：上下两色球 + 漂尾合并成 1 个顶点色网格（3 次绘制 → 1 次） */
  const bobber = (() => {
    const paint = (g, hex) => {
      const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { a[k * 3] = c.r; a[k * 3 + 1] = c.g; a[k * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
      return g;
    };
    const parts = [
      paint(new THREE.SphereGeometry(.05, 10, 8).translate(0, .035, 0), 0xd94b32),
      paint(new THREE.SphereGeometry(.05, 10, 8).scale(1, .8, 1).translate(0, -.03, 0), 0xf2ede2),
      paint(new THREE.CylinderGeometry(.008, .008, .17, 6).translate(0, .11, 0), 0xd94b32),
    ];
    const geo = mergeGeometries(parts, false);
    disposeGeos(parts);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 }));
    m.visible = false;
    scene.add(m);
    return m;
  })();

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
