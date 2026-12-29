# 生涯模式的全联盟名单

调用 `seasonLeague(deck, yearEnd, seed)` 得到当季球队中文简称 `names`、东西部代码列表 `east` 和 `west`，以及按代码索引的 `teams`。用赛季结束年传参，范围为 2004 至 2026。该模块只提供球队与球员数据，不排赛程、不确定季后赛席位。

## 年代和分区

| 赛季 | 变更 | 核对来源 |
| --- | --- | --- |
| 2003–04 | 29 队。东部 15 队，含新奥尔良黄蜂 NOH，西部 14 队。 | [当季分区排名](https://www.basketball-reference.com/leagues/NBA_2004_standings.html) |
| 2004–05 | 夏洛特山猫 CHA 加入东部，新奥尔良转入西部，之后东西部各 15 队。 | [美联社关于联盟重组的报道](https://basketball.realgm.com/wiretap/165124/NBA-approves-realignment-plan) |
| 2005–06 至 2006–07 | 新奥尔良与俄城共用主场期间记为 NOK，2007–08 恢复 NOH。 | [NBA 赛季回顾](https://www.nba.com/news/history-season-review-2005-06)、[球队沿革](https://cdn.nba.com/teams/uploads/sites/1610612758/2023/10/2023-24SacramentoKingsMediaGuide.pdf#page=344) |
| 2008–09 | 西雅图超音速 SEA 迁往俄城，改为雷霆 OKC。 | [NBA 球队沿革](https://www.nba.com/news/oklahoma-city-thunders-nba-championships) |
| 2012–13 | 新泽西篮网 NJN 迁至布鲁克林，改用 BKN。 | [篮网迁址后的首季回顾](https://www.nba.com/nets/news/year-one-nets-bring-playoff-basketball-brooklyn) |
| 2013–14、2014–15 | 新奥尔良先改为鹈鹕 NOP，夏洛特下一季改称黄蜂，代码仍为 CHA。 | [鹈鹕公告](https://www.nba.com/pelicans/news/new-orleans-pelicans-officially-adopt-new-namesake)、[夏洛特公告](https://www.nba.com/hornets/news/buzz-back-nba-approves-bobcats-name-change-hornets) |
| 2017–18 | 达拉斯在 2018 年 1 月启用中文译名“独行侠”。按赛季结束时的名称展示，仍用 DAL。 | [中央社报道](https://www.cna.com.tw/news/aspt/201801040123.aspx) |

## 真实阵容与虚构补位

先复制 `deck.teams[yearEnd][code]` 中已有的赛季卡。早期合同尚未开放的主队如未随数据包提供，可从[已核对的生涯阵容](CAREER_ROSTERS.md)取回当季原卡。剔除主角勒布朗，由生涯逻辑单独插入。读取时不降低原卡能力，调用方对返回值的修改也不会污染下一次生成。

没有足够历史资料的球队用虚构姓名和能力补足轮换。每张生成卡都有 `fictional: true`、独立 ID 和“生涯模式虚构球员”标记。每个位置各有两种互补打法，先发与替补分工不同。生成规则对所有球队一致，赛季只影响出手倾向和身份，种子与球队代码共同确定阵容变化。每队使用独立随机序列，不读取比赛结果或改变比赛引擎的随机状态。

虚构卡只为补齐联赛对手，不代表该队真实球员或当年竞争力。固定同一版本、数据和种子可重复生成。运行 `node --test test/career-league.test.mjs` 核对各季球队数、分区、身份去重、球员字段和原卡隔离。
