import type { GameState, SeatIndex } from '../../engine/types.ts';
import { SEAT_PROFILES, WIND_LABELS } from '../constants/players.ts';

interface MatchSummaryModalProps {
  gameState: GameState;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

export function MatchSummaryModal({
  gameState,
  onPlayAgain,
  onBackToLobby,
}: MatchSummaryModalProps) {
  const ranked = [...gameState.players]
    .map((p) => {
      const s = p.seat as SeatIndex;
      const wins = gameState.roundHistory.filter((r) => r.winnerSeat === s).length;
      const matchNet = gameState.roundHistory.reduce(
        (acc, r) => acc + (r.totalRoundDeltas[s] ?? 0),
        0
      );
      return { player: p, wins, matchNet };
    })
    .sort((a, b) => b.matchNet - a.matchNet);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3">
      <div className="glass-panel rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="shrink-0 px-4 py-2 mahjong-wood-frame border-b border-amber-400/40 flex items-baseline justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            战绩总榜 · 圆满收官
          </h2>
          <p className="text-[11px] text-amber-100/80 shrink-0">
            共 {gameState.roundNumber} 局 · {gameState.config.targetCircles} 圈
          </p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-1.5">
          {ranked.map((item, idx) => {
            const s = item.player.seat as SeatIndex;
            const profile = SEAT_PROFILES[s];
            return (
              <div
                key={s}
                className={`flex items-center justify-between px-3 py-1.5 rounded-xl border ${
                  idx === 0
                    ? 'bg-amber-400/15 border-amber-300/70'
                    : 'bg-emerald-950/75 border-amber-400/20'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                      idx === 0
                        ? 'bg-amber-300 text-amber-950'
                        : 'bg-emerald-900 text-amber-200'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <img
                    src={profile.avatar}
                    alt={profile.name}
                    className="w-8 h-8 rounded-lg object-cover border border-amber-300/50 shrink-0"
                  />
                  <div>
                    <div className="text-xs sm:text-sm font-black text-amber-50 leading-tight">
                      {profile.name}
                      <span className="ml-1.5 text-[11px] font-bold text-amber-300/80">
                        [{WIND_LABELS[item.player.wind]}]
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-200/75 leading-tight tabular-nums">
                      胡牌 {item.wins} 局 · 账户余额{' '}
                      <span
                        className={
                          item.player.score < 0 ? 'text-rose-300' : 'text-amber-200'
                        }
                      >
                        {item.player.score}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={`text-base sm:text-lg font-black tabular-nums leading-tight ${
                      item.matchNet > 0
                        ? 'text-amber-300'
                        : item.matchNet < 0
                          ? 'text-rose-300'
                          : 'text-emerald-100'
                    }`}
                  >
                    {item.matchNet > 0 ? `+${item.matchNet}` : item.matchNet}
                  </div>
                  <div className="text-[10px] text-emerald-200/60">本场净分</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="shrink-0 px-4 py-2 border-t border-amber-400/25 flex justify-center gap-3 bg-emerald-950/75">
          <button
            type="button"
            onClick={onBackToLobby}
            className="px-4 py-1.5 rounded-xl bg-emerald-900 border border-amber-400/40 text-xs sm:text-sm font-bold text-amber-100 cursor-pointer"
          >
            返回大厅
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="gold-btn px-5 py-1.5 rounded-xl text-xs sm:text-sm font-black cursor-pointer"
          >
            再来一局
          </button>
        </div>
      </div>
    </div>
  );
}
