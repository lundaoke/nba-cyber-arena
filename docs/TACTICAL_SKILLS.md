# 临场战术技能与自走式比赛（引擎 0.3.15）

这一版针对传奇征途；其他竞技场手动教练界面也移除逐人防守对位、包夹对象、进攻错位对象的选择。玩家管理建队、核心、首发/轮换、宏观方向和教练临场技能。不控制球员动作。以下数值均为游戏平衡参数，不是对真实教练影响的统计拟合。

## 控制与结算
- 共用四个临场技能：进攻的拉开单打、挡拆顺下；防守的收缩护筐、外线施压。每个教练另有两个特色技能（见下表）。
- 普通攻防技能持续两个**适用**球权；只在真实开始的本方阵地进攻或对手进攻结算（跑轰技能也适用转换）。掉队/死球/展示动画不产生额外球权。默认共同冷却四个总球权、同技能十个总球权，冷却从最后一个有效球权结束开始。部分招牌技能冷却12或14球权，激励16球权。期间只有一个教练效果，不重复叠加。
- 进攻技能的关键专项通常+6~10、传球+6~8、控球+6；防守技能对应防守+6~10、篮板最多+6。“打鸡血”全队射术、防守、控传、篮板+9，持续4个双方总球权，动作速度/加速度提高12%，实际额外动作体力消耗12%。暂时能力最多110（原始能力如果已经高于110不压低）；不改数据库、训练卡、体力上限、判罚或得分账目。技能可创造明显优势但不保证进球/抢断。
- manual 与 auto 共用同一比赛状态。手动确认从当前已生成的比赛片段**结束后**的首个适用球权生效，不能重算已展示内容；尚未执行的排队技能可以撤回且不消耗冷却。全场托管和选择信任教练时自动挑选技能；取消托管同时恢复手动技能，不改变已消耗冷却和球权。NPC对手也用同一基本技能规则。所有技能使用记事件，球员自动技能根据原始能力及实际动作触发，不能手动控制；保存和恢复同一状态，快进也执行同样事件。
- 球员技能：组织者识破防守（授权战术的反制）；战术大师/指挥官另有抢先出球（可用传球窗口，降低该次传球风险25%）；普通球员按最大专项配置接球即准备（降低接球等待概率12个百分点）、积极补位、争抢篮板或快速空切（移动能力临时加速12%，额外动作消耗）。只有真实在场、真实动作满足条件时触发；每球权每方最多一个移动加速，个人独立8~10总球权冷却。
- 特殊：沃顿“全民皆兵”四球权，场上五人以射术、防守、传控、篮板综合均值排序，最低者未达五人平均的单项向均值提高60%，最高者高于平均的单项向均值降低60%，余下三人不变；真实补换人重新按在场五人计算。保留原先角色球员赛前彩蛋。
- 泰伦卢“核心续航”六个总球权，核心/辅助核心休息和真实低负荷时恢复×3.5；高负荷球员不凭空恢复，保留体力上限和已有低负荷上限。
- 奶奶“把球给鲨鱼”要求奥尼尔实际在场，优先安排其低位接应，篮下/低位技能+12；传球仍须安全窗口，未在场则不能释放。已经排队但尚未释放时，如实际轮换或犯规离场，自动撤回且不消耗冷却；已释放部分效果则提前结束，并进入14球权技能冷却、4球权共同冷却。终止事件单独显示，不算实际技能释放；原先赠送与真身加成不变。
- 节中取消强制 GM 抉择，正常轮换和教练观察继续；前三节节末可选随机决策、跳过或托管。保留暂停、速度和快进完成本节。长按球场约280ms临时加速至基础速度3倍（最少8×、最多32×），松手/滑动取消/失焦恢复原倍速，不改存档速度或比赛时钟；不跳过下一节调整。

## 每位教练代表性审查（2026-12-31）
历史来源只支撑体系/风格，不把游戏化技能增益、每位教练的所有招式称为真实专属原创。特别是电梯门是多队使用，科尔时代勇士也用过，并非科尔发明；三角进攻由泰克斯·温特等发展，杰克逊执教使用。

| 教练 | 特色技能 | 历史依据与设计边界 |
|---|---|---|
| 奥尔巴赫 | 篮板快攻、打鸡血 | [NBA回顾尼尔森与奥尔巴赫快攻](https://www.nba.com/news/don-nelson-second-winningest-nba-coach-who-won-5-titles-as-a-celtics-player-dies-at-86)；后者为激励型游戏化。 |
| 菲尔·杰克逊 | 三角进攻、打鸡血 | [雷霆分析湖人三角进攻](https://www.nba.com/thunder/news/triangleoffense_100417.html)；实际低位、侧翼、底角三角站位，非完整历史战术手册。 |
| 波波维奇 | 半秒决策、铁血协防 | [NBA美国队0.5秒传球理念与防守训练](https://www.nba.com/news/team-usa-notebook-popovich-emphasizing-ball-movement)；加快接球阅读和协防执行。 |
| 莱利 | Showtime、铁血协防 | [NBA执教生涯风格变化](https://www.nba.com/news/pat-rileys-nineteen-nba-finals-timeline)；湖人快攻与尼克斯防守的两种代表风格。 |
| 科尔 | 电梯门、无球掩护 | [NBA总决赛电梯门战术](https://www.nba.com/news/cleveland-cavaliers-golden-state-warriors-go-plays-breakdown)、[勇士传切体系](https://www.nba.com/warriors/news/warriors-basketball-101-motion-offense-revolves-around-stephen-curry%E2%80%99s-organized-chaos-20260127)；双掩护必须真实到位。 |
| 戴利 | 乔丹法则、铁血协防 | [NBA历史最佳防守](https://www.nba.com/news/minnesota-timberwolves-best-defenses-nba-history-2024)；游戏化为对当前主要得分点合法包夹，不复刻危险身体接触。 |
| 拉里·布朗 | 铁血协防、连续传切 | [活塞队团队与布朗](https://www.nba.com/pistons/features/goin-work-pistons-5-fingers-became-iron-fist)；通用体系的游戏化，没有宣称独家战术。 |
| 斯隆 | 爵士挡拆、沉退防守 | [爵士官方斯隆回顾](https://www.nba.com/jazz/history/jerry-sloan)；挡拆是代表，沉退是配套的游戏内防守风格，不是专属发明。 |
| 老尼尔森 | Nellie Ball、全面换防 | [NBA回顾小球快攻](https://www.nba.com/news/don-nelson-second-winningest-nba-coach-who-won-5-titles-as-a-celtics-player-dies-at-86)；当前在场阵容外拉，不强制换人。 |
| 斯波尔斯特拉 | 二三联防、延误回位 | [NBA 2020总决赛联防分析](https://www.nba.com/news/4-factors-how-heat-can-upset-lakers)；多覆盖的组合体现临场变化。 |
| 威尔肯斯 | 连续传切、铁血协防 | [NBA球员兼教练传记](https://www.nba.com/news/history-nba-legend-lenny-wilkens)；整体攻防、无私合作，游戏风格映射。 |
| 拉姆齐 | 中锋策应、篮板快攻 | [NBA Walton-拉姆齐体系](https://www.nba.com/news/archive-75-bill-walton)；高位策应和团队提速。 |
| K.C.琼斯 | 低位攻坚、连续传切 | [凯尔特人1980年代阵容与执教](https://www.nba.com/news/biggest-moments-for-nbas-15-greatest-coaches)；信任伯德、麦克海尔等核心的风格映射，不宣称专属套路。 |
| 霍尔兹曼 | 连续传切、铁血协防 | [NBA弗雷泽团队防守回顾](https://www.nba.com/news/history-nba-legend-walt-frazier)；团队分享和协防风格。 |
| 里弗斯 | 众志成城、无球掩护 | [快船官方Ubuntu回顾](https://www.nba.com/clippers/news/insider-clippers-news-conference-symbol-unity)；激励为游戏化，掩护为球队整体进攻映射。 |
| 卡莱尔 | 临场破局、挡拆外弹 | [独行侠临场调整](https://www.nba.com/mavs/rick-carlisle-voted-leagues-best-at-making-in-game-adjustments)、[诺维茨基挡拆空间](https://www.nba.com/mavs/dirk-nowitzki-and-the-gravity-of-a-superstar)。 |
| 阿德尔曼 | 普林斯顿、无球掩护 | [NBA阿德尔曼生涯](https://www.nba.com/news/rick-adelman-chuck-daly-lifetime-achievement-award)；佩特·卡里尔协助安装，实际高位策应、空切的简化。 |
| 德安东尼 | 七秒跑轰、挡拆外弹 | [NBA跑轰与空间回顾](https://www.nba.com/news/mike-dantoni-hall-of-fame-2026)；早攻、挡拆、三分结合。不是固定七秒必出手。 |
| 锡伯杜 | ICE挡拆防守、沉退防守 | [热火官方挡拆防守史](https://www.nba.com/heat/news/coup-notebook-vol-54-bam-adebayo-erik-spoelstra-cole-swider)；侧翼封中路、内线沉退的简化。 |
| 汤姆贾诺维奇 | 一内四外、打鸡血 | [NBA汤帅名人堂访谈](https://www.nba.com/news/qa-rudy-tomjanovich-hall-of-fame-2021)、[火箭三分空间历史](https://www.nba.com/news/morning-tip-houston-rockets-james-harden-thriving-barrage-3-pointers)；内外呼应与激励的游戏化。 |
| 乔治·卡尔 | 篮板快攻、全场施压 | [掘金官方提速与防守转攻](https://www.nba.com/nuggets/news/home_slump_02_10_2012.html)。 |
| 布登霍尔泽 | 五外空间、沉退防守 | [NBA雄鹿空间及防守战术](https://www.nba.com/news/bucks-budenholzer-changing-teams-ways)、[雄鹿沉退](https://www.nba.com/news/bucks-hawks-game-2-analysis-brook-lopez-adjusts-on-d-bucks-clamp-down-on-hawks)。 |
| 泰伦卢 | 核心续航、临场破局 | 按玩家指定的核心恢复游戏技能；[NBA快船系列赛临场调整](https://www.nba.com/news/clippers-come-out-firing-in-dominating-game-4-win)支撑应变风格，不将体力加速当作历史事实。 |
| 卢克·沃顿 | 全民皆兵、连续传切 | 玩家指定平均主义彩蛋，不作历史执教能力声明。 |
| 奥尼尔的奶奶 | 把球给鲨鱼、沉退防守 | 虚构彩蛋，保留现有赠送、真身和奥尼尔加成。 |
