# Jungle Cabin · 丛林小屋 交接文档

> 更新时间：2026-12-07 · 当前源文件：`app.html` · 主交付产物：`index.html`（离线单文件）/ `index-cdn.html`

---

## 1. 项目结构与构建链路

| 文件 / 目录 | 作用 |
|---|---|
| `app.html` | 单一源文件（约 7100 行，含 CSS / HTML / Three.js r160 + GLSL 着色器 + 游戏玩法 + UI） |
| `build.mjs` | 构建脚本：从 `app.html` 内联 `lib-bundle.js`、`data/avatar-engine.js`、`data/avatar-assets.js` 生成 `index.html`（离线可用），同时输出 `index-cdn.html` 并做产物校验 |
| `verify.mjs` | Puppeteer + SwiftShader 自动化质量门：采集昼夜晴雾 4 场景截图、rAF FPS、draw call、三角面、后期 pass 与噪点/过曝指标 |
| `tools/` | 专项探针脚本（`probe-fp.mjs`、`probe-interact.mjs`、`probe-rare.mjs`、`probe-journal.mjs`、`probe-forage.mjs`、`probe-touch.mjs` 等） |
| `docs/MOBILE.md` | 移动端触屏适配说明 |
| `GOAL.md` / `README.md` | 画质与工程优化目标、玩法总览 |

### 常用命令

```bash
npm run build      # 构建 index.html 与 index-cdn.html
npm run check      # 构建 + day-clear 单场景冒烟验证（最快回归入口）
npm run verify     # 四场景完整回归（锁 pr=1，输出 reports/final.json 与 shots/final-*.png）
npm run probe      # 第一人称移动与门/凳/壁炉交互探针（probe-fp + probe-interact）
```

---

## 2. 本次已完成改动

### 2.1 资源节省（性能优化）
1. **按需阴影更新**：关闭 `renderer.shadowMap.autoUpdate`，在 `loop()` 中仅当启动前 8 帧、`enterFP` / `leaveFP` 切换、太阳方位移动、门扇开合或第一人称角色移动时置 `renderer.shadowMap.needsUpdate = true`，静止观赏时跳过整帧 shadow pass。
2. **零可见度粒子与光柱剔除**：
   - 在 `applyState(dt)` 中根据透明度和天气开关 `fireMat.userData.pts.visible`（白天/大雨隐藏）、`dustMat.userData.pts.visible`、`smokeMat.userData.pts.visible` 与 4 束体积光柱 `shaftMeshes[i].visible`（晴天 `f <= 0.004` 隐藏）。
3. **稀有鱼隐藏跳过计算**：`updateFish(t)` 中未满足出现条件的稀有鱼跳过 `lakeEdge`、三角函数与四元数计算，仅在切换为隐藏状态时写入一次缓存的零缩放矩阵 `_zeroM`。
4. **一键「省电」模式（`#ecoBtn`）**：右上角状态胶囊新增 `省电` 按钮，开启后执行 `setMSAA(0)`、像素比上限钳制为 `1.0`、跳过高画质水面实时倒影 `renderReflection()`，并将主循环渲染节流至约 30fps（`NOLOCK` 自动化测试模式下不节流）；再次点击恢复原画质。

### 2.2 界面美化
1. **左上角标题可读性**：为 `#brand` 添加柔和径向暗角衬底 `::before` 并微调文字对比度；在 `body.idle` 空闲状态下 `#brand` 淡隐至 `opacity: 0.42`。
2. **面板动效**：为鱼获图鉴 `#fishdex.on` 与小屋日志 `#journal.on` 添加统一的淡入上浮动画 `panelIn`。

### 2.3 新增功能
1. **纯净观景 / 拍照模式（`P` 键或右上角 `观景` 按钮）**：切换 `body.zen` 隐藏标题、角标、操作提示、背包、准星、互动提示与灯油条，仅保留右上角半透明胶囊以便恢复（按 `P` 或 `Esc` 退出）。
2. **静候晨昏 · 时光流逝 ×6（`T` 键）**：非锁定/非周期模式下按 `T` 切换 6 倍速时光推进（同步加速昼夜、云雾、光影与生态；进入钓鱼状态自动恢复常速），右上角胶囊显示 `· ×6`，坐在木凳上时互动提示同步提示 `T 静候晨昏 ×6`。

### 2.4 本次验证结果
- `npm run check`：构建校验 `PASS`；`day-clear` 场景 `calls` 从 **118 降至 64**（-45.8%），`clip=0%`，`err=0`。
- `npm run probe`：`probe-fp.mjs`（`FP PROBE: ALL PASS`）与 `probe-interact.mjs`（`INTERACT PROBE: ALL PASS`）全部通过。

---

## 3. 待优化清单（后续迭代建议）

以下项目已在代码层面确认位置，暂未改动，留待下一轮按优先级推进：

1. **高画质水面倒影降频（`renderReflection`）**
   - 现状：`high` / `ultra` 档每帧重绘一次 `reflRT`（256×256）。
   - 建议：改为隔帧更新或相机静止时跳过，可减少约一半反射 pass 开销。
2. **`applyState` 静态阶段脏标记**
   - 现状：`S.day` / `S.fog` / `S.rain` 收敛稳定后，每帧仍重复写材质 `roughness`、`ridgeGroup` 颜色、`skyUniforms`、`waterU`、`dofPass.uniforms`。
   - 建议：在状态参数变化超过阈值或处于过渡期时才同步这些属性。
3. **第三人称/全隐藏下的细节节流**
   - `updateForageHighlight` 在 `!FP.on` 时无需每帧更新近距离聚焦逻辑；`updateFish` 仅在有可见鱼或隐藏状态切换时置 `fishes.instanceMatrix.needsUpdate = true`。
4. **离线产物体积压缩**
   - 现状：`index.html` 约 8.4 MB（其中 `data/avatar-assets.js` 占约 5.6 MB base64）。
   - 建议：对人物 GLB 做 Draco / Meshopt 压缩或贴图降维。
5. **水岸涉水脚步涟漪**
   - 现状：仅点击水面时调用 `spawnRipple`。
   - 建议：第一人称在浅水区（`y < WATER_Y`）移动时每隔 ~0.35s 自动生成一圈小涟漪，提升代入感。
6. **窄屏（`<820px`）右上角胶囊适配**
   - 现状：新增 `省电` / `观景` 后 `#envPill` 横向变宽，移动端需检查是否与左上角 `#brand` 过近，必要时将次要开关收进指南卡片或断点折叠。
7. **`app.html` 模块化拆分**
   - 现状：`app.html` 单文件已超 7100 行。
   - 建议：拆分为 `src/` 下的样式、着色器、世界构建、玩法系统与 UI 模块，由 `build.mjs` 拼装回单文件 `index.html`，兼顾开发可维护性与离线单文件交付。

---

## 4. 开发注意事项

- 修改逻辑后务必运行 `npm run build`（或 `npm run check`），确保 `index.html` 与 `index-cdn.html` 同步更新，避免只改了 `app.html` 却测旧产物。
- `verify.mjs` 与探针依赖 `?envoff=1&nolock=1` 锁定天气/昼夜及禁用空闲暂停，新增自动化交互或节流逻辑时需注意保留 `NOLOCK` / `ENVOFF` 旁路。
- `window.__scene` 导出了大量运行时对象供 `tools/probe-*.mjs` 断言，重构变量名时需同步检查探针兼容性。
