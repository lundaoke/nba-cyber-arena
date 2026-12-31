# 教练智能体接口（nba-coach-v1）

教练在原有决策点按最终阵容、双核心、空间、防守和近期已完成的球权安排 [核心战术](CORE_TACTICS.md)。没有核心名单的自主教练也会识别合适的低位接应点，按需把低位纳入组织者的授权本。经理试行、复评、专属羁绊和球员执行分别生效。低位要球不等同成功传入，接球也不承诺出手。

## 空间模式

0.3.14 沿用 `nba-coach-v1`。落位阶段只有教练指定的 `handler` 同时具备 `role: 'organize'` 与 `usage: 'high'` 时，推进者才会考虑向其交接组织职责。实际线路、距离、时间、体力和现有战术对象均参与判断。接稳后重新发起。每回合至多交接一次，教练不能指定成功、出手次数或命中率。

0.3.13 沿用原计划字段。教练视图的 `pos` 按主位、副位、应急位置排列。`lineup` 依次指定五个实际位置。引擎保留手动合法顺序，犯满时按适配和体力补位。`handler` 在场时由其和 `secondary` 承担主要、次要推进职责，实际位置与 `matchups` 独立。

`usage: 'high'` 提高搭档优先级和可见性，也让发起人在有通道或外线空当时考虑自己进攻。高使用率和组织角色不重复计入推进权重。自主教练可为具备突破能力的组织核心授权单打，有外弹队友时可增加挡拆外弹。授权组织者只能从自己的 `playbook` 中改叫战术。未授权球员仍能阅读场上空位。教练不能提交出手配额、配合触发或裁判参数。

回放可用 `call.calledPartner`、`pass.to`、`catch.p`、`release.p` 和 `shot` 核对实际执行。`catch.distance` 与 `catch.defenderDistance` 分别记录接球距筐及最近防守距离（米）。阵地战三分线外、距筐不超过 8.4 米的非后场接应可标 `arcCatch`。旧事件缺省时不能据此推断空位。

赛事提供的 `responseLevels` 对应双方自动防守应变等级，可为 easy、normal、hard 或空。球员先自行提示，教练在死球复评，命令和真实到位分别记录。[具体规则与回归](DEFENSE_RESPONSE.md)中列出证据门槛。主动调用时，该字段只由赛事配置，不能作为教练计划提交。

赛事层在 `playGame` 或 `advanceGame` 设置 `simulation: 'spatial'`。NPC、规则教练和 LLM 沿用同一个 `view => plan`。支持原有六类阵地战术、转换、十种防守、包夹目标、个人战术本和轮换。战术为意图，实际传球或出手取决于场上局势。总经理指令在征途分段交界才交给教练。暂停播放、重载和快进没有额外决策权。

教练近期记录剔除追踪帧。教练不能传入坐标、运动指令、种子或判罚，不能在每一步被调用。展示端可另用 `onSpatialFrame(frame, events, context)` 或直接读取已保存的关键帧。结构见[空间接口](SPATIAL.md)。外部模型独立生成的答复可能改变计划，确定性对照应冻结计划或使用确定性的教练。

引擎 0.3.9 在开场及后续决策点按己方与对方名单顺序提供 `ownEnergy`、`opponentEnergy`，范围 0–100%。教练可据此安排轮换。体力输入由赛事层传给 `playGame`，不属于教练指令。见[体力接口](ENERGY.md)。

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

注：示例展示进攻和防守对位独立，不是战术推荐。matchups 可留空，默认按实际位置槽分配；只可映射真实对手与场上合法防守人，且防守人不得重复。若对方换人，不再生效的对应由引擎补足。节奏 -1/0/1；emphasis balanced/perimeter/post/rim；defense 见下表；crash balanced/crash/retreat。教练可设置阈值但不指定回合出手、命中或得分结果。

恢复工作时先读取 README、docs/MODEL、docs/RULES、data/players、（仅在运行示例时读取 data/rosters），然后加载相应 agents 模板，确认 seed/version，并运行 npm test。不要使用旧对话隐含规则替代仓库。

## 引擎 0.3.8 执行反馈

计划格式不变。个人战术本授权与普通持球人的阅读能力独立。传球窗口和接球状态由引擎结算，不能写进教练指令。选择 `crash` 提高前板概率，也增加丢板后对方反击机会。`retreat` 相反。回放字段见[历史记录](HISTORY.md)。

## v0.3.7 计划扩展

`view.rules` 表示已锁定的裁判设置。`view.playmakers` 列出己方有自主选战术能力的球员 ID。两项均只读，不能写入计划。

`emphasis` 控制进攻侧重。`playFocus` 决定阵地战动作，省略或传 `auto` 时由引擎按侧重分配，另可指定 `roll`、`pop`、`handoff`、`offball`、`post`、`isolation`。转换进攻另行判断。

如需授权，在同时属于本次 `lineup` 和 `playmakers` 的球员的 `playerTactics` 中填写 `playbook`，包含 2 到 `courtBrains[id].maxPlays` 个不同的具体战术，不能包含 `auto`。执行者上限0，不可授权；组织者2、战术大师3、球场指挥官4。只有获授权者实际持球时才在自己的战术本内临场选择。省略该字段取消授权。真人页面在同场比赛中记住已提交的教练战术、防守策略和个人安排，换下暂停生效，换回可继续使用。选择推荐方案会清除这组手动设置。

| defense | 生效条件与取舍 |
|---|---|
| stay | 保持原对位 |
| help | 协防护筐，弱侧三分可能空位 |
| drop | 沉退保护突破，持球投篮有空间 |
| switch | 挡拆顺下、外弹、手递手时交换两人对位 |
| switchAll | 同时处理无球掩护，活球内沿用换防结果 |
| double | 必须提供顶层 `doubleTarget`，指定对手名单中的一个 ID。目标持球或接球时触发，离场时按盯防处理。其他九种防守必须省略目标字段 |
| hedge | 挡拆和手递手时延误持球人，回位前搭档更易获得机会 |
| under | 绕下防突破，持球跳投更容易 |
| zone23 | 区域保护篮下，较难保护外线、高位和防守篮板 |
| press | 提高对手推进压力，消耗体力，容易被打转换 |

教练指令、个人角色与倾向只能影响机会和决策。包夹时的分球、接应、强投以及出手结果由引擎裁决。
## v0.3.0
可选 `playerTactics:{activePlayerId:{role:'balanced'|'organize'|'spacer'|'cutter'|'roller'|'post',usage:'low'|'normal'|'high',attackTarget?:opponentId,finish?:1..5,mark?:1..5}}`。结构化参数影响候选路线、控球与实际匹配后的错位偏好；不会指定结果。matchups 是独立防守映射。接口校验全部枚举及在场身份。
外部 LLM 通过 src/llm.mjs 的 createLLMCoach / createLLMDraftAgent / createLLMInterview 访问；配置 OpenAI-compatible endpoint 或 Ollama。采访为只读且只允许篮球相关模板或自定义短问，不访问未来RNG。真实模型的网络调用由用户配置；自动测试均为模拟provider，不产生模型费用。

## 传奇征途临场指令

选人阶段可提交 `{type:"refreshOne", revision, id}`，id 为要换掉的当前候选。服务端决定新候选，返回 `singleRefreshes` 剩余次数。此操作不属于比赛中的教练指令。

征途列表返回 templates，新建时可传 template 球员 ID，服务端校验并确定占用位置。选秀用 draftSlot 表示当前目标位置，用 draftRound 表示已选人数。征途 action 使用 revision 校验。liveStart 锁定比赛，liveNext 继续下一段，接受可选 directive 和 fast。公开指令为 trust、win、rest、control、tempo、star、paint、three、adaptive、defensive、arc、teamwork、morale。旧指令 depth 映射到 rest，offensive 映射到 adaptive。切换方向时双方在下段开始同步决策，已有暂停、轮换或节间决策时合并为一次。计划经 validatePlan 校验，客户端无权指定出手、比分或替换比赛快照。首战默认首发保留选秀核心，手动指定核心或首发时以经理选择为准。three 为加强三分，优先考虑投射、外弹或无球掩护，arc 用于限制对方三分。fast 为 true 时只完成当前节。自然播放与快进在节末均返回 live.intermission，再发普通 liveNext 开始下一节或加时。live.timeline 对应段初和每个回合、暂停后的双方公开状态。终场进入 review，调用 reviewContinue 才进入选人或终局。赛后 postPick 提交候选 id 与可选 release，或 postSkip 跳过。summon 仅接受可选 release，服务端从当前常规 Boss 中抽取，禁止指定 id、bossId。旧 play 接口供整场诊断使用，跳过可选赛后招募。

## 球员特质和配对

球员公开卡提供 `traits`，比赛教练视图提供 `potentialSynergies`、`synergyCatalog`。选秀候选的特质及己方已有球员用于搭配参考。潜在配对并不意味着每个回合生效；依实际行动由引擎自动结算，教练仅提交已有结构化战术字段，不得提交羁绊强制命令。回放 `synergies` 记录组合、作用阶段、参与者及实际在场阵容。

历史主教练由服务端应用专属羁绊策略，在现有 lineup、handler、secondary、playerTactics、playFocus 等合法字段内实现；教练卡新增 `bonds` 目录，征途公开视图 `coachBonds` 只说明阵容匹配，已结算 `coachReport.bonds[].decisions` 是实际策略采用次数。计划仍由 `validatePlan` 检查；`reason` 已有字符串字段记录采用的羁绊，无新增可控制判罚或概率的接口。详见 [历史教练专属羁绊](COACH_ATTRIBUTES.md)。

## 征途经理建议复评（0.4.3）
仅征途新开比赛在模拟调度层注入可选 homeReview；独立 coach policy 接收公开比赛事实、双方已完成球权数、上一评估窗口的序列化记忆，不读取随机流、不修改比赛或能力。每队达到临场应变决定的3–6球权窗口后，下一安全死球可对我方合法计划复评，另一方计划仅在既有节点或原计划不再合法时重选。正常/快进/保存重开均使用相同决策点。经理建议包括明确的重新试行、自主判断、跳过和托管；实际方案与评价写入教练 reason，回放使用当时记录。

临场 `decisionLineup` 只更新一次性阵容请求，`strategy: 'coach'` 撤销该请求。预览按当前已排队的战术和教练复评结果选人，不写回评估记忆。若随后另选战术，预设阵容会按新方向计算，手动五人仍按指定顺序校验。仅当经理改变方向或明确要求 `reissueDirective` 时，才向调度层传递战术重试标志。

### 征途组队与指令

赛前视图的 `openingLineup.presets` 为每个自动方案对应的五人，`roles` 提供各候选的默认档位及已保存设置，供编辑器切换人选。提交 `openingLineup` 时可同时提交 `cores` 和 `tendencies`。后者为当前首发的覆盖列表，元素形如 `{id:"Jordan",offense:5,defense:4,attackPoints:10,defensePoints:0}`。不可重复、最多五人、两项均须为 1 到 5 的整数。空数组恢复默认，省略时沿用已有设置。无效请求整体拒绝。开赛后以本场球员身份冻结首发分工，临场换人不接受个人设置。

两个参与字段必须同时提交或同时省略。每项均为 0–10 整数，合计不超过视图中该人的 `pool`，省略时采用卡片建议值。教练计划的 `playerTactics` 可以使用同名字段，服务端按冻结的 `effortPool` 复核。只有具备 `pacingCore` 标记且已分配点数的球员可带 `saving:true`。场上恢复由引擎根据实际行为独立结算。

教练将两项选择写入合法的 `playerTactics[id].finish` 和 `mark`。未提供时保持原决策权重。只允许在场球员，传入越界值将被拒绝。场上角色经 `coachPlans[].roles` 展示，不公开基础能力分数。

征途视图的 `roster[].assignedPosition` 为 0–4 的阵容规划位置，`positions` 仍列出完整资格。选秀、换人和读档时计算，不接受客户端覆盖。建队核心在队时，自动推荐以其作为单核，其他球员可任辅助。经理提交 `teamCores` 时可改选，传 `null` 恢复默认。开赛后沿用冻结的本场名单。防守、轮换和节奏指令保留核心进攻选择。明确的内线、三分、传切和错位进攻指令保留原定方向。进攻发起者只能在授权战术内选择，所有计划仍经 `validatePlan` 校验。

### 球队核心建议
模式层提供 `teamCores.primary`（1–2名地位并列的本队核心）与 `auxiliary`（可选、不得重复）。默认推荐按角色友好的能力综评（主要终结、主要防守、组织、篮板、综合面、体能；少量历史价值兼顾核心角色），第二名达到第一名95%建议双核，剩余最高达到85%才建议辅助。用户只看推荐名单与文字理由，经理可任意合法指定并一键恢复推荐。角色仅改变教练选择：健康且位置适配时轻度轮换优先，场上主核心高使用率、辅助核心分担职责且主核心均下场时可承担高使用率，按球员特长和可观察对位安排控球、低位、顺下或空间。双核不硬设第一/第二进攻顺序，不强制出手，不改变属性、裁判或随机概率。保留师徒组合的真实执行；不覆盖教练明确决定的进攻方向。LLM 收到同样结构化名单，教练仍返回原合法计划格式。现有空间几何/传球窗口可能限制核心触球，参见 #5，待独立扩大对照。

固定 seed 42/107/271/812/3912/7129，空间引擎、相同 example-duel 阵容第5人替换 Wilt、Popovich 自主打法对照（仅开关核心轮换优先和合法核心计划），未开启全局经理建议复评以隔离该因素。6场均值：未指定场均20.83分钟、8.83分、5.83次出手、10.67篮板、低位形态记录0；指定 Wilt 单核后27.98分钟、23.83分、18.5次出手、14.17篮板、低位形态共89次，球队场均净分由−46.33到−41.00，仍全败。证明显式核心在该样本实际触发出手机会，不代表完成整体内线平衡；#5仍待空间引擎专项。

0.4.9：互动征途在进行中的本场托管状态，可发送 `{type:'gmCancelAuto', revision}`。仅在匹配当前修订号、仍有未结束实时比赛且已托管时接受；返回 `gmDecisionAuto:false` 和新 revision，比赛快照、现有教练指令、待执行阵容、已处理事件均保留。下次 liveNext 按原检查点规则继续，经典与空间引擎共同使用该模式接口。非互动、未托管、终场及旧 revision 请求拒绝。托管和取消不增加合法教练指令，也不将客户端显示的比分或时间写回引擎。

### 征途轮换名单

完整选秀的赛前视图 openingLineup.rotation 提供当前预计轮换球员的名单 ID。选定首发、核心、教练指令或赛前剧情改变阵容时可重新计算。开赛后 match.rotation 按本场实际 ID 保存首发与常规轮换，供自动教练和临场预览共用，不接受客户端指定轮换名单。经理临场单次指定不重写该名单，原有战术评估继续独立运行。未带此字段的已开赛存档沿用原轮换路径。
