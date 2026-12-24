import { describe, expect, it } from 'vitest';
import { response, table } from './aiFixtures.ts';
import { analyzeProgress } from '../src/engine/aiEfficiency.ts';
import { normalDrawsAfterKong, type RankedChoice } from '../src/engine/aiAdvanced.ts';
import { routeValue } from '../src/engine/aiValue.ts';
import { claimRisk, discardDanger, kongExposure } from '../src/engine/aiRisk.ts';
import {
  applyTurnAction, chooseAiClaimAction, chooseAiTurnAction, createAiView, createMatch, getLegalTurnActions,
  runFullRoundWithAi, startNextRound,
  getTingAnalysis, getTingDiscardOptions, THIRTEEN_ORPHAN_KINDS, tileKindOf,
  type GameState, type Meld,
} from '../src/engine/index.ts';

function counts(kinds: number[]) {
  const c = Array<number>(34).fill(0);
  for (const k of kinds) c[k]!++;
  return c;
}

const threeSets = [9, 10, 11, 18, 19, 20, 15, 16, 17];

describe('扣点进张', () => {
  it('穷举核对下一摸的合法报听与未知张数，每种摸牌只算一次', () => {
    const hands: [number[], Meld[]][] = [
      [[...threeSets, 3, 4, 28, 33], []],
      [[...threeSets, 1, 2, 28, 28], []],
      [[...threeSets, 6, 7, 27, 27], []],
      [[0, 0, 4, 4, 10, 10, 14, 14, 16, 16, 18, 27, 31], []],
      [[...THIRTEEN_ORPHAN_KINDS.slice(1), 33], []],
      [[9, 10, 11, 18, 19, 20, 3, 4, 28, 33], [{ type: 'pong', kind: 0, fromSeat: 2, tileIds: [] }]],
    ];
    for (const [hand, melds] of hands) {
      const c = counts(hand);
      const rules = c.map(n => 4 - n);
      if (melds.length) rules[0] = 1;
      const visible = rules.slice();
      visible[5] = 0;
      const expected: number[] = [];
      let live = 0;
      for (let k = 0; k < 34; k++) {
        if (!visible[k]) continue;
        const next = c.slice(), rem = rules.slice();
        next[k]!++;
        rem[k]!--;
        const options = getTingDiscardOptions(next, melds, rem);
        if (options.length) expected.push(k);
        if (options.some(o => o.analysis.discardWaits.some(w => visible[w]! > Number(w === k)))) live += visible[k]!;
      }
      const before = structuredClone({ c, rules, visible, melds });
      const result = analyzeProgress(c, melds, { ruleRemaining: rules, strategyRemaining: visible });
      expect(result.tingDraws, hand.join(',')).toEqual(expected);
      expect(result.tingCopies).toBe(expected.reduce((sum, k) => sum + visible[k]!, 0));
      expect(result.liveTingCopies).toBe(live);
      expect({ c, rules, visible, melds }).toEqual(before);
    }
  });

  it('最后一张高点被摸走后不能再用它满足报听门槛', () => {
    const c = counts([...threeSets, 3, 4, 28, 28]);
    const rem = counts([5]);
    const progress = analyzeProgress(c, [], { ruleRemaining: rem, strategyRemaining: rem });
    expect(progress.tingDraws).toEqual([]);
    expect(progress.steps).toBe(2);
  });

  it('十三幺会计算手中没有、与现有牌不相邻的字牌', () => {
    const c = counts([...THIRTEEN_ORPHAN_KINDS.filter(k => k !== 33), 27]);
    const rem = c.map(n => 4 - n);
    const result = analyzeProgress(c, [], { ruleRemaining: rem, strategyRemaining: rem });
    expect(result.improving).toBe(4);
  });
});


function turn(g: GameState) {
  let ranked: RankedChoice[] = [];
  const action = chooseAiTurnAction(g, 0, { strategy: 'advanced', onDecision: l => { ranked = l.candidates; } });
  const kind = action.type === 'discard' ? tileKindOf(action.tileId) : undefined;
  return { action, kind, ranked };
}

describe('听口、牌型与房规', () => {
  it('暗杠只降低听口估值，不限制扣牌。高点口已被暗杠时仍可保留三万自摸', () => {
    const g = table([...threeSets, 3, 4, 4, 27, 27], 5);
    const before = structuredClone(g);
    const { action, kind, ranked } = turn(g);
    expect(action).toMatchObject({ declareTing: true });
    expect(kind).toBe(3);
    expect(ranked.find(c => c.kind === 4)).toMatchObject({ ronCopies: 0, liveCopies: 4 });
    expect(ranked[0]).toMatchObject({ ronCopies: 2, liveCopies: 4 });
    expect(g).toEqual(before);
    const single = table([...threeSets, 3, 4, 27, 27, 33], 5);
    expect(turn(single).action).toMatchObject({ declareTing: true });
  });

  it('同一手牌，翻倍制优先宽听，加点制七小对 +80 改听高收益口', () => {
    const g = table([2, 3, 3, 4, 4, 5, 6, 6, 7, 7, 8, 8, 27, 27]);
    const legal = getLegalTurnActions(g, 0);
    expect(turn(g).kind).toBe(8);
    g.config.rules.scoringMode = 'additive';
    g.config.rules.additiveBonuses.sevenPairs = 80;
    expect(turn(g).kind).toBe(2);
    expect(getLegalTurnActions(g, 0)).toEqual(legal);
    const old = turn(g).ranked[0]!.score;
    g.dealerSeat = g.dealerSeat === 0 ? 1 : 0;
    expect(turn(g).ranked[0]!.score).not.toBe(old);
  });

  it('做龙按不同数字计数，缺张耗尽或已有两副露时及时放弃', () => {
    const v = createAiView(table([...threeSets, 3, 4, 27, 27, 33]), 0);
    const hand = counts([0, 1, 2, 3, 4, 5, 9, 9, 10, 12, 19, 21, 27]);
    const pong: Meld = { type: 'pong', kind: 18, fromSeat: 1, tileIds: [] };
    expect(routeValue(hand, [], v).straight).toBeGreaterThan(0);
    expect(routeValue(counts([0, 0, 1, 1, 2, 2]), [], v).straight).toBe(0);
    expect(routeValue(hand, [pong, { ...pong, kind: 19 }], v).straight).toBe(0);
    v.strategyRemaining[7] = 0;
    expect(routeValue(hand, [], v).straight).toBe(0);
  });

  it('清一色检查副露花色，七对和十三幺要求没有副露', () => {
    const v = createAiView(table([...threeSets, 3, 4, 27, 27, 33]), 0);
    const hand = counts([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 6, 9, 11]);
    const off: Meld = { type: 'pong', kind: 17, fromSeat: 2, tileIds: [] };
    expect(routeValue(hand, [], v).flush).toBeGreaterThan(0);
    expect(routeValue(hand, [], v).pairs).toBeGreaterThan(0);
    expect(routeValue(hand, [off], v)).toMatchObject({ flush: 0, pairs: 0 });
    const orphans = counts(THIRTEEN_ORPHAN_KINDS.slice(0, 11));
    expect(routeValue(orphans, [], v).orphans).toBeGreaterThan(0);
    expect(routeValue(orphans, [off], v).orphans).toBe(0);
    v.strategyRemaining[33] = 0;
    expect(routeValue(orphans, [], v).orphans).toBe(0);
  });
});

describe('未听防守', () => {
  it('低点牌不直接点炮，另见一张排除点明杠，另见两张排除碰', () => {
    const v = createAiView(table([...threeSets, 3, 4, 27, 27, 33]), 0);
    v.rules.baoExposedKongBeforeTing = true;
    v.players[2]!.isTing = true;
    expect(discardDanger(4, 3, v, 60)).toBe(0);
    expect(claimRisk(4, v)).toMatchObject({ canPong: true, canKong: true, liable: true });
    v.strategyRemaining[4] = 2;
    expect(claimRisk(4, v)).toMatchObject({ canPong: true, canKong: false, liable: false });
    v.strategyRemaining[4] = 1;
    expect(claimRisk(4, v).penalty).toBe(0);
  });

  it('进阶和高手按剩余摸牌机会区分早晚，点杠始终比不包杠更贵', () => {
    const v = createAiView(table([...threeSets, 3, 4, 27, 27, 33]), 0);
    v.rules.baoExposedKongBeforeTing = true;
    v.normalDraws = 29;
    const normal = claimRisk(4, v).penalty;
    const early = claimRisk(4, v, true).penalty;
    v.normalDraws = 28;
    expect(claimRisk(4, v, true).penalty).toBeGreaterThan(early);
    expect(claimRisk(4, v).penalty).toBe(normal);
    v.rules.baoExposedKongBeforeTing = false;
    expect(claimRisk(4, v, true).penalty).toBeLessThan(early);
    expect(claimRisk(4, v, true)).toEqual(claimRisk(4, v));
    v.rules.baoExposedKongBeforeTing = true;
    v.strategyRemaining[4] = 2;
    expect(claimRisk(4, v, true)).toEqual(claimRisk(4, v));
  });

  it('本人东风暗杠和别家五万暗杠，杠分落差 80 只影响风险权重', () => {
    const v = createAiView(table([...threeSets, 3, 5, 28, 28, 33], 4), 0);
    v.players[0]!.melds.push({ type: 'concealed_kong', kind: 27, fromSeat: null });
    v.players[2]!.isTing = true;
    const risk = kongExposure(v);
    expect(risk).toEqual({ pending: 50, loss: 80 });
    v.strategyRemaining[26] = 0;
    const initial = discardDanger(26, 2, v, 0);
    expect(initial).toBeGreaterThan(0);
    expect(discardDanger(26, 2, v, risk.loss)).toBeGreaterThan(initial);
    v.normalDraws = 15;
    expect(discardDanger(26, 2, v, 0)).toBeGreaterThan(initial);
  });
});


function claim(g: GameState) {
  let ranked: RankedChoice[] = [];
  const action = chooseAiClaimAction(g, 0, { strategy: 'advanced', onDecision: l => { ranked = l.candidates; } });
  return { action, ranked };
}

describe('碰杠取舍', () => {
  it('五对遇七筒，比较碰后扣九万抢听与保留七对', () => {
    const hand = [0, 0, 1, 1, 2, 2, 8, 15, 15, 16, 16, 23, 24];
    const g = table(hand);
    response(g, 15, 'pong');
    const before = structuredClone(g);
    expect(claim(g).action.type).toBe('pong');
    expect(claim(g).ranked[0]).toMatchObject({ afterPongDiscard: 8, discardWaits: [25] });
    expect(g).toEqual(before);

    // 只剩一张八条，五条已被暗杠，自定义七对 +80。
    const narrow = table(hand, 22);
    narrow.config.rules.scoringMode = 'additive';
    narrow.config.rules.additiveBonuses.sevenPairs = 80;
    for (let i = 0; i < 3; i++) {
      const id = narrow.wall.splice(narrow.wall.findIndex(t => tileKindOf(t) === 25), 1)[0]!;
      narrow.players[i]!.discards.push({ tileId: id, kind: 25, isTingDiscard: false, claimed: false });
    }
    response(narrow, 15, 'pong');
    expect(claim(narrow).ranked.find(c => c.action === 'pong')?.liveCopies).toBe(1);
    expect(claim(narrow).action.type).toBe('pass');
  });

  it('合法但从五七八条缩成单七条，允许放过明杠和暗杠', () => {
    const hand = [0, 1, 2, 3, 4, 5, 15, 16, 17, 23, 23, 23, 24];
    const waits = getTingAnalysis(counts(hand), []);
    const g = table([...hand, 23]);
    g.players[0].isTing = true;
    g.players[0].tingAnalysis = waits;
    expect(getLegalTurnActions(g, 0).canConcealedKongKinds).toContain(23);
    expect(turn(g).action.type).toBe('ting_auto_pass');
    const other = table(hand);
    other.players[0].isTing = true;
    other.players[0].tingAnalysis = waits;
    response(other, 23, 'exposed_kong');
    expect(claim(other).action.type).toBe('pass');
  });

  it('补杠只对现有碰牌升级，保留原结构且杠分有价值时可以杠', () => {
    const g = table([9, 10, 11, 18, 19, 20, 3, 4, 28, 28, 27]);
    const p = g.players[0];
    p.drawnTileId = p.hand.at(-1)!;
    p.melds = [{ type: 'pong', kind: 27, fromSeat: 2, tileIds: [109, 110, 111] }];
    g.wall = g.wall.filter(id => tileKindOf(id) !== 27);
    p.isTing = true;
    p.tingAnalysis = getTingAnalysis(counts([9, 10, 11, 18, 19, 20, 3, 4, 28, 28]), p.melds);
    const before = structuredClone(g);
    expect(turn(g).action).toMatchObject({ type: 'added_kong', kind: 27 });
    expect(g).toEqual(before);
  });

  it('杠后可摸数按尾摸奇偶变化，正常摸牌归零仍可能补摸自胡', () => {
    for (const left of [1, 2]) {
      expect(normalDrawsAfterKong(left, 0)).toBe(0);
      expect(normalDrawsAfterKong(left, 1)).toBe(left);
    }
    const hand = [9, 10, 11, 18, 19, 20, 3, 4, 28, 28, 31, 31, 31];
    const g = table([...hand, 31]);
    g.players[0].isTing = true;
    g.players[0].tingAnalysis = getTingAnalysis(counts(hand), []);
    const pool = g.players.find(p => p.hand.some(id => tileKindOf(id) === 5))?.hand ?? g.wall;
    const six = pool.findIndex(id => tileKindOf(id) === 5);
    expect(six).toBeGreaterThanOrEqual(0);
    [g.wall[14], pool[six]] = [pool[six]!, g.wall[14]!];
    g.wall.length = 15;
    expect(turn(g).ranked.find(c => c.action === 'concealed_kong')?.afterDraws).toBe(0);
    const decision = turn(g).action;
    expect(decision.type).toBe('concealed_kong');
    applyTurnAction(g, 0, decision);
    expect(g.roundResult).toMatchObject({ outcome: 'hu', winnerSeat: 0, winTile: 5, isSelfDraw: true });
  });
});

describe('阶段 B 整局回归', () => {
  it.each(['multiplier', 'additive'] as const)('%s 逐步推进时所有动作合法，结算零和', mode => {
    const state = createMatch({
      seed: 91170, humanSeat: null, targetCircles: null, autoStepTing: false,
      rules: { scoringMode: mode, baoExposedKongBeforeTing: mode === 'additive' },
    });
    for (let i = 0; i < 20; i++) {
      if (i) startNextRound(state);
      runFullRoundWithAi(state, 1000, {
        strategy: 'advanced',
        onDecision: log => {
          if (log.candidates.some(c => !Number.isFinite(c.score))) throw Error('无效的候选评分');
          if (log.action === 'discard' && !log.declareTing) {
            expect(getLegalTurnActions(state, log.seat).tingDiscardOptions).toHaveLength(0);
          }
        },
      });
      expect(state.phase).toBe('round_over');
      expect(state.roundResult?.totalRoundDeltas.reduce((a, b) => a + b, 0)).toBe(0);
    }
  }, 20000);
});
