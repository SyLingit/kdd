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
import { TileGalleryModal } from '../components/TileGalleryModal.tsx';
import {
  OrnateAvatarBadge,
  OrnateCapsuleButton,
  OrnatePlaqueButton,
  OrnateTitleLogo,
} from '../components/OrnateTeaUI.tsx';
import { SEAT_PROFILES } from '../constants/players.ts';
import type { CareerStats, PlaySpeed } from '../hooks/useMahjongController.ts';

interface LobbyScreenProps {
  humanName: string;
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
  onUpdateHumanName: (rawName: string) => string;
  onResetAllScores: (initialAmount: number) => void;
  onSaveCustomBalances: (
    balances: [number, number, number, number],
    nextInitialDefault?: number
  ) => void;
  onResetStats: () => void;
}

export function LobbyScreen({
  humanName,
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
  onUpdateHumanName,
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
  const [showTileGallery, setShowTileGallery] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('preview') === 'tiles';
  });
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

  const humanBalance = playerLedger.balances[0];

  const savedProgressText = savedMatch
    ? `第${savedMatch.gameState.circleNumber}圈 · 第${savedMatch.gameState.roundNumber}局`
    : '';

  return (
    <div className="relative h-dvh w-dvw overflow-hidden flex flex-col justify-between safe-table-pad px-3 sm:px-6 py-3 sm:py-5 [@media(max-height:500px)]:py-1.5">
      <img
        src={lobbyBg}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(255, 251, 240, 0.14) 0%, rgba(255, 251, 240, 0) 60%, rgba(56, 38, 16, 0.12) 100%)',
        }}
      />

      {/* 顶栏：左上圆形肖像暖玉徽章 + 右上双金边图标胶囊按钮 */}
      <div className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-2 pt-1">
        <OrnateAvatarBadge
          avatar={SEAT_PROFILES[0].avatar}
          name={humanName}
          balance={humanBalance}
          onClick={() => {
            audioManager.playUiClick();
            setShowScoreReset(true);
          }}
        />

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
          {!isStandalone && (
            <OrnateCapsuleButton
              icon="phone"
              accent
              onClick={() => {
                audioManager.playUiClick();
                setShowInstall(true);
              }}
            >
              装到手机
            </OrnateCapsuleButton>
          )}
          {isStandalone && swReady && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold text-[#166341]"
              style={{
                background: 'linear-gradient(180deg, #fffdf7 0%, #f5ead4 100%)',
                border: '1.5px solid #4fa67a',
              }}
            >
              离线已就绪
            </span>
          )}
          <OrnateCapsuleButton
            icon="gear"
            onClick={() => {
              audioManager.playUiClick();
              setShowSettings(true);
            }}
          >
            设置
          </OrnateCapsuleButton>
          <OrnateCapsuleButton
            icon="help"
            onClick={() => {
              audioManager.playUiClick();
              setShowRules(true);
            }}
          >
            规则
          </OrnateCapsuleButton>
        </div>
      </div>

      {/* 中央主舞台：书法鎏金祥云大标题 + 中式花格牌匾主按钮组 */}
      <div className="relative z-10 w-full max-w-lg mx-auto my-auto flex flex-col items-center text-center gap-4 sm:gap-5 pb-4 sm:pb-6 [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:pb-1">
        <OrnateTitleLogo className="w-[min(88vw,480px)] sm:w-[520px] [@media(max-height:500px)]:w-[290px] h-auto" />

        <div className="w-64 sm:w-72 [@media(max-height:500px)]:w-60 mx-auto flex flex-col gap-3 [@media(max-height:500px)]:gap-2">
          {savedMatch && (
            <OrnatePlaqueButton variant="gold" onClick={onResumeMatch}>
              <span>继续游戏</span>
              <span className="px-2 py-0.5 rounded-full bg-[#7a4b10]/15 text-[#5a3609] text-[11px] font-bold">
                {savedProgressText}
              </span>
            </OrnatePlaqueButton>
          )}

          <OrnatePlaqueButton
            variant={savedMatch ? 'jade' : 'gold'}
            onClick={() => {
              audioManager.playUiClick();
              setShowNewMatch(true);
            }}
          >
            开始游戏
          </OrnatePlaqueButton>

          <OrnatePlaqueButton
            variant={savedMatch ? 'celadon' : 'jade'}
            onClick={() => {
              audioManager.playUiClick();
              setShowHistory(true);
            }}
          >
            历史战绩
          </OrnatePlaqueButton>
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
          humanName={humanName}
          onSaveHumanName={onUpdateHumanName}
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

      {showTileGallery && (
        <TileGalleryModal onClose={() => setShowTileGallery(false)} />
      )}
    </div>
  );
}
