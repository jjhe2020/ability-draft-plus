# Changelog

All notable changes to this project will be documented in this file.

## [3.2.6] - 2026-12-27

- 左侧新增「GGXGG 榜单」。普通技能、终极技能和英雄模型按已保存的公式一起排名，推荐选位越小越优先。
- 可按推荐选位、胜率、高分段胜率或平均选位排序，支持中英文搜索、按类型筛选和离线图标。切换排序和筛选时保留总榜名次。
- 「后」「控」「A」可用于筛选物理后期、控制和法系 AOE 技能。点击榜单中的技能名称可修改分类，与「技能」页和覆盖层共用。

## [3.2.5] - 2026-12-27

- 修复导入 Windrun 7.42 JSON 时在技能 `5441` 处中断的问题。旧数据库可离线补齐「多重施法」、贝格至友及其四个技能，重复导入沿用已有记录。
- 补齐中文名称、技能归属、技能栏位置和技能池分类。遇到未收录的 ID 或归属冲突时，整次导入回滚，保留原有数据。
- Twitch 扩展的技能目录也会收录客户端已知、识别模型尚未覆盖的技能。

## [3.2.4] - 2026-12-01

- 选技时可直接查看物理后期、控制、法系 AOE 的整局总数、剩余数和场均。某类明显偏少时提示优先抢，偏多时提示可缓选。点开类别即可查看剩余技能。
- 内置 Windrun 7.41f 的 332,889 局数据。按默认分类，每局平均有 10.2 个物理后期、12.5 个控制、17.7 个法系 AOE。有未确认的格子时用 `≥` 显示已识别数量，可能改变判断时显示「待确认」。
- 选技格子和技能名称旁增加「后」「控」「A」标记，技能可以同时有多个分类。在控制面板的「技能」页可修改或恢复默认分类，下一次重扫同步更新标记、数量和场均。
- Windows 安装包、免安装包和中文说明可从[公开发布页](https://github.com/jjhe2020/ability-draft-plus/releases)下载。

## [3.2.1] - 2026-10-24

### Added

- 默认简体中文界面、英雄和技能名称；支持自定义技能选位公式、ggxgg 系数及完整选技池优先级展示。
- Windrun JSON 快照导入、选取率数据，以及包含英雄模型的中文 GGXGG 排行榜网页。
- Windows x64 安装版、免安装版和附中文说明的分享 ZIP；每次 main 更新通过检查后自动发布私有 GitHub Release。

### Changed

- 分享版附带统计快照、识别模型及常用布局，首次使用无需开发环境。
- 发布目标改为个人私有仓库；默认使用分享安装包更新，应用不再自动检查原版更新源。

## [Unreleased]

### Changed

- **New app icon** — flat vector "ability slot" mark (shimmer-gradient border + green plus) replacing the 3D AD+ render, matching the redesigned tiarinhino.com branding. Source at `build/icon.svg`, `build/icon.ico` regenerated (16–256 px). Ships with the next release; taskbar/installer/Start Menu icons update on install.
- **Prominent support buttons** — a Ko-fi "Support me" button now sits in the control panel sidebar (with a secondary "Support datdota" link crediting the Windrun data source) and in the header bar next to the language switcher, visible on every page. Both open externally via the validated `app:openExternal` channel; localized EN/RU.

### Fixed (2.1.0 release blockers)

- **v1 upgrade path** (#77) — 1.0-era databases crashed "Update Windrun Data" (missing columns) and the Abilities/Heroes tables (text-typed numerics); migrations are now a generic schema diff plus data normalization
- **Scan failures `spawn cmd.exe ENOENT` / `ENOENT: no such file`** (#74, #76) — screen capture now uses Electron's native `desktopCapturer` instead of spawning scripts via `screenshot-desktop`
- **App icon restored** — all 2.0.x releases shipped the default Electron icon after `build/` was gitignored in the rewrite
- **Automatic update checks restored** — the v1 startup check was lost in the rewrite; the app now checks ~30s after launch and every 4 hours (download/install remain manual). Users on 2.0.x must press "Check for Updates" once to receive this release
- Dashboard quick actions now show progress feedback (spinners, "up to date" confirmation)

### Added

- **Model update: 528 classes** — recognizes 6 new abilities (Beastmaster Summon Raptor/Razorback, Dragon Knight Wyrm's Wrath, Lifestealer Feast, Tinker Deploy Turrets, Venomancer Snakebite) and drops 2 removed ones (PA Blur, Tinker Heat-Seeking Missile). 99.47% test accuracy. Known gap: Summon Raptor is often confused with Call of the Wild Hawk (near-identical bird icons, thin training data) — improves with the next data collection round
- **Model format switched from INT8 to FP16** (~5.6 MB) after INT8 quantization proved unreliable across training runs — FP16 matches full-precision accuracy exactly and is deterministic; see docs/ML_PIPELINE.md

- **Semi-automated model retraining pipeline** (`docs/ML_PIPELINE.md`) — the Dashboard now has an "Export Model Gaps" button that writes the staleness-detector's missing-ability list (with hero mapping from the DB) to a JSON the data-gather script consumes directly; a new `training/train.py` replaces the 17 loose Colab cells with a seeded, class-weighted, reproducible pipeline; and a "Retrain ML model" GitHub Actions workflow trains on an S3-hosted dataset, runs an INT8 accuracy regression gate against the test split, and opens a review PR with the new model, class list, per-class metrics, and a minor version bump
- The model's class count is now derived from `class_names.json` and validated against the model's actual output size at init — a retrained model with more classes no longer requires a code change (previously a hardcoded 524 caused a hard ML init failure)

- **Global scan hotkeys** — Ctrl+Shift+S triggers a scan and Ctrl+Shift+R a rescan while the overlay is active, so no mouse travel is needed during a timed draft. The scan hotkey skips the confirmation dialog
- **Getting Started checklist** — the Dashboard now walks new users through the three required steps (update Windrun data → activate overlay → scan) until the first data update completes
- **Scan quality summary** — after a scan the overlay shows "N/M recognized"; unrecognized slots get a dashed amber border and an explanatory tooltip instead of rendering as silent blanks
- **Resolution source visibility** — the overlay and the Dashboard overlay card now show whether coordinates are preset, calibrated, or auto-scaled, with an accuracy warning for auto-scaled layouts

### Fixed

- **"Report Failed Recognition" now works** — the feedback pipeline (snapshot, export, upload) had no main-process implementation in v2; all three buttons were silent no-ops. Snapshots now save the exact screenshot the model classified plus its raw predictions to `feedback-samples/` in the app data folder (capped at 25), Export zips them to a user-chosen file, and Send uploads pending samples to the feedback API when configured
- **Scan confirmation dialog has a real Cancel button** — previously "Don't Show Again" replaced Cancel and both buttons started a scan
- **Recommendation highlights stay visible while hovering** — opening any tooltip no longer strips the shimmer borders from every hotspot
- **Overlay no longer gets stuck on "Scanning…"** — scan-processing errors are now reported to the overlay, and a 30-second client-side timeout recovers the UI if the main process never responds
- **Reset fully resets the draft session** — the overlay Reset button now also clears the main-process ability-pool caches and My Spot / My Model selections (previously a Rescan after Reset diffed against the stale previous pool); the session is also cleared when the overlay closes
- **Calibration wizard is reachable by users** — the 4-anchor calibration advertised in the README was gated to dev builds; the Calibrate button is now always available in the Mapper
- **ML errors are visible** — the Dashboard ML status card now shows the actual error message instead of just "Error"
- Mapper wizard no longer triggers a React setState-during-render warning on completion

### Changed

- Feedback status messages are now localized (EN/RU) via i18n keys instead of hardcoded English strings
- OP/Trap combination panels are capped at 40% of screen height with their own scrollbars, so they can no longer cover the draft timer area

## [2.0.0] - 2026-02-23

### Complete Rewrite

Ability Draft Plus v2 is a ground-up rewrite of the original application. Every line of code has been replaced with a modern, TypeScript-strict, professionally architected Electron application.

### New Features

- **Automatic resolution detection** -- mathematical scaling for any resolution, preset coordinates for 28 common resolutions, 4-anchor calibration wizard for custom setups
- **Ability triplet synergies** -- three-ability combination data from Windrun.io, with suggested-third-ability badges on pair tooltips
- **ML model staleness detection** -- warns when the ML model is out of date with newly scraped ability data
- **Internationalization** -- full English and Russian language support (i18next)
- **Dark mode** -- system theme sync with manual light/dark/system toggle
- **Auto-updater** -- in-app update notifications and one-click install
- **Database backup and restore** -- automatic startup backups with 3-backup retention, manual backup/restore from Settings
- **Windowed mode support** -- automatic game window tracking and overlay repositioning via Win32 API
- **Screenshot feedback submission** -- submit misidentified ability screenshots for ML training data collection
- **Liquipedia enrichment** -- dev-mode ability metadata enrichment from Liquipedia wiki pages
- **Crash reporting** -- optional Sentry integration for automated error tracking

### Improvements Over v1

- **ML**: ONNX Runtime INT8 quantized model (halved memory, DirectML GPU acceleration) replaces TensorFlow.js
- **UI**: Professional shadcn/ui + Tailwind CSS v4 design system replaces vanilla HTML/CSS
- **Data**: API-based Windrun.io scraper (reliable JSON endpoints) replaces broken Puppeteer web scraping
- **Architecture**: TypeScript strict mode, clean 3-layer separation (core/main/renderer), zero `any` types
- **Testing**: 381 automated tests (Vitest unit/integration + Playwright E2E)
- **Build**: electron-vite for fast development and optimized production builds
- **State**: Zustand + @zubridge/electron for reactive cross-process state synchronization
- **Database**: Drizzle ORM + sql.js (no native modules, no node-gyp, no electron-rebuild)
- **Logging**: electron-log v5 with scoped loggers replaces console.log

### Preserved From v1

All 21 original features have been preserved, including:

- One-click ML-based ability scanning (initial scan + rescan)
- Real-time transparent click-through overlay
- Ability synergy detection (OP and trap combinations)
- Hero-ability synergy analysis
- Top-tier pick recommendations (max 10, synergy-prioritized)
- My Spot / My Model hero selection
- Consolidated scoring formula (0.4 * winrate + 0.6 * pick order)
- 90% ML confidence threshold
- Configurable OP/trap thresholds (default 13% / 5%)
