// 在 Node 和浏览器共用相同的连续牌局。计时只包住同步决策，不含应用动作、动画和日志。
export function profile(engine, difficulty, rounds = 100) {
  const timings = { turn: [], claim: [] };
  const rooms = [];
  for (const scoringMode of ['multiplier', 'additive']) {
    const additive = scoringMode === 'additive';
    const seed = additive ? 860000 : 850000;
    const rules = { scoringMode, allowDealerStreak: !additive, baoExposedKongBeforeTing: additive };
    const state = engine.createMatch({ seed, rules, humanSeat: null, targetCircles: null, autoStepTing: false });
    const options = { difficulty };
    const stats = { seed, rules, rounds, draws: 0, sameDealer: 0, bao: 0 };
    for (let round = -10; round < rounds; round++) {
      if (round > -10) engine.startNextRound(state);
      for (let step = 0; state.phase !== 'round_over'; step++) {
        if (step >= 1000) throw Error('单局超出步数上限');
        const turn = state.phase === 'awaiting_turn_action';
        const pending = state.pendingClaim ?? state.pendingRobKong;
        const seat = turn ? state.currentTurnSeat :
          pending.eligibleSeats.find(i => pending.decisions[i] === undefined);
        const choose = turn ? engine.chooseAiTurnAction : engine.chooseAiClaimAction;
        const start = performance.now();
        const action = choose(state, seat, options);
        const elapsed = performance.now() - start;
        if (round >= 0) timings[turn ? 'turn' : 'claim'].push(elapsed);
        if (turn) engine.applyTurnAction(state, seat, action);
        else engine.submitClaimDecision(state, seat, action);
      }
      const r = state.roundResult;
      if (r.totalRoundDeltas.reduce((a, b) => a + b, 0) !== 0) throw Error('结算不守恒');
      if (round < 0) continue;
      if (r.dealerSeat === r.nextDealerSeat) stats.sameDealer++;
      if (r.outcome === 'draw') stats.draws++;
      else if (!r.isSelfDraw && !r.discarderWasTing) stats.bao++;
    }
    rooms.push(stats);
  }
  function summarize(xs) {
    xs.sort((a, b) => a - b);
    const pct = q => xs[Math.ceil(q * xs.length) - 1] ?? null;
    return { count: xs.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1),
      over8ms: xs.filter(t => t > 8).length };
  }
  return { difficulty, rooms, turn: summarize(timings.turn), claim: summarize(timings.claim) };
}
