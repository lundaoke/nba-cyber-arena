# 球员库 v0.3

215位不重复球员：官方76位NBA75、78位1990年代以来代表性拼图队友、61位额外优秀球员（含截至2025–26赛季新晋球星）。分类是收录理由，未逐人全量统计核验。覆盖1950至2020年代。当前每人一个代表赛季版本（未来可新增独立赛季卡，须明确同一身份冲突）。

- n：稳定引擎ID（保留v0.2 ID）；canonicalId、fullName、cn：查询与跨模型身份；positions/pos。
- season、yearStart、yearEnd、decade、era：以结束年归年代，例如1999–2000=2000年代；不是球员生涯出生年。
- profile：时代/球队、角色、强项及局限。nickname.zh/en及kind区分常用称号（common_alias，未逐条考证）与游戏原创（game_original）。
- valueScore：0.5–10步长0.5，预算估值独立于引擎数值。乔丹10、詹姆斯9.5、库里8.5、利拉德2、新晋名将和拼图按估计档位。NBA官方75大没有名次；这些分数不是官方排名。
- 原37张数值能力卡不变，其余按角色原型与专项人工估计，不是2K官方数值或真实统计；后续用逐人、逐季实际效率标定。历史缺失数据不视为零能力；1979年前三分倾向是时代保守投影。
- 2025–26非75大All-NBA名单13人均在库中；已存在球员保留原代表赛季，不因入选新年度自动升级能力。

## 依据（球队/获奖事实）
- [NBA75官方名单](https://www.nba.com/nba-75-anniversary-team)，[历年All-NBA](https://www.nba.com/news/history-all-nba-teams)，[2025–26 All-NBA](https://www.nba.com/news/2025-26-all-nba-teams-announced)
- [1996总决赛](https://www.nba.com/game/sea-vs-chi-0049500068/box-score)，[爵士1990年代队史](https://www.nba.com/jazz/news/jazz-basketball-decade-series-1990s)，[1995总决赛](https://www.nba.com/game/hou-vs-orl-0049400070/box-score)，[活塞五虎](https://www.nba.com/pistons/features/truebluepistons_120511.html)，[湖人09–10](https://www.nba.com/lakers/history/back-to-back-champions)，[马刺队史](https://www.nba.com/news/retired-numbers-for-the-san-antonio-spurs)。
- [2013热火](https://www.nba.com/heat/history/year-year-2012-13)，[2016骑士](https://www.nba.com/cavaliers/features/cavalist-finals1-200413)，[2022勇士/绿军阵容](https://www.nba.com/news/how-the-2022-nba-finals-rosters-were-built)，[2014马刺](https://www.nba.com/bucks/construction-champion)，[2019总决赛](https://www.nba.com/news/nba-finals-2019-numbers-official-release)，[2023掘金](https://www.nba.com/news/how-the-2023-nba-finals-rosters-were-built-denver-nuggets)，[2026赛季综述](https://www.nba.com/news/season-review-2025-26)。
- 具体战术强弱项为本项目建模估计；称号、代表赛季及队友关系后续继续核对，不声称所有属性均有独立史料支持。

## 国家和地区属性（美国队／国际队模式）

215张现有能力卡新增 `basketballCountry`（单一游戏归属）、`nationalities`（公开资料已知国籍）、`birthCountry`（已掌握的出生国家/地区，未逐人核实时留空）、`countryBasis` 和 `countrySourceRefs`。代码使用 ISO 3166-1 alpha-3，例如中国 CHN、法国 FRA、美国 USA、美属维尔京群岛 VIR。按截至当前资料中成年国家队经历优先划分，未有确认的成年队经历时按公开篮球归属；这不是 FIBA 对球员正式参赛资格的判定。

- 奥拉朱旺（尼日利亚出生）、尤因（牙买加出生）、邓肯（美属维尔京群岛出生）、欧文（澳大利亚和美国）、恩比德（喀麦隆出生、美国和法国身份）均代表过美国，因此列为美国队。科尔出生于黎巴嫩，代表过1986年美国国家队，同样属于美国池。
- 唐斯（美国出生）代表多米尼加，萨博尼斯（美国出生）代表立陶宛，哈滕施泰因（美国出生）代表德国，帕克（比利时出生）代表法国；均属于国际池。拉加·贝尔虽为美国公民但代表维尔京群岛，归国际池；伊巴卡出生在刚果共和国，成年队代表西班牙。穆托姆博归刚果民主共和国（亦曾取得美国公民身份）；西亚卡姆无已核实成年国家队正式比赛记录，按公开喀麦隆篮球归属划分。
- 目前180张美国归属卡、35张国际归属卡，仍是同一球员数据库。主归属的双国籍球员只会在一种受限候选池出现；不允许两队重复选取。未掌握其他护照或出生地点时不推测。
- 来源优先为 NBA、FIBA、USA Basketball；边界和多国籍案例的具体链接已记录在卡片 `countrySourceRefs`，其他日常美国球员按广泛公开球员资料归类，尚未完成逐人逐项的原始国籍证明核查。不得视为完整的法律国籍数据库。

部分重点资料：[NBA国际球员名单](https://pr.nba.com/international-players-2025-26-nba-rosters/)、[奥拉朱旺归化](https://www.nba.com/news/history-nba-legend-hakeem-olajuwon)、[欧文](https://www.usab.com/players/kyrie-irving)、[恩比德的美国队经历](https://www.usab.com/players/joel-embiid?os=v)、[唐斯](https://www.fiba.basketball/en/players/191921-karl-anthony-towns)、[萨博尼斯](https://www.fiba.basketball/en/players/181629-domantas-sabonis)、[哈滕施泰因](https://www.fiba.basketball/en/players/204568-isaiah-hartenstein)、[贝尔](https://www.fiba.basketball/en/players/143109-raja-bell)。
