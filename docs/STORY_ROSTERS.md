# 故事赛的逐场名单与赛季卡

三份模块共覆盖 15 场比赛。每场只列技术统计中有实际出场时间的球员。即使只打数秒也保留，DNP、DND、未随队和未激活名单不占该场名额。登记过但整个系列赛都没有上场的球员也不进入故事库。

| 模块 | 球员卡工厂 | 逐场名单 | 队伍及去重人数 |
| --- | --- | --- | --- |
| `src/story-rosters.mjs` | `storyRosters(pool)` | `storyLineups` | LAL 9、UTA 9、CLE 14、GSW 14 |
| `src/story-rosters-2026.mjs` | `storyRosters2026(pool)` | `storyLineups2026` | NYK 12、SAS 10 |
| `src/story-rosters-classics.mjs` | `storyRostersClassics(pool)` | `storyLineupsClassics` | DAL11 10、MIA11 8、MIA13 8、SAS13 9 |

每个队键对应一个数组。逐场名单按比赛顺序排列，首场下标为 0。每场数组的前五个 ID 是首发，依次对应控卫、分卫、小前锋、大前锋和中锋，随后为实际出场的替补。NBA 统计表常只区分 G、F 和 C，同一类位置里的顺序按当场阵容分工映射。替补顺序不约束上场时间或终场五人。

## 2015–16 赛季

下表人数顺序与对阵列一致。含英文缩写的链接均指向该场技术统计。NBA 比赛报告取第一页的全场统计。

| 美国当地日期 | 对阵 | 出场人数 | 来源 |
| --- | --- | --- | --- |
| 2016-04-13 | 爵士客场对湖人 | 9 / 9 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160413/20160413_UTALAL.pdf) |
| 2016-06-02 | 总决赛 G1 骑士对勇士 | 13 / 13 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160602/20160602_CLEGSW.pdf) |
| 2016-06-05 | G2 骑士对勇士 | 13 / 12 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160605/20160605_CLEGSW.pdf) |
| 2016-06-08 | G3 勇士对骑士 | 13 / 13 | [StatMuse 首发与替补](https://www.statmuse.com/nba/game/6-8-2016-gsw-at-cle-65544)、[Basketball Reference](https://www.basketball-reference.com/boxscores/201606080CLE.html) |
| 2016-06-10 | G4 勇士对骑士 | 11 / 10 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160610/20160610_GSWCLE.pdf) |
| 2016-06-13 | G5 骑士对勇士 | 12 / 12 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160613/20160613_CLEGSW.pdf) |
| 2016-06-16 | G6 勇士对骑士 | 13 / 12 | [NBA 官方比赛手册](https://statsdmz.nba.com/pdfs/20160616/20160616_GSWCLE_book.pdf#page=1) |
| 2016-06-19 | G7 骑士对勇士 | 8 / 10 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20160619/20160619_CLEGSW.pdf) |

告别战的科比按首发前锋登记。爵士中锋为杰夫·威西，戈贝尔未激活，费沃斯和伯克斯因伤未出场。湖人瑞安·凯利的 1 分 27 秒也计入。

- G3 乐福因脑震荡缺席，杰弗森进入首发。乐福在 G4 复出打替补，G5 回到首发。[美联社报道](https://www.foxsports.com/stories/other/kevin-love-will-not-play-in-game-3)和[首发调整报道](https://www.nbcsports.com/nba/news/richard-jefferson-to-start-in-place-of-kevin-love-for-cavaliers-in-game-3-of-the-finals)说明了 G3 的变动。仅在 G3 登场的乔丹·麦克雷保留，当场出战 2 分 57 秒。
- G5 格林按[联盟停赛公告](https://www.nba.com/news/golden-states-draymond-green-assessed-flagrant-foul-1-resulting-suspension-game-5)缺席，伊戈达拉先发。故事层如有分支，应另行复制名单处理，保留这里的历史记录。
- 博古特在 G5 上过场，此后因左膝伤缺席 G6、G7。[勇士伤情公告](https://www.nba.com/warriors/andrew-bogut-update-6.15.16)结合最后两场的官方名单可核对。G6 格林打首发中锋，G7 埃泽利打首发中锋。

格林的[当季常规赛统计](https://www.statmuse.com/nba/ask/draymond-green-2015-16-stats)包括场均 7.4 次助攻、9.5 个篮板和 38.8% 的三分命中率。他入选了[最佳防守第一阵容](https://www.nba.com/warriors/draymond-green-named-nba-all-defensive-first-team)。故事卡保留组织、防守、外线牵制三方面的特点。[总决赛逐场数据](https://www.statmuse.com/nba/ask/draymond-green-2016-finals-stats-game-log)体现了表现波动，所有出场场次共用同一张卡，前四场没有单独的能力修正。

科比采用[生涯最后一个赛季](https://www.statmuse.com/nba/ask?q=kobe+bryant+15-16+stats)的投射、移动与体力估计。与基础库的巅峰卡分开，告别战得分不参与能力计算。另参考[湖人媒体手册](https://lalweb.blob.core.windows.net/public/lakers/media-relations/2025-26-Lakers-Media-Guide.pdf#page=210)和[爵士媒体手册](https://ak-static-int.nba.com/wp-content/uploads/sites/3/2016/10/2016-17-Media-Guide-Jazz.pdf#page=253)。

## 2025–26 赛季

[NBA 官方赛程](https://www.nba.com/news/2026-nba-finals-schedule)显示该系列赛共五场。两队首发人选五场相同，替补每场单独确认。

| 美国当地日期 | 对阵 | 出场人数 | 来源 |
| --- | --- | --- | --- |
| 2026-06-03 | G1 尼克斯对马刺 | 10 / 10 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20260603/20260603_NYKSAS.pdf) |
| 2026-06-05 | G2 尼克斯对马刺 | 9 / 10 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20260605/20260605_NYKSAS.pdf) |
| 2026-06-08 | G3 马刺对尼克斯 | 9 / 11 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20260608/20260608_SASNYK.pdf) |
| 2026-06-10 | G4 马刺对尼克斯 | 9 / 12 | [NBA 第四场比赛页](https://www.nba.com/game/tbd-vs-tbd-0042500404)、[官方报告](https://statsdmz.nba.com/pdfs/20260610/20260610_SASNYK.pdf) |
| 2026-06-13 | G5 尼克斯对马刺 | 12 / 9 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20260613/20260613_NYKSAS.pdf) |

纽约的克拉克森 G2 未上场，索汉 G3 至 G5 上场，胡克波尔蒂只在最后两场上场。马刺的巴恩斯只在 G1、G2 上场。能力估计另参考[尼克斯赛季统计](https://www.basketball-reference.com/teams/NYK/2026.html)和[马刺赛季统计](https://basketball.realgm.com/nba/teams/San-Antonio-Spurs/26/stats/2026/Averages/Qualified/points/All/desc/1/Regular_Season)。

## 经典单场

| 美国当地日期 | 对阵 | 出场人数 | 来源 |
| --- | --- | --- | --- |
| 2011-06-02 | 总决赛 G2 小牛客场对热火 | 10 / 8 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20110602/20110602_DALMIA.pdf) |
| 2013-06-18 | 总决赛 G6 马刺客场对热火 | 9 / 8 | [NBA 官方报告](https://statsdmz.nba.com/pdfs/20130618/20130618_SASMIA.pdf) |

2011 年特里为替补，热火首发控卫是毕比。2013 年雷·阿伦为替补，波什首发中锋，马刺的邦纳上场 10 秒。两张热火阵容分别估计，不能共用同一份轮换。赛季参照包括[2011 小牛](https://www.basketball-reference.com/teams/DAL/2011.html)、[2011 热火](https://cdn.nba.com/teams/uploads/sites/1610612748/2023/11/2023-24-Miami-Heat-Media-Guide_39884007.pdf#page=322)、[2013 热火](https://www.basketball-reference.com/teams/MIA/2013.html)和[2013 马刺](https://www.basketball-reference.com/teams/SAS/2013.html)。

## 数据边界与验证

基础库只提供已有的身份标识与头像引用。故事卡的能力、位置、出手倾向、罚球概率、恢复能力和价值分均为游戏估计，部分沿用项目历史对决中对应赛季的估计。每次调用都生成新卡，适合同场临时调整。同一人在其他年代的卡不会受影响。模块不设比分、比赛时钟、胜方、个人得分目标或必进球。

运行 `node --test test/story-rosters.test.mjs` 检查每场人数、登记首发、短时出场和缺席、基础库隔离及比赛引擎能否接收这 15 组阵容。
