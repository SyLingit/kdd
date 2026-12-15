import { useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import {
  type AdditiveBonusConfig,
  type AdditiveBonusValue,
  type MatchRulesConfig,
  type SeatIndex,
} from '../../engine/types.ts';
import type { MatchPreferences, PlayerLedger, SavedMatchSnapshot } from '../../storage/persistence.ts';
import { SEAT_PROFILES } from '../constants/players.ts';
import type { PlaySpeed } from '../hooks/useMahjongController.ts';

interface NewMatchModalProps {
  initialPrefs: MatchPreferences;
  speed: PlaySpeed;
  playerLedger: PlayerLedger;
  savedMatch: SavedMatchSnapshot | null;
  onChangeSpeed: (s: PlaySpeed) => void;
  onOpenScoreReset: () => void;
  onConfirmStart: (circles: 1 | 2 | 4 | null, rules: MatchRulesConfig) => void;
  onClose: () => void;
}

const BONUS_VALUES: readonly AdditiveBonusValue[] = [20, 40, 60, 80];

const ADDITIVE_PATTERN_FIELDS: Array<{
  key: keyof AdditiveBonusConfig;
  label: string;
}> = [
  { key: 'sevenPairs', label: '七小对' },
  { key: 'pureStraight', label: '一条龙' },
  { key: 'pureSuit', label: '清一色' },
  { key: 'luxurySevenPairs', label: '豪华七对' },
  { key: 'thirteenOrphans', label: '十三幺' },
];

export function NewMatchModal({
  initialPrefs,
  speed,
  playerLedger,
  savedMatch,
  onChangeSpeed,
  onOpenScoreReset,
  onConfirmStart,
  onClose,
}: NewMatchModalProps) {
  const [circles, setCircles] = useState<1 | 2 | 4 | null>(initialPrefs.targetCircles);
  const [rules, setRules] = useState<MatchRulesConfig>(() => ({
    ...initialPrefs.rules,
    additiveBonuses: { ...initialPrefs.rules.additiveBonuses },
  }));
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const circleOptions: Array<{ value: 1 | 2 | 4 | null; label: string; sub: string }> = [
    {
      value: 1,
      label: '1 圈',
      sub: rules.allowDealerStreak ? '换庄 4 次' : '固定 4 把',
    },
    {
      value: 2,
      label: '2 圈',
      sub: rules.allowDealerStreak ? '换庄 8 次' : '固定 8 把',
    },
    {
      value: 4,
      label: '4 圈',
      sub: rules.allowDealerStreak ? '换庄 16 次' : '固定 16 把',
    },
    { value: null, label: '无限局', sub: '自由连打' },
  ];

  const handleStartClick = () => {
    if (savedMatch && !confirmOverwrite) {
      audioManager.playUiClick();
      setConfirmOverwrite(true);
      return;
    }
    onConfirmStart(circles, rules);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="glass-panel rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop">
        {/* 头部 */}
        <div className="shrink-0 px-4 py-2.5 border-b border-amber-400/35 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            开局配置 · 自定义房规
          </h2>
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="px-3 py-1 rounded-lg bg-emerald-950/85 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
          >
            取消
          </button>
        </div>

        {/* 主体可滚动区 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 text-xs sm:text-sm">
          {/* 1. 圈数与 AI 节奏 */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8 rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-amber-300">对局圈数</div>
              <div className="grid grid-cols-4 gap-1.5">
                {circleOptions.map((opt) => {
                  const active = circles === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => {
                        audioManager.playUiClick();
                        setCircles(opt.value);
                      }}
                      className={`rounded-lg py-1.5 px-1.5 border text-center cursor-pointer transition-all ${
                        active
                          ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                          : 'bg-black/25 border-emerald-700/40 text-emerald-100/80 hover:border-amber-400/40'
                      }`}
                    >
                      <div className="text-xs sm:text-sm font-black">{opt.label}</div>
                      <div className="text-[10px] opacity-75">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-4 rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-amber-300">AI 出牌节奏</div>
              <div className="grid grid-cols-3 gap-1">
                {(['slow', 'normal', 'fast'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      audioManager.playUiClick();
                      onChangeSpeed(sp);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      speed === sp
                        ? 'bg-amber-400 text-amber-950 border-amber-200'
                        : 'bg-black/25 text-emerald-100/80 border-emerald-700/40'
                    }`}
                  >
                    {sp === 'slow' ? '慢速' : sp === 'normal' ? '标准' : '极速'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. 连庄开关 & 听前点杠开关 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-amber-200">庄家连庄</div>
                <div className="text-[10px] text-emerald-200/70">
                  关闭后每把必轮庄（4圈=16把）
                </div>
              </div>
              <div className="flex gap-1 bg-black/35 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, allowDealerStreak: true }));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.allowDealerStreak
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  开启
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, allowDealerStreak: false }));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    !rules.allowDealerStreak
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  关闭
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-amber-200">听前点杠</div>
                <div className="text-[10px] text-emerald-200/70">
                  未报听打牌被明杠时承担方式
                </div>
              </div>
              <div className="flex gap-1 bg-black/35 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, baoExposedKongBeforeTing: false }));
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    !rules.baoExposedKongBeforeTing
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  不包杠
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, baoExposedKongBeforeTing: true }));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.baoExposedKongBeforeTing
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  包杠
                </button>
              </div>
            </div>
          </div>

          {/* 3. 计分模式：翻倍 vs 加点 */}
          <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-amber-200">胡牌计分模式</div>
                <div className="text-[10px] text-emerald-200/70">
                  翻倍按牌型倍数乘算；加点在单份牌点上直接加分（自摸整体仍×2）
                </div>
              </div>
              <div className="flex gap-1 bg-black/35 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, scoringMode: 'multiplier' }));
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.scoringMode === 'multiplier'
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  翻倍
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, scoringMode: 'additive' }));
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.scoringMode === 'additive'
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/75'
                  }`}
                >
                  加点
                </button>
              </div>
            </div>

            {rules.scoringMode === 'additive' && (
              <div className="pt-1.5 border-t border-emerald-700/40 space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ADDITIVE_PATTERN_FIELDS.map(({ key, label }) => {
                    const current = rules.additiveBonuses[key];
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between bg-black/25 rounded-lg px-2.5 py-1 border border-emerald-800/50"
                      >
                        <span className="text-xs font-bold text-amber-100">
                          {label}
                        </span>
                        <div className="flex gap-1">
                          {BONUS_VALUES.map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                audioManager.playUiClick();
                                setRules((r) => ({
                                  ...r,
                                  additiveBonuses: {
                                    ...r.additiveBonuses,
                                    [key]: val,
                                  },
                                }));
                              }}
                              className={`px-1.5 py-0.5 rounded text-[11px] font-black tabular-nums cursor-pointer ${
                                current === val
                                  ? 'bg-amber-400 text-amber-950'
                                  : 'bg-emerald-950/90 text-emerald-200/75 hover:text-amber-200'
                              }`}
                            >
                              +{val}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-amber-200/75">
                  复合牌型直接相加（如清一色+一条龙）；双豪七=豪七×2，三豪七=豪七×3；自摸时单份整体 ×2。
                </p>
              </div>
            )}
          </div>

          {/* 4. 四家持久积分余额预览 */}
          <div className="rounded-xl bg-emerald-950/75 border border-amber-400/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="font-bold text-amber-300">继承余额：</span>
              {([0, 1, 2, 3] as SeatIndex[]).map((s) => {
                const bal = playerLedger.balances[s];
                return (
                  <span key={s} className="text-emerald-100/90 tabular-nums">
                    {SEAT_PROFILES[s].name}{' '}
                    <strong
                      className={bal < 0 ? 'text-rose-300' : 'text-amber-300'}
                    >
                      {bal}
                    </strong>
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                audioManager.playUiClick();
                onOpenScoreReset();
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-900 border border-amber-400/40 text-[11px] font-bold text-amber-200 cursor-pointer hover:bg-emerald-800"
            >
              重置/调整积分
            </button>
          </div>

          {confirmOverwrite && savedMatch && (
            <div className="rounded-xl bg-rose-950/75 border border-rose-400/45 px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>
                当前存在未打完存档（第 {savedMatch.gameState.circleNumber} 圈·第{' '}
                {savedMatch.gameState.roundNumber} 局），开新局将覆盖该进度，确定继续？
              </span>
            </div>
          )}
        </div>

        {/* 底部操作 */}
        <div className="shrink-0 px-4 py-2.5 border-t border-amber-400/25 flex items-center justify-end gap-2.5 bg-emerald-950/75">
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="emerald-btn px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
          >
            返回
          </button>
          <button
            type="button"
            onClick={handleStartClick}
            className={`${
              confirmOverwrite ? 'crimson-btn' : 'gold-btn'
            } px-6 py-1.5 rounded-xl text-xs sm:text-sm font-black cursor-pointer`}
          >
            {confirmOverwrite ? '确认覆盖并开局' : '立即开局'}
          </button>
        </div>
      </div>
    </div>
  );
}
