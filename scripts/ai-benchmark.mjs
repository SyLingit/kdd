// Node 20，复用项目已有的 esbuild。只在内存中加载引擎，不读取玩家存档。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: ['src/engine/index.ts'], platform: 'node', format: 'esm', bundle: true, write: false,
});
const engine = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const {
  AI_DIFFICULTIES, applyTurnAction, chooseAiClaimAction, chooseAiTurnAction, countTiles, createMatch, createRng,
  getTileName, getTilePoints, getTingAnalysis, runFullRoundWithAi, startNextRound, submitClaimDecision,
} = engine;

function deal(seed, rules) {
  return createMatch({ seed, humanSeat: null, targetCircles: null, autoStepTing: false, rules });
}

const isBao = r => r.outcome === 'hu' && !r.isSelfDraw && !r.discarderWasTing;

// 连庄会改变后续起局。连续运行只用于复现 ba1df81，策略对比另用独立起局。
function baseline() {
  const seed = 20261214;
  const state = deal(seed);
  const hash = createHash('sha256');
  const stats = {
    actions: 0, wins: 0, selfDraws: 0, draws: 0, bao: 0, baoWithAlternative: 0,
    ordinaryDiscards: 0, noStructuralWait: 0, lowWaitOnly: 0, highWaitExhausted: 0,
  };
  const patterns = {};
  let example;
  for (let round = 1; round <= 1000; round++) {
    if (round > 1) startNextRound(state);
    let alternativeSeat = null;
    for (let step = 0; state.phase !== 'round_over'; step++) {
      assert(step < 1000, '单局超出步数上限');
      const turn = state.phase === 'awaiting_turn_action';
      const pending = state.pendingClaim ?? state.pendingRobKong;
      const seat = turn ? state.currentTurnSeat
        : pending.eligibleSeats.find(i => pending.decisions[i] === undefined);
      let log;
      const action = turn
        ? chooseAiTurnAction(state, seat, { strategy: 'baseline', onDecision: e => { log = e; } })
        : chooseAiClaimAction(state, seat, { strategy: 'baseline' });
      hash.update(JSON.stringify([round, state.phase, seat, action]));
      stats.actions++;
      if (!turn) {
        submitClaimDecision(state, seat, action);
        continue;
      }
      alternativeSeat = null;
      if (action.type === 'discard' && !action.declareTing) {
        stats.ordinaryDiscards++;
        const best = log.candidates[0];
        if (best.shanten === 0) {
          const player = state.players[seat];
          const counts = countTiles(player.hand);
          counts[best.kind]--;
          const w = getTingAnalysis(counts, player.melds, log.ruleRemaining);
          if (!w.canDeclareTing) {
            if (!w.structuralWaits.length) stats.noStructuralWait++;
            else if (!w.discardWaits.length) stats.lowWaitOnly++;
            else stats.highWaitExhausted++;
          }
        }
        if (getTilePoints(best.kind) >= 6 && log.threats.length &&
          log.candidates.some(c => getTilePoints(c.kind) <= 5 && c.shanten <= best.shanten)) {
          alternativeSeat = seat;
        }
        if (round === 315 && seat === 1 && log.normalDraws === 15) {
          example = log;
          // 同一局面旁路决策，只用旧动作推进基线。
          const alternative = chooseAiTurnAction(state, seat, { strategy: 'advanced' });
          assert.equal(alternative.type, 'discard');
          assert.equal(engine.tileKindOf(alternative.tileId), 1, '第 315 局末段应选二万');
          const branch = structuredClone({ ...state, roundHistory: [] });
          applyTurnAction(branch, seat, alternative);
          runFullRoundWithAi(branch, 1000, { strategy: 'baseline' });
          assert.equal(branch.roundResult.totalRoundDeltas[seat], -23);
          console.log('第 315 局只将九条改为二万，老左本局净分由 −65 变为 −23。');
        }
      }
      applyTurnAction(state, seat, action);
    }
    const result = state.roundResult;
    if (result.outcome === 'draw') stats.draws++;
    else stats.wins++;
    if (result.isSelfDraw) stats.selfDraws++;
    if (isBao(result)) {
      stats.bao++;
      if (!result.isRobKong && result.loserSeat === alternativeSeat) stats.baoWithAlternative++;
    }
    for (const pattern of result.winEvaluation?.patterns ?? []) {
      patterns[pattern] = (patterns[pattern] ?? 0) + 1;
    }
    if (round === 315) assert.equal(result.totalRoundDeltas[1], -65);
  }
  const fingerprint = hash.digest('hex');
  const scores = state.players.map(p => p.score);
  console.log({ seed, stats, patterns, scores, fingerprint });
  assert.deepEqual(stats, {
    actions: 55539, wins: 878, selfDraws: 346, draws: 122, bao: 294, baoWithAlternative: 61,
    ordinaryDiscards: 41504, noStructuralWait: 8, lowWaitOnly: 2135, highWaitExhausted: 19,
  });
  assert.deepEqual(patterns, { ping_hu: 835, seven_pairs: 41, luxury_seven_pairs: 1, pure_straight: 1 });
  assert.deepEqual(scores, [706, -102, -615, 11]);
  // 在拆分策略和引擎之前，从旧版记录局号、阶段、座位和动作的完整序列。
  assert.equal(fingerprint, '4cd8090a0cf4803cb332f35cf9e8c75331bbd9c789c2ed78893b2eac4d9e8917');
  assert.equal(example.kind, 26);
  assert.equal(example.candidates[1].kind, 1);
  console.log('第 315 局', example.reason);
  console.table(example.candidates.slice(0, 2).map(c => ({ ...c, kind: getTileName(c.kind) })));
  console.log('通过，1,000 局与 ba1df81 基线一致。');
}

function run(start, bySeat = {}, difficulty) {
  const state = structuredClone(start);
  runFullRoundWithAi(state, 1000, { strategy: 'baseline', bySeat, difficulty });
  assert.equal(state.roundResult.totalRoundDeltas.reduce((a, b) => a + b, 0), 0);
  return state;
}

function sample(state, seat) {
  const r = state.roundResult;
  const win = r.winnerSeat === seat;
  const bao = isBao(r) && r.loserSeat === seat;
  const ting = state.players[seat].discards.findIndex(d => d.isTingDiscard);
  return {
    net: r.totalRoundDeltas[seat], win, selfDraw: win && r.isSelfDraw, bao,
    draw: r.outcome === 'draw', tingTurn: ting < 0 ? null : ting + 1,
  };
}

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const fraction = (xs, key) => mean(xs.map(row => Number(row[key])));
const averageOrNull = xs => xs.length ? mean(xs) : null;

function metrics(rows) {
  const scores = rows.map(r => r.net).sort((a, b) => a - b);
  return {
    seatsPlayed: rows.length, net: mean(scores), netP05: scores[Math.floor(scores.length * 0.05)],
    winRate: fraction(rows, 'win'), selfDrawRate: fraction(rows, 'selfDraw'),
    baoRate: fraction(rows, 'bao'), meanBaoLoss: averageOrNull(rows.filter(r => r.bao).map(r => -r.net)),
    drawRate: fraction(rows, 'draw'),
    meanOwnDiscardAtTing: averageOrNull(rows.flatMap(r => r.tingTurn ?? [])),
  };
}

// 同一起局的四个座位高度相关，每个种子只贡献一个均值。抽样不消耗发牌随机流。
function pairedInterval(deltas) {
  const rng = createRng(315);
  const bootstrap = Array.from({ length: 2000 }, () => {
    let total = 0;
    for (let i = 0; i < deltas.length; i++) total += deltas[rng.nextInt(deltas.length)];
    return total / deltas.length;
  }).sort((a, b) => a - b);
  return [bootstrap[49], bootstrap[1949]];
}

// 固定阶段 B 推进牌局，三种性格只旁算同一个决策。统计分母取共同策略看到的机会。
function styles(seed, rounds, rules, difficulty = 'advanced') {
  const roles = ['conservative', 'big_hand', 'aggressive'];
  const counts = { defense: 0, routes: 0, tempo: 0, instant: 0 };
  const results = roles.map(() => ({ lowDiscard: 0, keptBestRoute: 0, fasterPong: 0, instantPong: 0 }));
  const games = { advanced: [], personalized: [] };
  function faster(pong, pass) {
    return pong && (pong.steps < pass.steps || (pong.steps === pass.steps &&
      (pong.liveTingCopies > pass.liveTingCopies || pong.weightedDraws >= pass.weightedDraws + 4)));
  }
  for (let i = 0; i < rounds; i++) {
    const game = deal(seed + i, rules);
    const trial = structuredClone(game);
    runFullRoundWithAi(game, 1000, { strategy: 'advanced', onDecision(log) {
      const { seat, candidates, normalDraws, threats } = log;
      if (!seat || game.players[seat].isTing) return;
      const drops = candidates.filter(c => c.action === 'discard' && c.steps > 0);
      const defense = threats.length && drops.some(c => getTilePoints(c.kind) < 6)
        && drops.some(c => getTilePoints(c.kind) >= 6);
      const routes = drops.map(c => c.routeBonus);
      const best = Math.max(...routes);
      const route = normalDraws > 28 && best > 0 && Math.min(...routes) < best;
      const pong = candidates.find(c => c.action === 'pong');
      const pass = candidates.find(c => c.action === 'pass');
      const tempo = faster(pong, pass);
      if (!defense && !route && !tempo) return;
      if (defense) counts.defense++;
      if (route) counts.routes++;
      if (tempo) counts.tempo++;
      if (pong?.steps === 0) counts.instant++;
      const choose = pong ? chooseAiClaimAction : chooseAiTurnAction;
      roles.forEach((personality, index) => {
        const row = results[index];
        choose(game, seat, { difficulty, personality, onDecision({ candidates: [top] }) {
          if (defense && top.action === 'discard' && getTilePoints(top.kind) < 6) row.lowDiscard++;
          if (route && top.action === 'discard' && top.routeBonus === best) row.keptBestRoute++;
          if (tempo && top.action === 'pong' && faster(top, pass)) row.fasterPong++;
          if (pong?.steps === 0 && top.action === 'pong' && top.steps === 0) row.instantPong++;
        } });
      });
    } });
    runFullRoundWithAi(trial, 1000, { difficulty });
    games.advanced.push(game.roundResult);
    games.personalized.push(trial.roundResult);
  }
  console.log({ seed, rounds, rules, difficulty, counts });
  console.table(Object.fromEntries(roles.map((role, i) => [role, results[i]])));
  // 两桌各自走完整局，单独观察角色加入后对节奏和包赔的影响。
  for (const [strategy, rows] of Object.entries(games)) {
    console.log(strategy, { draws: rows.filter(r => r.outcome === 'draw').length, bao: rows.filter(isBao).length });
    console.table([0, 1, 2, 3].map(seat => ({
      seat, wins: rows.filter(r => r.winnerSeat === seat).length,
      bao: rows.filter(r => isBao(r) && r.loserSeat === seat).length,
      net: rows.reduce((sum, r) => sum + r.totalRoundDeltas[seat], 0),
    })));
  }
}

// 每个起局记新版荒庄指示值减旧版荒庄指示值，按房规等权合并配对差与方差。
export function pairedDrawRates(groups) {
  const strata = groups.map(diff => {
    const delta = mean(diff);
    const n = diff.length;
    const variance = n < 2 ? null : diff.reduce((s, d) => s + (d - delta) ** 2, 0) / (n * (n - 1));
    return { delta, variance };
  });
  const changePP = 100 * mean(strata.map(s => s.delta));
  if (strata.some(s => s.variance === null)) return { changePP, ci95PP: null };
  const margin = 100 * 1.96 * Math.sqrt(strata.reduce((v, s) => v + s.variance, 0)) / strata.length;
  return { changePP, ci95PP: [changePP - margin, changePP + margin] };
}

function compare(args, mode) {
  const { values } = parseArgs({ args, options: {
    rounds: { type: 'string', default: mode === 'styles' ? '100' : '1000' },
    seed: { type: 'string', default: mode === 'styles' ? '701000' : '310000' },
    strategy: { type: 'string' },
    difficulty: { type: 'string' },
    additive: { type: 'boolean' }, 'bao-kong': { type: 'boolean' }, 'no-streak': { type: 'boolean' },
  } });
  const rounds = Number(values.rounds);
  const { difficulty } = values;
  if (difficulty !== undefined) {
    assert(!values.strategy, '请单独使用 --difficulty 或 --strategy');
    assert(mode !== 'styles' || difficulty !== 'casual', '休闲不预测碰后舍牌，无法按相同口径统计');
    assert(Object.hasOwn(AI_DIFFICULTIES, difficulty), '难度应为 casual、advanced 或 expert');
  }
  const strategy = values.strategy ?? (difficulty ? 'personalized' : 'advanced');
  assert(['baseline', 'candidate', 'efficiency', 'routes', 'defense', 'melds', 'advanced', 'personalized'].includes(strategy), '未知试验策略');
  const seed = Number(values.seed);
  assert(Number.isSafeInteger(rounds) && rounds > 0, '起局数应为正整数');
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed + rounds <= 2 ** 32, '起局种子超出范围');
  const rules = {
    scoringMode: values.additive ? 'additive' : 'multiplier',
    allowDealerStreak: !values['no-streak'],
    baoExposedKongBeforeTing: !!values['bao-kong'],
  };
  if (mode === 'styles') return styles(seed, rounds, rules, difficulty);
  if (mode === 'pace') {
    const counts = { both: 0, oldOnly: 0, newOnly: 0, neither: 0 };
    const differences = [];
    for (let i = 0; i < rounds; i++) {
      const start = deal(seed + i, rules);
      const old = run(start).roundResult.outcome === 'draw';
      const trial = run(start, { 1: strategy, 2: strategy, 3: strategy }, difficulty).roundResult.outcome === 'draw';
      differences.push(Number(trial) - Number(old));
      if (old && trial) counts.both++;
      else if (old) counts.oldOnly++;
      else if (trial) counts.newOnly++;
      else counts.neither++;
    }
    console.log(JSON.stringify({ seed, rounds, rules, strategy, difficulty, counts, ...pairedDrawRates([differences]) }));
    return;
  }
  const control = [], trial = [], deltas = [];
  let threeSeatDraws = 0;
  for (let i = 0; i < rounds; i++) {
    const start = deal(seed + i, rules);
    const base = run(start);
    const diffs = [];
    for (const seat of [0, 1, 2, 3]) {
      const before = sample(base, seat);
      const after = sample(run(start, { [seat]: strategy }, difficulty), seat);
      control.push(before);
      trial.push(after);
      diffs.push(after.net - before.net);
    }
    deltas.push(mean(diffs));
    const trio = run(start, { 1: strategy, 2: strategy, 3: strategy }, difficulty);
    if (trio.roundResult.outcome === 'draw') threeSeatDraws++;
  }
  const old = metrics(control), candidate = metrics(trial);
  const singleChange = candidate.drawRate - old.drawRate;
  const trioChange = threeSeatDraws / rounds - old.drawRate;
  const ci = pairedInterval(deltas);
  console.log(JSON.stringify({
    seed, rounds, rules, strategy, difficulty, control: old, candidate, pairedNetDelta: mean(deltas),
    pairedNet95: ci, singleSeatDrawChangePP: 100 * singleChange,
    threeSeatDrawRate: threeSeatDraws / rounds, threeSeatDrawChangePP: 100 * trioChange,
    meetsNumericThresholds: rounds >= 1000 && ci[0] > 0 &&
      Math.max(singleChange, trioChange) <= 0.05 + Number.EPSILON,
  }, null, 2));
}

export { engine, deal, run, sample, mean, metrics };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'baseline' && !args.length) baseline();
  else if (mode === 'profile' && !args.length) {
    const { profile } = await import('./ai-profile.mjs');
    console.log(JSON.stringify(Object.keys(AI_DIFFICULTIES).map(level => profile(engine, level)), null, 2));
  } else if (mode === 'compare' || mode === 'styles' || mode === 'pace') compare(args, mode);
  else throw Error('请使用 node scripts/ai-benchmark.mjs baseline|styles|compare|pace|profile');
}
