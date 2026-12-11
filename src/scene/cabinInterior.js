import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function disposeGeos(geos) {
  for (const g of geos) g.dispose();
}

/* =====================================================================
   极简内饰 + 壁炉火光 + 室内/外交互代理盒 + 炉火/灯笼初始状态
   ===================================================================== */
export function buildCabinInterior({ cabin, scene, MAT, HX, HZ }) {
  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.6, .06, 6.6), MAT.plank);
  floor.position.set(0, .575, 0); floor.receiveShadow = true;
  cabin.add(floor);

  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.05, 1.15), MAT.stone);
  hearth.position.set(2.0, 1.09, -1.3); hearth.castShadow = true; hearth.receiveShadow = true;
  cabin.add(hearth);
  const firebox = new THREE.Mesh(new THREE.BoxGeometry(.66, .52, .26), MAT.logDk);
  firebox.position.set(2.0, .84, -.70); cabin.add(firebox);
  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x552211, emissive: new THREE.Color('#ff7a26'), emissiveIntensity: .8, roughness: 1,
  });
  const coals = new THREE.Mesh(new THREE.BoxGeometry(.52, .12, .34), coalMat);
  coals.position.set(2.0, .66, -.75); cabin.add(coals);
  cabin.userData.coalMat = coalMat;
  const logStack = [];
  for (let i = 0; i < 3; i++)
    logStack.push(new THREE.CylinderGeometry(.05, .05, .44, 6)
      .rotateZ(Math.PI / 2).translate(0, .10 + i * .09, 0));
  const logs = new THREE.Mesh(mergeGeometries(logStack, false), MAT.logDk);
  disposeGeos(logStack);
  logs.position.set(2.0, .62, -.88); cabin.add(logs);

  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.5, .06, .9), MAT.plank);
  tabletop.position.set(-1.8, 1.13, -.2); tabletop.castShadow = true; cabin.add(tabletop);
  const seatA = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .44), MAT.plank);
  seatA.position.set(-.85, .79, -.2); cabin.add(seatA);
  const seatB = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .44), MAT.plank);
  seatB.position.set(-2.55, .79, -.2); cabin.add(seatB);
  const legGeos = [];
  for (const [lx, lz] of [[-.66, -.36], [.66, -.36], [-.66, .36], [.66, .36]])
    legGeos.push(new THREE.BoxGeometry(.09, .52, .09).translate(-1.8 + lx, .835, -.2 + lz));
  for (const sx of [-.85, -2.55]) for (const sz of [-.34, 0, .34])
    legGeos.push(new THREE.BoxGeometry(.06, .22, .06).translate(sx, .685, -.2 + sz));
  const legs = new THREE.Mesh(mergeGeometries(legGeos, false), MAT.logDk);
  disposeGeos(legGeos);
  cabin.add(legs);

  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.2, .05, .3), MAT.plank);
  shelf.position.set(0, 2.12, -3.2); cabin.add(shelf);
  const brGeos = [
    new THREE.BoxGeometry(.05, .16, .26).translate(-.5, -.1, -3.2),
    new THREE.BoxGeometry(.05, .16, .26).translate(.5, -.1, -3.2),
  ];
  const brackets = new THREE.Mesh(mergeGeometries(brGeos, false), MAT.logDk);
  disposeGeos(brGeos);
  cabin.add(brackets);

  const bookGeos = [
    new THREE.BoxGeometry(.055, .13, .26).rotateZ(-.14).translate(-.44, 2.21, -3.19),
    new THREE.BoxGeometry(.050, .11, .26).rotateZ(-.06).translate(-.37, 2.20, -3.16),
    new THREE.BoxGeometry(.046, .10, .26).rotateZ(.03).translate(-.31, 2.195, -3.19),
  ];
  cabin.add(new THREE.Mesh(mergeGeometries(bookGeos, false), MAT.logDk));
  disposeGeos(bookGeos);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.055, .045, .11, 8), MAT.plank);
  cup.position.set(.34, 2.20, -3.18); cabin.add(cup);

  const fireLight = new THREE.SpotLight(0xff9146, 0, 8, .95, .55, 1.6);
  fireLight.position.set(2.0, 1.15, -.95);
  fireLight.target.position.set(.2, .55, .3);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(256, 256);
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
  proxy(-.85, .82, -.2, .62, .38, .62, 'seatA');
  proxy(-2.55, .82, -.2, .62, .38, .62, 'seatB');
  proxy(2.0, .95, -.78, .84, .62, .52, 'fire');
  proxy(HX + 1.75, .56, HZ + 1.0, 1.5, .30, .44, 'seatC');
  proxy(.95, 2.36, HZ + .38, .42, .52, .42, 'lantern');

  window.__fireState = { on: true, level: 1, fuel: .6 };
  window.__lanternState = {
    on: true, fuel: .8, level: 1, warned: false,
    tier: 1, reach: 1, hotT: 0, goldK: 0,
    litSeconds: 0,
    everDry: false,
  };
}
