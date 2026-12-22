import { audioManager } from '../../audio/audioManager.ts';
import { getTileName } from '../../engine/tiles.ts';
import type { GameState, SeatIndex } from '../../engine/types.ts';
import { PATTERN_LABELS, SEAT_PROFILES, WIND_LABELS } from '../constants/players.ts';
import { MahjongTile } from '../components/MahjongTile.tsx';

interface RoundResultModalProps {
  gameState: GameState;
  onInspectTable: () => void;
  onNextRound: () => void;
  onFinishToSummary: () => void;
}

export function RoundResultModal({
  gameState,
  onInspectTable,
  onNextRound,
  onFinishToSummary,
}: RoundResultModalProps) {
  const result = gameState.roundResult;
  if (!result) return null;

  const isDraw = result.outcome === 'draw';
  const winner =
    result.winnerSeat !== null ? gameState.players[result.winnerSeat] : null;

  const titleText = isDraw
    ? '荒庄流局'
    : result.isRobKong
      ? `${SEAT_PROFILES[result.winnerSeat!].name} · 抢杠胡`
      : result.isSelfDraw
        ? `${SEAT_PROFILES[result.winnerSeat!].name} · 自摸胡牌`
        : `${SEAT_PROFILES[result.winnerSeat!].name} · 接炮胡牌`;

  return (
    <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 [@media(max-height:500px)]:p-1.5">
      <div className="glass-panel rounded-2xl w-full max-w-2xl max-h-[92dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop">
        {/* 头部横幅 */}
        <div className="shrink-0 px-4 py-2 [@media(max-height:500px)]:px-3 [@media(max-height:500px)]:py-1 mahjong-wood-frame border-b border-amber-400/40 flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-xl [@media(max-height:500px)]:text-sm font-black text-amber-200">
              {titleText}
            </h2>
            <p className="text-[11px] [@media(max-height:500px)]:text-[10px] text-amber-100/80">
              第 {result.circleNumber} 圈 · 第 {result.roundNumber} 局 ·{' '}
              {result.dealerRotated
                ? `轮庄 → ${SEAT_PROFILES[result.nextDealerSeat].name} 坐庄`
                : `${SEAT_PROFILES[result.nextDealerSeat].name} 连庄`}
            </p>
          </div>
          {result.winEvaluation && (
            <div className="text-right">
              <div className="text-xs sm:text-sm font-black text-amber-300">
                {result.scoringMode === 'additive'
                  ? `加点模式 +${result.additiveBonusPoints}`
                  : `总倍数 ×${result.winEvaluation.multiplier}`}
                {result.isSelfDraw ? ' ×2(自摸)' : ''}
              </div>
              <div className="text-[11px] text-emerald-200">
                胡 {getTileName(result.winTile!)} ({result.winEvaluation.tilePoints}点)
              </div>
            </div>
          )}
        </div>

        {/* 主体 */}
        <div className="flex-1 min-h-0 p-2.5 sm:p-3.5 [@media(max-height:500px)]:p-2 overflow-y-auto space-y-2 [@media(max-height:500px)]:space-y-1.5">
          {/* 赢家牌面展示 */}
          {winner && result.winEvaluation && (
            <div className="rounded-xl bg-emerald-950/80 border border-amber-400/25 p-2 [@media(max-height:500px)]:p-1.5 space-y-1.5 [@media(max-height:500px)]:space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {result.winEvaluation.patterns.map((p) => {
                  const info = PATTERN_LABELS[p];
                  const bonuses = gameState.config.rules.additiveBonuses;
                  let badgeSuffix = info.mult;
                  if (result.scoringMode === 'additive') {
                    if (p === 'ping_hu') badgeSuffix = '+0';
                    else if (p === 'seven_pairs') badgeSuffix = `+${bonuses.sevenPairs}`;
                    else if (p === 'pure_straight') badgeSuffix = `+${bonuses.pureStraight}`;
                    else if (p === 'pure_suit') badgeSuffix = `+${bonuses.pureSuit}`;
                    else if (p === 'luxury_seven_pairs') badgeSuffix = `+${bonuses.luxurySevenPairs}`;
                    else if (p === 'double_luxury_seven_pairs') badgeSuffix = `+${bonuses.luxurySevenPairs * 2}`;
                    else if (p === 'triple_luxury_seven_pairs') badgeSuffix = `+${bonuses.luxurySevenPairs * 3}`;
                    else if (p === 'thirteen_orphans') badgeSuffix = `+${bonuses.thirteenOrphans}`;
                  }
                  return (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/50 text-[11px] font-bold text-amber-200"
                    >
                      {info.name} {badgeSuffix}
                    </span>
                  );
                })}
                {!result.isSelfDraw && result.loserSeat !== null && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      result.discarderWasTing
                        ? 'bg-emerald-800/70 border-emerald-400/50 text-emerald-200'
                        : 'bg-rose-800/70 border-rose-400/50 text-rose-200'
                    }`}
                  >
                    {SEAT_PROFILES[result.loserSeat].name}
                    {result.discarderWasTing ? ' 点炮' : ' 一包三'}
                  </span>
                )}
              </div>
              {result.roundHadKong &&
                !result.isSelfDraw &&
                !result.discarderWasTing &&
                result.loserSeat !== null && (
                  <div className="text-[11px] text-rose-200/90 bg-rose-950/50 border border-rose-400/25 rounded-lg px-2 py-1">
                    未报听点炮触发一包三（包胡包杠）
                  </div>
                )}

              <div className="flex flex-wrap items-center gap-1">
                {winner.melds.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex gap-0.5 mr-2 p-1 rounded bg-black/25 border border-emerald-500/20"
                  >
                    {(m.type === 'pong' ? [0, 1, 2] : [0, 1, 2, 3]).map((i) => (
                      <MahjongTile
                        key={i}
                        kind={m.kind}
                        variant="mini"
                        faceDown={m.type === 'concealed_kong' && (i === 0 || i === 3)}
                      />
                    ))}
                  </div>
                ))}
                {winner.hand.map((id) => (
                  <MahjongTile
                    key={id}
                    kind={Math.floor(id / 4)}
                    variant="mini"
                    highlightWin={result.isSelfDraw && id === winner.drawnTileId}
                  />
                ))}
                {!result.isSelfDraw && result.winTile !== null && (
                  <div className="ml-1.5 pl-1.5 border-l border-amber-400/40">
                    <MahjongTile
                      kind={result.winTile}
                      variant="mini"
                      highlightWin
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 四家得分明细表 */}
          <div className="rounded-xl overflow-hidden border border-amber-400/25">
            <table className="w-full text-xs sm:text-sm [@media(max-height:500px)]:text-[11px] text-left">
              <thead className="bg-emerald-950 text-amber-200/90">
                <tr>
                  <th className="px-2.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5">玩家</th>
                  <th className="px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right">胡牌分</th>
                  <th className="px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right">杠分</th>
                  <th className="px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right">本局净分</th>
                  <th className="px-2.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right">当前总分</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-800/60 bg-emerald-950/55">
                {gameState.players.map((p) => {
                  const s = p.seat as SeatIndex;
                  const huD = result.huDeltas[s];
                  const kongD = result.kongDeltas[s];
                  const netD = result.totalRoundDeltas[s];
                  const isWin = result.winnerSeat === s;
                  return (
                    <tr key={s} className={isWin ? 'bg-amber-400/10' : ''}>
                      <td className="px-2.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 font-bold text-amber-50">
                        <span className="text-amber-300 mr-1">[{WIND_LABELS[p.wind]}]</span>
                        {SEAT_PROFILES[s].name}
                        {result.dealerSeat === s && (
                          <span className="ml-1 text-[10px] px-1 rounded bg-amber-400 text-amber-950 font-black">
                            庄
                          </span>
                        )}
                      </td>
                      <td className={`px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right tabular-nums ${huD > 0 ? 'text-amber-300 font-bold' : huD < 0 ? 'text-rose-300' : 'text-emerald-200/60'}`}>
                        {huD > 0 ? `+${huD}` : huD}
                      </td>
                      <td className={`px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right tabular-nums ${kongD > 0 ? 'text-amber-300 font-bold' : kongD < 0 ? 'text-rose-300' : 'text-emerald-200/60'}`}>
                        {kongD > 0 ? `+${kongD}` : kongD}
                      </td>
                      <td className={`px-2 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right tabular-nums font-black ${netD > 0 ? 'text-amber-300' : netD < 0 ? 'text-rose-300' : 'text-emerald-100'}`}>
                        {netD > 0 ? `+${netD}` : netD}
                      </td>
                      <td className="px-2.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 text-right tabular-nums font-black text-amber-100">
                        {p.score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 底部按钮 */}
        <div className="shrink-0 px-4 py-2 [@media(max-height:500px)]:px-3 [@media(max-height:500px)]:py-1.5 border-t border-amber-400/25 flex items-center justify-between gap-3 bg-emerald-950/70">
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onInspectTable();
            }}
            className="emerald-btn px-4 py-2 [@media(max-height:500px)]:py-1 rounded-xl text-xs sm:text-sm [@media(max-height:500px)]:text-xs font-bold cursor-pointer"
          >
            查看牌桌
          </button>

          {result.matchFinishedAfterRound ? (
            <button
              type="button"
              onClick={() => {
                audioManager.playUiClick();
                onFinishToSummary();
              }}
              className="gold-btn px-6 py-2 [@media(max-height:500px)]:py-1 rounded-xl text-sm [@media(max-height:500px)]:text-xs font-black cursor-pointer"
            >
              查看完圈总榜
            </button>
          ) : (
            <button
              type="button"
              onClick={onNextRound}
              className="gold-btn px-6 py-2 [@media(max-height:500px)]:py-1 rounded-xl text-sm [@media(max-height:500px)]:text-xs font-black cursor-pointer"
            >
              继续下一局
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
