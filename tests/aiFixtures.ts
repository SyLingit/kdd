import { expect } from 'vitest';
import { createMatch, tileKindOf, type GameState } from '../src/engine/index.ts';

export function table(hand: number[], hiddenKong?: number) {
  const g = createMatch({ targetCircles: null, seed: 331, humanSeat: null, autoStepTing: false });
  const deck = Array.from({ length: 136 }, (_, i) => i);
  const take = (k: number) => {
    const i = deck.findIndex(id => tileKindOf(id) === k);
    if (i < 0) throw Error('重复用牌');
    return deck.splice(i, 1)[0]!;
  };
  g.currentTurnSeat = 0;
  g.players[0].hand = hand.map(take);
  g.players[0].drawnTileId = hand.length === 14 ? g.players[0].hand.at(-1)! : null;
  if (hiddenKong !== undefined) {
    const tileIds = Array.from({ length: 4 }, () => take(hiddenKong));
    g.players[1].melds = [{ type: 'concealed_kong', kind: hiddenKong, tileIds, fromSeat: null }];
  }
  for (const p of g.players.slice(1)) {
    p.hand = deck.splice(0, 13 - p.melds.length * 3);
    p.drawnTileId = null;
  }
  g.wall = deck;
  return g;
}

export function response(g: GameState, kind: number, option: 'pong' | 'exposed_kong') {
  const id = g.wall.find(t => tileKindOf(t) === kind) ??
    g.players[3].hand.find(t => tileKindOf(t) === kind)!;
  expect(id).toBeDefined();
  if (g.wall.includes(id)) g.wall.splice(g.wall.indexOf(id), 1);
  else g.players[3].hand[g.players[3].hand.indexOf(id)] = g.wall.pop()!;
  g.players[3].discards.push({ tileId: id, kind, isTingDiscard: false, claimed: false });
  g.phase = 'awaiting_claim';
  g.pendingClaim = {
    tileId: id, kind, discarderSeat: 3, eligibleSeats: [0],
    optionsBySeat: { 0: [option, 'pass'] }, decisions: {},
  };
}
