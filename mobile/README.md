# NBA赛博斗蛐蛐 · Android 0.3.11

手机在本机运行比赛，不依赖电脑、Node 服务或局域网。此版以 Capacitor 9.2.1 承载原网页，正式版包名为 `com.lundaoke.cyberarena.release`，最低 Android 8.0（API 26），建议使用已更新的 Android System WebView。正式版使用独立签名，通过 GitHub Releases 分发。

前台活动保持屏幕常亮，退到后台后释放，不修改系统休眠时间。新版包含 15 个可选建队核心模板、双方实时状态、逐节暂停、终场统计、换人对比、永久席位惩罚、稀有技能卡、可选连胜强化（默认关闭）、球场大脑标记及加强三分。

## 安装与数据

官方未修改 APK 可免费个人使用并私下分享给朋友；未经授权不得重新打包分发或商用。[项目许可](../LICENSE) 随新版 APK 附带，第三方依赖各自许可证不变。

将 APK 传到手机并点开安装。正式版可与旧调试版并存，应用数据和本地存档各自独立。后续使用同一正式密钥、同一包名和更高版本号升级。默认真人和 NPC 可以断网使用。已完成的单场战绩、传奇征途进度、征途逐回合回放和自建球员保存在本应用的 IndexedDB。普通赛事的进行中状态只在当前页面内存中，建议打完当前场再退出。清空应用数据或卸载会清除本机记录。手机和 PC 的存档相互独立。

0.3.11 新增球员特质组合、四级战术判断、征途年代池和奥运梦之队。首页分为传奇征途、自由组队和历史球队对战三个入口。

联网模型需要手动打开「联网模型设置」并填写允许来自 `https://localhost` 跨域请求的 HTTPS OpenAI 兼容接口及模型名。密钥只在页面内存中保留。选用联网教练时才会向配置的服务发送选秀、阵容和赛事信息，可能产生费用。不支持电脑端的 ChatGPT 订阅授权。离线比赛无需配置模型。

## GitHub 自动构建和发布

- 推送 main 后，Android 工作流安装锁定依赖，执行 npm test、演示及 72 场校验，成功后在 Actions 的运行记录中保留调试 APK 14 天。调试包供测试，签名可能随运行变化。
- 在 main 已包含的提交上推送版本标签，如 v0.3.11 或 v0.3.11-r2，工作流重新测试并构建正式版，核验包名、版本、对齐和签名后自动发布 APK 及 SHA256SUMS.txt。标签决定应用版本，版本号应单调递增。格式为 v主版本.次版本.补丁，可选 -r1 到 -r99。
- 正式密钥使用 PKCS12，别名 cyberarena，密钥密码与库密码相同。仅标签发布任务使用 android-release 环境中的 ANDROID_KEYSTORE_BASE64 和 ANDROID_KEYSTORE_PASSWORD。限制该环境仅允许 v* 标签。不要提交密钥、密码或本机的备份文件。签名证书指纹固定在工作流中。
- 构建失败不会发布。修复后重跑失败任务，代码变更则推新版本标签。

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
