# 山西扣点麻将 AI 对手升级（阶段 A～C）独立代码审计报告

## 审计元信息与范围

| 项目 | 说明 |
| --- | --- |
| **审计日期** | 2026-12-24 |
| **审计模式** | 独立只读审计（不修改代码、不提交、不推送） |
| **参考文档** | [山西扣点麻将_AI对手升级方案_D.md](./山西扣点麻将_AI对手升级方案_D.md)、[山西扣点麻将_AI对手升级开发排期.md](./山西扣点麻将_AI对手升级开发排期.md)、[山西扣点麻将_AI对手升级_C6验收.md](./山西扣点麻将_AI对手升级_C6验收.md) |
| **审计范围** | 本地全部未提交改动（含尚未提交的新增文件），不局限于 GitHub 或 `git diff` |
| **改动清单** | **11 个已修改文件**：`package.json`、`src/engine/ai.ts`、`src/engine/game.ts`、`src/engine/rules.ts`、`src/engine/types.ts`、`src/storage/persistence.ts`、`src/ui/components/NewMatchModal.tsx`、`src/ui/hooks/useMahjongController.ts`、`src/ui/screens/LobbyScreen.tsx`、`src/ui/screens/TableScreen.tsx`、`tests/persistence.test.ts`<br>**新增文件（共 21 个：10 个源码、5 个测试、3 个脚本、3 份文档）**：`src/engine/aiAdvanced.ts`、`src/engine/aiBaseline.ts`、`src/engine/aiDifficulty.ts`、`src/engine/aiEfficiency.ts`、`src/engine/aiExpert.ts`、`src/engine/aiPersonality.ts`、`src/engine/aiRisk.ts`、`src/engine/aiValue.ts`、`src/engine/aiView.ts`、`src/ui/constants/opponentAi.ts`、`tests/ai.test.ts`、`tests/aiAdvanced.test.ts`、`tests/aiDifficulty.test.ts`、`tests/aiFixtures.ts`、`tests/aiPersonality.test.ts`、`scripts/ai-acceptance.mjs`、`scripts/ai-benchmark.mjs`、`scripts/ai-profile.mjs` 及上述 3 份 docs 文档 |

### 本地只读实测核验

1. **全量单元测试**：`npm test` → **12/12 文件、115/115 用例通过**（耗时 `53.27s`，含 1,000 局默认规则压测与 500 局自定义加点包杠不连庄压测）。
2. **基线动作复现**：`npm run ai:baseline` → 1,000 局共 **55,539 次动作**，SHA-256 指纹 `4cd8090a0cf4803cb332f35cf9e8c75331bbd9c789c2ed78893b2eac4d9e8917` 与 `ba1df81` 完全一致；第 315 局改打二万后老左净分由 `-65` 变为 `-23`。
3. **独立未见种子诊断**（仅内存运行，未修改仓库）：
   - 种子 `980000～980299`（每房 300 局、四席轮换）：「1 高手直面 3 进阶」直接对抗及三席荒庄/报听节奏核查。
   - 种子 `991000～991119`（加点包杠房 120 局）：量化 `advanced` vs `expert` 决策差异来源、`claimRisk` 被二次放大频次与白掌柜碰牌受阻比例。

---

## 一、总体结论

| 审计维度 | 评级 | 一句话结论 |
| --- | --- | --- |
| **1. 公平性** | **通过（无 P0）** | 信息隔离严格通过 `createAiView`，未偷看暗手、真实牌墙、隐藏扣牌、随机状态或他家未公开响应 |
| **2. 规则正确性** | **基本通过（2 项估值口径漏洞）** | 引擎合法性、暗杠/明杠分流、听后杠校验、一包三/包杠结算与旧档兼容均无破坏；但 AI 内部的补杠风险、碰后听口量纲和末盘退杠估值存在偏差 |
| **3. 算法合理性** | **需重点修（3 项 P1）** | `claimRisk` 混入 `dangerPenalty`、缺少全局弃牌次序（无法识别第三人过水安全张）、碰听与进张量纲错位 |
| **4. 实验可信度** | **较严谨，有方法局限（P2）** | 同起局配对 + 成组 Bootstrap 统计框架正确、种子隔离诚实；但缺少「高手 vs 进阶」直接对抗，且进阶复核 `+4.37pp` 的 95% CI 仍跨过 `+5pp` 上限 |
| **5. 工程质量与回归** | **良好** | 非 AI 业务代码改动克制、`game.ts` / `rules.ts` / `persistence.ts` 干净无回归；主线程 P95 达标，但对局内缺少当前难度展示 |
| **6. 重点复查（进阶荒庄 & 档位差距）** | **已定位精确根因（2 项 P1）** | 实测确认：进阶包杠房荒庄偏高源于 `claimRisk` 被老左二次放大且缺少 `reserveBonus` 抵消；高手与进阶 **92.11% 出牌完全一致**，仅有的差异中 **94.2%** 来自 2 行 `reserveBonus` 而非 `aiExpert` 前瞻 |

> **问题分布统计**：**P0（阻断级）：0 个** ｜ **P1（高优先级）：5 个** ｜ **P2（中优先级）：6 个** ｜ **P3（低优先级）：2 个**

---

## 二、逐项问题详情（P0～P3）

### P0（阻断级）：无

- **公平性核查通过**：逐文件核查了 [aiView.ts](../src/engine/aiView.ts)、[ai.ts](../src/engine/ai.ts)、[aiAdvanced.ts](../src/engine/aiAdvanced.ts)、[aiExpert.ts](../src/engine/aiExpert.ts)、[aiRisk.ts](../src/engine/aiRisk.ts)、[aiValue.ts](../src/engine/aiValue.ts)、[aiPersonality.ts](../src/engine/aiPersonality.ts)、[aiDifficulty.ts](../src/engine/aiDifficulty.ts)。全部策略仅消费 `AiView` 快照；他家 `isTingDiscard` 的 `kind` 被脱敏为 `null`（[aiView.ts#L31-L35](../src/engine/aiView.ts#L31-L35)），他家暗杠仅同步桌面公开亮牌种至 `strategyRemaining`（绝不改写 `ruleRemaining`），未暴露 `wall`、`rngState`、`scoreEvents`、他家手牌/听口或未公开响应。
- **核心引擎无回归**：[game.ts](../src/engine/game.ts)、[rules.ts](../src/engine/rules.ts)、[types.ts](../src/engine/types.ts)、[persistence.ts](../src/storage/persistence.ts) 改动精准克制，`evaluateWin` 在 5 处调用均透传 `state.config.rules`，旧档缺省或非法 `aiDifficulty` 统一回退 `'advanced'`；[TableScreen.tsx#L610](../src/ui/screens/TableScreen.tsx#L610) 仅改动一行（“再来一场”透传 `gameState.config` 保留本场难度），未引入非 AI 回归。

---

### P1（高优先级：核心算法缺陷与第 6 项根因）

#### P1-1：`claimRisk` 混入 `dangerPenalty` 并被性格权重二次放大 —— 「进阶档加点包杠房荒庄率偏高」的直接主因

- **涉及位置**：
  - [aiAdvanced.ts#L105-L110](../src/engine/aiAdvanced.ts#L105-L110)
  - [aiRisk.ts#L25-L36](../src/engine/aiRisk.ts#L25-L36)
  - [aiPersonality.ts#L42-L46](../src/engine/aiPersonality.ts#L42-L46)、[aiPersonality.ts#L62-L64](../src/engine/aiPersonality.ts#L62-L64)
- **判断依据**：
  1. `aiAdvanced.ts#L105-L106` 将「点炮风险 `discardDanger`」与「被碰/点明杠风险 `claimRisk`」直接相加，存入同一个 `dangerPenalty` 字段。
  2. `aiPersonality.ts#L43-L45` 中晋商老左对 `dangerPenalty` 再乘一次 `-pressure`（`0.45~1.05`），**即使全场无人报听（`threats === 0`）也会触发**。在加点包杠房，一张未见生张字牌（10 点）的 `claimRisk` 为 `7.5~11.0`，叠加老左二次惩罚后总扣分高达 **`12~22.5` 分**；同时白掌柜在 [aiPersonality.ts#L63](../src/engine/aiPersonality.ts#L63) 用 `risk > 8` 拦截碰牌，也会在无威胁时被高点 `claimRisk` 误伤（虽然实测在 77 次无威胁碰牌中仅拦截 1 次 / `1.3%`，但口径仍不正确）。
  3. **实测证据（种子 `991000+`，加点包杠房 120 局）**：无人报听阶段，老左因 `claimRisk` 混入 `dangerPenalty` 被额外二次扣分 **879 次（场均 7.3 次）**。进阶档因此在早中盘被迫捂住孤张高点牌、提前打光低点安全牌；进入中后盘他家报听后反而无安牌可拆、进听变慢。在种子 `980000+`（300 局）中，加点包杠房三席局均报听人数：进阶仅 **`1.54`** vs 高手 **`1.68`**，直接推高荒庄率。
  4. **为何高手荒庄反而更低（C6：`14.36%` vs 进阶 `17.60%`）**：高手独有的 `reserveBonus`（[aiAdvanced.ts#L108-L109](../src/engine/aiAdvanced.ts#L108-L109)，无人报听时单张字牌 `+8`、6～9 点 `+6`）**恰好在数值上抵消了早盘 `claimRisk`（`-7.5`）**，相当于意外修复了早盘死捂生张的副作用。
- **修复建议**：
  - 将 `discardDanger`（点炮风险）与 `claimRisk`（被碰/明杠风险）拆分为两个独立字段；
  - `aiPersonality.ts` 中老左的防守倍率与白掌柜的 `risk > 8` 门槛**仅作用于 `discardDanger`**（或为 `claimRisk` 单独设较低系数），不在 `threats === 0` 时对正常出牌做翻倍压制；
  - 将早盘适当处理孤张高点牌的策略与 `claimRisk` 权重独立解耦，不再依赖高手专属的 `reserveBonus` 间接抵消。

#### P1-2：高手 vs 进阶实际差距偏窄且失真 —— 94.2% 的差异来自 2 行启发式，而非 `aiExpert` 前瞻

- **涉及位置**：
  - [aiAdvanced.ts#L95](../src/engine/aiAdvanced.ts#L95)、[aiAdvanced.ts#L108-L109](../src/engine/aiAdvanced.ts#L108-L109)
  - [aiExpert.ts#L34-L56](../src/engine/aiExpert.ts#L34-L56)
- **判断依据**：
  1. **实测证据（种子 `991000+`，加点包杠房 120 局，共 `4,119` 次非听主动出牌）**逐手对比 `advanced` 与 `expert`：
     - **完全一致率：`92.11%`**（仅 **`325`** 次不同，占 **`7.89%`**）；
     - 在这 `325` 次差异中：**`306` 次（94.2%）伴随 `reserveBonus`**；
     - 高手核心模块 `aiExpert.ts` 的 `priceNextWait`（后续听口估值）仅涉及 **`27` 次（0.66%）**；
     - 清一色副露危险加权仅涉及 **`11` 次（0.27%）**。
     *(注：部分决策同时触发多项特征，故各项计数之和略大于 325。)*
  2. `aiExpert.ts#L34` 将 `MAX_PATH_BONUS` 限制为 `18`，且再乘以 `Math.min(1, tingCopies / 10)`，面对 `progressScore` 中 `-125 * steps` 和 `speed`（上限 `108`）权重过轻，绝大多数 1 向听局面难以改变排序；且 `refineDiscards` 只覆盖 `steps === 1`（`tingDraws.length > 0`），对 2 向听及以上做牌路径完全不生效。
  3. **实测直接对抗（种子 `980000～980299`，每房 300 局、四席轮换，「1 高手直面 3 进阶」）**：

     | 房间 | 三席荒庄率（旧 / 进阶 / 高手） | 高手直面 3 进阶局均净分 | 95% 置信区间 |
     | --- | --- | ---: | --- |
     | 翻倍（N=300） | `12.33%` / `15.33%` (+3.00pp) / `13.67%` (+1.33pp) | **`+0.828`** | `[-0.516, +2.180]` |
     | 加点包杠（N=300） | `12.33%` / `16.00%` (+3.67pp) / `16.33%` (+4.00pp) | **`+0.626`** | `[-0.735, +2.000]` |

     高手相对进阶确实略强，但优势不足 1 分/局（300 局样本下 CI 均跨零），真人对局中较难明显感知两档差异。
- **修复建议**：
  - 高手档应真正通过信息利用与前瞻深度拉开差距：补充全局过水安全牌识别（见 P1-3）、按各家牌河与报听时机做更细腻的读牌防守、适当提升 `priceNextWait` 权重或统一到预期净分量纲，并扩展 1～2 向听大牌与宽听路径比较，而不是主要依赖一条 `reserveBonus` 撑起档位差。

#### P1-3：未实现方案 D 约定的「全局公开弃牌次序」，AI 对第三人打过的安全现物失明（易被真人利用）

- **涉及位置**：
  - [aiRisk.ts#L67-L68](../src/engine/aiRisk.ts#L67-L68)
  - [aiView.ts#L31-L35](../src/engine/aiView.ts#L31-L35)
- **判断依据**：
  - 方案 D 第 4.1 节明确要求：“要判断某张牌是否在某家报听后安全打过，需记录公开事件次序”。但当前代码仅判断 `p.discards.some((d, i) => i > since && d.kind === kind)`，即**只认识报听者自己摸打过的牌**。
  - 若下家报听后，上家刚打出「九万」且下家未胡，真人玩家能立刻判断「九万」为极安全的过水熟张；但包括高手在内的全部 AI 仍将其视为 100% 满危险牌，导致不跟熟张、反而拆搭或打出真生张。
- **修复建议**：
  - 在 `DiscardRecord` 中增加单调递增公开序号 `turnSeq`（或维护公开弃牌时间线，同样对非本席的 `isTingDiscard` 隐藏 `kind`）；
  - `discardDanger` 对「某席报听 `tingTurnSeq` 之后、被任意一家公开打出且未触发该席胡牌」的牌给予显著降险（考虑到过胡可能性，保留极低残余系数而非绝对 0）。

#### P1-4：报听评分与进张评分量纲错位，`advancedClaim` 中“碰后立即报听”可能输给“1 向听放过”或“未听明杠”

- **涉及位置**：
  - [aiAdvanced.ts#L87-L92](../src/engine/aiAdvanced.ts#L87-L92)（`compareDiscards` 报听分支用 `1× valueWaits.score`）
  - [aiAdvanced.ts#L146](../src/engine/aiAdvanced.ts#L146)、[aiAdvanced.ts#L157](../src/engine/aiAdvanced.ts#L157)（`kongChoice` / `lockedValue` 用 `8× valueWaits.score`）
  - [aiAdvanced.ts#L219-L227](../src/engine/aiAdvanced.ts#L219-L227)（`advancedClaim` 直接跨量纲比较）
  - [aiPersonality.ts#L50](../src/engine/aiPersonality.ts#L50)、[aiPersonality.ts#L58](../src/engine/aiPersonality.ts#L58)
- **判断依据**：
  - `compareDiscards` 的报听分支（`steps = 0`）直接把 `valueWaits.score`（典型值约 `2~25`）当作 `score`。
  - 而在 `advancedClaim` 中，它被直接拿去与 `pass`（`progressScore = -125*steps + speed(≤108) + routeBonus + pathBonus(≤18)`）以及 `exposed_kong`（`progressScore + kongGain*1.9 + 8`）比较：当 `pass` 是 1 向听高进张叠加高加点路线（如 `-125 + 80 + 50 + 15 = +20`），或 `exposed_kong` 是未听高点杠（如 `-125 + 70 + 15 + 57 + 8 = +25`）时，它们会在数值上直接压过「碰后立即宽听」（如 `12 - 5 = +7`），破坏 `steps=0` 优先于 `steps=1` 的尺度约定。
  - 同时 `aiPersonality.ts#L50` 与 `#L58` 对 `steps === 0` 的 `styleDelta` 未区分 `1×`（报听扣牌/碰听）与 `8×`（听后杠），导致同一性格偏置在两类动作中的实际权重相差 8 倍。
- **修复建议**：
  - 统一 `steps === 0` 的基础量纲（例如 `compareDiscards` 报听分支统一乘 `8`，或将全动作统一换算到同一预期净分量纲），然后重新校准 `openCost`、`preserve` 和 `styleDelta` 系数。

#### P1-5：补杠的抢杠胡风险建模失准（未听低估约 3 倍，已听仍按一包三公式硬乘 `0.18`）

- **涉及位置**：
  - [aiAdvanced.ts#L137](../src/engine/aiAdvanced.ts#L137)、[aiAdvanced.ts#L145-L146](../src/engine/aiAdvanced.ts#L145-L146)
  - [aiRisk.ts#L74](../src/engine/aiRisk.ts#L74)
- **判断依据**：
  1. 未报听评估 `added_kong` 时，`aiAdvanced.ts#L137` 写死 `danger(kind, 1, ctx)`（即强制 `steps = 1`、`pressure = 22`），即使自己当前仍处于 2～3 向听（本应 `pressure = 65`），导致未听补杠被抢杠一包三的风险被低估约 3 倍。
  2. 已报听评估 `added_kong` 时，按规则被抢杠胡只需支付**单份**（非一包三，见 [scoring.ts#L120](../src/engine/scoring.ts#L120)），但 `discardDanger` 第 74 行仍写死 `points * 3 + dealerCost`，第 145 行再硬乘魔数 `* 0.18`，且未区分抢杠者是否为庄家。
- **修复建议**：
  - 未听补杠时传入真实 `progress.steps`；
  - `discardDanger` 根据 `view.self.isTing` 区分损失基数：未听按三份 + `exposure`（一包三），已听按单份 `points + (self/threat 为庄 ? 5 : 0)`，移除 `* 0.18` 魔数。

---

### P2（中优先级：策略弱点、统计局限与工程体验）

#### P2-1：`shapeThreat` 在 `1.2` 过早截断 + 绝张字牌危险分偏高（易被真人利用的防守弱点）

- **涉及位置**：[aiRisk.ts#L39-L54](../src/engine/aiRisk.ts#L39-L54)
- **判断依据**：
  - 对数牌 `6/7/8`，只要有 2～3 张未知、`runs` 为 2～3，`0.12 + 0.23*copies + 0.3*runs` 都会超过 `1.2` 并被 `Math.min(1.2, ...)` 截平，丧失“中张 6/7 顺子通道多于 8”的区分，反而因为 `points` 更高导致 AI 误判 `8` 比 `6/7` 更危险。
  - 对字牌（`rank === 0`），当 `remaining[kind] === 0`（如手握第 4 张绝张字牌）时，对手不可能对倒/单吊/七对胡该牌，几乎仅剩极罕见的十三幺可能，但公式仍给出 `0.12` 基础威胁。
- **修复建议**：移除硬截断或改用平滑饱和曲线（如 `1 - Math.exp(...)`）；对 `rank === 0 && copies === 0` 将基础威胁降至近零（例如 `0.01`，仅在存在十三幺线索时适度保留）。

#### P2-2：实验与统计推断的 4 项局限（含进阶复核置信区间验算）

- **涉及位置**：[ai-acceptance.mjs](../scripts/ai-acceptance.mjs)、[山西扣点麻将_AI对手升级_C6验收.md](./山西扣点麻将_AI对手升级_C6验收.md)
- **判断依据**：
  1. **进阶复核未报告 95% 置信区间**：`C6验收.md` 中 `940000` 复核（N=10,000）仅报点估计 `+4.37pp`。依据文中配对分歧数（`oldOnly = 890`, `newOnly = 1,327`）计算配对标准误 `SE ≈ 0.469%`，**95% CI 为 `[+3.45pp, +5.29pp]`**，上限仍越过 `+5.00pp` 红线，说明进阶档在加点包杠房的荒庄控制尚未完全站稳安全线内。
  2. **缺少「档位间直接对抗」验收**：主验收的 `expert - advanced` 与 `advanced - casual` 全部通过「各自打 3 旧版 AI」间接相减得出。旧版一包三率高达 `7.25%`，优化容易偏向“吃旧版失误”，不完全等价于对强对手或真人的强度差。
  3. **多开关混杂 & 单局连庄失测**：两套房规同时切换了计分模式、庄家连庄、听前包杠三项，无法归因单项规则影响；且单局独立起局下 `allowDealerStreak` 不会实际触发，连庄长期效应仅在 600 局计时脚本里做过基础观测。
  4. **白掌柜单席增益明显偏弱**：`C6验收.md` 分席表显示老左 `+3.363`、玉兰 `+3.256`，而白掌柜仅 **`+1.773`**（胡牌率增幅亦最小，仅 `+1.36pp`），说明当前进攻人设的抢碰加成（[aiPersonality.ts#L59-L68](../src/engine/aiPersonality.ts#L59-L68)）在牺牲门清与防守后回报率偏低。
- **修复建议**：修复 P1-1 后，对进阶包杠房复核同时报告荒庄增幅的 95% CI（建议上限 ≤ `5pp`）；在验收脚本中补充「1 高手 vs 3 进阶」直接对抗基准；复盘并微调白掌柜的非听抢碰条件（优先在明显缩短向听或大幅增宽听口时给正加成）。

#### P2-3：未听末盘开杠漏算既有正杠分清零代价（`endCost`）

- **涉及位置**：[aiAdvanced.ts#L144](../src/engine/aiAdvanced.ts#L144) vs [aiAdvanced.ts#L148-L149](../src/engine/aiAdvanced.ts#L148-L149)
- **判断依据**：已报听分支在 `afterDraws === 0` 时扣除了 `endCost = Math.max(0, exposure.pending)`（避免烧光牌墙触发荒庄把已赚杠分清零）；但**未报听分支**仅写死 `-10`。若 AI 未听、已握有 `+60` 暗杠分且剩 1～2 张正常摸牌，开杠会耗尽牌墙并极大概率荒庄，损失 60 分却只按 `-10` 估值。
- **修复建议**：在 `!self.isTing` 分支同步扣除 `endCost`（并考虑未听无法在补摸上直接自摸胡牌，迫近荒庄时应更保守）。

#### P2-4：对局内与「继续游戏」入口均无法查看当前牌局的 AI 难度

- **涉及位置**：[RoomConfigModal.tsx](../src/ui/components/RoomConfigModal.tsx)、[LobbyScreen.tsx](../src/ui/screens/LobbyScreen.tsx)、[TableScreen.tsx](../src/ui/screens/TableScreen.tsx)
- **判断依据**：Codex 严格遵守了此前 `RoomConfigModal` 只展示 3 项房规的约束，未擅自改动该弹窗。但现在新开局支持三档难度，且续局独立保留原场难度（不受大厅偏好影响），导致玩家续局或打到一半时无法得知当前房间是休闲、进阶还是高手。
- **修复建议**：暂勿擅改，待产品确认后再决定是否在 `RoomConfigModal` 或 `LobbyScreen`「继续游戏」副标题补充当前难度展示。

#### P2-5：`advancedClaim` 碰牌分支对 `expert` 同步执行全量前瞻，长尾峰值略超 8ms 且不利于阶段 D 复用

- **涉及位置**：[aiAdvanced.ts#L219](../src/engine/aiAdvanced.ts#L219)、[aiExpert.ts#L47-L56](../src/engine/aiExpert.ts#L47-L56)
- **判断依据**：碰牌响应时调用 `compareDiscards`，对高手档最多再嵌套触发 3 次 `priceNextWait`（`nextWaitValue → bestTingAfterDraw → valueWaits → evaluateWin`），叠加 `pass` 分支的 `priceNextWait`。当前 Chrome 四倍降速 P95 `2.30ms` 体感流畅，但已出现 `9ms` 峰值（Node 100 局中 `35` 次 > `8ms`）；若阶段 D（大师档）在推演 rollout 中直接复用当前函数，将成为明显性能瓶颈。
- **修复建议**：阶段 C 暂无需为此阻断发布；进入阶段 D 前将单次决策内的 `analyzeProgress` / `valueWaits` 拆分为轻量 rollout 路径并增加本手局部缓存。

#### P2-6：未听阶段「有合法报听」时一刀切禁用暗杠/补杠

- **涉及位置**：[aiAdvanced.ts#L175](../src/engine/aiAdvanced.ts#L175)
- **判断依据**：`if (ctx.features.melds && !legal.tingDiscardOptions.length)` 符合方案 D 首版「能听先听」约定，但在手里已有 4 张安全暗杠（`+60` 分且补摸后几乎必听）时完全不评估开杠收益，实局中略显僵硬。
- **修复建议**：保持阶段 C 验收口径不变，可作为后续高手/大师档的可选增强（仅当暗杠不破听或收益远高于立即报听时纳入比较）。

---

### P3（低优先级：代码整洁度）

1. **P3-1 抢杠胡 UI 调用路径未统一**：[useMahjongController.ts#L886](../src/ui/hooks/useMahjongController.ts#L886) 在 `awaiting_rob_kong` 中直接硬编码 `submitClaimDecision(next, s, { type: 'hu' })`，未走 `chooseAiClaimAction(next, s, opponentAi(next))`。当前全档必胡行为一致，但后续若接入调试日志或决策统计会漏记抢杠决策，建议统一调用入口。
2. **P3-2 `advancedClaim` 双重 `rankChoices` 减回 `styleDelta` 耦合较隐晦**：[aiAdvanced.ts#L219-L227](../src/engine/aiAdvanced.ts#L219-L227) 先调一次 `rankChoices` 选碰后舍牌，再减去 `styleDelta` 后送入外层 `rankChoices` 重算，阅读和调权时容易踩坑；建议拆分为“基础评估选碰后舍牌”与“动作层统一套用角色偏置”。

---

## 三、建议修复与验收顺序

1. **第一批（最优先）**：修复 **P1-1**（拆分 `claimRisk` 与 `dangerPenalty`，消除无威胁二次放大）+ **P1-3**（补充全局公开弃牌次序，识别第三人过水安全张）。这两项同时直接解决「进阶档加点包杠房荒庄率偏高」和「真人易利用 AI 不跟熟张」两大核心痛点。
2. **第二批（理顺估值与拉大档位差）**：修复 **P1-4**（统一 `steps=0` 与 `steps>=1` 量纲）+ **P1-5**（修正补杠抢杠风险建模）+ **P2-1**（`shapeThreat` 平滑饱和 & 绝张字牌）+ **P2-3**（未听末盘 `endCost`），并强化高手档 `priceNextWait` 与读牌优势（**P1-2**），微调白掌柜抢碰门槛（**P2-2**）。随后用「1 高手 vs 3 进阶」直接对抗 + 进阶包杠房荒庄增幅 95% CI（要求上限 ≤ `5pp`）做一次独立新种子复验。
3. **第三批（代码收尾与待确认项）**：清理 **P3-1 / P3-2**；**P2-4**（是否展示当前难度）待产品确认后再按需补充。
