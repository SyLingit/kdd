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
      const wins = gameState.roundHistory.filter(
        (r) => r.winnerSeat === p.seat
      ).length;
      return { player: p, wins };
    })
    .sort((a, b) => b.player.score - a.player.score);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="glass-panel rounded-2xl w-full max-w-lg overflow-hidden animate-modal-pop">
        <div className="px-5 py-3.5 mahjong-wood-frame border-b border-amber-400/40 text-center">
          <h2 className="text-xl font-black text-amber-200">
            战绩总榜 · 圆满收官
          </h2>
          <p className="text-xs text-amber-100/80 mt-0.5">
            共打满 {gameState.roundNumber} 局（完成 {gameState.config.targetCircles} 圈轮庄）
          </p>
        </div>

        <div className="p-4 space-y-2.5">
          {ranked.map((item, idx) => {
            const s = item.player.seat as SeatIndex;
            const profile = SEAT_PROFILES[s];
            return (
              <div
                key={s}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                  idx === 0
                    ? 'bg-amber-400/15 border-amber-300/70'
                    : 'bg-emerald-950/75 border-amber-400/20'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${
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
                    className="w-10 h-10 rounded-lg object-cover border border-amber-300/50"
                  />
                  <div>
                    <div className="text-sm font-black text-amber-50">
                      {profile.name}
                      <span className="ml-1.5 text-[11px] font-bold text-amber-300/80">
                        [{WIND_LABELS[item.player.wind]}]
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-200/75">
                      胡牌 {item.wins} 局
                    </div>
                  </div>
                </div>
                <div
                  className={`text-lg font-black tabular-nums ${
                    item.player.score > 0
                      ? 'text-amber-300'
                      : item.player.score < 0
                        ? 'text-rose-300'
                        : 'text-emerald-100'
                  }`}
                >
                  {item.player.score > 0
                    ? `+${item.player.score}`
                    : item.player.score}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-amber-400/25 flex justify-center gap-3 bg-emerald-950/75">
          <button
            type="button"
            onClick={onBackToLobby}
            className="px-5 py-2 rounded-xl bg-emerald-900 border border-amber-400/40 text-sm font-bold text-amber-100 cursor-pointer"
          >
            返回大厅
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="gold-btn px-6 py-2 rounded-xl text-sm font-black cursor-pointer"
          >
            再来一局
          </button>
        </div>
      </div>
    </div>
  );
}
