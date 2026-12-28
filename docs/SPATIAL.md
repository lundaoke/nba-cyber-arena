# 空间仿真 v1 与独立验收

本分支从 `329784a` 开始开发，随后在开发分支接入主线 `8a2caf3` 的 12 人选秀、教练面板和统一战绩。沿用主线包版本 0.3.16、原模型 0.3.11 和球员库。空间预览用 `simulation: 'spatial'` 及帧格式 `v: 1` 标记。重跑还应固定 Git 提交、双方能力快照、规则、初始体力、种子和教练计划。等二狗独立验收后再决定是否合入 main。

## 怎么试

- 新建征途，在「比赛引擎」选「空间 · 全场追踪」。点击球员可看动作、体力和朝向。「跑位目标」显示每人此刻想去的位置。先看一回合，再暂停、返回首页、刷新并继续，最后逐节快进，在赛后回放里拖动进度条。
- 其他对战入口在开赛前选模式，赛事照常结算，从比赛或本地战绩打开全场回放。旧存档没有模式时走经典逻辑。旧回合记录不补造坐标。经典征途保留原示意动画。
- 半场实验可在安装好 mobile 锁定依赖后执行 `node scripts/spatial-demo.mjs`，直接打开 `outputs/Spatial-Court.html`。选种子 11、顺下、挡拆换防，再改为绕下或包夹对照。可在投篮飞行途中保存，用单步或 4 倍速走到终点，恢复后核对事件。这里使用合成球员，每次演示一个球权，前场篮板继续打。
- Android 使用原 Capacitor 离线构建流程。在 mobile 完成资源构建和 `cap sync android` 后，在 mobile/android 执行 `gradlew.bat :app:assembleDebug -PspatialPreview=true`。预览包 ID 为 `com.lundaoke.cyberarena.spatial`，与原包并存。使用本地 Debug 签名，不用于商店发行。

## 引擎和时间

`src/engine.mjs` 管理球员、种子、阵容、对位、体能、教练战术选择、计分与比赛规则。空间实现通过同一工厂取得这些能力。`src/spatial.mjs` 按步组织一个球权。`spatial-motion` 控制十人的限速、加速、朝向、落位与碰撞避让。`spatial-geometry` 量出防守间距、路线和投篮位置。`spatial-reads` 给持球人比较自己终结、突破、传球、重组的机会。

- 统一坐标单位为米，左上角为原点，x 向右、y 向下。场地 28.65 × 15.24，篮筐中心距底线 1.575，高 3.05。进攻方向 `dir` 为 1 或 -1，中场休息后交换。速度单位米/秒，朝向为弧度。
- 时间步长 0.1 秒。仿真步号在死球和罚球仍递增，比赛时间按规则停表。体力由共享消耗与恢复函数结算，同一阶段重合动作只补较高的消耗。球员表现按体力档位取样。时间戳、渲染次数、观看速度和暂停不参与随机抽样。
- 教练给计划，持球人的战术本决定临场选择范围。无授权的球员依然可以传给空位队友。掩护要等人站稳且遇到防守人，换防后对位实际改变。包夹者离开对位才有漏人，后续补位还要跑得到。冲抢者在失去球权时从原位置开始退防。防守篮板后接应球也可能被截。
- `release` 只固定出手条件。随后才检查犯规和封盖，没被封盖时球到篮筐才判命中。投失后球弹向新的落点，争抢由到达距离、球高、卡位、体力和能力共同决定。得分、助攻、失误、篮板、正负值按实际事件结算。普通犯规、压哨、换人和加时见[规则](RULES.md)。
- 征途在 Node 或手机 Worker 中分段计算，观看端消费这段实际轨迹。教练在开场、合规暂停、节间、轮换节点和方向指令变更后决策。逐帧接口独立于网络。联网模型返回不同战术时结果可能改变。

## 接口

```js
import { createEngine } from './src/engine.mjs';
import { playGame } from './src/simulate.mjs';
import { loadRosters } from './src/data.mjs';
import { publicView, ruleCoach, validatePlan } from './src/coach.mjs';

const teams = loadRosters();
const options = { simulation: 'spatial' };
const game = await playGame({ teams, seed: 42, ...options,
  onSpatialFrame(frame, events, context) { /* 只读展示这一仿真步 */ }
});

const G = createEngine(teams, {}, { ...options, halfCourt: true });
const s = G.start(G.make(42));
const plans = await Promise.all(teams.map(async (_, side) => {
  const view = publicView(s, teams, side, 'opening');
  return validatePlan(await ruleCoach('balanced')(view), view);
}));
G.begin(s, plans);
const start = G.current(s);
const { frame, events, record, context } = G.step(s, plans);
const saved = JSON.stringify(G.snapshot(s));
const restored = G.restore(JSON.parse(saved));
const possession = G.play(restored, plans);
```

- `G.current(s)` 返回球和十人状态的副本。`step` 每次只推进一格，`record` 仅在球权完成时返回。活动球权沿用开局复制的计划。低层快照保存未完成的球路、时钟、随机状态和活动消耗，可在途中恢复。只恢复可信存档。高层 `advanceGame` 用服务端检查点续赛。
- `onSpatialFrame` 接收帧和事件副本。上下文有 `q, team, dir, action, defense, focus, ids`。保留历史时，每两步及事件和边界处保存关键帧。`keepHistory:false` 省略赛后记录。原有 `initialEnergyByPlayer`、`finalEnergyByPlayer` 为 0–100 百分比，`secondsByPlayer` 以秒为单位，空间模式精确至 0.1 秒。
- `history[].spatial` 含 `v, ids, dir, action, defense, focus, frames`。每帧前 11 项依次为步号、比赛秒数、进攻秒数、阶段、持球人下标、球 x/y/z、两队比分、球状态。随后十组各九项，为 x/y、vx/vy、朝向、目标 x/y、动作和体力。前五人为队 0，后五人为队 1。持球人 -1 表示球已离手。换人时在下标 101 追加新的十人 ID 顺序。暂停记录没有轨迹。
- 事件的 `tick` 对应真实步号，`call` 是当前选择，`screen` 和 `brokenScreen` 区分成功与失败。接到后场接应、抢到进攻篮板可再次 `call`。显示端只插值连续量，得分、球权、动作、换人及进攻时间重置到对应帧才更新。
- 进行中征途以最新服务端片段为准。浏览器本地书签仅保存对应版次的播放位置、倍率和暂停状态，不可改写比赛。清除书签后会从该片段开头重看。桌面端将已结束的征途单场回放压缩为单独文件，备份时需同时保留主档与回放文件。Android 在 IndexedDB 中分开存储。缺失或损坏回放不阻断征途进度。

## 二狗独立复测

```text
npm test
npm run demo
npm run validate -- --games 72
node scripts/validate-spatial.mjs --samples 40
node scripts/validate-spatial-games.mjs --seeds 3
node scripts/spatial-demo.mjs
python scripts/check-spatial-browser.py --lab
python scripts/check-spatial-browser.py
python scripts/check-spatial-browser.py --cpu 4
python scripts/check-spatial-browser.py --android http://127.0.0.1:19375
python scripts/check-spatial-browser.py --compare
```

最后五条为可选的端到端检查，需 Python Playwright 及 Chromium，可设 `CHROMIUM_PATH` 指向 Chromium Headless Shell。Android 检查需先启动专用预览包并用 adb 将该 WebView 调试端口转发到本机示例端口。检查会新建一份种子 42 的本地征途。每端使用同版资源、相同选人流程。比较前请确认三次运行都成功。诊断文件留在 outputs，不进 Git。

1. 先查半场同一出手点改变干扰距离、同一路线插入防守人的因果测试。固定种子，将逐步、整回合、传球或投篮中途存取、逐节快进的结果对账。
2. 逐帧核对持球人、场地和速度边界，覆盖抢断、防守篮板换向、前板 14 秒、八秒、三秒、犯满、球队奖励、压哨离手、暂停及加时。全场脚本独立从事件重算个人技术统计、得分和回合数。
3. 半场矩阵交叉三类合成风格、六类阵地战术、十种防守，每格 40 个相同种子。全场使用 example-league 原卡，三组对抗各三种子并交换席位。另核查短轮换、低体力、紧逼与退防。样本用于机制诊断，不能推断真实球员排名。
4. 真机复核建议优先看长征途空间占用、内存峰值与低端机长时间播放，补一次实际外部教练联调。还应对低位被断、重压下过快的攻防转换和协防后弱侧空位继续扩大样本。

## 本分支自测记录

整合主线后再跑征途种子 42，选择第一位非奶奶教练，12 轮都取第一位球员。先以 2 倍速播放，暂停后退出、刷新、恢复，检查十人坐标、篮球、暂停状态和倍率，再切换 16 倍速、逐节快进和赛后回放。三个环境导出的比赛对象逐字段相等，包括 16,550 个关键帧、9 次教练决策、双方各 97 次球权、111 比 121 的终场比分。实测中有 175 次传球、198 次出手、33 个前板、67 个后板和 55 次罚球。

| 环境 | 1.75 秒内的渲染回调频率 | 各节快进耗时（秒） |
|---|---:|---|
| Chromium Headless Shell，1360 × 940 | 60.2 Hz | 0.250 / 0.345 / 0.867 / 0.850 |
| Chromium 四倍 CPU 降速，390 × 844 | 60.2 Hz | 0.333 / 0.393 / 0.891 / 0.893 |
| Android 17 双核模拟器，飞行模式，离线 Worker | 47.3 Hz | 1.579 / 1.781 / 1.254 / 1.834 |

频率是短时渲染回调采样，仿真始终为 10 Hz。快进计时从点击按钮至节间或赛后界面可见，包括存档和绘制。桌面降速不限制独立的 Node 服务进程。模拟器不能代替低端实体设备长时间实测。未调用收费模型。Windows 未允许创建符号链接，原有历史目录测试的该分支未执行。

- Node 测试 338 项通过，演示成功。经典 72 场共 16,113 分、13,542 次球权，轨迹检查错误为 0。
- 半场 180 格、7,200 次球权、419,875 个关键帧。整体每百球权 107.35 分。投射型和内线型合成阵容的三分出手比例分别为 46.64% 和 18.82%。半场出手口径包括投篮犯规未进。
- 绕下时空位出手占 15.04%，盯人时为 4.39%。紧逼时进攻失误率 15.28%，盯人时为 10.28%。包夹时失误率 12.50%，空位比例 6.97%。相对盯人，每种其他防守在 18 个风格与进攻组合中都有得分增加及减少的样本。每格 40 次不足以判定稳定平衡。
- 全场 18 场、3,967 次球权、298,142 个关键帧。平均每队每 48 分钟 110.19 次球权，每百球权 102.55 分，正式出手中三分占 25.06%。665 次快攻开局，含前板续攻每百次 114.14 分。短轮换组节奏 98.08，紧逼对低体力组 124.67。该组同时改变战术、体力和阵容，差值不能单独归因给紧逼。
- 本轮全场批量样本没有自然加时。另用第四节结束打平的测试状态验证加时。未逐一实现经典模式的所有小概率吹罚。传球与投篮使用三维参数曲线，身体用平面占位近似，未建模手指、球旋和篮圈刚体接触。
