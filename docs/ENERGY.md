# 共享引擎 0.3.9 · 体力接口

## 玩法层接入

```js
import { playGame } from './src/simulate.mjs';
import { recoveryOf, DEFAULT_RECOVERY } from './src/energy.mjs';

const id = teams[0][0].n;
const game = await playGame({
  teams, seed,
  initialEnergyByPlayer: { [id]: 62.5 }
});
const start = game.initialEnergyByPlayer[id];
const end = game.finalEnergyByPlayer[id];
const minutes = game.secondsByPlayer[id] / 60;
const recovery = recoveryOf(teams[0][0]); // 缺省使用 DEFAULT_RECOVERY，即 75
```

| 字段 | 约定 |
|---|---|
| `initialEnergyByPlayer` | 输入为可选普通对象，按本场两队唯一的 `player.n` 索引。0–100 有限数值，可为小数，0 合法，省略默认 100。返回值补齐全名单 |
| `finalEnergyByPlayer` | 两队每人的终场体力百分比，含加时，无终场额外恢复 |
| `secondsByPlayer` | 两队每人的实际上场秒数，含加时。未上场为 0，原 `seconds[队号][下标]` 保留 |
| `player.stam` | 0–100，耐力只影响负荷消耗 |
| `player.recovery` | 0–100，恢复能力只影响休息。缺省 75，显式 0 有效，不能用 `||` 替代缺省判断 |

同名球员使用不同的比赛 ID。不要传中文名、历史人物标识或席位号。未知 ID、重复比赛 ID、非数值、非有限值及越界输入在调用教练前抛错。第一决策点的 `ownEnergy` 和 `opponentEnergy` 已按各自名单顺序填好。底层用 `G.make(seed, initialEnergyByPlayer)`。即使关闭历史记录也返回三个映射。

肉鸽、系列赛等玩法自行读取最近三场实际分钟，最近一场权重最高。玩法层合并跨场恢复和临时事件后，只传一次最终开场百分比。引擎不缓存上一场，也不追加跨场惩罚。

## 负荷与恢复

满池 120 个负荷点，存储和接口使用百分比。每分钟基础活动消耗 1.23 点，另按控球推进、转换、无球跑动、掩护、突破、低位、终结、领防、轮转、包夹、紧逼、卡位和冲抢计费。同一段动作在同一阶段只取最高强度，二传不会重算第一传的掩护。前板后的再次进攻另计。耐力调整消耗，不修改球员卡。

替补用实际休息秒数。暂停、普通节间及加时前、中场分别按 45、120、360 秒有效休息估计。共用 `recover(percent, seconds, recovery = 75)`。剩余缺口乘以 `exp(-(0.012 + 0.00048 × recovery) × seconds / 60)`，再从 100 扣除。等长休息拆分不会多恢复，越接近满体力恢复越慢。

## 能力波动

每球权用独立的种子序列为每名球员抽取一次状态，前板续攻、二传沿用同一状态。下一球权按最新体力重新抽样。状态是各机制的疲劳输入，不直接乘球员评分。教练看到实际百分比。

| 剩余体力 | 本球权状态范围 |
|---|---|
| 100% | 100 |
| 70% 至不足 100% | 99–100 |
| 55% 至不足 70% | 88–96 |
| 40% 至不足 55% | 73–85 |
| 30% 至不足 40% | 54–70 |
| 15% 至不足 30% | 24–46 |
| 0% 至不足 15% | 0–19 |

状态影响持球、推进时间、战术及搭档选择、掩护、出球、接球、投篮、补防、盖帽和篮板。100 是上限。上述量值为游戏估计。
