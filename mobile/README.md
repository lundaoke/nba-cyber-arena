# 赛博篮球竞技场 · Android 0.3.9-r3

手机在本机运行比赛，不依赖电脑、Node 服务或局域网。此版以 Capacitor 9.2.1 承载原网页，Android 包名为 `com.lundaoke.cyberarena`，最低 Android 8.0（API 26），建议使用已更新的 Android System WebView。测试 APK 使用 Android 调试签名，未作商店发布。

前台活动保持屏幕常亮，退到后台后释放，不修改系统休眠时间。新版包含 15 个可选建队核心模板、双方实时状态、逐节暂停、终场统计、换人对比、临时球员、连胜难度、球场大脑标记及加强三分。

## 安装与数据

将 APK 传到手机并点开安装。已安装 0.3.9 首版时可直接覆盖安装，保留原应用和数据。默认真人和 NPC 可以断网使用。已完成的单场战绩、传奇征途进度、征途逐回合回放和自建球员保存在本应用的 IndexedDB。普通赛事的进行中状态只在当前页面内存中，建议打完当前场再退出。清空应用数据或卸载会清除本机记录。手机和 PC 的存档相互独立。

本次同步包括开局 TOP 15 巨星保底、单人刷新、首战巨星首发、实时球场、变速与临场指令、快进、赛后选人和新版征召规则。新征途使用新的保底机制，旧征途沿用已有选秀结果。征途中途退出后从已保存的比赛段继续，当前动画可能从该段开头重播。临场指令以实际生效的比赛段为准。

联网模型需要手动打开「联网模型设置」并填写允许来自 `https://localhost` 跨域请求的 HTTPS OpenAI 兼容接口及模型名。密钥只在页面内存中保留。选用联网教练时才会向配置的服务发送选秀、阵容和赛事信息，可能产生费用。不支持电脑端的 ChatGPT 订阅授权。离线比赛无需配置模型。

## 编译

测试环境为 Windows、Node.js 24、Android Studio 自带 JBR 25、Android SDK 37、Gradle 9.8.2。先在 SDK Manager 安装相应平台和构建工具。命令行构建需指定本机的 `JAVA_HOME` 和 `ANDROID_HOME`。

在仓库根目录运行以下 PowerShell 命令。首次构建会下载依赖。

```powershell
Set-Location mobile
npm.cmd ci
npm.cmd run sync
Set-Location android
.\gradlew.bat :app:assembleDebug
```

输出文件在 `mobile/android/app/build/outputs/apk/debug/app-debug.apk`。也可以在同步后用 Android Studio 打开 `mobile/android`。修改网页、数据或比赛引擎后，先重新执行 `npm.cmd run sync`。打包依赖只在 mobile 中，电脑端仍可在项目根目录直接 `npm start`。

## 整体结构

- `build.mjs` 只打包明确列出的页面、球员和历史球队数据、头像包、教练模板与本机 Worker。没有复制 `data-local`、用户头像目录、桌面授权凭据或私有模型配置。
- `build-sessions.mjs` 从桌面服务提取共同的选秀、比赛和交易调度，替换 HTTP 入口及异步保存。若桌面服务代码边界改变，构建会报错，便于检查适配。策略、数值计算、NPC、征途状态机直接来自共享的 `src`。
- `ui/bridge.js` 将移动页面的本机游戏请求交给 `runtime/worker.mjs`。存储层对战绩使用稳定 ID，对征途与自建球员按修订号做事务检查。APK 中的 `https://localhost` 是应用自己的静态资源来源。
- `ui/mobile.css` 处理触控、安全区和横向滚动。Android 的返回操作依次处理弹层、回放和征途，主界面返回时将应用放到后台。

## 回归

在仓库根目录执行 `npm.cmd test` 和 `node mobile/tests/parity-reference.mjs`。第二条命令通过临时本机服务输出桌面参考结果，不会触碰个人存档。它按当前库动态选取前两支经典阵容，双普通 NPC，种子 12345。征途对照使用标准难度、种子 42，输出一次性比赛和实时比赛两条路径。实时组的 `liveActions` 是实际请求序列，`liveSteps` 保存每一步的公开状态，`liveOrders` 用于核对改令时机。

上一版 r2 在 Android 17 模拟器断网实测保留上一版战绩和征途回放，实时比赛可在重启后续赛。历史对决、普通征途与临场改令征途的完整 result 均与桌面逐字段一致。共 219 项自动测试通过。系统限制使历史存档测试的符号链接分支未执行。真实联网模型、实体手机和 iOS 未验收。
## r3 验证

本机 225 项测试通过，演示种子 12648430 的模拟比分为 110–131，72 场校验的 traceErrors 为 0。征途另做 11 次批量诊断，共 94 场，没有执行错误。桌面 1440 和窄屏 390 的浏览器验证通过。Android 17 只读模拟器实测了科比模板、临时球员、加强三分、双方状态、节间暂停、终场统计、读档、换人对比和回放。窗口在游戏前台申请常亮，回到系统桌面后释放。未在实体手机上验证。
