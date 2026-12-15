import { describe, expect, it } from 'vitest';
import {
  calculateHuSettlement,
  calculateKongSettlement,
  reconcileKongSettlementForBao,
} from '../src/engine/index.ts';

const S9 = 18 + 8; // 九条 (9点)
const EAST = 27; // 东风 (10点)
const ZHONG = 31; // 红中 (10点)

describe('计分规则与经典算例校验', () => {
  it('算例1：庄家自摸 9 条平胡 -> 每家 28，庄共收 84', () => {
    const res = calculateHuSettlement({
      winnerSeat: 0,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: true,
      discardSeat: null,
      discarderWasTing: false,
    });
    expect(res.deltas).toEqual([84, -28, -28, -28]);
  });

  it('算例2：闲家自摸 9 条平胡 -> 庄付 28，两闲各付 18，赢家共收 64', () => {
    const res = calculateHuSettlement({
      winnerSeat: 1,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: true,
      discardSeat: null,
      discarderWasTing: false,
    });
    expect(res.deltas).toEqual([-28, 64, -18, -18]);
  });

  it('算例3：庄家接炮 9 条平胡，点炮者已报听 -> 三家各付 14，庄收 42', () => {
    const res = calculateHuSettlement({
      winnerSeat: 0,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: false,
      discardSeat: 2,
      discarderWasTing: true,
    });
    expect(res.deltas).toEqual([42, -14, -14, -14]);
  });

  it('算例4：庄家接炮 9 条平胡，点炮者未报听 -> 点炮者一包三付 42', () => {
    const res = calculateHuSettlement({
      winnerSeat: 0,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: false,
      discardSeat: 2,
      discarderWasTing: false,
    });
    expect(res.deltas).toEqual([42, 0, -42, 0]);
  });

  it('算例5：闲家接炮 9 条平胡，点炮者已报听 -> 庄付 14，两闲各付 9，赢家收 32', () => {
    const res = calculateHuSettlement({
      winnerSeat: 2,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: false,
      discardSeat: 1,
      discarderWasTing: true,
    });
    expect(res.deltas).toEqual([-14, -9, 32, -9]);
  });

  it('闲家接炮 9 条平胡，点炮者未报听 -> 点炮者一包三付 32 (14+9+9)', () => {
    const res = calculateHuSettlement({
      winnerSeat: 2,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 1,
      patterns: ['ping_hu'],
      isSelfDraw: false,
      discardSeat: 1,
      discarderWasTing: false,
    });
    expect(res.deltas).toEqual([0, -32, 32, 0]);
  });

  it('算例6：庄家自摸 9 条清一色一条龙 -> 每家 (9+5)×4×2 = 112，庄共收 336', () => {
    const res = calculateHuSettlement({
      winnerSeat: 0,
      dealerSeat: 0,
      winTile: S9,
      multiplier: 4,
      patterns: ['pure_suit', 'pure_straight'],
      isSelfDraw: true,
      discardSeat: null,
      discarderWasTing: false,
    });
    expect(res.deltas).toEqual([336, -112, -112, -112]);
  });

  it('字牌杠分：明/补杠 10 点每家付 10（收 30），暗杠每家付 20（收 60），不带庄', () => {
    const exp = calculateKongSettlement(1, EAST, 'exposed_kong', 0);
    expect(exp.deltas).toEqual([-10, 30, -10, -10]);

    const add = calculateKongSettlement(0, EAST, 'added_kong', 2);
    expect(add.deltas).toEqual([30, -10, -10, -10]);

    const con = calculateKongSettlement(2, ZHONG, 'concealed_kong');
    expect(con.deltas).toEqual([-20, -20, 60, -20]);
  });

  it('未报听点炮一包三（包胡包杠）：点炮者一人包赔他家本局全部杠分（复现用户截图算例）', () => {
    // 座位1（晋商老陈）明杠5点得 +15（三家各付5），之后座位3（白掌柜）未报听点炮座位2（玉兰姐姐，胡26）
    const k1 = calculateKongSettlement(1, 4, 'exposed_kong', 0); // 4 = 五万(5点) -> [-5, +15, -5, -5]
    const rec = reconcileKongSettlementForBao([k1.event], 3, k1.deltas);
    expect(rec.finalKongDeltas).toEqual([0, 15, 0, -15]);
    expect(rec.adjustmentDeltas).toEqual([5, 0, 5, -10]);
  });

  it('未报听点炮一包三（包胡包杠）：点炮者自己本局的杠分作废退回，他家杠分全由点炮者包赔', () => {
    const k0 = calculateKongSettlement(0, 4, 'exposed_kong', 2); // [-5*3]? Actor0: [+15, -5, -5, -5]
    const k1 = calculateKongSettlement(1, EAST, 'concealed_kong'); // [-20, +60, -20, -20]
    const k3 = calculateKongSettlement(3, ZHONG, 'concealed_kong'); // 点炮者自己的暗杠 [-20, -20, -20, +60]

    const currentKongDeltas: [number, number, number, number] = [
      k0.deltas[0] + k1.deltas[0] + k3.deltas[0],
      k0.deltas[1] + k1.deltas[1] + k3.deltas[1],
      k0.deltas[2] + k1.deltas[2] + k3.deltas[2],
      k0.deltas[3] + k1.deltas[3] + k3.deltas[3],
    ];
    expect(currentKongDeltas).toEqual([-25, 35, -45, 35]);

    const rec = reconcileKongSettlementForBao(
      [k0.event, k1.event, k3.event],
      3,
      currentKongDeltas
    );
    // 座位3自己的+60作废，座位0(+15)和座位1(+60)全由座位3包赔(-75)，座位2不出杠分(0)
    expect(rec.finalKongDeltas).toEqual([15, 60, 0, -75]);
    expect(rec.adjustmentDeltas).toEqual([40, 25, 45, -110]);
  });
});
