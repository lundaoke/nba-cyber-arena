# 勒布朗生涯故事的分季阵容

覆盖 2003–04 至 2025–26 共 23 个赛季。骑士、热火、湖人各有 23 套阵容，另有 51 套同季对手阵容，合计 **120 套、459 名不同球员、1,105 个球员赛季条目**。勒布朗本人由故事层提供，名单中没有第二张勒布朗球员卡。

## 调用与边界

```js
import {careerRoster,careerRivals,careerClubNames} from './src/career-rosters.mjs';

const teammates = careerRoster(pool, 'CLE', 2007);
const choices = careerRivals(2007, 'CLE');
const rival = careerRoster(pool, choices[0], 2007);
```

- `yearEnd` 使用赛季结束的公历年份。例如 2007 对应 2006–07。传入未收录的队季会报错，避免用其他年份凑齐阵容。
- `careerRoster` 返回全新球员对象。每队取 8 至 10 人，前五人按控卫、分卫、小前锋、大前锋、中锋排列。勒布朗加入后，由上层决定阵容和轮换。这里没有指定每场首发、伤停、分钟、比分或晋级结果。
- `careerRivals` 给出当季三个有历史依据的选项，过滤本队后至少剩下两个。顺序优先考虑真实生涯交手、当季总决赛和主要竞争者，供故事层选择。例如 2007 年优先马刺，2011 年优先小牛，2015 至 2018 年优先勇士。可参看 [NBA 历年总决赛对阵](https://www.nba.com/news/history-nba-champions)。DAL 的“小牛”和“独行侠”共用一支球队的 ID。
- 所有同年队伍共用一套身份标识，同一名球员只占其中一队的名额。跨季转会沿用相同的 `n` 和 `canonicalId`。例如奥尼尔在 2004 年属于湖人，下一季在热火，2010 年在骑士。2024–25 湖人采用东契奇加盟后的阵容，不再同时放入戴维斯。上层若自行保留了过去的队友，开赛前仍需核对跨时间线的身份冲突。

## 2006–07 赛季的两种分工

**骑士**的主要搭档包括拉里·休斯、伊尔戈斯卡斯和古登。休斯当季常规赛场均 14.9 分，伊尔戈斯卡斯 11.9 分、7.7 个篮板，古登 11.1 分、8.5 个篮板。休斯分担后场持球，伊尔戈斯卡斯有中投和护筐，古登、瓦莱乔提供篮板。斯诺承担组织和防守，吉布森作为新秀提供外线投射。[当季球员数据](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2007)与[骑士深度表](https://www.basketball-reference.com/teams/CLE/2007_depth.html)可核对角色。

这套队季阵容不等于总决赛某一晚的名单。休斯受伤后，吉布森在总决赛第三场首次季后赛先发，详见[当年的报道](https://www.washingtonpost.com/archive/sports/2007/06/13/persistent-injury-finally-sends-hughes-to-the-bench-for-game-3/d6af21c4-e9bd-44f6-8d88-47dd4f9a9333/)。两人都进入赛季库。莫·威廉姆斯、欧文、乐福等其他时期的骑士搭档不在这一年阵中。

**马刺**由邓肯负责低位和护筐，帕克负责持球突破，吉诺比利从第二阵容发起进攻，鲍文主防侧翼。邓肯常规赛场均 20.0 分、10.6 个篮板和 2.4 次盖帽，帕克场均 18.6 分、5.5 次助攻，吉诺比利场均 16.5 分。[当季球员数据](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2007)可与[马刺阵容](https://www.basketball-reference.com/teams/SAS/2007.html)交叉查看。帕克获得该届总决赛 MVP，可查 [NBA 赛季回顾](https://www.nba.com/news/history-season-review-2006-07)和[系列赛统计](https://www.basketball-reference.com/playoffs/NBA_2007_finals.html)。这一履历不触发比赛加成。

## 赛季资料如何转为游戏卡

1. 每年以当季真实出赛球员作为候选，按位置和分工组成可用轮换。常规赛中途交易、短期效力、伤缺等情况按赛季合并考虑，因此同队条目不保证在某个具体日期全部同时健康或同场出现。以下链接用于核对当季效力记录和统计。
2. 每条记录包含该赛季的位置、角色、攻防调整量、三分能力与倾向、传球、篮板、耐力、恢复、罚球、造犯规和游戏价值分。以常规赛场均时间、进攻参与、投篮构成、助攻、篮板、抢断、盖帽和年龄为辅助线索。三分出手占比参考当季三分出手与全部投篮之比，小样本命中率向一般水平收敛。没有罚球样本的球员沿用角色估值。
3. 12 种角色模板提供两分出手分布、终结类型、控球和防守轮廓。赛季记录中的调整量与球员分工一起形成游戏能力。前五个位置与球员通常位置不同时保留两个可打位置。模板属于近似估计，特别是防守、体能、低位出手比例和短期出场球员，不能由技术统计精确还原。
4. 单独配置 2007 年骑士和马刺的轮换球员。多次出现的核心球员与部分专项球员按生涯阶段处理，避免把退役前的状态等同于巅峰。与[单场故事库](STORY_ROSTERS.md)重合的队季复用对应赛季的独立估计卡，仍按本库赛季名单取人。没有逐人逐季录像标定。
5. 读取基础球员库只为复用身份和头像引用。阵容数据不写回基础库，不联网，不使用随机数，也没有读取胜负、指定排名、赛后反调数值的入口。

## 逐季来源

表中每个球队链接均指向对应赛季的 StatMuse 球队统计。核对轮换时使用 Regular Season 各球员行，名单页可通过页面的 Roster 导航查看。三个主队同时属于当季对手候选时，实际调用会自动排除当前球队。

| 赛季 | 克利夫兰 | 迈阿密 | 洛杉矶 | 候选对手顺序 |
| --- | --- | --- | --- | --- |
| 2003–04 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2004) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2004) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2004) | [活塞](https://www.statmuse.com/nba/team/detroit-pistons-13/stats/2004)、[马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2004)、[湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2004) |
| 2004–05 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2005) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2005) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2005) | [马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2005)、[活塞](https://www.statmuse.com/nba/team/detroit-pistons-13/stats/2005)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2005) |
| 2005–06 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2006) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2006) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2006) | [活塞](https://www.statmuse.com/nba/team/detroit-pistons-13/stats/2006)、[小牛](https://www.statmuse.com/nba/team/dallas-mavericks-46/stats/2006)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2006) |
| 2006–07 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2007) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2007) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2007) | [马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2007)、[活塞](https://www.statmuse.com/nba/team/detroit-pistons-13/stats/2007)、[骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2007) |
| 2007–08 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2008) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2008) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2008) | [凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2008)、[活塞](https://www.statmuse.com/nba/team/detroit-pistons-13/stats/2008)、[湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2008) |
| 2008–09 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2009) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2009) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2009) | [魔术](https://www.statmuse.com/nba/team/orlando-magic-50/stats/2009)、[掘金](https://www.statmuse.com/nba/team/denver-nuggets-28/stats/2009)、[湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2009) |
| 2009–10 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2010) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2010) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2010) | [凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2010)、[魔术](https://www.statmuse.com/nba/team/orlando-magic-50/stats/2010)、[湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2010) |
| 2010–11 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2011) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2011) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2011) | [小牛](https://www.statmuse.com/nba/team/dallas-mavericks-46/stats/2011)、[公牛](https://www.statmuse.com/nba/team/chicago-bulls-25/stats/2011)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2011) |
| 2011–12 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2012) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2012) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2012) | [雷霆](https://www.statmuse.com/nba/team/oklahoma-city-thunder-38/stats/2012)、[凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2012)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2012) |
| 2012–13 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2013) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2013) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2013) | [马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2013)、[步行者](https://www.statmuse.com/nba/team/indiana-pacers-30/stats/2013)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2013) |
| 2013–14 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2014) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2014) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2014) | [马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2014)、[步行者](https://www.statmuse.com/nba/team/indiana-pacers-30/stats/2014)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2014) |
| 2014–15 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2015) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2015) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2015) | [勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2015)、[老鹰](https://www.statmuse.com/nba/team/atlanta-hawks-22/stats/2015)、[骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2015) |
| 2015–16 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2016) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2016) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2016) | [勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2016)、[雷霆](https://www.statmuse.com/nba/team/oklahoma-city-thunder-38/stats/2016)、[骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2016) |
| 2016–17 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2017) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2017) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2017) | [勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2017)、[马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2017)、[骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2017) |
| 2017–18 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2018) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2018) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2018) | [勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2018)、[火箭](https://www.statmuse.com/nba/team/houston-rockets-37/stats/2018)、[骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2018) |
| 2018–19 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2019) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2019) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2019) | [猛龙](https://www.statmuse.com/nba/team/toronto-raptors-51/stats/2019)、[勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2019)、[雄鹿](https://www.statmuse.com/nba/team/milwaukee-bucks-39/stats/2019) |
| 2019–20 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2020) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2020) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2020) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2020)、[掘金](https://www.statmuse.com/nba/team/denver-nuggets-28/stats/2020)、[凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2020) |
| 2020–21 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2021) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2021) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2021) | [太阳](https://www.statmuse.com/nba/team/phoenix-suns-40/stats/2021)、[雄鹿](https://www.statmuse.com/nba/team/milwaukee-bucks-39/stats/2021)、[篮网](https://www.statmuse.com/nba/team/brooklyn-nets-33/stats/2021) |
| 2021–22 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2022) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2022) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2022) | [勇士](https://www.statmuse.com/nba/team/golden-state-warriors-6/stats/2022)、[凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2022)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2022) |
| 2022–23 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2023) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2023) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2023) | [掘金](https://www.statmuse.com/nba/team/denver-nuggets-28/stats/2023)、[凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2023)、[热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2023) |
| 2023–24 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2024) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2024) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2024) | [掘金](https://www.statmuse.com/nba/team/denver-nuggets-28/stats/2024)、[凯尔特人](https://www.statmuse.com/nba/team/boston-celtics-1/stats/2024)、[小牛](https://www.statmuse.com/nba/team/dallas-mavericks-46/stats/2024) |
| 2024–25 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2025) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2025) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2025) | [森林狼](https://www.statmuse.com/nba/team/minnesota-timberwolves-49/stats/2025)、[雷霆](https://www.statmuse.com/nba/team/oklahoma-city-thunder-38/stats/2025)、[步行者](https://www.statmuse.com/nba/team/indiana-pacers-30/stats/2025) |
| 2025–26 | [骑士](https://www.statmuse.com/nba/team/cleveland-cavaliers-42/stats/2026) | [热火](https://www.statmuse.com/nba/team/miami-heat-48/stats/2026) | [湖人](https://www.statmuse.com/nba/team/los-angeles-lakers-15/stats/2026) | [马刺](https://www.statmuse.com/nba/team/san-antonio-spurs-27/stats/2026)、[尼克斯](https://www.statmuse.com/nba/team/new-york-knicks-5/stats/2026)、[雷霆](https://www.statmuse.com/nba/team/oklahoma-city-thunder-38/stats/2026) |

## 自检

运行 `node --test test/career-rosters.test.mjs`。测试覆盖 23 季的三队及其对手，检查五位置、人数、同年身份冲突、跨季 ID、2007 年主要分工、球员卡互相隔离，并把勒布朗放回每支主队后逐一执行引擎首个球权和统计校验。它不验证完整职业生涯的伤病、交易、系列赛进程或任何历史胜负。
