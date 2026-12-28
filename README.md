# NBA Cyber Arena | NBA 赛博斗蛐蛐

一个可复现的历史巅峰篮球阵容模拟实验：选秀、独立教练、裁判、离散回合与技术统计。v0.2.0 为**实验引擎**，非 NBA / 2K 官方产品，不代表真实球员胜率。Node.js 18+，零第三方依赖，可在 Windows、Linux、macOS 运行。

```bash
npm test
npm run demo
npm run demo -- --trace
npm run demo -- --seed 2026122805
npm run demo -- --league
npm run demo:agents
npm run validate -- --games 72
```

无需 npm install。demo 默认双方 10 人，league 为三队单循环；`--json` 输出本次新比赛的机器可读结果。demo:agents 使用两个独立本地进程展示教练协议（仍为确定性规则教练，可接外部模型）。

| 目录 | 内容 |
|---|---|
| src/engine.mjs | 固定种子、战术动作、错位机会、投篮细分、判罚与技术统计 |
| src/coach.mjs / agent-coach.mjs | 教练计划校验、规则教练及外部智能体进程适配器 |
| src/simulate.mjs | 比赛编排、独立战术节点与暂停机制 |
| data/ | 37 位球员的估计能力卡、两种阵容、随机种子 |
| agents/ | 共用教练角色协议与三队独立配置 |
| docs/ | 模型说明、比赛规则、教练接口与验证记录 |
| test/ / scripts/ | 自动测试与示例、批量诊断 |

### 核心原则
- 教练只能安排战术，球员实际按概率执行；双方防守映射独立。
- 机会形成和终结分开：创造力、空间、掩护、错位影响空位机会；同等投篮质量的命中率不再重复加成。
- 预先冻结名单、版本、能力卡及随机种子；不按胜负重新调整种子或能力。
- 保持可复现，明确估计与未校准项，不把模拟当真实赛果。

尚未完成：用于真实历史/现代 NBA 数据的系统概率标定、几何位置/实时移动、完整犯规细则、教练审查与回放 UI。旧比赛结果不收入仓库；每场可在需要时通过本版本、名单和种子重做新的实验。

详细说明：[模型](docs/MODEL.md) · [规则](docs/RULES.md) · [教练接口](docs/COACH_PROTOCOL.md) · [验证](docs/VALIDATION.md)
