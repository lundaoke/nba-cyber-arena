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
