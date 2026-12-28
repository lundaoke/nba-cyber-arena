# NBA Cyber Arena | NBA 赛博斗蛐蛐

Node.js 18+，零第三方依赖、跨时代历史阵容选秀/独立教练模拟。**v0.3.5实验版**，不是NBA或2K官方产品。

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
- 215张代表赛季球员卡，官方76位NBA75，拼图和截至2026的新增球员。中/英文称号、年代、0.5–10预算分、能力及角色估计。
- 网页真人选秀、2–4队、1–3轮循环、全员/年代/预算、蛇形/顺序/分组选秀；三级NPC和可配置LLM。
- 真实回合引擎、暂停节点真人战术选择、个人战术参数与独立防守映射、比赛技术统计和采访。
- 夺将模式已接通；扩军保护、自由选秀、抢人及轮流补员已接通网页。
- 模型接口OpenAI-compatible（包括兼容的豆包接入）、本地Ollama，配置 `config/models.example.json` 复制到忽略提交的 `config/models.json`；密钥以环境变量提供。也可使用外部进程桥。默认无需任何模型即可运行。
- ChatGPT Plus/Pro 订阅：在赛事设置点击 Continue with ChatGPT，授权后刷新模型并为各队选择。额度取决于账号及 OpenAI 实际权限；无 API Key、不会自动使用其他计费路径。个人本地授权和安全说明见 [ChatGPT 订阅](docs/CHATGPT_PLAN.md)；模拟授权与推理集成通过，真实账号仍待首次授权验收。
- 国家队赛制：215 人补充国籍和篮球归属，支持美国队按年代、国际队跨年代，可和预算选秀组合。详见 [球员库](docs/PLAYER_DATABASE.md) 与 [游戏模式](docs/GAME_MODES.md)。
- 球员组合头像：215 人各有稳定、可配置的游戏示意头像；内置代表赛季原创漫画、支持本机 WebP 替换，具体见 [头像系统](docs/AVATARS.md)。自定义头像存于 Git 忽略目录，内置漫画不是官方照片或授权素材。
- 明确冻结版本/名单/种子；用户赛局、历史选秀阵容及赛果不收入仓库。通用命令行演示根据独立种子从球员库动态选人，未保存固定阵容。能力、价值分是估计，非NBA75官方排名。

详细：[球员库](docs/PLAYER_DATABASE.md) · [玩法](docs/GAME_MODES.md) · [规则](docs/RULES.md) · [模型](docs/MODEL.md) · [教练接口](docs/COACH_PROTOCOL.md) · [验证](docs/VALIDATION.md)。
