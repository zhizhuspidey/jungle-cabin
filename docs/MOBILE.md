# 移动端移植方案（MOBILE.md）

> 状态：**触屏输入已落地，尚未做真机与体积适配**。桌面端仍为第一优先级。
> 本文档只回答一件事：把现在这份 `index.html` 搬到手机上，还差什么、按什么顺序做。
> 最后同步：2026-12-03（阶段19/20 之后）

---

## 0. 结论先行

1. **不需要重写**。输入层、HUD、视野、钓鱼收线已经是触屏可用的，同一份 `app.html` 加一个 `body.touch` 分支即可。
2. **不能直接上线**。三个硬门槛：**首屏 8.4MB**、**真机性能未知**、**iOS 上的音频/视口/内存坑没踩过**。
3. 迁移的本质是**做减法**：同一套代码，靠构建目标 + 画质档分叉出「桌面满配版」和「移动精简版」。

---

## 1. 现状盘点（已经做完的，不用重做）

| 能力 | 状态 | 位置 |
|---|---|---|
| 触屏判定 | ✅ `(pointer: coarse)` / `ontouchstart`，`?notouch=1` 可关 | `TOUCH` 常量 |
| 左摇杆走位 | ✅ 写 `FP.keys`，复用 `updateFP` 的碰撞/贴地 | `#stick` |
| 右半屏转视角 | ✅ 无 pointerlock，直接改 yaw/pitch | `cv.pointerdown` |
| 功能键 | ✅ 采/烤/视角/日志 + 「更多」（萤饵/灯/景深/图鉴） | `#tbtns` / `#tbtnsMore` |
| 钓鱼收线 | ✅ 咬钩后「采」变「收线」，按住 = `FS.hold` | `syncReelBtn()` |
| 竖屏视野 | ✅ `viewFov()`：aspect<0.85 时 62→83 | `viewFov()` |
| HUD 让位 | ✅ 背包上移、提示收窄、张力条上抬、图鉴/日志居中可滚 | `body.touch` 系列 CSS |
| 不请求指针锁 | ✅ 触屏跳过 `requestPointerLock` | `enterFP()` |
| 触屏不误触 | ✅ 关闭「点画面开门/抛竿」 | `pointerup` 里 `if (TOUCH.on) return` |

**还没做的**：真机性能、包体积、iOS 细节、横屏、震动、PWA。

---

## 2. P0 —— 不做就上不了线

### 2.1 首屏体积：8.4MB → 目标 ≤1.2MB

现状拆解（`index.html` 8.4MB）：

| 块 | 大小 | 说明 |
|---|---|---|
| 人物资源 `AVATAR_ASSETS` | **7.5MB** | base64 内联的 GLB（身体 + idle/walk/run 三段动画） |
| three.js + addons `lib-bundle.js` | 743KB | r160 全量 + OrbitControls/GLTF 等 |
| 应用代码 `app.html` | 313KB | 含 30+ 系统 |

三刀，按收益排序：

1. **移动端默认不加载人物（−7.5MB，一刀解决 90%）**
   第一人称不需要看见自己；现有 `ensureAvatar()` 本来就是「首次进 FP 才注入/解码」，只是**解码成本**还在。
   做法：移动端 `if (TOUCH.on) skipAvatar`，人物只在第三人称空转时才拉（或干脆不做）。
   代价：移动端第三人称看不到人 —— 可接受，本来小屏也看不清。
2. **库按需 tree-shake（−300KB）**
   当前 `lib-bundle.js` 是 three 全量 + addons 全量。按实际 import 列表重打：
   `WebGLRenderer / Scene / PerspectiveCamera / InstancedMesh / ShaderMaterial / GLTFLoader / OrbitControls / EffectComposer + 3 个 pass`。
   `build.mjs` 里加一个 `--target=mobile` 分支，esbuild 打 three 源码而不是预打好的 bundle。
3. **GLB 压缩（如果坚持保留人物，−5MB）**
   Draco 或 meshopt 顶点压缩 + 骨骼量化 + KTX2 贴图；三段动画只留 idle/walk，`run` 用 walk 加速替代。
   目标 ≤1.5MB。工作量比第 1 刀大一个量级，**优先级低**。

验收：`curl -sI` 或 DevTools 的 transferred size（gzip）≤ 1.2MB；4G 下首屏可交互 ≤ 3s。

### 2.2 真机性能基线

现状（headless SwiftShader，**不可作为真机依据**）：118 scene calls / 266k triangles / 33 textures。
需要的真机指标（中端 Android，如骁龙 7 系）：

| 指标 | 目标 | 兜底 |
|---|---|---|
| 帧率 | 55–60 | ≥30 |
| 首屏可交互 | ≤3s | ≤5s |
| JS 堆峰值 | ≤300MB | ≤450MB |
| 连续 10 分钟 | 无降频卡顿、不崩 | 允许降 DPR |

要做的：
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`，移动端再收到 **1.5**（现有 `applyPixelRatio` 已有入口）
- 画质档默认：移动端 `q=auto` 解析为「无 DOF + 无超采样 + 阴影 1024」
- 阴影：`sun` 与 `fire` 两张图是主要开销；移动端把火光的投影关掉（已有 `castShadow` 开关点）
- 加 **DPR 自适应**：连续 2s < 45fps → DPR ×0.85，最低 1.0（`window.__perf.fps` 已有）

### 2.3 iOS Safari 的五个坑

| 坑 | 现象 | 处理 |
|---|---|---|
| AudioContext | 首次手势外 resume 失败、静音 | `audioUnlock` 已绑 `pointerdown/keydown`；补 `visibilitychange` 的 `resume` |
| 无 Pointer Lock | 已处理（触屏跳锁） | — |
| `100vh` | 地址栏收放时底部被切 | 换 `100dvh`，按钮用 `env(safe-area-inset-bottom)` |
| 橡皮筋滚动 | 拖屏幕整页跟着弹 | `html,body{overscroll-behavior:none}` + canvas `touch-action:none`（已有） |
| 内存/上下文丢失 | 切后台回来掉帧或黑屏 | 监听 `webglcontextlost/restored`，重建 renderer + 失效纹理缓存 |

### 2.4 安全区与横屏

- 摇杆 `bottom: calc(26px + env(safe-area-inset-bottom))`，按钮组同理；`#bagui` 避开刘海
- **横屏没做**：现在只有竖屏的 FOV 规则。横屏要重新排：摇杆左下、按钮右下、张力条居中偏上
- 竖屏初始构图仍偏紧（相机后拉被 OrbitControls 球坐标覆盖），可改为直接调 `orbit` 的 `minDistance`

### 2.5 触控手感

- 按钮 54px / 次级 48px：符合 44px 最小值，但**拇指区**建议 ≥56px
- 摇杆死区目前 32%（`ny < -.32` 才触发），真机可能觉得迟钝或太灵 —— 需要真机调，建议暴露 `?stick=` 调试参数
- 钓鱼「按住收线」很吃手指，考虑长按 1.2s 后自动进入「点按节奏」模式（松手不再掉张力，改为衰减一半）

---

## 3. P1 —— 应该做

1. **震动反馈**：张力 >0.8 时 `navigator.vibrate(30)`，每 0.5s 一次；上鱼 `vibrate([20,40,60])`。10 行代码，体感提升最大。
2. **首屏 loading**：程序化纹理生成是同步的 CPU 活，手机上会白屏 1–2s。加一个与生成阶段绑定的进度条（现在只有 `__READY`）。
3. **首次触屏引导**：3 个气泡 —— 「左摇杆走」「拖右边转」「点采」。
4. **PWA**：`manifest.json` + service worker 缓存外壳，加到主屏像原生。离线版本来就是单文件，天然适合。
5. **降级画质档**：`?q=low` 还没真正实现（现在只有 auto/high/ultra）。移动端需要一档「无后处理、无阴影、纹理 512」。

---

## 4. P2 —— 可选

- 微信内置浏览器（X5 内核）实测：WebGL2 支持、音频策略更严、`dvh` 兼容
- 分享卡片（首屏截图 + 标题）
- 云端存档（现在全在 localStorage，换设备即丢）
- 双指缩放留给轨道相机、单指旋转（第三人称）

---

## 5. 验收矩阵

| 设备档 | 代表机型 | 必测项 |
|---|---|---|
| iOS 小屏 | iPhone SE 3 | 首屏时间、按钮不重叠、音频 |
| iOS 主力 | iPhone 13/14 | 60fps 稳定性、连续 10 分钟发热 |
| Android 中端 | 骁龙 7 系 | 30fps 兜底、内存 |
| Android 低端 | 骁龙 6 系 / 4GB | 能否跑起来（降级档） |
| 平板 | iPad | 横屏布局、按钮间距 |

每档跑：首屏可交互时间 / 平均 fps / JS 堆峰值 / 10 分钟是否崩 / 触控误触率。

工具：Chrome Remote Debugging（Android）+ Safari Web Inspector（iOS）；`window.__perf` 已暴露 fps/calls/triangles。

---

## 6. 工作量估算（按模块，不含真机调参时间）

| 模块 | 估量 | 风险 |
|---|---|---|
| 移动端跳过人物 + 库 tree-shake | 0.5–1 天 | 低 |
| 画质档 `q=low` + DPR 自适应 | 0.5 天 | 低 |
| iOS 五坑（音频/dvh/安全区/滚动/上下文） | 1 天 | 中（上下文恢复要重建资源） |
| 横屏布局 | 0.5 天 | 低 |
| 震动 + 首屏 loading + 引导 | 1 天 | 低 |
| PWA | 0.5 天 | 低 |
| 真机测试与调参 | 2–3 天 | 高（不可预估） |
| **合计** | **约 6–8 人日** | |

---

## 7. 迁移前必须先定的三件事

1. **发布形态**：独立网址 / 嵌微信 / 打包成 App？决定了 PWA 与内核兼容的优先级。
2. **要不要人物模型**：要 = 多花 2 天做 GLB 压缩；不要 = 首屏直接省 7.5MB。
3. **最低机型**：决定了画质档的兜底下限（能不能关阴影、能不能 30fps）。

> 这三条没定之前，任何「先优化一下包体积」的动作都可能白做。
