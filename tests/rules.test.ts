import { describe, expect, it } from 'vitest';
import {
  canKongAfterTing,
  canWinByDiscard,
  canWinBySelfDraw,
  evaluateWin,
  getTilePoints,
  getTingAnalysis,
  getTingDiscardOptions,
} from '../src/engine/index.ts';
import type { Meld, TileKind } from '../src/engine/index.ts';

function countsFromKinds(kinds: TileKind[]): number[] {
  const c = new Array<number>(34).fill(0);
  for (const k of kinds) {
    c[k] = (c[k] ?? 0) + 1;
  }
  return c;
}

// 辅助：万 0..8, 筒 9..17, 条 18..26, 东27 南28 西29 北30 中31 发32 白33
const W = (n: number) => n - 1;
const P = (n: number) => 9 + n - 1;
const S = (n: number) => 18 + n - 1;
const EAST = 27;
const SOUTH = 28;
const WEST = 29;
const NORTH = 30;
const ZHONG = 31;
const FA = 32;
const BAI = 33;

describe('扣点牌张与点数门槛', () => {
  it('数牌按 1-9 计点，所有字牌按 10 点计算', () => {
    expect(getTilePoints(W(1))).toBe(1);
    expect(getTilePoints(P(5))).toBe(5);
    expect(getTilePoints(S(9))).toBe(9);
    for (const h of [EAST, SOUTH, WEST, NORTH, ZHONG, FA, BAI]) {
      expect(getTilePoints(h)).toBe(10);
    }
  });

  it('1/2 点禁胡，3/4/5 点仅自摸，6-9 及字牌可点炮也可自摸', () => {
    for (const low of [W(1), W(2), P(1), P(2), S(1), S(2)]) {
      expect(canWinBySelfDraw(low)).toBe(false);
      expect(canWinByDiscard(low)).toBe(false);
    }
    for (const mid of [W(3), W(4), W(5), P(3), S(5)]) {
      expect(canWinBySelfDraw(mid)).toBe(true);
      expect(canWinByDiscard(mid)).toBe(false);
    }
    for (const high of [W(6), P(9), S(6), EAST, ZHONG, BAI]) {
      expect(canWinBySelfDraw(high)).toBe(true);
      expect(canWinByDiscard(high)).toBe(true);
    }
  });
});

describe('牌型判定与倍率乘算', () => {
  it('平胡 ×1，且严格遵循 1/2 禁胡与 3-5 仅自摸', () => {
    const hand = countsFromKinds([
      W(1), W(2), W(3),
      P(4), P(5), P(6),
      S(7), S(8), S(9),
      EAST, EAST, EAST,
      S(4), S(4),
    ]);
    expect(evaluateWin(hand, [], S(4), false)).toBeNull();
    const selfWin = evaluateWin(hand, [], S(4), true);
    expect(selfWin?.patterns).toEqual(['ping_hu']);
    expect(selfWin?.multiplier).toBe(1);

    const handLow = countsFromKinds([
      W(1), W(2), W(3),
      P(4), P(5), P(6),
      S(7), S(8), S(9),
      EAST, EAST, EAST,
      W(2), W(2),
    ]);
    expect(evaluateWin(handLow, [], W(2), true)).toBeNull();
    expect(evaluateWin(handLow, [], W(2), false)).toBeNull();
  });

  it('清一色 ×2、一条龙 ×2、清一色一条龙 ×4', () => {
    // 混色一条龙：1-9条 + 东东东 + 66万 -> ×2
    const mixedStraight = countsFromKinds([
      S(1), S(2), S(3), S(4), S(5), S(6), S(7), S(8), S(9),
      EAST, EAST, EAST,
      W(6), W(6),
    ]);
    const res1 = evaluateWin(mixedStraight, [], W(6), false);
    expect(res1?.patterns).toEqual(['pure_straight']);
    expect(res1?.multiplier).toBe(2);

    // 含副露的一条龙：副露碰东风，手牌 1-9条 + 99条 -> 一条龙 ×2（因副露有东风非清一色）
    const meldsWithEast: Meld[] = [
      { type: 'pong', kind: EAST, tileIds: [108, 109, 110], fromSeat: 1 },
    ];
    const hand11 = countsFromKinds([
      S(1), S(2), S(3), S(4), S(5), S(6), S(7), S(8), S(9),
      S(9), S(9),
    ]);
    const res1b = evaluateWin(hand11, meldsWithEast, S(9), false);
    expect(res1b?.patterns).toEqual(['pure_straight']);
    expect(res1b?.multiplier).toBe(2);

    // 清一色一条龙：1-9条 + 789条 + 66条 -> ×4
    const pureStraight = countsFromKinds([
      S(1), S(2), S(3), S(4), S(5), S(6), S(7), S(8), S(9),
      S(7), S(8), S(9),
      S(6), S(6),
    ]);
    const res2 = evaluateWin(pureStraight, [], S(6), true);
    expect(res2?.patterns).toContain('pure_suit');
    expect(res2?.patterns).toContain('pure_straight');
    expect(res2?.multiplier).toBe(4);
  });

  it('七小对 ×2、豪华 ×4、双豪华 ×8、三豪华 ×12 及清一色叠加', () => {
    // 普通七小对 ×2
    const sp = countsFromKinds([
      W(1), W(1), W(3), W(3), P(2), P(2), P(8), P(8),
      S(4), S(4), S(9), S(9), EAST, EAST,
    ]);
    expect(evaluateWin(sp, [], EAST, false)?.multiplier).toBe(2);

    // 豪华七对 ×4（不叠加七小对×2）
    const lux = countsFromKinds([
      W(1), W(1), W(1), W(1), P(2), P(2), P(8), P(8),
      S(4), S(4), S(9), S(9), EAST, EAST,
    ]);
    const luxRes = evaluateWin(lux, [], S(9), false);
    expect(luxRes?.patterns).toEqual(['luxury_seven_pairs']);
    expect(luxRes?.multiplier).toBe(4);

    // 双豪华七对 ×8
    const dbl = countsFromKinds([
      W(1), W(1), W(1), W(1), P(2), P(2), P(2), P(2),
      S(4), S(4), S(9), S(9), EAST, EAST,
    ]);
    const dblRes = evaluateWin(dbl, [], S(9), false);
    expect(dblRes?.patterns).toEqual(['double_luxury_seven_pairs']);
    expect(dblRes?.multiplier).toBe(8);

    // 三豪华七对 ×12
    const tri = countsFromKinds([
      W(1), W(1), W(1), W(1), P(2), P(2), P(2), P(2),
      S(4), S(4), S(4), S(4), S(9), S(9),
    ]);
    const triRes = evaluateWin(tri, [], S(9), false);
    expect(triRes?.patterns).toEqual(['triple_luxury_seven_pairs']);
    expect(triRes?.multiplier).toBe(12);

    // 清一色 + 三豪华七对 = ×24
    const pureTri = countsFromKinds([
      W(1), W(1), W(1), W(1), W(3), W(3), W(3), W(3),
      W(5), W(5), W(5), W(5), W(8), W(8),
    ]);
    const pureTriRes = evaluateWin(pureTri, [], W(8), false);
    expect(pureTriRes?.patterns).toEqual(['triple_luxury_seven_pairs', 'pure_suit']);
    expect(pureTriRes?.multiplier).toBe(24);
  });

  it('十三幺 ×4，受点数门槛限制（1点不可胡，9/字牌可胡）且不叠加其他牌型', () => {
    const orphans = countsFromKinds([
      W(1), W(9), P(1), P(9), S(1), S(9),
      EAST, SOUTH, WEST, NORTH, ZHONG, FA, BAI,
      W(1),
    ]);
    // 胡 1 万 -> 1 点禁胡
    expect(evaluateWin(orphans, [], W(1), true)).toBeNull();
    expect(evaluateWin(orphans, [], W(1), false)).toBeNull();

    // 胡白板 -> 10 点可胡，×4
    const orphansBai = countsFromKinds([
      W(1), W(9), P(1), P(9), S(1), S(9),
      EAST, SOUTH, WEST, NORTH, ZHONG, FA, BAI,
      BAI,
    ]);
    const res = evaluateWin(orphansBai, [], BAI, false);
    expect(res?.patterns).toEqual(['thirteen_orphans']);
    expect(res?.multiplier).toBe(4);
    expect(res?.tilePoints).toBe(10);
  });
});

describe('报听门槛与报听后杠严格子集约束', () => {
  it('只有 1-5 点听口不可报听，必须至少含一张 >=6 点有效胡口', () => {
    // 听 1万, 4万（全 <6）
    const handLow = countsFromKinds([
      W(2), W(3),
      P(1), P(2), P(3),
      S(4), S(5), S(6),
      EAST, EAST, EAST,
      S(8), S(8),
    ]);
    const analysisLow = getTingAnalysis(handLow, []);
    expect(analysisLow.structuralWaits).toEqual([W(1), W(4)]);
    expect(analysisLow.selfDrawWaits).toEqual([W(4)]);
    expect(analysisLow.discardWaits).toEqual([]);
    expect(analysisLow.canDeclareTing).toBe(false);

    // 14 张含 1 张废牌，打出后必须有 >=6 才出现在 getTingDiscardOptions
    const hand14 = countsFromKinds([
      W(2), W(3), W(6),
      P(1), P(2), P(3),
      S(4), S(5), S(6),
      EAST, EAST, EAST,
      S(8), S(8),
    ]);
    const opts = getTingDiscardOptions(hand14, []);
    // 打 6万 后只听 1/4万 -> 不允许报听；打 2/3万 后不听
    expect(opts).toEqual([]);
  });

  it('报听后杠允许示例：听 5/8条 带 7条（6667条），杠 6条 后仅剩 7条（⊆原听口且>=6）允许', () => {
    // 手牌 13 张：123万 456万 789筒 6667条 -> 听 5条, 7条, 8条
    const hand13 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5), W(6),
      P(7), P(8), P(9),
      S(6), S(6), S(6), S(7),
    ]);
    const oldAnalysis = getTingAnalysis(hand13, []);
    expect(oldAnalysis.structuralWaits).toEqual([S(5), S(7), S(8)]);
    expect(oldAnalysis.canDeclareTing).toBe(true);

    // 他家打出 6条，明杠
    const exposedRes = canKongAfterTing({
      counts: hand13,
      melds: [],
      oldAnalysis,
      kongType: 'exposed_kong',
      kongKind: S(6),
    });
    expect(exposedRes.allowed).toBe(true);
    expect(exposedRes.nextAnalysis?.structuralWaits).toEqual([S(7)]);
    expect(exposedRes.nextAnalysis?.discardWaits).toEqual([S(7)]);

    // 自己摸到第 4 张 6条，暗杠
    const hand14 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5), W(6),
      P(7), P(8), P(9),
      S(6), S(6), S(6), S(6), S(7),
    ]);
    const concealedRes = canKongAfterTing({
      counts: hand14,
      melds: [],
      oldAnalysis,
      kongType: 'concealed_kong',
      kongKind: S(6),
      drawnKind: S(6),
    });
    expect(concealedRes.allowed).toBe(true);
    expect(concealedRes.nextAnalysis?.structuralWaits).toEqual([S(7)]);
  });

  it('报听后杠禁止示例：听 3/6条 带 5条（4445条），杠 4条 后只剩 5条（无>=6口）禁止', () => {
    // 手牌 13 张：123万 456万 789筒 4445条 -> 听 3条, 5条, 6条
    const hand13 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5), W(6),
      P(7), P(8), P(9),
      S(4), S(4), S(4), S(5),
    ]);
    const oldAnalysis = getTingAnalysis(hand13, []);
    expect(oldAnalysis.structuralWaits).toEqual([S(3), S(5), S(6)]);
    expect(oldAnalysis.canDeclareTing).toBe(true);

    // 明杠 4条 -> 仅剩 5条（<6 点），禁止！
    const exposedRes = canKongAfterTing({
      counts: hand13,
      melds: [],
      oldAnalysis,
      kongType: 'exposed_kong',
      kongKind: S(4),
    });
    expect(exposedRes.allowed).toBe(false);

    // 暗杠 4条 -> 同样禁止！
    const hand14 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5), W(6),
      P(7), P(8), P(9),
      S(4), S(4), S(4), S(4), S(5),
    ]);
    const concealedRes = canKongAfterTing({
      counts: hand14,
      melds: [],
      oldAnalysis,
      kongType: 'concealed_kong',
      kongKind: S(4),
      drawnKind: S(4),
    });
    expect(concealedRes.allowed).toBe(false);
  });

  it('报听后若新听口超出原听口范围，即使包含 >=6 也禁止', () => {
    const hand13 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5), W(6),
      P(7), P(8), P(9),
      S(6), S(6), S(6), S(7),
    ]);
    // 构造一个不包含 S(7) 的虚假 oldAnalysis，验证子集约束严格生效
    const fakeOld = {
      structuralWaits: [S(5), S(8)],
      selfDrawWaits: [S(5), S(8)],
      discardWaits: [S(8)],
      canDeclareTing: true,
    };
    const res = canKongAfterTing({
      counts: hand13,
      melds: [],
      oldAnalysis: fakeOld,
      kongType: 'exposed_kong',
      kongKind: S(6),
    });
    expect(res.allowed).toBe(false);
  });

  it('桌面可见余张为 0 时不允许报听（含单吊余0与多口仅 >=6 点口余0）', () => {
    // 1. 单听东风，场上已可见 4 张（余0）-> 不可报听
    const handEastWait = countsFromKinds([
      W(1), W(2), W(3),
      P(4), P(5), P(6),
      S(7), S(8), S(9),
      SOUTH, SOUTH, SOUTH, EAST,
    ]);
    const remZeroEast = new Array<number>(34).fill(4);
    remZeroEast[EAST] = 0;
    const eastAnalysis = getTingAnalysis(handEastWait, [], remZeroEast);
    expect(eastAnalysis.structuralWaits).toEqual([EAST]);
    expect(eastAnalysis.canDeclareTing).toBe(false);

    // 2. 听 3万(3点, 余2) 与 6万(6点, 余0) -> 无余张 > 0 的 >=6 听口 -> 不可报听
    const hand36W13 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5),
      P(1), P(2), P(3),
      S(1), S(2), S(3),
      SOUTH, SOUTH,
    ]);
    const remDeadW6 = new Array<number>(34).fill(4);
    remDeadW6[W(3)] = 2;
    remDeadW6[W(6)] = 0;
    const dead36 = getTingAnalysis(hand36W13, [], remDeadW6);
    expect(dead36.structuralWaits).toEqual([W(3), W(6)]);
    expect(dead36.canDeclareTing).toBe(false);

    // 3. 若 6万 仍有余张（如他家暗杠后仍显示余4），允许报听
    const remLiveW6 = new Array<number>(34).fill(4);
    remLiveW6[W(3)] = 2;
    remLiveW6[W(6)] = 4;
    const live36 = getTingAnalysis(hand36W13, [], remLiveW6);
    expect(live36.canDeclareTing).toBe(true);

    const hand36W14 = countsFromKinds([
      W(1), W(2), W(3),
      W(4), W(5),
      P(1), P(2), P(3),
      S(1), S(2), S(3),
      SOUTH, SOUTH, BAI,
    ]);
    expect(getTingDiscardOptions(hand36W14, [], remDeadW6)).toEqual([]);
    expect(
      getTingDiscardOptions(hand36W14, [], remLiveW6).some((o) => o.discardKind === BAI)
    ).toBe(true);
  });
});
