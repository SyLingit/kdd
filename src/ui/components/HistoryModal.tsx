import { useState } from 'react';
import { TileFaceSvg } from '../../assets/tiles/TileFaceSvg.tsx';
import { audioManager } from '../../audio/audioManager.ts';
import { getTileName } from '../../engine/tiles.ts';
import type { SeatIndex, TileKind } from '../../engine/types.ts';
import type {
  AllSeatCareerStats,
  PlayerLedger,
  RoundHistoryEntry,
} from '../../storage/persistence.ts';
import { PATTERN_LABELS, SEAT_PROFILES } from '../constants/players.ts';
import type { CareerStats } from '../hooks/useMahjongController.ts';

interface HistoryModalProps {
  recentRounds: readonly RoundHistoryEntry[];
  careerStats: CareerStats;
  seatCareerStats: AllSeatCareerStats;
  playerLedger: PlayerLedger;
  onOpenScoreReset: () => void;
  onResetCareer: () => void;
  onClose: () => void;
}

const COUNT_OPTIONS = [8, 16, 32] as const;

function formatShortTime(ts: number): string {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

function MiniHistoryTile({
  kind,
  faceDown = false,
  highlightWin = false,
}: {
  kind: TileKind;
  faceDown?: boolean;
  highlightWin?: boolean;
}) {
  return (
    <span
      title={faceDown ? '暗牌' : getTileName(kind)}
      className={`inline-flex items-center justify-center shrink-0 w-[19px] h-[27px] sm:w-[22px] sm:h-[30px] rounded-[2.5px] p-[1px] select-none ${
        highlightWin ? 'ring-1.5 ring-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.65)]' : ''
      }`}
      style={
        faceDown
          ? {
              background:
                'linear-gradient(180deg, var(--theme-tile-back-light) 0%, var(--theme-tile-back-dark) 85%, #063d2a 100%)',
              border: '1px solid rgba(5, 46, 32, 0.95)',
              boxShadow: '0 1.5px 0 #043222',
            }
          : {
              background:
                'linear-gradient(180deg, var(--theme-tile-face-top) 0%, var(--theme-tile-face-bottom) 100%)',
              border: '1px solid var(--theme-tile-border)',
              boxShadow: '0 1.5px 0 var(--theme-tile-side)',
            }
      }
    >
      {faceDown ? (
        <span className="w-[62%] h-[66%] rounded-[1.5px] border border-emerald-300/25" />
      ) : (
        <TileFaceSvg kind={kind} className="w-full h-full" />
      )}
    </span>
  );
}

export function HistoryModal({
  recentRounds,
  careerStats,
  seatCareerStats,
  playerLedger,
  onOpenScoreReset,
  onResetCareer,
  onClose,
}: HistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'recent' | 'overview'>('recent');
  const [limit, setLimit] = useState<8 | 16 | 32>(16);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const visibleRounds = recentRounds.slice(0, limit);
  const humanStats = seatCareerStats[0];
  const totalRounds = humanStats.totalRounds || careerStats.totalRounds;
  const totalWins = humanStats.wins || careerStats.humanWins;
  const winRate =
    totalRounds > 0 ? ((totalWins / totalRounds) * 100).toFixed(1) : '0.0';

  const overviewItems: Array<{ label: string; value: string; accent?: boolean }> = [
    {
      label: '当前持有积分',
      value: `${playerLedger.balances[0]}`,
      accent: true,
    },
    { label: '单局最高赢分', value: `+${Math.max(humanStats.bestSingleWin, careerStats.bestSingleWin)}`, accent: true },
    { label: '完圈场次', value: `${careerStats.totalMatches} 场` },
    { label: '累计局数', value: `${totalRounds} 局` },
    { label: '胡牌 / 胜率', value: `${totalWins} 局 (${winRate}%)` },
    { label: '自摸胡牌', value: `${humanStats.selfDraws} 次` },
    { label: '累计杠牌', value: `${humanStats.kongs} 次` },
    {
      label: '历史最佳牌型',
      value: humanStats.bestPatternLabel || careerStats.bestPatternLabel || '暂无记录',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="glass-panel rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop">
        {/* 头部 + Tab 切换 */}
        <div className="shrink-0 px-4 py-2.5 border-b border-amber-400/35 flex items-center justify-between gap-2 mahjong-wood-frame">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-black text-amber-200 mr-1">
              历史战绩
            </h2>
            <div className="flex gap-1 bg-black/35 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  audioManager.playUiClick();
                  setActiveTab('recent');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                  activeTab === 'recent'
                    ? 'bg-amber-400 text-amber-950'
                    : 'text-emerald-100/80'
                }`}
              >
                最近对局
              </button>
              <button
                type="button"
                onClick={() => {
                  audioManager.playUiClick();
                  setActiveTab('overview');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-amber-400 text-amber-950'
                    : 'text-emerald-100/80'
                }`}
              >
                数据总览
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="px-3 py-1 rounded-lg bg-emerald-950/85 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
          >
            关闭
          </button>
        </div>

        {/* 主体 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {activeTab === 'recent' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-200/80">
                  保留最近 32 把
                </span>
                <div className="flex gap-1 bg-black/35 p-0.5 rounded-lg shrink-0">
                  {COUNT_OPTIONS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => {
                        audioManager.playUiClick();
                        setLimit(cnt);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        limit === cnt
                          ? 'bg-amber-400 text-amber-950'
                          : 'text-emerald-100/75'
                      }`}
                    >
                      {cnt}把
                    </button>
                  ))}
                </div>
              </div>

              {visibleRounds.length === 0 ? (
                <div className="rounded-xl bg-emerald-950/65 border border-amber-400/20 py-10 text-center text-xs sm:text-sm text-emerald-200/70">
                  暂无历史对局记录，快去开一局吧！
                </div>
              ) : (
                <div className="space-y-1.5">
                  {visibleRounds.map((entry, idx) => {
                    const isDraw = entry.outcome === 'draw';
                    const winnerName =
                      entry.winnerSeat !== null
                        ? SEAT_PROFILES[entry.winnerSeat].name
                        : '';
                    const patternNames =
                      entry.patterns.length > 0
                        ? entry.patterns
                            .map((p) => PATTERN_LABELS[p]?.name ?? p)
                            .join('·')
                        : '平胡';
                    const winTileText =
                      entry.winTile !== null ? getTileName(entry.winTile) : '';
                    const outcomeLabel = isDraw
                      ? '荒庄'
                      : entry.isRobKong
                        ? '抢杠'
                        : entry.isSelfDraw
                          ? '自摸'
                          : entry.discarderWasTing
                            ? '接炮'
                            : '一包三';

                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-emerald-950/75 border border-amber-400/20 px-2.5 sm:px-3 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                          <span className="text-[10px] text-emerald-300/65 tabular-nums w-5 shrink-0">
                            #{idx + 1}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${
                              isDraw
                                ? 'bg-slate-700/80 text-slate-200'
                                : entry.isSelfDraw
                                  ? 'bg-amber-400/25 text-amber-200 border border-amber-300/40'
                                  : !entry.discarderWasTing
                                    ? 'bg-rose-800/70 text-rose-100 border border-rose-400/40'
                                    : 'bg-emerald-800/80 text-emerald-100'
                            }`}
                          >
                            {outcomeLabel}
                          </span>

                          {isDraw ? (
                            <span className="text-emerald-200/80">流局</span>
                          ) : (
                            <>
                              <span className="font-black text-amber-100 shrink-0 whitespace-nowrap">
                                {winnerName}
                              </span>

                              {entry.winningHandKinds ? (
                                <div className="flex items-center gap-[2px] min-w-0 overflow-x-auto py-0.5">
                                  {(entry.winningMelds ?? []).map((m, mIdx) => (
                                    <div
                                      key={mIdx}
                                      className="flex items-center gap-[1.5px] mr-1 shrink-0"
                                    >
                                      {(m.type === 'pong'
                                        ? [0, 1, 2]
                                        : [0, 1, 2, 3]
                                      ).map((i) => (
                                        <MiniHistoryTile
                                          key={i}
                                          kind={m.kind}
                                          faceDown={
                                            m.type === 'concealed_kong' &&
                                            (i === 0 || i === 3)
                                          }
                                        />
                                      ))}
                                    </div>
                                  ))}
                                  {entry.winningHandKinds.map((k, kIdx) => (
                                    <MiniHistoryTile key={kIdx} kind={k} />
                                  ))}
                                  {entry.winTile !== null && (
                                    <div className="ml-1 pl-1 border-l border-amber-400/40 shrink-0 flex items-center">
                                      <MiniHistoryTile
                                        kind={entry.winTile}
                                        highlightWin
                                      />
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-emerald-200/85 truncate">
                                  {patternNames}
                                  {winTileText ? ` · ${winTileText}` : ''}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <span className="text-[10px] text-emerald-300/65 tabular-nums w-9 text-right shrink-0">
                          {formatShortTime(entry.timestamp)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {/* 四家当前余额条 */}
              <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2 text-xs">
                  {([0, 1, 2, 3] as SeatIndex[]).map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded-lg bg-black/30 text-emerald-100 tabular-nums"
                    >
                      {SEAT_PROFILES[s].name}:{' '}
                      <strong
                        className={
                          playerLedger.balances[s] < 0
                            ? 'text-rose-300'
                            : 'text-amber-300'
                        }
                      >
                        {playerLedger.balances[s]}
                      </strong>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    onOpenScoreReset();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-900 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
                >
                  重置/调分
                </button>
              </div>

              {/* 个人统计网格 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {overviewItems.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl bg-emerald-950/75 border border-amber-400/20 px-3 py-2"
                  >
                    <div className="text-[11px] text-emerald-200/75">
                      {item.label}
                    </div>
                    <div
                      className={`text-xs sm:text-sm font-black mt-0.5 tabular-nums truncate ${
                        item.accent ? 'text-amber-300' : 'text-amber-50'
                      }`}
                    >
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-amber-400/20">
                {!confirmingReset ? (
                  <button
                    type="button"
                    disabled={totalRounds === 0 && recentRounds.length === 0}
                    onClick={() => setConfirmingReset(true)}
                    className="text-xs text-rose-300/85 hover:text-rose-200 disabled:opacity-40 cursor-pointer"
                  >
                    清零战绩与对局记录
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-300">
                      确认清空战绩与 32 把历史？
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetCareer();
                        setConfirmingReset(false);
                      }}
                      className="px-2.5 py-0.5 rounded bg-rose-700 text-xs font-bold text-white cursor-pointer"
                    >
                      确认清空
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(false)}
                      className="px-2.5 py-0.5 rounded bg-slate-700 text-xs text-slate-200 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                )}
                <span className="text-[11px] text-emerald-300/60">
                  数据离线保存于本机
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
