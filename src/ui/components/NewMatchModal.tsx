import { useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import { AI_DIFFICULTIES, type AiDifficulty } from '../../engine/aiDifficulty.ts';
import {
  type AdditiveBonusConfig,
  type AdditiveBonusValue,
  type MatchRulesConfig,
  type SeatIndex,
} from '../../engine/types.ts';
import type { MatchPreferences, PlayerLedger, SavedMatchSnapshot } from '../../storage/persistence.ts';
import { SEAT_PROFILES } from '../constants/players.ts';
import { AI_DIFFICULTY_ENABLED } from '../constants/opponentAi.ts';
import type { PlaySpeed } from '../hooks/useMahjongController.ts';

interface NewMatchModalProps {
  initialPrefs: MatchPreferences;
  speed: PlaySpeed;
  playerLedger: PlayerLedger;
  savedMatch: SavedMatchSnapshot | null;
  onChangeSpeed: (s: PlaySpeed) => void;
  onOpenScoreReset: () => void;
  onConfirmStart: (preferences: MatchPreferences) => void;
  onClose: () => void;
}

const BONUS_VALUES: readonly AdditiveBonusValue[] = [20, 40, 60, 80];
const DIFFICULTIES = Object.keys(AI_DIFFICULTIES) as AiDifficulty[];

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
  const [aiDifficulty, setAiDifficulty] = useState(initialPrefs.aiDifficulty);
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
    onConfirmStart({ targetCircles: circles, rules, aiDifficulty });
  };

  return (
    <div className="fixed inset-0 z-40 bg-[#2b1f10]/45 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="tea-modal-panel rounded-2xl w-full max-w-2xl max-h-[92dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop">
        {/* 头部 */}
        <div className="shrink-0 px-4 py-2.5 [@media(max-height:500px)]:py-1.5 flex items-center justify-between tea-modal-header">
          <h2 className="text-base sm:text-lg font-black text-[#422a10]">
            开局配置 · 自定义房规
          </h2>
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="tea-pill px-3 py-1 rounded-lg text-xs font-bold cursor-pointer hover:bg-[#fffbf2]"
          >
            取消
          </button>
        </div>

        {/* 主体可滚动区 */}
        <div className="flex-1 min-h-0 overflow-y-auto tea-scroll p-3 sm:p-4 [@media(max-height:500px)]:p-2.5 space-y-3 [@media(max-height:500px)]:space-y-2 text-xs sm:text-sm">
          {/* 1. 圈数与 AI 节奏 */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8 rounded-xl tea-card p-2.5 [@media(max-height:500px)]:py-2 space-y-1.5">
              <div className="text-[11px] font-black text-[#462d13]">对局圈数</div>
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
                          ? 'bg-[#e5c273] border-[#b98a34] text-[#422807] shadow-sm'
                          : 'bg-[#ede2cc] border-[#d3be97] text-[#533c22] hover:border-[#b98a34]'
                      }`}
                    >
                      <div className="text-xs sm:text-sm font-black">{opt.label}</div>
                      <div className="text-[10px] opacity-80">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-4 rounded-xl tea-card p-2.5 [@media(max-height:500px)]:py-2 space-y-1.5">
              <div className="text-[11px] font-black text-[#462d13]">AI 出牌节奏</div>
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
                        ? 'bg-[#279362] text-white border-[#1e744d] shadow-sm'
                        : 'bg-[#ede2cc] text-[#533c22] border-[#d3be97] hover:border-[#b98a34]'
                    }`}
                  >
                    {sp === 'slow' ? '慢速' : sp === 'normal' ? '标准' : '极速'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {AI_DIFFICULTY_ENABLED && (
            <div className="rounded-xl tea-card px-3 py-2 flex items-center gap-3 [@media(max-height:500px)]:py-1.5">
              <span id="opponent-difficulty" className="text-xs font-black text-[#462d13] shrink-0">对手难度</span>
              <div role="radiogroup" aria-labelledby="opponent-difficulty"
                className="flex-1 grid grid-cols-3 gap-1 bg-[#e5d8bf] p-0.5 rounded-full">
                {DIFFICULTIES.map(level => (
                  <label key={level} className="relative cursor-pointer">
                    <input
                      type="radio"
                      name="aiDifficulty"
                      value={level}
                      checked={aiDifficulty === level}
                      onChange={() => {
                        audioManager.playUiClick();
                        setAiDifficulty(level);
                      }}
                      className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <span className="block rounded-full py-2 text-center text-xs font-bold text-[#533c22] transition-colors peer-hover:bg-[#f1e6ce] peer-checked:bg-[#207e55] peer-checked:text-white peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#8a5514]">
                      {AI_DIFFICULTIES[level]}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* 2. 连庄开关 & 听前点杠开关 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl tea-card p-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-[#462d13]">庄家连庄</div>
                <div className="text-[10px] text-[#73593a]">
                  关闭后每把必轮庄（4圈=16把）
                </div>
              </div>
              <div className="flex gap-1 bg-[#e5d8bf] p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, allowDealerStreak: true }));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.allowDealerStreak
                      ? 'bg-[#279362] text-white shadow-sm'
                      : 'text-[#533c22]'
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
                      ? 'bg-[#279362] text-white shadow-sm'
                      : 'text-[#533c22]'
                  }`}
                >
                  关闭
                </button>
              </div>
            </div>

            <div className="rounded-xl tea-card p-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-[#462d13]">听前点杠</div>
                <div className="text-[10px] text-[#73593a]">
                  未报听打牌被明杠时承担方式
                </div>
              </div>
              <div className="flex gap-1 bg-[#e5d8bf] p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, baoExposedKongBeforeTing: false }));
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    !rules.baoExposedKongBeforeTing
                      ? 'bg-[#279362] text-white shadow-sm'
                      : 'text-[#533c22]'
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
                      ? 'bg-[#279362] text-white shadow-sm'
                      : 'text-[#533c22]'
                  }`}
                >
                  包杠
                </button>
              </div>
            </div>
          </div>

          {/* 3. 计分模式：翻倍 vs 加点 */}
          <div className="rounded-xl tea-card p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-[#462d13]">胡牌计分模式</div>
                <div className="text-[10px] text-[#73593a]">
                  翻倍按牌型倍数乘算；加点在单份牌点上直接加分（自摸整体仍×2）
                </div>
              </div>
              <div className="flex gap-1 bg-[#e5d8bf] p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setRules((r) => ({ ...r, scoringMode: 'multiplier' }));
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    rules.scoringMode === 'multiplier'
                      ? 'bg-[#e5c273] text-[#422807] border border-[#b98a34]'
                      : 'text-[#533c22]'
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
                      ? 'bg-[#e5c273] text-[#422807] border border-[#b98a34]'
                      : 'text-[#533c22]'
                  }`}
                >
                  加点
                </button>
              </div>
            </div>

            {rules.scoringMode === 'additive' && (
              <div className="pt-1.5 border-t border-[#d7c29b] space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ADDITIVE_PATTERN_FIELDS.map(({ key, label }) => {
                    const current = rules.additiveBonuses[key];
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between bg-[#f4ebd9] rounded-lg px-2.5 py-1 border border-[#d6be95]"
                      >
                        <span className="text-xs font-bold text-[#462d13]">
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
                                  ? 'bg-[#e5c273] text-[#422807] border border-[#b98a34]'
                                  : 'bg-[#e6d9be] text-[#5c4326] hover:text-[#3b2713]'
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
                <p className="text-[10px] text-[#73593a]">
                  复合牌型直接相加（如清一色+一条龙）；双豪七=豪七×2，三豪七=豪七×3；自摸时单份整体 ×2。
                </p>
              </div>
            )}
          </div>

          {/* 4. 四家持久积分余额预览 */}
          <div className="rounded-xl tea-card px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="font-bold text-[#8a5514]">继承余额：</span>
              {([0, 1, 2, 3] as SeatIndex[]).map((s) => {
                const bal = playerLedger.balances[s];
                return (
                  <span key={s} className="text-[#4a341b] tabular-nums">
                    {SEAT_PROFILES[s].name}{' '}
                    <strong
                      className={bal < 0 ? 'text-rose-700' : 'text-[#9a5c14]'}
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
              className="tea-pill px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer hover:bg-[#fffbf2]"
            >
              重置/调整积分
            </button>
          </div>
        </div>

        {/* 底部操作 */}
        {confirmOverwrite && savedMatch && (
          <div role="alert" className="shrink-0 bg-rose-50 border-t border-rose-300 px-4 py-1.5 text-xs text-rose-800">
            开新局将覆盖第 {savedMatch.gameState.circleNumber} 圈第 {savedMatch.gameState.roundNumber} 局的存档，确定继续？
          </div>
        )}
        <div className="shrink-0 px-4 py-2.5 [@media(max-height:500px)]:py-2 border-t border-[#cbb082]/55 flex items-center justify-end gap-2.5 bg-[#efe4ce]/90">
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="tea-pill px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer hover:bg-[#fffbf2]"
          >
            返回
          </button>
          <button
            type="button"
            onClick={handleStartClick}
            className={`${
              confirmOverwrite ? 'crimson-btn' : 'tea-btn-gold'
            } px-6 py-1.5 rounded-xl text-xs sm:text-sm font-black cursor-pointer`}
          >
            {confirmOverwrite ? '确认覆盖并开局' : '立即开局'}
          </button>
        </div>
      </div>
    </div>
  );
}
