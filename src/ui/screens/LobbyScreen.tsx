import { useEffect, useState } from 'react';
import lobbyBg from '../../assets/images/lobby-bg.jpg';
import { audioManager } from '../../audio/audioManager.ts';
import type { MatchRulesConfig } from '../../engine/types.ts';
import type { CameraPreset } from '../../scene3d/MahjongScene3D.ts';
import type {
  AllSeatCareerStats,
  MatchPreferences,
  PlayerLedger,
  RoundHistoryEntry,
  SavedMatchSnapshot,
} from '../../storage/persistence.ts';
import { HistoryModal } from '../components/HistoryModal.tsx';
import { InstallGuideModal } from '../components/InstallGuideModal.tsx';
import { NewMatchModal } from '../components/NewMatchModal.tsx';
import { RulesModal } from '../components/RulesModal.tsx';
import { ScoreResetModal } from '../components/ScoreResetModal.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { SEAT_PROFILES } from '../constants/players.ts';
import type { CareerStats, PlaySpeed } from '../hooks/useMahjongController.ts';

interface LobbyScreenProps {
  careerStats: CareerStats;
  matchPrefs: MatchPreferences;
  playerLedger: PlayerLedger;
  seatCareerStats: AllSeatCareerStats;
  recentRounds: readonly RoundHistoryEntry[];
  savedMatch: SavedMatchSnapshot | null;
  speed: PlaySpeed;
  cameraPreset: CameraPreset;
  onChangeSpeed: (s: PlaySpeed) => void;
  onChangeCameraPreset: (p: CameraPreset) => void;
  onStartMatch: (circles: 1 | 2 | 4 | null, rules: MatchRulesConfig) => void;
  onResumeMatch: () => void;
  onResetAllScores: (initialAmount: number) => void;
  onSaveCustomBalances: (
    balances: [number, number, number, number],
    nextInitialDefault?: number
  ) => void;
  onResetStats: () => void;
}

export function LobbyScreen({
  careerStats,
  matchPrefs,
  playerLedger,
  seatCareerStats,
  recentRounds,
  savedMatch,
  speed,
  cameraPreset,
  onChangeSpeed,
  onChangeCameraPreset,
  onStartMatch,
  onResumeMatch,
  onResetAllScores,
  onSaveCustomBalances,
  onResetStats,
}: LobbyScreenProps) {
  const [showNewMatch, setShowNewMatch] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showScoreReset, setShowScoreReset] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isStandalone] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const humanRounds = seatCareerStats[0].totalRounds || careerStats.totalRounds;
  const humanWins = seatCareerStats[0].wins || careerStats.humanWins;
  const winRate =
    humanRounds > 0 ? Math.round((humanWins / humanRounds) * 100) : 0;
  const humanBalance = playerLedger.balances[0];

  const savedProgressText = savedMatch
    ? `第${savedMatch.gameState.circleNumber}圈 · 第${savedMatch.gameState.roundNumber}局`
    : '';

  return (
    <div className="relative h-dvh w-dvw overflow-hidden flex flex-col justify-between safe-table-pad px-3 sm:px-6 py-3 sm:py-5">
      <img
        src={lobbyBg}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-emerald-950/35 to-black/75" />

      {/* 极简顶栏 */}
      <div className="relative z-10 w-full max-w-4xl mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioManager.playUiClick();
            setShowScoreReset(true);
          }}
          className="flex items-center gap-2.5 glass-panel px-3 py-1.5 rounded-2xl cursor-pointer hover:border-amber-300/70 transition-colors text-left"
        >
          <img
            src={SEAT_PROFILES[0].avatar}
            alt={SEAT_PROFILES[0].name}
            className="w-9 h-9 rounded-xl object-cover border border-amber-300/70"
          />
          <div>
            <div className="text-xs sm:text-sm font-black text-amber-100">
              {SEAT_PROFILES[0].name}
            </div>
            <div className="text-[11px] text-amber-300/90 tabular-nums">
              余额{' '}
              <span className={humanBalance < 0 ? 'text-rose-300 font-bold' : 'font-bold'}>
                {humanBalance}
              </span>{' '}
              · 胜率 {winRate}%
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
          {!isStandalone && (
            <button
              type="button"
              onClick={() => {
                audioManager.playUiClick();
                setShowInstall(true);
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-900/90 border border-emerald-400/50 text-xs sm:text-sm font-bold text-emerald-200 cursor-pointer hover:bg-emerald-800"
            >
              装到手机
            </button>
          )}
          {isStandalone && swReady && (
            <span className="px-2.5 py-1 rounded-xl bg-emerald-950/85 border border-emerald-400/40 text-[11px] font-bold text-emerald-300">
              离线已就绪
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              setShowSettings(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-950/85 border border-amber-400/40 text-xs sm:text-sm font-bold text-amber-200 cursor-pointer hover:bg-emerald-900"
          >
            设置
          </button>
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              setShowRules(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-950/85 border border-amber-400/45 text-xs sm:text-sm font-bold text-amber-200 cursor-pointer hover:bg-emerald-900"
          >
            规则
          </button>
        </div>
      </div>

      {/* 中央极简主舞台：大标题 + 主按钮组 */}
      <div className="relative z-10 w-full max-w-md mx-auto my-auto flex flex-col items-center text-center gap-5 sm:gap-6">
        <h1 className="text-3xl sm:text-5xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_4px_16px_rgba(0,0,0,0.75)] select-none">
          山西扣点麻将
        </h1>

        <div className="w-56 sm:w-60 mx-auto flex flex-col gap-2.5">
          {savedMatch && (
            <button
              type="button"
              onClick={onResumeMatch}
              className="gold-btn w-full py-2.5 sm:py-3 rounded-2xl text-base sm:text-lg font-black tracking-wider cursor-pointer flex items-center justify-center gap-2 shadow-xl"
            >
              <span>继续游戏</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-950/25 text-[11px] font-bold">
                {savedProgressText}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              setShowNewMatch(true);
            }}
            className={`${
              savedMatch
                ? 'emerald-btn border-amber-300/60'
                : 'gold-btn'
            } w-full py-2.5 sm:py-3 rounded-2xl text-base sm:text-lg font-black tracking-wider cursor-pointer shadow-xl`}
          >
            开始游戏
          </button>

          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              setShowHistory(true);
            }}
            className="w-full py-2.5 rounded-2xl bg-emerald-950/85 border border-amber-400/45 text-sm sm:text-base font-bold text-amber-200 cursor-pointer hover:bg-emerald-900 transition-colors shadow-lg"
          >
            历史战绩
          </button>
        </div>
      </div>

      <div className="relative z-10 h-1" />

      {showNewMatch && (
        <NewMatchModal
          initialPrefs={matchPrefs}
          speed={speed}
          playerLedger={playerLedger}
          savedMatch={savedMatch}
          onChangeSpeed={onChangeSpeed}
          onOpenScoreReset={() => setShowScoreReset(true)}
          onConfirmStart={(circles, rules) => {
            setShowNewMatch(false);
            onStartMatch(circles, rules);
          }}
          onClose={() => setShowNewMatch(false)}
        />
      )}

      {showHistory && (
        <HistoryModal
          recentRounds={recentRounds}
          careerStats={careerStats}
          seatCareerStats={seatCareerStats}
          playerLedger={playerLedger}
          onOpenScoreReset={() => setShowScoreReset(true)}
          onResetCareer={onResetStats}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showScoreReset && (
        <ScoreResetModal
          ledger={playerLedger}
          onResetAllUniform={onResetAllScores}
          onSaveCustomBalances={onSaveCustomBalances}
          onClose={() => setShowScoreReset(false)}
        />
      )}

      {showRules && (
        <RulesModal
          activeRules={matchPrefs.rules}
          targetCircles={matchPrefs.targetCircles}
          onClose={() => setShowRules(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          speed={speed}
          cameraPreset={cameraPreset}
          onChangeSpeed={onChangeSpeed}
          onChangeCameraPreset={onChangeCameraPreset}
          onOpenScoreReset={() => {
            setShowSettings(false);
            setShowScoreReset(true);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showInstall && (
        <InstallGuideModal
          swReady={swReady}
          isStandalone={isStandalone}
          isOnline={isOnline}
          onClose={() => setShowInstall(false)}
        />
      )}
    </div>
  );
}
