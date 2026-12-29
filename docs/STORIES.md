# 独立故事模式

从首页进入「故事模式」。五个入口各自有存档，互不解锁。浏览器使用当前站点的 IndexedDB，Android 使用应用的本地 IndexedDB，双方都在 Web Worker 中调用相同的空间引擎。更换设备或清除站点存储不会自动迁移。新开本章会替换这一章的进度，单场重试保留此前战报。

| 入口 | 接手局面 | 玩家决策 |
|---|---|---|
| 科比告别战 | 2016 年 4 月 13 日湖人对爵士，从开球开始 | 轮换、持球、无球、手递手与暂停。至少 60 分且湖人赢球才有文字彩蛋 |
| 2011 年总决赛第二场 | 末节 7 分 14 秒，小牛 73 比 88 落后，小牛球 | 任选一方，追分或稳住领先 |
| 2013 年总决赛第六场 | 末节 19.4 秒，热火 92 比 95 落后，热火球 | 任选一方，权衡防三分与保护篮板。平分继续加时 |
| 2016 年总决赛 | 骑士或勇士，0 比 0 开始，七场四胜 | 只有勇士实际打出 3 比 1，第五场才停赛格林并短暂强化詹姆斯和欧文 |
| 2026 年总决赛 | 尼克斯或马刺，0 比 0 开始，七场四胜 | 马刺有领先优势时增加持球与传球失误风险。控节奏与最近的暂停降低风险 |

[2011 年逐球记录](https://www.basketball-reference.com/boxscores/pbp/201106020MIA.html)和[2013 年官方记录第 17 页](https://statsdmz.nba.com/pdfs/20130618/20130618_SASMIA_book.pdf#page=17)提供单场起始比分和球权。早先的比分只记在球队，技术统计、正负值与上场时间从接手时起算。其余如初始体力、剩余暂停和场上配置为游戏近似。按[实际出场名单](STORY_ROSTERS.md)限定可用球员，教练仍能改变轮换。

[格林停赛](https://www.nba.com/news/golden-states-draymond-green-assessed-flagrant-foul-1-resulting-suspension-game-5)是史实，游戏将它与实际比分挂钩。未触发时第五场可用格林。触发时詹姆斯和欧文仅该场的能力副本调整，四类终结各加 5、控球加 4、传球加 3，最高 100。第六场按本场出场名单重新建立原卡。2026 年的规则借鉴[第四场逆转](https://www.nba.com/game/tbd-vs-tbd-0042500404)，领先压力属于模拟假设。第五场以后若仍未分出胜负，沿用第五场阵容。

## 复测

- `node --test test/story-season.test.mjs test/story-rosters.test.mjs` 检查开局、阵营、重开、罚球与比分记账、存档续赛和系列赛边界。
- `node scripts/validate-farewell.mjs --games 96` 与 `--policy trust` 对照；`--start 1001` 可换一组种子。脚本只用当时能看到的体力、局面和战术信号决策。
- `python scripts/check-story-browser.py` 在临时本机站点检查五章、手机与桌面宽度、暂停、刷新、回放和系列赛结束。可另用 `scripts/check-expedition-picks.py` 检查教练与球员换位、针对性招募。两项浏览器脚本使用可选的 Python Playwright。
