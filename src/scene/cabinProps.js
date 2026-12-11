import * as THREE from 'three';

/* =====================================================================
   小屋户外道具：柴堆 / 木桶 / 门廊长凳 / 镂空锻铁油灯 / 脚垫 / 踏石小径
   ===================================================================== */
export function buildCabinProps({ cabin, MAT, HX, HZ, rnd, D, drnd, terrainH }) {
  // 柴堆
  const fire = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(.10, .11, 1.0, 7), MAT.log);
    l.rotation.z = Math.PI / 2;
    l.position.set(rnd(-.05, .05), .12 + Math.floor(i / 3) * .20, (i % 3) * .22 - .22);
    l.castShadow = true; fire.add(l);
    for (const sgn of [-1, 1]) {
      const ec = new THREE.Mesh(new THREE.CircleGeometry(.105, 10), MAT.endgrain);
      ec.position.set(l.position.x + sgn * .502, l.position.y, l.position.z);
      ec.rotation.y = sgn * Math.PI / 2;
      fire.add(ec);
    }
  }
  fire.position.set(-HX - 1.45, 0, HZ + .75);
  fire.rotation.y = .3;
  cabin.add(fire);
  for (let i = 0; i < 4; i++) {
    const tl = new THREE.Mesh(new THREE.CylinderGeometry(.075, .085, .86, 6), MAT.log);
    tl.rotation.z = Math.PI / 2;
    tl.rotation.y = .4 + i * .5;
    tl.position.set(-HX - 1.45 + Math.sin(i * 1.3) * .22, .62 + (i % 2) * .12, HZ + .75 + Math.cos(i * 1.3) * .18);
    tl.castShadow = true; cabin.add(tl);
  }

  // 木桶
  const barrel = (x, z) => {
    const base = .64;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.34, .30, .78, 12), MAT.plank);
    b.position.set(x, base + .39, z); b.castShadow = true; cabin.add(b);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(.345, .022, 6, 16), MAT.metal);
    hoop.rotation.x = Math.PI / 2; hoop.position.set(x, base + .62, z); cabin.add(hoop);
    const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(.322, .020, 6, 16), MAT.metal);
    hoop2.rotation.x = Math.PI / 2; hoop2.position.set(x, base + .22, z); cabin.add(hoop2);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(.325, .325, .045, 12), MAT.logDk);
    lid.position.set(x, base + .79, z); cabin.add(lid);
    const bung = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .05, 8), MAT.logDk);
    bung.position.set(x + .18, base + .815, z + .12); bung.castShadow = true; cabin.add(bung);
  };
  barrel(-3.5, 5.5);
  barrel(-2.7, 5.5);

  // 门廊长凳
  const bGY = terrainH(HX + 1.75, HZ + 1.0);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7, .10, .42), MAT.plank);
  bench.position.set(HX + 1.75, .51 + bGY, HZ + 1.0); bench.castShadow = true; cabin.add(bench);
  [[-.7, 0], [.7, 0]].forEach(([dx]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.10, .46, .34), MAT.logDk);
    leg.position.set(HX + 1.75 + dx, .23 + bGY, HZ + 1.0); leg.castShadow = true; cabin.add(leg);
  });
  const stretcher = new THREE.Mesh(new THREE.BoxGeometry(1.5, .06, .06), MAT.logDk);
  stretcher.position.set(HX + 1.75, .16 + bGY, HZ + 1.0); stretcher.castShadow = true; cabin.add(stretcher);

  // 门边长明灯：镂空锻铁油灯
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

  // 门前脚垫与踏石小径
  const matpad = new THREE.Mesh(new THREE.BoxGeometry(1.15, .035, .62), MAT.logDk);
  matpad.position.set(0, .658, HZ + .50); cabin.add(matpad);
  for (let i = 0; i < 9; i++) {
    const zz = HZ + 3.4 + i * 1.55;
    const xx = (i % 2 ? .32 : -.28) + drnd(-.22, .22);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(drnd(.42, .56), drnd(.44, .60), .10, 7), MAT.stone);
    st.position.set(xx, terrainH(xx, zz) + .045, zz);
    st.rotation.y = D() * Math.PI; st.scale.set(1, 1, drnd(.72, .95));
    st.castShadow = true; cabin.add(st);
  }
}
