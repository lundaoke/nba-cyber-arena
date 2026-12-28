# 征途球队名人堂

名人堂读取本机已提交的征途存档，在查询时汇总，不修改原存档、不另建一份重复比赛历史，不读取联机资料。普通对战历史不计入征途名人堂。重新打开或重复请求不会多计一次；尚在临场推进中的 `state.live` 不计入，终场已原子保存后即使停留在赛后复盘页也会计入。桌面与移动端分别使用各自设备的本地数据，不跨端同步。

## 统计口径

- 总览：当前可读存档数、已经结束的征途数、主线夺冠数。冠军需要已保存的 `mainWon` 标志或已确认的胜利终态（包括已保存的赛后复盘页）和至少一个实际主线胜场；隐藏加赛不重复增加冠军。
- 主线和隐藏加赛分别统计比赛数、胜负、同一征途中该类别的最长连胜。隐藏胜负不改变主线连胜，新的征途不承接旧征途的连胜；重复轮次和比分/胜方不一致的记录被跳过，疑似异常的断点不连接连胜。
- 个人纪录为己方实际出场的球员单场得分、助攻、进攻篮板与防守篮板之和的最高值。记录来自已保存且能与本场比分核对的完整己方技术统计；数据不完整时不推断某个具体球员的表现。主线、隐藏各有一套。
- 最佳五人组为真实记录的回合**开始时**己方五人名单（按球员身份组合，不按顺序），只比较单场至少出现于10个已记录回合的组合，按该组合回合净得分/观察回合数 ×100 排序。比分变化按回合开始阵容归因，可能包含回合中的犯规换人，不能当作精确同时在场时的官方正负值。没有可靠回合记录时显示空缺，不用在场时间最长的五人冒充最佳阵容。移动端新比赛提交时保存紧凑候选统计，同时保留独立完整回放；旧移动存档查询时读取已保存回放计算，不写回。
- 单场 MVP 沿用已保存奖项；只有己方实际出场获奖者计入名人堂。早期没有奖项字段时，仅在双边完整统计存在时按相同引擎奖项算法重算。主线征途 MVP 仅在主线夺冠或征途结束后、该征途已完成的各主线比赛己方完整技术统计均可读取时，按原征途 MVP 影响力计算规则累计一次；隐藏加赛不计入主线征途 MVP。球员身份彼此去重，分身、同一球员不同版本不增加取得奖项的人数。
- 收集传奇：进入己方存档阵容、淘汰记录或历史比赛阵容的实际球员中，征途保存的前15核心名单或价值分≥6.5 的人物，按 canonicalId 合并。仅有对手阵容、未来对手或待选候选的球员不计。一次性眷顾来宾不算获得收藏。没有留下任何 roster/played/eliminated 证据的旧版临时签约不可追溯，不能补造。出场场次数只由可验证的本场出场时间统计。
- 固定成就包括主线首胜、三连胜、五连胜、冠军、不败主线冠军、隐藏挑战胜利、主线单场得分50、助攻15、篮板20。挑战玩法成就另基于版本化的已保存比赛证据及挑战进度算法；仅选择挑战、解锁或开始隐藏比赛不算完成。成就的 `count` 可能是已验证完成次数，阈值成就则是是否曾满足（0/1）。所有四个挑战显示已达成/未达成。
- 冠军条目仅有 `lastSavedAt`（存档最后修改时间）；旧存档未保存精确夺冠时间，`finishedAt` 为 null。后续用户选卡、隐藏加赛等可能更新最后修改时间，不把该时间当成真实夺冠时间。

## 接口

桌面 `createExpeditionStore(...).hall()`、移动端 `createStores(db).expedition.hall()`（异步）返回同一快照结构：

```text
schemaVersion: 1
summary: {runs, champions, completed, main:{games,wins,losses,longestWinStreak},
          hidden:{...}, unreadableRuns, skippedMatches, missingStatsGames}
records: {main:{points,assists,rebounds,bestLineup}, hidden:{...}}
            points/assists/rebounds = null 或 {runId,matchIndex,round,opponent,score,value,player}
            bestLineup = null 或 {runId,matchIndex,round,opponent,score,basis,
                                  possessions,netPoints,netPer100,players}
gameMvp: [{player, main, hidden, games}]
campaignMvp: [{player,runs}]
legends: [{player,runs,playedGames}]
achievements: [{id,label,earned,count}]
champions: [{runId,finishedAt,lastSavedAt,difficulty,mainWon}]
player: {id,canonicalId,name,fullName,season}
```

不公开原始训练能力、随机数、种子、未完成对局数据或未来路线；仅提供上述汇总与已公开的球员身份。读取过程中损坏存档跳过并计数，原文件保留。名人堂是当前本机游戏存档集合的统计，不是历史 NBA 官方记录。

## 验证

`node --test test/expedition-hall.test.mjs mobile/tests/storage.test.mjs`：13项通过。覆盖真实桌面征途存档、重启、原文件字节不变；模拟 IndexedDB 事务的移动存档提交和旧版独立回放兼容；主线/隐藏、分身身份、MVP、连胜、同轮重复、坏存档/缺统计、虚假的冠军标记、挑战证据，以及至少10次实际五人组记录等情形。没有在真实手机 WebView 上单独运行本测试。

新提交的阵容操作还会保留实际签入球员ID（`acquiredPlayers`），即便签下后未出场即释放，仍可进入收藏；一次性来宾不计。历史存档无法反推曾经签入又未出场即释放的球员，只统计可核对证据。
