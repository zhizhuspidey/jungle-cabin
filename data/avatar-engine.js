/* Jungle Cabin · 人物引擎（从 new-york-city src/character/avatar.js 移植）
 *
 * 保留的模板核心（与源项目逐行同源）：
 *   - MIXAMO_TO_GALUO 骨骼名映射（伽罗 rig，UE 风格命名，178 关节）
 *   - bakeRetargetedClip()：把 Mixamo 骨架的动作烘到目标骨骼上。
 *     世界空间 delta + poseSpace 轴向迁移（A-pose 人体吃 T-pose 动作必须），
 *     帧采样烘焙成 QuaternionKeyframeTrack。
 *   - loadAvatar()：按身高归一化、A-pose/preservePbr/cutoutHair 材质修正、
 *     facing 包装组（不许改 root 自身朝向——会共轭所有烘焙 delta）、
 *     AnimationMixer + setLocomotion 走/跑/待机状态机、裙摆物理链摆动。
 *
 * 裁剪掉的城市专用部分：主角补光/轮廓光（丛林场景有自己的太阳/半球光）、
 * 弓箭 one-shot/holdAt/clipWindows、下蹲程序化姿态、手部 IK、载荷窗口。
 * 资源输入改为 ArrayBuffer（离线 base64 内联），不走 URL。
 */
(function () {
  "use strict";
  const NYC = (window.NYC_AVATAR = {});

  /* GLTFLoader 由宿主注入（bundle 的 THREE 命名空间不含 addons） */
  let LoaderCtor = null;
  NYC.setLoader = (Ctor) => { LoaderCtor = Ctor; };

  function parseGLB(buffer) {
    return new Promise((resolve, reject) => {
      const loader = new (LoaderCtor || THREE.GLTFLoader)();
      loader.parse(buffer, "", resolve, reject);
    });
  }

  function cleanName(name) {
    return String(name || "").split("|").pop().toLowerCase();
  }

  /* Mixamo rig 和伽罗 rig 对同一批关节用不同命名（源项目实测导出，勿改）。 */
  const MIXAMO_TO_GALUO = {
    "mixamorig:Hips": "pelvis",
    "mixamorig:Spine": "spine_00",
    "mixamorig:Spine1": "spine_01",
    "mixamorig:Spine2": "spine_02",
    "mixamorig:Neck": "neck_01",
    "mixamorig:Head": "head",
    "mixamorig:LeftShoulder": "clavicle_l",
    "mixamorig:LeftArm": "upperarm_l",
    "mixamorig:LeftForeArm": "lowerarm_l",
    "mixamorig:LeftHand": "hand_l",
    "mixamorig:RightShoulder": "clavicle_r",
    "mixamorig:RightArm": "upperarm_r",
    "mixamorig:RightForeArm": "lowerarm_r",
    "mixamorig:RightHand": "hand_r",
    "mixamorig:LeftUpLeg": "thigh_l",
    "mixamorig:LeftLeg": "calf_l",
    "mixamorig:LeftFoot": "foot_l",
    "mixamorig:LeftToeBase": "ball_l",
    "mixamorig:RightUpLeg": "thigh_r",
    "mixamorig:RightLeg": "calf_r",
    "mixamorig:RightFoot": "foot_r",
    "mixamorig:RightToeBase": "ball_r"
  };
  const FINGERS = { Thumb: "Thumb", Index: "Index", Middle: "Middle", Ring: "Ring", Pinky: "Little" };
  for (const mixamo of Object.keys(FINGERS)) {
    for (const side of ["Left", "Right"]) {
      const suffix = side === "Left" ? "l" : "r";
      for (let joint = 1; joint <= 3; joint++) {
        MIXAMO_TO_GALUO["mixamorig:" + side + "Hand" + mixamo + joint] =
          mixamo.toLowerCase() + "_0" + joint + "_" + suffix;
      }
    }
  }
  NYC.MIXAMO_TO_GALUO = MIXAMO_TO_GALUO;

  function normalizeBoneName(name) {
    return String(name || "").replace(/[:\s|]/g, "");
  }

  function buildNameLookup(boneMap) {
    const lookup = {};
    if (!boneMap) return lookup;
    for (const [from, to] of Object.entries(boneMap)) {
      lookup[normalizeBoneName(from)] = to;
    }
    return lookup;
  }

  /* 烘焙：外来骨架动作 → 目标骨骼。逐帧采样，最后产出普通 KeyframeTrack。
   * （公式与源项目一致：世界 delta + halfTurn 三明治 + poseSpace 最小弧轴向迁移；
   *   伽罗 rig +Z 朝向、A-pose → halfTurn=false、poseSpace=true，见 main.js HERO_BODIES.galuo） */
  function bakeRetargetedClip(pack, targetRoot, nameLookup, fps, halfTurn, poseSpace, keepFingers) {
    const source = pack.animations[0];
    if (!source) return null;
    const withFingers =
      typeof keepFingers === "function" ? !!keepFingers(source.name) : !!keepFingers;

    const sourceNodes = [];
    const sourceByName = new Map();
    pack.scene.traverse((node) => {
      sourceNodes.push(node);
      if (node.name) sourceByName.set(node.name, node);
    });

    const pairs = [];
    const pairByTarget = new Map();
    const pairBySource = new Map();
    for (const track of source.tracks) {
      if (!/\.quaternion$/.test(track.name)) continue;
      const dot = track.name.indexOf(".");
      const nodeName = dot < 0 ? track.name : track.name.slice(0, dot);
      if (!withFingers && /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(nodeName)) continue;
      const targetName = nameLookup[normalizeBoneName(nodeName)];
      if (!targetName) continue;
      const sourceBone = sourceByName.get(nodeName);
      const targetBone = targetRoot.getObjectByName(targetName);
      if (!sourceBone || !targetBone) continue;
      const pair = { sourceBone, targetBone, targetName, interpolant: track.createInterpolant() };
      pairs.push(pair);
      pairByTarget.set(targetBone, pair);
      pairBySource.set(sourceBone, pair);
    }
    if (!pairs.length) return null;

    /* poseSpace：把目标骨骼自身静息轴瞄准源骨骼动画轴（两套 rig 静息姿态不同时的解）。
     * 轴选取按世界连续性走子链，不能挑"局部 +Y 最大"的 child（源项目实测会转劈骨盆）。 */
    let axes = null;
    if (poseSpace) {
      pack.scene.updateMatrixWorld(true);
      targetRoot.updateMatrixWorld(true);
      const localAxis = (bone) => {
        const bp = bone.getWorldPosition(new THREE.Vector3());
        let ref = null;
        if (bone.parent && (bone.parent.isBone || /mixamorig|J_Bip/i.test(bone.parent.name || ""))) {
          const pp = bone.parent.getWorldPosition(new THREE.Vector3());
          ref = bp.clone().sub(pp);
          if (ref.lengthSq() < 1e-8) ref = null;
        }
        if (!ref) ref = new THREE.Vector3(0, 1, 0);
        ref.normalize();
        let best = null;
        let bestDot = -2;
        for (const child of bone.children) {
          if (!(child.isBone || /mixamorig|J_Bip/i.test(child.name || ""))) continue;
          const cp = child.getWorldPosition(new THREE.Vector3());
          const d = cp.clone().sub(bp);
          if (d.lengthSq() < 1e-8) continue;
          d.normalize();
          const dot = d.dot(ref);
          if (dot > bestDot) { bestDot = dot; best = child; }
        }
        if (!best) return null;
        return best.position.clone().normalize();
      };
      axes = new Map();
      for (const pair of pairs) {
        axes.set(pair, { uSource: localAxis(pair.sourceBone), uTarget: localAxis(pair.targetBone) });
      }
    }

    /* 静息姿态：以 rig 根为恒等的世界四元数（防止角色头顶包装组的朝向漏进 delta）。 */
    const identity = new THREE.Quaternion();
    const worldQuat = (node, cache, stopAt) => {
      const cached = cache.get(node);
      if (cached) return cached;
      if (node === stopAt) { cache.set(node, identity); return identity; }
      const parent = node.parent;
      const value = parent
        ? worldQuat(parent, cache, stopAt).clone().multiply(node.quaternion)
        : node.quaternion.clone();
      cache.set(node, value);
      return value;
    };
    const sourceRestWorld = new Map();
    const sourceRestCache = new Map();
    for (const node of sourceNodes) {
      sourceRestWorld.set(node, worldQuat(node, sourceRestCache, pack.scene));
    }
    const sourceRestInverse = new Map();
    for (const [node, q] of sourceRestWorld) sourceRestInverse.set(node, q.clone().invert());

    const targetNodes = [];
    targetRoot.traverse((node) => targetNodes.push(node));
    const targetRestLocal = new Map();
    const targetRestWorld = new Map();
    const targetRestCache = new Map();
    for (const node of targetNodes) {
      targetRestLocal.set(node, node.quaternion.clone());
      targetRestWorld.set(node, worldQuat(node, targetRestCache, targetRoot));
    }

    const duration = source.duration;
    const step = 1 / (fps || 30);
    const frames = Math.max(2, Math.round(duration / step) + 1);
    const times = new Float32Array(frames);
    const buffers = pairs.map(() => new Float32Array(frames * 4));

    const sample = new THREE.Quaternion();
    const delta = new THREE.Quaternion();
    const world = new THREE.Quaternion();
    const parentWorld = new THREE.Quaternion();
    const srcQ = new THREE.Quaternion();
    const arc = new THREE.Quaternion();
    const desiredAxis = new THREE.Vector3();
    const restAxis = new THREE.Vector3();
    const sourceWorld = new Map();
    const targetWorld = new Map();
    const HALF_TURN = new THREE.Quaternion(0, 1, 0, 0);
    const HALF_TURN_INVERSE = new THREE.Quaternion(0, -1, 0, 0);

    for (let frame = 0; frame < frames; frame++) {
      const time = Math.min(duration, frame * step);
      times[frame] = time;

      sourceWorld.clear();
      for (const node of sourceNodes) {
        const pair = pairBySource.get(node);
        if (pair) {
          const value = pair.interpolant.evaluate(time);
          sample.set(value[0], value[1], value[2], value[3]);
        } else {
          sample.copy(node.quaternion);
        }
        const parent = node.parent;
        const parentQ = parent ? sourceWorld.get(parent) || sourceRestWorld.get(parent) : null;
        sourceWorld.set(node, parentQ ? parentQ.clone().multiply(sample) : sample.clone());
      }

      targetWorld.clear();
      for (const node of targetNodes) {
        const parent = node.parent;
        const parentQ = parent ? targetWorld.get(parent) || targetRestWorld.get(parent) : null;
        const pair = pairByTarget.get(node);
        if (pair) {
          const u = axes && axes.get(pair);
          if (u && u.uSource && u.uTarget) {
            srcQ.copy(sourceWorld.get(pair.sourceBone));
            if (halfTurn) srcQ.premultiply(HALF_TURN).multiply(HALF_TURN_INVERSE);
            desiredAxis.copy(u.uSource).applyQuaternion(srcQ);
            restAxis.copy(u.uTarget).applyQuaternion(targetRestWorld.get(node));
            arc.setFromUnitVectors(restAxis, desiredAxis);
            world.copy(arc).multiply(targetRestWorld.get(node));
          } else {
            delta
              .copy(sourceWorld.get(pair.sourceBone))
              .multiply(sourceRestInverse.get(pair.sourceBone));
            if (halfTurn) sample.copy(HALF_TURN).multiply(delta).multiply(HALF_TURN_INVERSE);
            else sample.copy(delta);
            world.copy(sample).multiply(targetRestWorld.get(node));
          }
        } else if (parentQ) {
          world.copy(parentQ).multiply(targetRestLocal.get(node));
        } else {
          world.copy(targetRestLocal.get(node));
        }
        targetWorld.set(node, world.clone());
      }

      for (let i = 0; i < pairs.length; i++) {
        const node = pairs[i].targetBone;
        const parent = node.parent;
        const parentQ = parent ? targetWorld.get(parent) || targetRestWorld.get(parent) : null;
        const value = parentQ
          ? parentWorld.copy(parentQ).invert().multiply(targetWorld.get(node))
          : targetWorld.get(node);
        const buffer = buffers[i];
        const offset = frame * 4;
        buffer[offset] = value.x;
        buffer[offset + 1] = value.y;
        buffer[offset + 2] = value.z;
        buffer[offset + 3] = value.w;
      }
    }

    const tracks = pairs.map(
      (pair, index) =>
        new THREE.QuaternionKeyframeTrack(pair.targetName + ".quaternion", times, buffers[index])
    );
    return new THREE.AnimationClip(source.name, duration, tracks);
  }

  /* 材质修正（伽罗导出实测）：保留作者 PBR；纯白自发光眼球压到 0.07；头发/睫毛粗糙度抬到 0.85。 */
  function makeMaterial(mesh, preservePbr) {
    if (!mesh.material) return;
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materials = sourceMaterials.map((sourceMaterial) => {
      const material = sourceMaterial.clone();
      if (!preservePbr) {
        material.metalness = 0;
        material.roughness = Math.max(0.8, material.roughness || 0.8);
      }
      if (preservePbr && material.emissive && material.emissiveIntensity > 0) {
        const peak = Math.max(material.emissive.r, material.emissive.g, material.emissive.b);
        if (peak > 0.2) material.emissive.multiplyScalar(0.07 / peak);
      }
      if (/hair|eyelash|eyeline/i.test(material.name || "")) {
        material.roughness = Math.max(0.85, material.roughness || 0);
      }
      material.envMapIntensity = 0.6;
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
  }

  /* 头部网格（第一人称会糊在近裁剪面上）：脸/眼/睫毛/眼线/头发/发饰/眼球（中文名材质）按名隐藏。 */
  const FP_HIDDEN_MATERIALS = /face|eye|eyelash|eyeline|hair|眼球/i;

  NYC.loadAvatar = async function loadAvatar(options) {
    const opts = Object.assign(
      {
        body: null,            // ArrayBuffer（必填）
        clips: {},             // { idle: ArrayBuffer, walk: ..., run: ... }
        boneMap: MIXAMO_TO_GALUO,
        halfTurn: false,       // 伽罗与 Mixamo 同为 +Z 朝向
        poseSpace: true,       // 伽罗 A-pose、动作 T-pose
        keepFingers: false,    // 行走丢掉 Mixamo 拳头（伽罗手是张开的）
        cutoutHair: true,      // BLEND 头发改 alphaTest 防闪烁
        preservePbr: true,     // 眼球高光/布料金属度是作者调的
        height: 1.8,
        hideHead: true         // 第一人称藏头
      },
      options || {}
    );

    performance.mark("avatar:parse:start");
    const results = await Promise.all([
      parseGLB(opts.body),
      ...["idle", "walk", "run"].map((k) => (opts.clips[k] ? parseGLB(opts.clips[k]) : null))
    ]);
    const target = results[0];
    const clipPacks = results.slice(1).filter(Boolean);
    const root = target.scene;
    root.updateMatrixWorld(true);

    // 按身高归一化、双脚落 y=0
    let box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = opts.height / Math.max(0.01, size.y);
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= box.min.y;

    /* 头部网格（脸/眼/睫毛/眼线/头发/发饰/眼球——中文名材质也在内）。
     * 不再永久隐藏：肩后相机下头部可见，相机贴近时由宿主调 setHeadVisible 动态藏头。 */
    const headMeshes = [];
    root.traverse((object) => {
      if (object.isMesh || object.isSkinnedMesh) {
        object.frustumCulled = false;
        makeMaterial(object, opts.preservePbr);
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        if (FP_HIDDEN_MATERIALS.test(mats.map((m) => m.name || "").join("|"))) headMeshes.push(object);
      }
    });
    if (opts.hideHead) headMeshes.forEach((m) => { m.visible = false; });

    /* 主要网格开启真实投影（顶点量 ≥ 2000 的头发/衣物/裤子/皮肤），
       睫毛、眼球、发饰等小配件不开，省下阴影通道的绘制调用 */
    root.traverse((object) => {
      if (!(object.isMesh || object.isSkinnedMesh)) return;
      const pos = object.geometry && object.geometry.attributes.position;
      object.castShadow = !!pos && pos.count >= 2000;
    });

    if (opts.cutoutHair) {
      const fixCutout = (mat) => {
        if (!mat) return;
        if (mat.transparent || mat.alphaTest > 0) {
          mat.transparent = false;
          mat.alphaTest = 0.4;
          mat.depthWrite = true;
          mat.needsUpdate = true;
        }
      };
      root.traverse((object) => {
        if (!object.isMesh || !object.material || !object.visible) return;
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        mats.forEach(fixCutout);
      });
    }

    const group = new THREE.Group();
    group.name = "Hero avatar";
    /* 朝向修正挂在包装组上，不能改 root 本身（烘焙读 root 静息朝向） */
    const facing = new THREE.Group();
    facing.rotation.y = 0;
    facing.add(root);
    group.add(facing);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    group.add(shadow);

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map();
    const bones = {};
    root.traverse((object) => { if (object.isBone) bones[object.name] = object; });

    /* 长裙摆动：伽罗裙网格挂在 pelvis_physics_* 链上（源项目逐顶点实测），
     * 阻尼滞后驱动裙骨，加速拖尾、停止回落。 */
    const skirtBones = [];
    for (const name of Object.keys(bones)) {
      if (/^pelvis_skirt_/.test(name) && !/^pelvis_skirt_Root$/.test(name)) {
        skirtBones.push({
          bone: bones[name],
          rest: bones[name].quaternion.clone(),
          biasX: /_L/.test(name) ? -1 : /_R/.test(name) ? 1 : 0,
          biasZ: /F$/.test(name) ? -1 : /B$/.test(name) ? 1 : 0
        });
      }
    }
    const skirt = skirtBones.length
      ? (() => {
          const hips = bones["pelvis"];
          const prev = new THREE.Vector3();
          const cur = new THREE.Vector3();
          const vel = new THREE.Vector3();
          const smooth = new THREE.Vector3();
          const q = new THREE.Quaternion();
          const axis = new THREE.Vector3(0, 0, 1);
          let primed = false;
          let phase = 0;
          const TAU = 0.16;
          const MAX_RAD = 0.62;
          return {
            bones: skirtBones,
            update(dt) {
              if (!hips || !(dt > 0)) return;
              hips.getWorldPosition(cur);
              if (!primed) { prev.copy(cur); primed = true; return; }
              vel.subVectors(cur, prev).multiplyScalar(1 / dt);
              prev.copy(cur);
              if (vel.lengthSq() > 900) return;   // 传送守卫（>30 m/s）
              smooth.lerp(vel, Math.min(1, dt / TAU));
              const lean = Math.min(1, smooth.length() / 4.5);
              phase += dt * (2.1 + lean * 3.4);
              const sway = Math.sin(phase) * 0.16 * lean;
              for (const entry of skirtBones) {
                const target =
                  -smooth.x * 0.11 * (entry.biasX || 0.6) +
                  smooth.z * 0.09 * (entry.biasZ || 0.6) +
                  sway * (entry.biasX || 0.5);
                const clamped = Math.max(-MAX_RAD, Math.min(MAX_RAD, target));
                q.setFromAxisAngle(axis, clamped);
                entry.bone.quaternion.copy(entry.rest).multiply(q);
              }
            }
          };
        })()
      : null;

    const nameLookup = buildNameLookup(opts.boneMap);
    for (const pack of clipPacks) {
      const baked = bakeRetargetedClip(pack, root, nameLookup, 30, opts.halfTurn, opts.poseSpace, opts.keepFingers);
      if (!baked || !baked.tracks.length) continue;
      actions.set(cleanName(baked.name), mixer.clipAction(baked));
    }

    let current = null;
    let currentName = "";
    function play(name, fade) {
      const action = actions.get(name);
      if (!action) return false;
      if (current === action) return true;
      action.reset();
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.enabled = true;
      action.setEffectiveWeight(1);
      action.timeScale = 1;
      if (current) action.crossFadeFrom(current, fade === undefined ? 0.18 : fade, false);
      action.play();
      current = action;
      currentName = name;
      return true;
    }

    play("idle", 0) || play("walk", 0);

    function setLocomotion(name) {
      if (name === "run") {
        if (play("run", 0.18)) { if (current) current.timeScale = 1; return true; }
        return play("walk", 0.18) || play("idle", 0.18);
      }
      if (name === "walk") {
        if (play("walk", 0.18)) { if (current) current.timeScale = 1; return true; }
        if (play("run", 0.18) && current) { current.timeScale = 0.62; return true; }
        return play("idle", 0.18);
      }
      return play("idle", 0.18) || play("walk", 0.18);
    }

    return {
      group, root, mixer, bones, skirt,
      actions,
      clips: [...actions.keys()],
      headMeshes,
      setHeadVisible(v) { for (const m of headMeshes) m.visible = !!v; },
      setLocomotion,
      play,
      hasClip(name) { return actions.has(name); },
      update(dt) {
        mixer.update(dt);
        if (skirt) skirt.update(dt);
      },
      get state() { return currentName; }
    };
  };
})();
