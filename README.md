# NBA Cyber Arena | NBA 赛博斗蛐蛐

Node.js 18+，零第三方依赖、跨时代历史阵容选秀/独立教练模拟。**v0.3.6实验版**，不是NBA或2K官方产品。

```bash
npm start
# 浏览器打开 http://127.0.0.1:3000
npm test
npm run demo
npm run demo -- --league
npm run demo:agents
npm run validate -- --games 72
```

## 已接通
- 255张代表赛季球员卡，官方76位NBA75、2019–20至2025–26全明星与最佳阵容/最佳防守阵容全部入选者，以及代表性拼图。中/英文称号、年代、0.5–10预算分、能力及角色估计。
- 网页真人选秀、2–4队、1–3轮循环、全员/年代/预算、蛇形/顺序/分组选秀；三级NPC和可配置LLM。
- 真实回合引擎、暂停节点真人战术选择、个人战术参数与独立防守映射、比赛技术统计和采访。
- 夺将模式已接通；扩军保护、自由选秀、抢人及轮流补员已接通网页。
- 模型接口OpenAI-compatible（包括兼容的豆包接入）、本地Ollama，配置 `config/models.example.json` 复制到忽略提交的 `config/models.json`；密钥以环境变量提供。也可使用外部进程桥。默认无需任何模型即可运行。
- ChatGPT Plus/Pro 订阅：在赛事设置点击 Continue with ChatGPT，授权后刷新模型并为各队选择。额度取决于账号及 OpenAI 实际权限；无 API Key、不会自动使用其他计费路径。个人本地授权和安全说明见 [ChatGPT 订阅](docs/CHATGPT_PLAN.md)；模拟授权与推理集成通过，真实账号仍待首次授权验收。
- 国家队赛制：255 人具有国籍和篮球归属，支持美国队按年代、国际队跨年代，可和预算选秀组合。详见 [球员库](docs/PLAYER_DATABASE.md) 与 [游戏模式](docs/GAME_MODES.md)。
- 球员组合头像：255 人均支持稳定、可配置的游戏示意头像；内置代表赛季原创漫画、支持本机 WebP 替换，具体见 [头像系统](docs/AVATARS.md)。自定义头像存于 Git 忽略目录，内置漫画不是官方照片或授权素材。
- 自建传奇：摇取历史前20档隐藏能力预算、14项定性偏好、头像自定义与本地存档，用户端只显示等级和选秀价值分；参考 [自定义球员](docs/CUSTOM_PLAYERS.md)。
- 本机历史战绩：单场完成自动保存、重启查看比分/阵容/技术统计和完整回合，数据放 data-local/ (Git 忽略)，参考 [历史战绩](docs/HISTORY.md)。
- 明确冻结版本/名单/种子；用户赛局、历史选秀阵容及赛果不收入仓库。通用命令行演示根据独立种子从球员库动态选人，未保存固定阵容。能力、价值分是估计，非NBA75官方排名。

详细：[球员库](docs/PLAYER_DATABASE.md) · [玩法](docs/GAME_MODES.md) · [规则](docs/RULES.md) · [模型](docs/MODEL.md) · [教练接口](docs/COACH_PROTOCOL.md) · [验证](docs/VALIDATION.md)。
