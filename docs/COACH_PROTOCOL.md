# 教练智能体接口（nba-coach-v1）

`playGame({teams, seed, coaches:[agent1,agent2]})` 中每个 coach 是独立的 async 函数 `view => plan`。在开场、节间、节中轮换检查点及主动暂停后，分别调用两位教练；同一节点并行提交，不把本节点对方的新方案泄露给另一方。view 仅含公开比分、阵容、犯规、近期实际回合、体力、势头等，不含内部 RNG 状态。不得让教练修改随机结果。
四队通用教练角色模板在 agents/，各座位默认同规则、无固定球员或预设阵容。前端指定的均衡/外线/内线偏好显式传入模型（不覆盖引擎规则）；真实模型进程可以用 `createExternalCoach({command,args,profile,timeoutMs})`。适配器无 shell，stdin 接收 JSON {protocol,system,profile,view}，stdout 必须输出单一 JSON 对象；不支持输出 Markdown 或额外文字。示例使用独立 Node 规则教练进程而非声称使用真实 LLM；运行 `npm run demo:agents`。未来可连接 Codex、其他本地独立进程或服务，用户提供具体桥接程序。无需保存对话内部状态，恢复只需读取公开角色文件及当前比赛状态。

合法 plan 示例：

```json
{
  "lineup": ["Chris Paul", "Kawhi", "LeBron", "Durant", "Wilt"],
  "pace": 0,
  "emphasis": "perimeter",
  "defense": "stay",
  "crash": "balanced",
  "handler": "Chris Paul",
  "secondary": "LeBron",
  "matchups": {"Curry":"Kawhi","Jordan":"Chris Paul","Pippen":"Durant","Garnett":"LeBron","Shaq":"Wilt"},
  "timeoutRun": 8,
  "timeoutDeficit": 12,
  "timeoutCooldown": 150,
  "lateFoul": false,
  "reason": "优先守住实际对位"
}
```

注：示例展示进攻和防守对位独立，不是战术推荐。matchups 可留空，默认按实际位置槽分配；只可映射真实对手与场上合法防守人，且防守人不得重复。若对方换人，不再生效的对应由引擎补足。节奏 -1/0/1；emphasis balanced/perimeter/post/rim；defense stay/help/drop/switch；crash balanced/crash/retreat。教练可设置阈值但不指定回合出手、命中或得分结果。

恢复工作时先读取 README、docs/MODEL、docs/RULES、data/players、（仅在运行示例时读取 data/rosters），然后加载相应 agents 模板，确认 seed/version，并运行 npm test。不要使用旧对话隐含规则替代仓库。
## v0.3.0
可选 `playerTactics:{activePlayerId:{role:'balanced'|'organize'|'spacer'|'cutter'|'roller'|'post',usage:'low'|'normal'|'high',attackTarget?:opponentId}}`。结构化参数影响候选路线、控球与实际匹配后的错位偏好；不会指定结果。matchups 是独立防守映射。接口校验全部枚举及在场身份。
外部 LLM 通过 src/llm.mjs 的 createLLMCoach / createLLMDraftAgent / createLLMInterview 访问；配置 OpenAI-compatible endpoint 或 Ollama。采访为只读且只允许篮球相关模板或自定义短问，不访问未来RNG。真实模型的网络调用由用户配置；自动测试均为模拟provider，不产生模型费用。
