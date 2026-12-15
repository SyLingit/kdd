import { useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import type { CareerStats } from '../hooks/useMahjongController.ts';

interface StatsModalProps {
  stats: CareerStats;
  onReset: () => void;
  onClose: () => void;
}

export function StatsModal({ stats, onReset, onClose }: StatsModalProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const winRate =
    stats.totalRounds > 0
      ? ((stats.humanWins / stats.totalRounds) * 100).toFixed(1)
      : '0.0';

  const items: Array<{ label: string; value: string; accent?: boolean }> = [
    {
      label: '累计总积分',
      value: stats.totalScore >= 0 ? `+${stats.totalScore}` : `${stats.totalScore}`,
      accent: true,
    },
    { label: '单局最高赢分', value: `+${stats.bestSingleWin}`, accent: true },
    { label: '完圈场次', value: `${stats.totalMatches} 场` },
    { label: '累计局数', value: `${stats.totalRounds} 局` },
    { label: '胡牌局数 / 胜率', value: `${stats.humanWins} 局 (${winRate}%)` },
    { label: '自摸胡牌', value: `${stats.humanSelfDraws} 次` },
    { label: '个人累计杠牌', value: `${stats.totalKongs} 次` },
    {
      label: '历史最大牌型',
      value:
        stats.bestMultiplier > 0
          ? `${stats.bestPatternLabel} (×${stats.bestMultiplier})`
          : '暂无记录',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="glass-panel rounded-2xl w-full max-w-lg overflow-hidden animate-modal-pop">
        <div className="px-5 py-3 border-b border-amber-400/35 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            雀神战绩统计
          </h2>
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

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            {items.map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-emerald-950/75 border border-amber-400/20 px-3 py-2.5"
              >
                <div className="text-[11px] text-emerald-200/75">
                  {item.label}
                </div>
                <div
                  className={`text-sm sm:text-base font-black mt-0.5 tabular-nums ${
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
                disabled={stats.totalRounds === 0}
                onClick={() => setConfirmingReset(true)}
                className="text-xs text-rose-300/80 hover:text-rose-200 disabled:opacity-40 cursor-pointer"
              >
                清零历史战绩
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-300">确认清空所有记录？</span>
                <button
                  type="button"
                  onClick={() => {
                    onReset();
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
              战绩离线保存于本地设备
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
