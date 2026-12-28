# 球员头像与可配置游戏插画

仓库附带基于姓名、代表赛季与可辨识外貌特征的原创 AI 漫画头像，并非真实照片、逐人历史图像鉴定或 NBA/球员正式许可。项目不下载、抓取或者引用外部肖像 URL。默认显示的每个球员拥有稳定且不同的原创矢量游戏示意头像；颜色、脸型和发型是按 ID 生成的通用图案，不代表真实长相、肤色、赛季造型或历史事实。

## 内置代表赛季漫画与本机自定义

内置漫画以小型 WebP 的 base64 分包位于 **data/portraits/**，程序自动按球员文件名加载，无需解包或联网；访问仍通过 /avatars/<filename>.webp。用户可自行准备有权使用的个性化 WebP，放入 **web/custom-avatars/**（Git 忽略目录，优先于内置头像），原有个人 WebP 包也可以放入 web/avatars/。内置画作仅供个人非商业篮球模拟用途，本项目不保证公开或商业使用的肖像授权，不能作为法律许可证明。每名球员固定的文件名可在本机打开 **http://127.0.0.1:3000/api/catalog** 查看字段 avatarFile。生成方式为 ID 转小写 ASCII 连字符分隔，加代表赛季、后缀 .webp；slug 冲突时增加短 ID SHA-256 后缀。

例：
- 勒布朗·詹姆斯，2012–13：lebron-2012-13.webp
- 科比·布莱恩特，2007–08：kobe-2007-08.webp

刷新页面读取本地文件；建议使用方形头像且单张不超过 2 MiB。不存在、无法访问或无法解码的图片会自动回退到游戏示意插画。服务仅返回已知球员对应的普通 WebP 文件，拒绝未知文件、软链接和路径遍历。头像只通过本地服务的同源地址加载，不上传或联网。

## 可定制矢量游戏头像

前端独立模块 **web/avatar-ui.js** 提供：
- APPEARANCE_OPTIONS：可用枚举。
- normalizeAppearance(id, features)：按 ID 获取稳定默认特征，对显式特征进行白名单校验和合并。
- composeAvatar(id, features)：将特征组装成 SVG 字符串。
- avatarMarkup(player)：渲染头像组件，优先合法的本地头像，否则使用 SVG；player.appearance 可传显式特征。

特征名称及可选值：

| 字段 | 值 |
| --- | --- |
| faceShape | round, oblong, angular, oval, tapered |
| hairStyle | bald, short, swept, high-top, curly, braids, long |
| beardStyle | none, moustache, goatee, full, stubble |
| eyes | dot, narrow, curved, wide |
| eyebrows | none, straight, bold, angled |
| nose | small, wide, angular, none |
| mouth | neutral, smile, focused, open |
| accessory | none, headband, goggles, earband |
| neckline | round, v-neck |
| skinColor, hairColor, jerseyColor, trimColor | 六位 HEX 颜色（例如 #AB6F42） |

未知字段、非法枚举、非 HEX 颜色均忽略，使用稳定默认值。现有历史球员不需要手工维护这些示意参数；未来自定义球员可直接复用该组件。此界面中所有未导入本地头像的球员图案均为游戏示意，并非真实肖像。

示意头像下方显示「示意」标签，以免误认为真实球员；匹配到有效代表赛季漫画或个人头像后标签隐藏，无可用图片或解码失败时自动重新显示。代表赛季个人头像统一深青色 #244547；组合示意头像统一暖棕灰色 #614c40，并标注「示意」。服装和特征仍可自定义。

内置素材清单 `data/portraits/manifest.json`：188 位球员，192×192 透明底 WebP，按球员 ID 和代表赛季对应，12 个 JSON 小分包。剩余27位主要为早期球员，使用可自定义的暖棕灰组合示意头像。每张保存 SHA-256，自动测试逐一校验；透明底统一由界面铺深青色。原始人物艺术化相似度未逐人经过照片对照或权利鉴定。
