// 离线验收专用。Node 线程按起局分工，游戏端不加载此脚本。
import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { engine, deal, run, sample, mean, metrics, pairedDrawRates } from './ai-benchmark.mjs';

const levels = ['casual', 'advanced', 'expert'];
const seats = [0, 1, 2, 3];
const rooms = [
  { scoringMode: 'multiplier', allowDealerStreak: true, baoExposedKongBeforeTing: false },
  { scoringMode: 'additive', allowDealerStreak: false, baoExposedKongBeforeTing: true },
];

// 一名高手直面三名进阶。出牌、碰杠响应、抢杠都按当前决策席位选档。
function duel(start, expertSeat) {
  const state = structuredClone(start);
  for (let step = 0; state.phase !== 'round_over'; step++) {
    assert(step < 1000, '单局超出步数上限');
    const pending = state.pendingClaim ?? state.pendingRobKong;
    const seat = state.phase === 'awaiting_turn_action' ? state.currentTurnSeat :
      pending.eligibleSeats.find(s => pending.decisions[s] === undefined);
    assert(seat !== undefined);
    assert(engine.runAiStep(state, { difficulty: seat === expertSeat ? 'expert' : 'advanced' }));
  }
  assert.equal(state.roundResult.totalRoundDeltas.reduce((a, b) => a + b, 0), 0);
  return sample(state, expertSeat);
}

function oneStart(seed, rules, duelOnly) {
  const start = deal(seed, rules);
  const direct = { single: seats.map(s => duel(start, s)) };
  if (duelOnly) return { duel: direct };
  const old = run(start);
  const row = { baseline: { single: seats.map(s => sample(old, s)), trioDraw: old.roundResult.outcome === 'draw' } };
  for (const level of levels) {
    const single = seats.map(s => sample(run(start, { [s]: 'personalized' }, level), s));
    const trio = run(start, { 1: 'personalized', 2: 'personalized', 3: 'personalized' }, level);
    row[level] = { single, trioDraw: trio.roundResult.outcome === 'draw' };
  }
  row.duel = direct;
  return row;
}

// 每种房规内按起局有放回抽样。四席先配对求均值，合并时两种房规等权。
function paired(groups, candidate, control) {
  const deltas = groups.map(rows => rows.map(row => mean(seats.map(s =>
    row[candidate].single[s].net - (control ? row[control].single[s].net : 0)))));
  const rng = engine.createRng(6315);
  const draws = Array.from({ length: 5000 }, () => mean(deltas.map(xs => {
    let total = 0;
    for (let i = 0; i < xs.length; i++) total += xs[rng.nextInt(xs.length)];
    return total / xs.length;
  }))).sort((a, b) => a - b);
  return { delta: mean(deltas.map(mean)), ci95: [draws[124], draws[4874]] };
}

function pace(groups, level) {
  return pairedDrawRates(groups.map(rows => rows.map(row =>
    Number(row[level].trioDraw) - Number(row.baseline.trioDraw))));
}

function summarizeDuel(groups) {
  return { ...paired(groups, 'duel'), ...metrics(groups.flatMap(rows => rows.flatMap(row => row.duel.single))) };
}

function summarize(groups) {
  const rows = groups.flat();
  const stats = Object.fromEntries(['baseline', ...levels].map(level => {
    const singles = rows.flatMap(row => row[level].single);
    const trioDrawRate = mean(rows.map(row => Number(row[level].trioDraw)));
    return [level, { ...metrics(singles), trioDrawRate }];
  }));
  const old = stats.baseline;
  const contrasts = {};
  for (const [level, control] of [
    ['expert', 'baseline'], ['advanced', 'casual'], ['expert', 'advanced'],
  ]) contrasts[level + '-' + control] = paired(groups, level, control);
  const singlePP = 100 * (stats.expert.drawRate - old.drawRate);
  const trioPP = 100 * (stats.expert.trioDrawRate - old.trioDrawRate);
  const primaryPass = groups.every(g => g.length >= 1000) &&
    contrasts['expert-baseline'].ci95[0] > 0 && Math.max(singlePP, trioPP) <= 5 + 1e-10;
  const bySeat = seats.map(s => ({
    seat: s, role: engine.AI_SEAT_PERSONALITIES[s].id,
    old: metrics(rows.map(row => row.baseline.single[s])),
    expert: metrics(rows.map(row => row.expert.single[s])),
  }));
  const duel = summarizeDuel(groups);
  const paceByLevel = Object.fromEntries(levels.map(level => [level, pace(groups, level)]));
  return { stats, contrasts, duel, paceByLevel, singlePP, trioPP, primaryPass, bySeat };
}

async function accept() {
  const { values } = parseArgs({ options: {
    seed: { type: 'string', default: '5200000' },
    rounds: { type: 'string', default: '2000' },
    jobs: { type: 'string', default: String(Math.min(4, availableParallelism())) },
    'duel-only': { type: 'string' },
  } });
  const mode = values['duel-only'];
  const duelOnly = mode !== undefined;
  const selected = duelOnly ? rooms.filter(room => room.scoringMode === mode) : rooms;
  assert(selected.length, '--duel-only 可选 additive 或 multiplier');
  const seed = Number(values.seed), rounds = Number(values.rounds), jobs = Number(values.jobs);
  assert(Number.isSafeInteger(seed) && seed >= 0 && seed + selected.length * rounds <= 2 ** 32);
  assert(Number.isSafeInteger(rounds) && rounds > 0);
  assert(Number.isSafeInteger(jobs) && jobs > 0 && jobs <= availableParallelism());
  const starts = selected.length * rounds;
  const groups = selected.map(() => Array(rounds));
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(starts, jobs) }, (_, id) =>
    new Promise((resolve, reject) => {
      const task = new Worker(new URL(import.meta.url), { workerData: { id, jobs, seed, rounds, selected, duelOnly } });
      task.on('message', ({ index, row }) => {
        groups[index % selected.length][Math.floor(index / selected.length)] = row;
        if (++done % 250 === 0) console.error(`已完成 ${done}/${starts} 个起局`);
      });
      task.on('error', reject);
      task.on('exit', code => code === 0 ? resolve() : reject(Error('验收线程异常退出 ' + code)));
    })));
  assert.equal(done, starts);
  if (duelOnly) {
    const duel = summarizeDuel(groups);
    console.log(JSON.stringify({
      seed, rules: selected[0], rounds, totalGames: starts * seats.length, duel,
      duelPass: rounds >= 1000 && duel.ci95[0] > 0,
    }, null, 2));
    return;
  }
  const byRoom = groups.map((rows, i) => ({
    seed: seed + i * rounds, rules: selected[i], ...summarize([rows]),
  }));
  const overall = summarize(groups);
  console.log(JSON.stringify({
    roundsPerRoom: rounds, totalGames: starts * (1 + 5 * levels.length + seats.length), byRoom, overall,
    primaryPass: byRoom.every(r => r.primaryPass) && overall.primaryPass,
    duelPass: rounds >= 1000 && overall.duel.ci95[0] > 0,
    ladderPass: rounds >= 1000 && overall.contrasts['advanced-casual'].ci95[0] > 0 &&
      overall.contrasts['expert-advanced'].ci95[0] > 0,
  }, null, 2));
}

if (isMainThread) {
  await accept();
} else {
  const { id, jobs, seed, rounds, selected, duelOnly } = workerData;
  for (let index = id; index < rounds * selected.length; index += jobs) {
    const room = index % selected.length;
    const row = oneStart(seed + room * rounds + Math.floor(index / selected.length), selected[room], duelOnly);
    parentPort.postMessage({ index, row });
  }
}
