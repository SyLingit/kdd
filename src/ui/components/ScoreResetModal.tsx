import { useRef, useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import type { SeatIndex } from '../../engine/types.ts';
import {
  DEFAULT_PLAYER_NAME,
  MAX_PLAYER_NAME_LENGTH,
  MIN_INITIAL_SCORE,
  type PlayerLedger,
} from '../../storage/persistence.ts';
import { SEAT_PROFILES } from '../constants/players.ts';

interface ScoreResetModalProps {
  ledger: PlayerLedger;
  humanName: string;
  onSaveHumanName: (rawName: string) => string;
  onResetAllUniform: (initialAmount: number) => void;
  onSaveCustomBalances: (
    balances: [number, number, number, number],
    nextInitialDefault?: number
  ) => void;
  onClose: () => void;
}

const PRESET_AMOUNTS = [200, 500, 1000, 2000] as const;

export function ScoreResetModal({
  ledger,
  humanName,
  onSaveHumanName,
  onResetAllUniform,
  onSaveCustomBalances,
  onClose,
}: ScoreResetModalProps) {
  const [nameInput, setNameInput] = useState<string>(humanName);
  const isComposingRef = useRef(false);
  const [uniformInput, setUniformInput] = useState<string>(
    String(ledger.initialDefaultScore)
  );
  const [seatInputs, setSeatInputs] = useState<[string, string, string, string]>(
    () => [
      String(ledger.balances[0]),
      String(ledger.balances[1]),
      String(ledger.balances[2]),
      String(ledger.balances[3]),
    ]
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  const charCount = Array.from(nameInput.trim()).length;

  const clampDraftName = (raw: string) =>
    Array.from(raw.replace(/[\r\n]+/g, ''))
      .slice(0, MAX_PLAYER_NAME_LENGTH)
      .join('');

  const handleSaveName = () => {
    const saved = onSaveHumanName(nameInput);
    setNameInput(saved);
    setNameNotice(`已更新玩家 ID 为「${saved}」`);
  };

  const handleResetDefaultName = () => {
    const saved = onSaveHumanName(DEFAULT_PLAYER_NAME);
    setNameInput(saved);
    setNameNotice(`已恢复默认 ID「${saved}」`);
  };

  const parsedUniform = Number(uniformInput);
  const isUniformValid =
    Number.isFinite(parsedUniform) && parsedUniform >= MIN_INITIAL_SCORE;

  const handleUniformReset = () => {
    const safe = isUniformValid
      ? Math.round(parsedUniform)
      : MIN_INITIAL_SCORE;
    onResetAllUniform(safe);
    setUniformInput(String(safe));
    setSeatInputs([String(safe), String(safe), String(safe), String(safe)]);
    setNotice(`全员积分已重设为 ${safe} 点`);
  };

  const adjustSeatDelta = (seat: SeatIndex, delta: number) => {
    audioManager.playUiClick();
    setSeatInputs((prev) => {
      const next = [...prev] as [string, string, string, string];
      const cur = Number(next[seat]);
      const val = Number.isFinite(cur) ? Math.round(cur) + delta : delta;
      next[seat] = String(val);
      return next;
    });
    setNotice(null);
  };

  const handleSaveCustom = () => {
    const parsed: [number, number, number, number] = [
      Math.round(Number(seatInputs[0]) || 0),
      Math.round(Number(seatInputs[1]) || 0),
      Math.round(Number(seatInputs[2]) || 0),
      Math.round(Number(seatInputs[3]) || 0),
    ];
    onSaveCustomBalances(parsed);
    setNotice('已保存四家当前积分调整');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="glass-panel rounded-2xl w-full max-w-lg max-h-[92dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="shrink-0 px-4 py-2.5 border-b border-amber-400/35 flex items-center justify-between mahjong-wood-frame">
          <div>
            <h2 className="text-base sm:text-lg font-black text-amber-200">
              个人档案 · 昵称与积分
            </h2>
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

        <div className="flex-1 min-h-0 overflow-y-auto tea-scroll p-3 sm:p-4 [@media(max-height:500px)]:p-2.5 space-y-3 [@media(max-height:500px)]:space-y-2 text-xs sm:text-sm">
          {/* 0. 自定义玩家 ID（最多 7 字） */}
          <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-amber-300">
                自定义玩家 ID（最多 {MAX_PLAYER_NAME_LENGTH} 字）
              </span>
              <span
                className={`text-[11px] font-bold tabular-nums ${
                  charCount > MAX_PLAYER_NAME_LENGTH
                    ? 'text-rose-300'
                    : 'text-emerald-200/75'
                }`}
              >
                {charCount}/{MAX_PLAYER_NAME_LENGTH}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <img
                src={SEAT_PROFILES[0].avatar}
                alt={humanName}
                className="w-8 h-8 rounded-full object-cover border border-amber-300/60 shrink-0"
              />
              <input
                type="text"
                value={nameInput}
                placeholder={`输入昵称（最多${MAX_PLAYER_NAME_LENGTH}字）`}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  setNameInput(clampDraftName(e.currentTarget.value));
                  setNameNotice(null);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setNameInput(
                    isComposingRef.current ? val : clampDraftName(val)
                  );
                  setNameNotice(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isComposingRef.current) {
                    e.preventDefault();
                    handleSaveName();
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/40 border border-amber-400/40 text-amber-100 font-bold text-xs sm:text-sm focus:outline-none focus:border-amber-300"
              />
              <button
                type="button"
                onClick={handleSaveName}
                className="gold-btn px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer shrink-0"
              >
                保存昵称
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 min-h-[16px]">
              <span className="text-[11px] text-emerald-300">
                {nameNotice ?? ''}
              </span>
              {humanName !== DEFAULT_PLAYER_NAME && (
                <button
                  type="button"
                  onClick={handleResetDefaultName}
                  className="text-[11px] text-amber-200/80 hover:text-amber-100 underline cursor-pointer"
                >
                  恢复默认
                </button>
              )}
            </div>
          </div>

          {/* 1. 全员统一重设初始积分 */}
          <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-amber-300">
                全员统一重置初始积分
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setUniformInput(String(amt));
                    setNotice(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                    Number(uniformInput) === amt
                      ? 'bg-amber-400 text-amber-950 border-amber-200'
                      : 'bg-emerald-900/70 text-emerald-100 border-emerald-500/30 hover:border-amber-300/50'
                  }`}
                >
                  {amt}
                </button>
              ))}
              <input
                type="number"
                min={MIN_INITIAL_SCORE}
                step={50}
                value={uniformInput}
                onChange={(e) => {
                  setUniformInput(e.target.value);
                  setNotice(null);
                }}
                className="w-24 px-2 py-1 rounded-lg bg-black/40 border border-amber-400/40 text-amber-100 font-bold tabular-nums text-xs"
              />
              <button
                type="button"
                onClick={handleUniformReset}
                className="gold-btn px-3 py-1 rounded-lg text-xs font-black cursor-pointer ml-auto"
              >
                全员重置
              </button>
            </div>
            {!isUniformValid && (
              <p className="text-[11px] text-rose-300">
                初始金额最低为 {MIN_INITIAL_SCORE} 点（重置时将自动按不低于 {MIN_INITIAL_SCORE} 处理）
              </p>
            )}
          </div>

          {/* 2. 单人精准调整（可正可负） */}
          <div className="rounded-xl bg-emerald-950/75 border border-amber-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-amber-300">
                单人独立调整
              </span>
            </div>
            <div className="space-y-1.5">
              {([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
                const profile = SEAT_PROFILES[seat];
                return (
                  <div
                    key={seat}
                    className="flex items-center justify-between gap-2 bg-black/25 border border-emerald-700/40 rounded-xl px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={profile.avatar}
                        alt={profile.name}
                        className="w-7 h-7 rounded-lg object-cover border border-amber-300/50 shrink-0"
                      />
                      <span className="font-bold text-amber-50 truncate text-xs sm:text-sm">
                        {profile.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => adjustSeatDelta(seat, -100)}
                        className="px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-400/35 text-[11px] font-bold text-rose-200 cursor-pointer"
                      >
                        -100
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustSeatDelta(seat, -50)}
                        className="px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-400/35 text-[11px] font-bold text-rose-200 cursor-pointer"
                      >
                        -50
                      </button>
                      <input
                        type="number"
                        step={10}
                        value={seatInputs[seat]}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSeatInputs((prev) => {
                            const next = [...prev] as [string, string, string, string];
                            next[seat] = v;
                            return next;
                          });
                          setNotice(null);
                        }}
                        className="w-20 px-2 py-0.5 rounded-lg bg-black/45 border border-amber-400/40 text-center text-amber-200 font-black tabular-nums text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => adjustSeatDelta(seat, 50)}
                        className="px-1.5 py-0.5 rounded bg-emerald-900/80 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 cursor-pointer"
                      >
                        +50
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustSeatDelta(seat, 100)}
                        className="px-1.5 py-0.5 rounded bg-emerald-900/80 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 cursor-pointer"
                      >
                        +100
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-emerald-300 min-h-[16px]">
                {notice ?? ''}
              </span>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="emerald-btn px-3.5 py-1 rounded-lg text-xs font-black cursor-pointer"
              >
                保存个人调整
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
