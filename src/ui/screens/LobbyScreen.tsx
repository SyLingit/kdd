import { useEffect, useState } from 'react';
import lobbyBg from '../../assets/images/lobby-bg.jpg';
import { audioManager } from '../../audio/audioManager.ts';
import type { CameraPreset } from '../../scene3d/MahjongScene3D.ts';
import { InstallGuideModal } from '../components/InstallGuideModal.tsx';
import { RulesModal } from '../components/RulesModal.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { StatsModal } from '../components/StatsModal.tsx';
import { SEAT_PROFILES } from '../constants/players.ts';
import type { CareerStats, PlaySpeed } from '../hooks/useMahjongController.ts';

interface LobbyScreenProps {
  careerStats: CareerStats;
  speed: PlaySpeed;
  cameraPreset: CameraPreset;
  onChangeSpeed: (s: PlaySpeed) => void;
  onChangeCameraPreset: (p: CameraPreset) => void;
  onStartMatch: (circles: 1 | 2 | 4 | null) => void;
  onResetStats: () => void;
}

const CIRCLE_OPTIONS: Array<{
  value: 1 | 2 | 4 | null;
  label: string;
  sub: string;
}> = [
  { value: 1, label: '1 圈', sub: '换庄 4 次' },
  { value: 2, label: '2 圈', sub: '换庄 8 次' },
  { value: 4, label: '4 圈', sub: '换庄 16 次' },
  { value: null, label: '无限局', sub: '自由连打' },
];

export function LobbyScreen({
  careerStats,
  speed,
  cameraPreset,
  onChangeSpeed,
  onChangeCameraPreset,
  onStartMatch,
  onResetStats,
}: LobbyScreenProps) {
  const [circles, setCircles] = useState<1 | 2 | 4 | null>(2);
  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStats, setShowStats] = useState(false);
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

  const winRate =
    careerStats.totalRounds > 0
      ? Math.round((careerStats.humanWins / careerStats.totalRounds) * 100)
      : 0;

  return (
    <div className="relative h-dvh w-dvw overflow-hidden flex items-center justify-center safe-table-pad">
      <img
        src={lobbyBg}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-emerald-950/45 to-black/70" />

      <div className="relative z-10 w-full max-w-3xl px-3 flex flex-col gap-3">
        {/* 顶栏：玩家名片 + 战绩 + 设置 + 规则 */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              setShowStats(true);
            }}
            className="flex items-center gap-2.5 glass-panel px-3 py-1.5 rounded-2xl cursor-pointer hover:border-amber-300/70 transition-colors text-left"
          >
            <img
              src={SEAT_PROFILES[0].avatar}
              alt={SEAT_PROFILES[0].name}
              className="w-10 h-10 rounded-xl object-cover border border-amber-300/70"
            />
            <div>
              <div className="text-sm font-black text-amber-100">
                {SEAT_PROFILES[0].name}
              </div>
              <div className="text-[11px] text-amber-300/90 tabular-nums">
                累计 {careerStats.totalScore >= 0 ? `+${careerStats.totalScore}` : careerStats.totalScore} 分 · 胜率 {winRate}%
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
                setShowStats(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-950/85 border border-amber-400/40 text-xs sm:text-sm font-bold text-amber-200 cursor-pointer hover:bg-emerald-900"
            >
              战绩
            </button>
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
              className="px-3.5 py-1.5 rounded-xl bg-emerald-950/85 border border-amber-400/45 text-xs sm:text-sm font-bold text-amber-200 cursor-pointer hover:bg-emerald-900"
            >
              规则速查
            </button>
          </div>
        </div>

        {/* 中央主面板 */}
        <div className="glass-panel rounded-3xl p-4 sm:p-6 mahjong-wood-frame border-2 border-amber-400/50 text-center space-y-4">
          <div>
            <div className="inline-block px-3 py-0.5 rounded-full bg-emerald-950/80 border border-amber-400/40 text-[11px] font-bold text-amber-300 mb-1.5">
              136 张报听扣点单机版 · 3D 立体牌桌
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow">
              山西扣点麻将
            </h1>
            <p className="text-xs text-amber-100/75 mt-1">
              1-2点禁胡 · 3-5点仅自摸 · 6+点可接炮 · 报听扣牌 · 传统轮庄圈数制
            </p>
          </div>

          {/* 圈数选择 */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-amber-200/90">
              选择对局圈数（庄家转满 4 位为 1 圈，连庄不推进圈数）
            </div>
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {CIRCLE_OPTIONS.map((opt) => {
                const active = circles === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => {
                      audioManager.playUiClick();
                      setCircles(opt.value);
                    }}
                    className={`rounded-xl py-2 sm:py-2.5 px-2 border transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-amber-300/30 to-amber-500/20 border-amber-300 shadow-[0_0_14px_rgba(252,211,77,0.45)]'
                        : 'bg-emerald-950/75 border-amber-400/25 hover:border-amber-300/50'
                    }`}
                  >
                    <div
                      className={`text-sm sm:text-base font-black ${
                        active ? 'text-amber-200' : 'text-emerald-100'
                      }`}
                    >
                      {opt.label}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-amber-100/70">
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 出牌速度 + 开始按钮 */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 bg-emerald-950/75 px-3 py-1.5 rounded-xl border border-amber-400/25 text-xs">
              <span className="text-amber-200/80 font-bold mr-1">AI节奏</span>
              {(['slow', 'normal', 'fast'] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    onChangeSpeed(sp);
                  }}
                  className={`px-2.5 py-0.5 rounded-lg font-bold cursor-pointer ${
                    speed === sp
                      ? 'bg-amber-400 text-amber-950'
                      : 'text-emerald-100/80 hover:text-amber-200'
                  }`}
                >
                  {sp === 'slow' ? '慢速' : sp === 'normal' ? '标准' : '极速'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onStartMatch(circles)}
              className="gold-btn w-full sm:w-auto px-10 py-2.5 sm:py-3 rounded-2xl text-base sm:text-lg font-black tracking-wider cursor-pointer"
            >
              开始对局
            </button>
          </div>
        </div>
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showSettings && (
        <SettingsModal
          speed={speed}
          cameraPreset={cameraPreset}
          onChangeSpeed={onChangeSpeed}
          onChangeCameraPreset={onChangeCameraPreset}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showStats && (
        <StatsModal
          stats={careerStats}
          onReset={onResetStats}
          onClose={() => setShowStats(false)}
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
