import { audioManager } from '../../audio/audioManager.ts';
import { AI_SEAT_PERSONALITIES } from '../../engine/ai.ts';
import type { GameState, SeatIndex } from '../../engine/types.ts';
import type { SeatCareerStats } from '../../storage/persistence.ts';
import { SEAT_PROFILES, WIND_LABELS } from '../constants/players.ts';

interface PlayerProfileModalProps {
  seat: SeatIndex;
  gameState: GameState;
  career: SeatCareerStats;
  onClose: () => void;
}

interface ProfileMetricItem {
  label: string;
  value: string;
  accent?: boolean;
}

export function PlayerProfileModal({
  seat,
  gameState,
  career,
  onClose,
}: PlayerProfileModalProps) {
  const player = gameState.players[seat]!;
  const profile = SEAT_PROFILES[seat];
  const personality = AI_SEAT_PERSONALITIES[seat];
  const windLabel = WIND_LABELS[player.wind];

  const winRate =
    career.totalRounds > 0
      ? `${((career.wins / career.totalRounds) * 100).toFixed(1)}%`
      : '0.0%';

  const matchRounds = gameState.roundHistory.length;
  const matchWins = gameState.roundHistory.filter((r) => r.winnerSeat === seat).length;
  const matchNet = gameState.roundHistory.reduce(
    (sum, r) => sum + (r.totalRoundDeltas[seat] ?? 0),
    0
  );

  // 可扩展指标配置数组（后续版本可直接追加新字段或模块）
  const metrics: ProfileMetricItem[] = [
    { label: '参与总局数', value: `${career.totalRounds} 局` },
    { label: '总胡牌次数', value: `${career.wins} 次`, accent: true },
    { label: '自摸胡牌', value: `${career.selfDraws} 次` },
    { label: '点炮 / 一包三', value: `${career.dealtIntoHu} / ${career.baoCount} 次` },
    { label: '累计开杠', value: `${career.kongs} 次` },
    { label: '单局最高赢分', value: `+${career.bestSingleWin}` },
    { label: '抢杠胡', value: `${career.robKongWins} 次` },
    { label: '历史最佳牌型', value: career.bestPatternLabel || '暂无记录' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部：头像、风位、性格标签 */}
        <div className="shrink-0 px-4 py-3 border-b border-amber-400/35 flex items-center justify-between gap-2 mahjong-wood-frame">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={profile.avatar}
              alt={profile.name}
              className="w-12 h-12 rounded-xl object-cover border-2 border-amber-300/80 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-amber-100 truncate">
                  {profile.name}
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-emerald-950/90 border border-amber-400/40 text-[10px] font-bold text-amber-300">
                  {windLabel}位
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/45 text-[10px] font-bold text-amber-200">
                  {personality.label}
                </span>
              </div>
              <p className="text-[11px] text-amber-100/75 truncate mt-0.5">
                {personality.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-950/85 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer shrink-0"
          >
            关闭
          </button>
        </div>

        {/* 主体：胜率大卡 + 可扩展网格 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3">
          {/* 3项核心亮点 */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-amber-400/15 border border-amber-300/55 py-2 px-1">
              <div className="text-[10px] text-amber-200/80">历史总胜率</div>
              <div className="text-base sm:text-lg font-black text-amber-300 tabular-nums">
                {winRate}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-950/80 border border-amber-400/25 py-2 px-1">
              <div className="text-[10px] text-emerald-200/75">当前总积分</div>
              <div
                className={`text-base sm:text-lg font-black tabular-nums ${
                  player.score < 0 ? 'text-rose-300' : 'text-amber-200'
                }`}
              >
                {player.score}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-950/80 border border-amber-400/25 py-2 px-1">
              <div className="text-[10px] text-emerald-200/75">
                本场 ({matchRounds}局)
              </div>
              <div className="text-xs sm:text-sm font-black text-emerald-100 tabular-nums mt-0.5">
                {matchWins}胡 ·{' '}
                <span className={matchNet >= 0 ? 'text-amber-300' : 'text-rose-300'}>
                  {matchNet > 0 ? `+${matchNet}` : matchNet}
                </span>
              </div>
            </div>
          </div>

          {/* 扩展档案网格 */}
          <div className="grid grid-cols-2 gap-1.5">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl bg-emerald-950/75 border border-amber-400/20 px-3 py-1.5"
              >
                <div className="text-[10px] text-emerald-200/70">{m.label}</div>
                <div
                  className={`text-xs sm:text-sm font-black tabular-nums truncate ${
                    m.accent ? 'text-amber-300' : 'text-amber-50'
                  }`}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {/* 预留扩展槽位（未来 3.0 成就/牌风雷达图可挂载此处） */}
          <div className="rounded-xl border border-dashed border-emerald-500/30 bg-black/20 px-3 py-2 text-center text-[11px] text-emerald-200/60">
            更多牌风偏好与成就勋章敬请期待 3.0
          </div>
        </div>
      </div>
    </div>
  );
}
