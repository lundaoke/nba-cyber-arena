# 球员库 v0.3

引擎 0.3.14 沿用原卡与特质。传球、控球、投射、护筐、惯用出手和临场体力参与对传跑窗口与补防路线的判断。角色来自当前教练计划，不新增个人助攻率、保底出手或得分上限。跨版本比较时须同时固定阵容、模式、教练与种子。

引擎 0.3.13 保留原始卡值、兼任资格和赛季折算。展示及教练视图按[赛季位置偏好](ISSUE_7.md)排列可打位置。自建球员沿用录入的主副顺序。位置系数只用于阵容与选人，持球职责另行指定。球员特质沿用原门槛，卡面列出的双人组合须在[实际配合](ISSUE_9.md)中才能触发。位置与能力均为游戏估计。

引擎 0.3.12 沿用原能力卡。组织者按传球、控球和体力判断接应机会。教练结合低位、近筐、远投能力与出手倾向选择配合。核心名单、近期受压和战术角色只保存在比赛上下文里。此次没有更改卡值、年代折算或生涯成长参数。

独立模式使用[故事名单](STORY_ROSTERS.md)与[巨星传奇赛季轮换](CAREER_ROSTERS.md)。没有历史名单的生涯球队使用[虚构补位球员](CAREER_LEAGUE.md)。生涯成长数据独立保存，不回写共享卡。球衣号码上的雷达图显示赛季初与当前能力，突破值按[生涯规则](CAREER_GROWTH.md)折算。

## 跨年代估计

只在比赛与显示时派生估值。没有三分线的赛季用罚球与中投估算投射，2010 年前兼打小前锋的锋线保持原值。内线限位置全部为 4/5 号位的卡，三分倾向低于 12 时按既有证据衰减推断，原本高于估计的投射能力不降级。估计用 62% 罚球百分数和 38% 中投能力，用 74 为参考折算到远投档。罚球和手感足够好的老内线从中投中分出少量三分，外弹和拉开指令可再调整。自建卡和按当时规则出场的故事赛季卡保留原值。示例数据见[内线诊断](ISSUE_5.md)。

早期篮板按每队投失量相对 2023–24 折算，赛季间线性插值。仅用于争抢相对权重，不把现代比赛里已经实际投失的球再扣一次。[历史参照](PEAK_REFERENCE.md)。

[空间模式](SPATIAL.md)复用当前能力卡，不新增速度或身高实测字段。移动速度与加速度由控球、外线防守和体力估计，位置档位近似覆盖范围与错位。接球取决于控球、投射、传球、体力和实际窗口。空间诊断中的合成阵容只在测试内构造，不写回球员库。所有能力与空间参数均为游戏估计。

体力属性相互独立。`stam` 决定消耗，`recovery` 决定恢复，范围均为 0–100。缺少恢复值的卡统一取 75。首批将[张伯伦](https://cdn.nba.com/manage/2026/10/2026-27-NBA-Guide_v2.pdf#page=198)两项设为 100。[斯托克顿](https://www.nba.com/news/history-nba-legend-john-stockton)与[米卡尔·布里奇斯](https://www.nba.com/news/mikal-bridges-consecutive-games-streak-lives-despite-missing-game)暂取恢复 85。历史负荷和出勤只作定性参考，恢复值是游戏估计，不能据此推断实际生理恢复速度。

255位不重复球员：原215位保留稳定身份及能力，新增32位2019–20至2025–26赛季全明星、最佳阵容或最佳防守阵容入选者，并补8位代表性拼图。类别可重叠；官方76位NBA75全部保留。覆盖1950至2020年代。当前每人一个代表赛季版本（未来可新增独立赛季卡，须明确同一身份冲突）。

- n：稳定引擎ID（保留v0.2 ID）；canonicalId、fullName、cn：查询与跨模型身份；positions/pos。
- season、yearStart、yearEnd、decade、era：以结束年归年代，例如1999–2000=2000年代；不是球员生涯出生年。
- profile：时代/球队、角色、强项及局限。nickname.zh/en及kind区分常用称号（common_alias，未逐条考证）与游戏原创（game_original）。
- valueScore：0.5–10步长0.5，预算估值独立于引擎数值。乔丹10、詹姆斯9.5、库里8.5、利拉德2、新晋名将和拼图按估计档位。NBA官方75大没有名次；这些分数不是官方排名。
- 原37张数值能力卡不变，其余按角色原型与专项人工估计，不是2K官方数值或真实统计；后续用逐人、逐季实际效率标定。历史缺失数据不视为零能力；1979年前三分倾向是时代保守投影。
- 2025–26非75大All-NBA名单13人均在库中；2019–20至2025–26全明星、All-NBA、All-Defensive逐季完整覆盖（含正式伤病替补及2026额外增补），获奖标签与原卡代表赛季独立。已存在球员保留原代表赛季，不因入选新年度自动升级能力。[完整奖项口径与来源](PLAYER_AWARDS.md)。

## 依据（球队/获奖事实）
- [NBA75官方名单](https://www.nba.com/nba-75-anniversary-team)，[历年All-NBA](https://www.nba.com/news/history-all-nba-teams)，[2025–26 All-NBA](https://www.nba.com/news/2025-26-all-nba-teams-announced)
- [1996总决赛](https://www.nba.com/game/sea-vs-chi-0049500068/box-score)，[爵士1990年代队史](https://www.nba.com/jazz/news/jazz-basketball-decade-series-1990s)，[1995总决赛](https://www.nba.com/game/hou-vs-orl-0049400070/box-score)，[活塞五虎](https://www.nba.com/pistons/features/truebluepistons_120511.html)，[湖人09–10](https://www.nba.com/lakers/history/back-to-back-champions)，[马刺队史](https://www.nba.com/news/retired-numbers-for-the-san-antonio-spurs)。
- [2013热火](https://www.nba.com/heat/history/year-year-2012-13)，[2016骑士](https://www.nba.com/cavaliers/features/cavalist-finals1-200413)，[2022勇士/绿军阵容](https://www.nba.com/news/how-the-2022-nba-finals-rosters-were-built)，[2014马刺](https://www.nba.com/bucks/construction-champion)，[2019总决赛](https://www.nba.com/news/nba-finals-2019-numbers-official-release)，[2023掘金](https://www.nba.com/news/how-the-2023-nba-finals-rosters-were-built-denver-nuggets)，[2026赛季综述](https://www.nba.com/news/season-review-2025-26)。
- 具体战术强弱项为本项目建模估计；称号、代表赛季及队友关系后续继续核对，不声称所有属性均有独立史料支持。

## 国家和地区属性（美国队／国际队模式）

255张能力卡均包含 `basketballCountry`（成年代表队或公开篮球归属）、`nationalities`（公开资料已知国籍）、`birthCountry`（已掌握的出生国家/地区，未逐人核实时留空）、`countryBasis` 和 `countrySourceRefs`。代码使用 ISO 3166-1 alpha-3，例如中国 CHN、法国 FRA、美国 USA、美属维尔京群岛 VIR。代表队归属按已知成年国家队经历优先，其次公开篮球归属，**不作为选秀池的独占资格**。

- 美国池要求已知国籍中有 USA；国际池要求至少有一种非 USA 的已知国籍。同一双/多国籍球员可以出现在两个合格候选池，但共享球员数据库，一旦被选择即从其它队候选中移除。没有已知国籍时才参考已确认篮球归属，不用出生地推断国籍。国际池不限年代，美国池仍可限制所选代表赛季的年代。
- 奥拉朱旺（尼日利亚与美国）、欧文（澳大利亚与美国）、恩比德（喀麦隆、法国与美国）均曾代表美国，但也可以在国际池选取。唐斯、萨博尼斯、哈滕施泰因、帕克和穆托姆博有美国及其他国籍记录，也适用双资格。邓肯与拉加·贝尔出生于美属维尔京群岛，卡片已知国籍均为 USA，不会仅因出生地或代表维尔京群岛而划入国际池；尤因（牙买加出生）及科尔（黎巴嫩出生）同样按已知美国国籍，不推断其它国籍。
- 按当前资料，美国池218人、国际池51人、交集14人（共享255人）；代表队归属为美国208人、其它47人，两组统计口径不同。未掌握其他护照或出生地点时不推测。
- 来源优先为 NBA、FIBA、USA Basketball；边界和多国籍案例的具体链接已记录在卡片 `countrySourceRefs`，其他日常美国球员按广泛公开球员资料归类，尚未完成逐人逐项的原始国籍证明核查。不得视为完整的法律国籍数据库或 FIBA 正式资格认定。

部分重点资料：[NBA国际球员名单](https://pr.nba.com/international-players-2025-26-nba-rosters/)、[奥拉朱旺归化](https://www.nba.com/news/history-nba-legend-hakeem-olajuwon)、[欧文](https://www.usab.com/players/kyrie-irving)、[恩比德的美国队经历](https://www.usab.com/players/joel-embiid?os=v)、[唐斯](https://www.fiba.basketball/en/players/191921-karl-anthony-towns)、[萨博尼斯](https://www.fiba.basketball/en/players/181629-domantas-sabonis)、[哈滕施泰因](https://www.fiba.basketball/en/players/204568-isaiah-hartenstein)、[贝尔](https://www.fiba.basketball/en/players/143109-raja-bell)。

## 传奇征途公开能力卡

建队核心直接使用基础库中的代表赛季卡，模板不会额外增加能力。单人重抽按候选卡 id 定位，换人后显示新球员的身份和完整八项能力，其他卡片不变。

skills 展示篮下 rim、中投 mid、三分 three、低位 post、传球 pass、篮板 reb、外防 perimeter、护筐 rimDefense。对应 r 的四个分项、pass、reb、d[0] 和 d[2]。这些数值及价值分 TOP 15 标识均为游戏估计，不能作为真实统计或球员排名。名额按新征途创建时的基础球员库计算，历史分身不参与。

handle 为控球，playmaker 为 canCallPlays 授权资格，courtBrain 为四级球场大脑的类别、说明与战术本容量。等级由传控推导，详见 MODEL.md；不是开赛限制。temporary 标记仍在队的自动补员，主位置配比以 positions[0] 为准，兼任仅用于推荐。

特质 badges 由 traits.mjs 根据真实、历史或自建球员已有能力推导；并非新增基础评分。用户只见标签和说明。
