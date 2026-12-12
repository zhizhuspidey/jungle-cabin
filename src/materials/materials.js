import * as THREE from 'three';

/* =====================================================================
   材质工厂：风摆注入 / 地面苔藓材质 / 小屋材质表
   ===================================================================== */
export function createInject({ U, SAMPLES }) {
  return function inject(mat, opt = {}) {
    if (SAMPLES > 0 && mat.alphaTest > 0) mat.alphaToCoverage = true;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.time;
      sh.uniforms.uWind = U.wind;
      sh.uniforms.uSway = { value: opt.sway ?? 0 };
      sh.uniforms.uHue = { value: opt.hue ?? 0 };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uWind; uniform float uSway;
          varying float vUp;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vUp = uv.y;
          #ifdef USE_INSTANCING
            vec3 iw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 iw = vec3(0.0);
          #endif
          float ph = iw.x*.63 + iw.z*.79;
          float w = uSway * uWind * (${opt.weight || 'uv.y'});
          transformed.x += (sin(uTime*1.15 + ph) + .45*sin(uTime*2.3 + ph*1.7)) * w;
          transformed.z += (cos(uTime*.93 + ph*1.31) + .4*sin(uTime*1.9 + ph*.7)) * w * .8;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vUp;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= mix(.72, 1.12, smoothstep(0.0, .9, vUp));`);
    };
    mat.customProgramCacheKey = () => 'inj' + (opt.key || 'a');
    return mat;
  };
}

export function createGroundMaterial({ TEX, U }) {
  const m = new THREE.MeshStandardMaterial({
    map: TEX.groundDetail, vertexColors: true, roughness: .96, metalness: 0,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(transformed,1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vnoise(vec2 p){
          vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
        }
        float fbm2(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*vnoise(p); p*=2.03; a*=.5; } return v; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float n2 = fbm2(vWPos.xz * 2.6);
          float n3 = fbm2(vWPos.xz * 9.0);
          diffuseColor.rgb *= .84 + .34 * n2;
          diffuseColor.rgb *= .93 + .14 * n3;
          diffuseColor.rgb += vec3(.045,.065,.020) * pow(n2, 3.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06,1.12,.92), n3*.6);
        }`);
  };
  return m;
}

export function createCabinMaterials({ TEX }) {
  return {
    /* 圆木不再走 inject：它的 vUp=uv.y 纵向明暗渐变会让门窗断开处的短段圆木出现生硬色差 */
    log: new THREE.MeshStandardMaterial({
      map: TEX.log, bumpMap: TEX.logBump, bumpScale: .045, color: 0xe6d6b8, roughness: .90,
    }),
    logDk: new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: .92 }),
    plank: new THREE.MeshStandardMaterial({
      map: TEX.plank, bumpMap: TEX.plankBump, bumpScale: .028, color: 0xd8c2a0, roughness: .88,
    }),
    /* 山墙竖向企口木板：与甲板共用同一张木板贴图，色号略深以区分立面 */
    gable: new THREE.MeshStandardMaterial({
      map: TEX.plank, bumpMap: TEX.plankBump, bumpScale: .034, color: 0xc4ab86, roughness: .90,
    }),
    roof: new THREE.MeshStandardMaterial({
      map: TEX.shingle, bumpMap: TEX.shingleBump, bumpScale: .055, color: 0xb9bcc0, roughness: .84, metalness: .05,
    }),
    stone: new THREE.MeshStandardMaterial({
      map: TEX.stone, bumpMap: TEX.stoneBump, bumpScale: .06, color: 0xd0cec8, roughness: .95,
    }),
    endgrain: new THREE.MeshStandardMaterial({ map: TEX.endgrain, color: 0xe6d2b0, roughness: .94 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x243033, roughness: .16, metalness: .45,
      emissive: new THREE.Color('#ffb45e'), emissiveIntensity: 0,
      /* 双面半透明：进屋后也能看见玻璃；depthWrite 关掉避免透明排序穿帮 */
      transparent: true, opacity: .46, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
    }),
    metal: new THREE.MeshStandardMaterial({ color: 0x353838, roughness: .46, metalness: .72 }),
    /* 第 4 批新增：门垫草编 / 室内地毯 / 自然石板踏石 */
    woven: new THREE.MeshStandardMaterial({ map: TEX.woven, roughness: .95 }),
    rug: new THREE.MeshStandardMaterial({ map: TEX.rug, roughness: .95 }),
    slab: new THREE.MeshStandardMaterial({ map: TEX.slab, roughness: .93 }),
    /* 第 5 批新增：自然花岗岩 / 湿苔岩（岸石、山石专用；彻底摆脱砌墙砖缝的 stone） */
    rock: new THREE.MeshStandardMaterial({
      map: TEX.rock, bumpMap: TEX.rockBump, bumpScale: .09, color: 0xffffff, roughness: .93,
    }),
    mossRock: new THREE.MeshStandardMaterial({
      map: TEX.mossRock, bumpMap: TEX.rockBump, bumpScale: .11, color: 0xffffff, roughness: .80,
    }),
  };
}
