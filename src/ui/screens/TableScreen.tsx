import { useEffect, useMemo, useState } from 'react';
import tableBgUrl from '../../assets/images/table-bg.jpg';
import { audioManager } from '../../audio/audioManager.ts';
import { getReservedWallCount } from '../../engine/tiles.ts';
import type { SeatIndex } from '../../engine/types.ts';
import type { SeatScreenAnchors } from '../../scene3d/MahjongScene3D.ts';
import { ActionBar } from '../components/ActionBar.tsx';
import { EffectOverlay } from '../components/EffectOverlay.tsx';
import {
  OrnateCapsuleButton,
  OrnatePlaqueButton,
} from '../components/OrnateTeaUI.tsx';
import { PlayerProfileModal } from '../components/PlayerProfileModal.tsx';
import { PlayerSeat } from '../components/PlayerSeat.tsx';
import { RoomConfigModal } from '../components/RoomConfigModal.tsx';
import { RulesModal } from '../components/RulesModal.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { TableCanvas3D } from '../components/TableCanvas3D.tsx';
import { TingTooltip } from '../components/TingTooltip.tsx';
import type { MahjongController } from '../hooks/useMahjongController.ts';
import { MatchSummaryModal } from './MatchSummaryModal.tsx';
import { RoundResultModal } from './RoundResultModal.tsx';

interface TableScreenProps {
  controller: MahjongController;
}

export function TableScreen({ controller }: TableScreenProps) {
  const [showRules, setShowRules] = useState(false);
  const [showRoomConfig, setShowRoomConfig] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [inspectingTable, setInspectingTable] = useState(false);
  const [readyResultRound, setReadyResultRound] = useState<number | null>(null);
  const [showTingWaits, setShowTingWaits] = useState(false);
  const [inspectProfileSeat, setInspectProfileSeat] = useState<SeatIndex | null>(null);
  const [huFreezeVignette, setHuFreezeVignette] = useState(false);
  const [skipRevealToken, setSkipRevealToken] = useState(0);
  const [showSkipHint, setShowSkipHint] = useState(false);
  const [seatAnchors, setSeatAnchors] = useState<SeatScreenAnchors | null>(null);

  const {
    gameState,
    speed,
    setSpeed,
    cameraPreset,
    setCameraPreset,
    selectedTileId,
    isTingSelectMode,
    setIsTingSelectMode,
    setSelectedTileId,
    actionToast,
    latestEffect,
    shakeToken,
    seatFloatingDeltas,
    dealContext,
    isDealing,
    completeDealing,
    seatCareerStats,
    humanLegalActions,
    humanClaimOptions,
    remainingCounts,
    selectedTingOption,
    handleHumanTileClick,
    handleHumanTileSwipe,
    confirmTingSelection,
    executeHumanTurnAction,
    executeHumanClaim,
    nextRound,
    exitToLobby,
    startMatch,
  } = controller;

  const tingCandidateKinds = useMemo(
    () =>
      new Set(
        humanLegalActions?.tingDiscardOptions.map((o) => o.discardKind) ?? []
      ),
    [humanLegalActions]
  );

  // 每局开局或新报听时默认折叠右下角听口浮窗，避免遮挡手牌
  useEffect(() => {
    setShowTingWaits(false);
  }, [gameState?.roundNumber, gameState?.players[0]?.isTing]);

  // 终局演出由 3D 导演精准回调触发弹出结算，保留 6500ms 切后台兜底定时器防卡死
  useEffect(() => {
    if (!gameState) return;
    if (gameState.phase !== 'round_over' && gameState.phase !== 'match_over') {
      setInspectingTable(false);
      setReadyResultRound(null);
      setHuFreezeVignette(false);
      setShowSkipHint(false);
      return;
    }
    const roundNum = gameState.roundNumber;
    const isAiHu =
      gameState.roundResult?.outcome === 'hu' &&
      gameState.roundResult.winnerSeat !== null &&
      gameState.roundResult.winnerSeat !== 0;
    let hintTimer: number | null = null;
    let hintFallbackTimer: number | null = null;
    let unsubCue: (() => void) | null = null;
    if (isAiHu) {
      unsubCue = audioManager.subscribeAiHuRevealCue(() => {
        if (hintTimer === null) {
          hintTimer = window.setTimeout(() => {
            setShowSkipHint(true);
          }, 600);
        }
      });
      hintFallbackTimer = window.setTimeout(() => {
        setShowSkipHint(true);
      }, 3800);
    } else {
      hintTimer = window.setTimeout(() => {
        setShowSkipHint(true);
      }, 600);
    }
    const safetyTimer = window.setTimeout(() => {
      setHuFreezeVignette(false);
      setShowSkipHint(false);
      setReadyResultRound(roundNum);
    }, 6500);
    return () => {
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      if (hintFallbackTimer !== null) window.clearTimeout(hintFallbackTimer);
      window.clearTimeout(safetyTimer);
      unsubCue?.();
    };
  }, [gameState?.phase, gameState?.roundNumber]);

  if (!gameState) return null;

  const isRoundEnded =
    gameState.phase === 'round_over' || gameState.phase === 'match_over';
  const isResultModalReady =
    isRoundEnded && readyResultRound === gameState.roundNumber;

  const p0 = gameState.players[0]; // 下：玩家
  const p1 = gameState.players[1]; // 右：下家
  const p2 = gameState.players[2]; // 上：对家
  const p3 = gameState.players[3]; // 左：上家

  const activeSeat: SeatIndex | null =
    gameState.phase === 'awaiting_turn_action' ? gameState.currentTurnSeat : null;

  const activeRules = gameState.config.rules;
  const rulesChipText = `${
    activeRules.scoringMode === 'additive' ? '加点' : '翻倍'
  } · ${activeRules.allowDealerStreak ? '连庄' : '不连庄'} · ${
    activeRules.baoExposedKongBeforeTing ? '包杠' : '不包杠'
  }`;

  const reservedWallCount = getReservedWallCount(gameState.wallTailDrawnCount);
  const playableWallCount = Math.max(0, gameState.wall.length - reservedWallCount);
  const displayCircle =
    isRoundEnded && gameState.roundResult
      ? gameState.roundResult.circleNumber
      : gameState.config.targetCircles !== null
        ? Math.min(gameState.circleNumber, gameState.config.targetCircles)
        : gameState.circleNumber;
  const circleText = `第${displayCircle}圈${
    gameState.config.targetCircles ? `/${gameState.config.targetCircles}` : ''
  } · ${gameState.roundNumber}局`;

  const openProfile = (seat: SeatIndex) => {
    audioManager.playUiClick();
    setInspectProfileSeat(seat);
  };

  return (
    <div className="relative h-dvh w-dvw overflow-hidden bg-[#c4b08b]">
      {/* 2.5D 高清实拍茶室空桌底图 */}
      <img
        src={tableBgUrl}
        alt=""
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* 上层透明 Three.js 真 3D 麻将牌桌（透视与底图 1:1 标定对齐） */}
      <TableCanvas3D
        gameState={gameState}
        speed={speed}
        selectedTileId={selectedTileId}
        isTingSelectMode={isTingSelectMode}
        tingCandidateKinds={tingCandidateKinds}
        cameraPreset={cameraPreset}
        shakeToken={shakeToken}
        skipRevealToken={skipRevealToken}
        dealContext={dealContext}
        onDealComplete={completeDealing}
        onRevealVignetteChange={setHuFreezeVignette}
        onRevealWinSlam={() => audioManager.playTileDraw()}
        onRevealComplete={() => {
          setHuFreezeVignette(false);
          setShowSkipHint(false);
          setReadyResultRound(gameState.roundNumber);
        }}
        onSeatAnchorsUpdate={setSeatAnchors}
        onTileClick={handleHumanTileClick}
        onTileSwipeDiscard={handleHumanTileSwipe}
      />

      {/* 胡牌第 1–2 拍暖茶暗角聚光层 */}
      <div
        className={`pointer-events-none fixed inset-0 z-20 transition-opacity duration-300 ${
          huFreezeVignette ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(28, 19, 8, 0.04) 24%, rgba(28, 19, 8, 0.42) 72%, rgba(16, 10, 4, 0.62) 100%)',
        }}
      />

      {/* 终局推牌演出期间：特效展示稳定后再开放轻点跳过，避免出牌余触误吞特效 */}
      {isRoundEnded && !isResultModalReady && showSkipHint && (
        <button
          type="button"
          aria-label="跳过亮牌动画"
          onClick={() => {
            setSkipRevealToken((n) => n + 1);
            setHuFreezeVignette(false);
            setShowSkipHint(false);
            setReadyResultRound(gameState.roundNumber);
          }}
          className="fixed inset-0 z-30 bg-transparent cursor-pointer"
        >
          <span className="fixed bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#20160b]/65 border border-[#e6c47a]/45 text-[11px] font-bold text-[#fef3c7] tracking-wide pointer-events-none">
            轻点任意处跳过
          </span>
        </button>
      )}

      {/* 上层轻量 2D HUD 叠加层 */}
      <div className="pointer-events-none relative z-10 h-full w-full safe-table-pad flex flex-col justify-between">
        {/* 顶栏 */}
        <div className="relative flex items-start justify-between gap-2 px-1 sm:px-2 pt-0.5">
          <div className="pointer-events-auto flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <OrnateCapsuleButton
                icon="home"
                className="px-2.5 py-1 text-[11px]"
                onClick={() => {
                  if (isRoundEnded) {
                    exitToLobby();
                  } else {
                    audioManager.playUiClick();
                    setConfirmExit(true);
                  }
                }}
              >
                大厅
              </OrnateCapsuleButton>
              <OrnateCapsuleButton
                icon="book"
                className="px-2.5 py-1 text-[11px]"
                onClick={() => {
                  audioManager.playUiClick();
                  setShowRules(true);
                }}
              >
                规则
              </OrnateCapsuleButton>
              <OrnateCapsuleButton
                icon="gear"
                className="px-2.5 py-1 text-[11px]"
                onClick={() => {
                  audioManager.playUiClick();
                  setShowSettings(true);
                }}
              >
                设置
              </OrnateCapsuleButton>
            </div>

            {/* 方案 B：原中央「第X圈/局 · 余X张 · 留14」常驻左上角按钮下方，与右上房规对称 */}
            <div
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold tabular-nums select-none"
              style={{
                background:
                  'linear-gradient(180deg, #fffdf7 0%, #f7edd9 62%, #ebd9b8 100%)',
                border: '1.5px solid #c29e5a',
                boxShadow:
                  '0 3px 10px rgba(72, 48, 16, 0.16), inset 0 0 0 1.5px rgba(255, 251, 240, 0.85)',
                color: '#422b12',
              }}
            >
              <span>{circleText}</span>
              <span className="opacity-35">|</span>
              <span>
                余{' '}
                <strong
                  className={
                    playableWallCount <= 10 ? 'text-rose-700' : 'text-[#166341]'
                  }
                >
                  {playableWallCount}
                </strong>{' '}
                张
              </span>
              <span className="hidden sm:inline opacity-35">|</span>
              <span className="hidden sm:inline text-[#6b5134]">
                庄 {gameState.circleRotationProgress}/4
              </span>
              {dealContext && isDealing && (
                <>
                  <span className="opacity-35">|</span>
                  <span className="text-rose-700">
                    骰 {dealContext.d1}+{dealContext.d2}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-0.5 [@media(max-height:500px)]:top-0 [@media(max-height:500px)]:scale-[0.82] [@media(max-height:500px)]:origin-top">
            <PlayerSeat
              player={p2}
              isDealer={gameState.dealerSeat === 2}
              isActiveTurn={activeSeat === 2}
              floatingDelta={seatFloatingDeltas[2] ?? null}
              compact
              layout="vertical"
              onClick={() => openProfile(2)}
            />
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            <div
              className="flex items-center gap-0.5 rounded-full p-0.5"
              style={{
                background:
                  'linear-gradient(180deg, #fffdf7 0%, #f7edd9 62%, #ebd9b8 100%)',
                border: '1.5px solid #c29e5a',
                boxShadow:
                  '0 3px 10px rgba(72, 48, 16, 0.16), inset 0 0 0 1.5px rgba(255, 251, 240, 0.85)',
              }}
            >
              {(['slow', 'normal', 'fast'] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    setSpeed(sp);
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                    speed === sp
                      ? 'bg-[#b89758] text-white shadow-sm'
                      : 'text-[#5b4328] hover:text-[#3b2713]'
                  }`}
                >
                  {sp === 'slow' ? '慢' : sp === 'normal' ? '中' : '快'}
                </button>
              ))}
            </div>
            {!(isRoundEnded && inspectingTable && !showSummary) && (
              <OrnateCapsuleButton
                title="点击查看当前房间设置"
                className="hidden md:inline-flex px-2.5 py-0.5 text-[10px] sm:text-[11px]"
                onClick={() => {
                  audioManager.playUiClick();
                  setShowRoomConfig(true);
                }}
              >
                {rulesChipText}
              </OrnateCapsuleButton>
            )}
          </div>
        </div>

        {/* 中部左右两家雕花肖像徽章贴边（窄分屏上移避开对手牌列） */}
        <div className="flex items-center justify-between px-1 sm:px-2 my-auto [@media(max-aspect-ratio:4/3)]:mt-6 [@media(max-aspect-ratio:4/3)]:mb-auto">
          <div className="pointer-events-auto [@media(max-aspect-ratio:4/3)]:scale-[0.88] [@media(max-aspect-ratio:4/3)]:origin-top-left">
            <PlayerSeat
              player={p3}
              isDealer={gameState.dealerSeat === 3}
              isActiveTurn={activeSeat === 3}
              floatingDelta={seatFloatingDeltas[3] ?? null}
              compact
              layout="vertical"
              onClick={() => openProfile(3)}
            />
          </div>
          <div className="pointer-events-auto [@media(max-aspect-ratio:4/3)]:scale-[0.88] [@media(max-aspect-ratio:4/3)]:origin-top-right">
            <PlayerSeat
              player={p1}
              isDealer={gameState.dealerSeat === 1}
              isActiveTurn={activeSeat === 1}
              floatingDelta={seatFloatingDeltas[1] ?? null}
              compact
              layout="vertical"
              onClick={() => openProfile(1)}
            />
          </div>
        </div>

        {/* 底部悬浮区：听口提示 + 碰杠胡操作栏 + 左下角玩家信息 */}
        <div className="relative flex flex-col items-center pb-1">
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 mb-[clamp(86px,26.5dvh,235px)] [@media(max-height:500px)]:mb-[clamp(76px,21dvh,104px)]">
            {!isRoundEnded && selectedTingOption && (
              <TingTooltip
                title={
                  isTingSelectMode
                    ? '扣牌后听口：'
                    : '打出此牌可报听：'
                }
                analysis={selectedTingOption.analysis}
                remainingCounts={remainingCounts}
              />
            )}

            {!isDealing && (
              <ActionBar
                gameState={gameState}
                humanLegalActions={humanLegalActions}
                humanClaimOptions={humanClaimOptions}
                isTingSelectMode={isTingSelectMode}
                selectedTileId={selectedTileId}
                hasSelectedTingOption={Boolean(selectedTingOption)}
                onEnterTingMode={() => {
                  audioManager.playUiClick();
                  setIsTingSelectMode(true);
                  setSelectedTileId(null);
                }}
                onCancelTingMode={() => {
                  audioManager.playUiClick();
                  setIsTingSelectMode(false);
                  setSelectedTileId(null);
                }}
                onConfirmTing={confirmTingSelection}
                onSelfDrawHu={() => executeHumanTurnAction({ type: 'self_draw_hu' })}
                onConcealedKong={(kind) =>
                  executeHumanTurnAction({ type: 'concealed_kong', kind })
                }
                onAddedKong={(kind) =>
                  executeHumanTurnAction({ type: 'added_kong', kind })
                }
                onTingAutoPass={() =>
                  executeHumanTurnAction({ type: 'ting_auto_pass' })
                }
                onClaim={executeHumanClaim}
              />
            )}
          </div>

          <div className="pointer-events-auto absolute left-0 sm:left-2 bottom-0.5 sm:bottom-1">
            <PlayerSeat
              player={p0}
              isDealer={gameState.dealerSeat === 0}
              isActiveTurn={activeSeat === 0}
              floatingDelta={seatFloatingDeltas[0] ?? null}
              compact
              layout="vertical"
              onClick={() => openProfile(0)}
            />
          </div>

          {!isRoundEnded && p0.isTing && p0.tingAnalysis && (
            <div className="pointer-events-auto absolute right-1 sm:right-3 bottom-1 flex flex-col items-end gap-1.5">
              {showTingWaits && (
                <TingTooltip
                  analysis={p0.tingAnalysis}
                  remainingCounts={remainingCounts}
                  minimal
                />
              )}
              <button
                type="button"
                onClick={() => {
                  audioManager.playUiClick();
                  setShowTingWaits((v) => !v);
                }}
                aria-expanded={showTingWaits}
                className={`tea-pill px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showTingWaits
                    ? 'ring-2 ring-[#279362] bg-[#fffbf2]'
                    : 'hover:bg-[#fffbf2]'
                }`}
              >
                <span className="px-1 py-0.5 rounded bg-orange-500 text-white text-[10px] font-black leading-none">
                  听
                </span>
                <span>听口</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 终局查看牌桌复盘悬浮栏（置于右上空域，不遮挡任何一家摊牌或窄屏侧边头像） */}
      {isRoundEnded && inspectingTable && !showSummary && (
        <div
          className="fixed z-30 flex items-center gap-1.5 tea-modal-panel px-1.5 py-1 rounded-full animate-modal-pop shadow-xl"
          style={{
            top: 'calc(42px + env(safe-area-inset-top))',
            right: 'max(8px, env(safe-area-inset-right))',
          }}
        >
          <OrnatePlaqueButton
            variant="gold"
            compact
            className="!h-8 !px-3.5"
            onClick={() => {
              audioManager.playUiClick();
              setInspectingTable(false);
            }}
          >
            回到结算
          </OrnatePlaqueButton>
          {gameState.roundResult?.matchFinishedAfterRound ? (
            <OrnatePlaqueButton
              variant="jade"
              compact
              className="!h-8 !px-3.5"
              onClick={() => {
                audioManager.playUiClick();
                setInspectingTable(false);
                setShowSummary(true);
              }}
            >
              查看总榜
            </OrnatePlaqueButton>
          ) : (
            <OrnatePlaqueButton
              variant="jade"
              compact
              className="!h-8 !px-3.5"
              onClick={nextRound}
            >
              下一局
            </OrnatePlaqueButton>
          )}
        </div>
      )}

      {/* 碰杠听胡书法贴图 + 国风金箔/水墨/竹叶粒子特效层 */}
      <EffectOverlay effect={latestEffect} seatAnchors={seatAnchors} />

      {/* 轻量动作播报条（避开顶部居中「玉兰姐姐」牌匾） */}
      {actionToast && (
        <div className="pointer-events-none fixed top-[106px] [@media(max-height:500px)]:top-[62px] left-1/2 -translate-x-1/2 z-30 px-3.5 [@media(max-height:500px)]:px-2.5 py-1 [@media(max-height:500px)]:py-0.5 rounded-full bg-[#faf4e6]/95 border border-[#c5a46c] text-xs [@media(max-height:500px)]:text-[10px] font-bold text-[#452c11] shadow-lg">
          {actionToast}
        </div>
      )}

      {/* 返回大厅确认（进度自动保存） */}
      {confirmExit && (
        <div className="fixed inset-0 z-50 bg-[#2b1f10]/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tea-modal-panel rounded-2xl w-full max-w-xs p-5 text-center space-y-4 animate-modal-pop">
            <h3 className="text-base font-black text-[#422a10]">返回大厅？</h3>
            <p className="text-xs text-[#73593a]">当前进度已自动保存</p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  audioManager.playUiClick();
                  setConfirmExit(false);
                }}
                className="tea-pill px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer hover:bg-[#fffbf2]"
              >
                继续对局
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  exitToLobby();
                }}
                className="tea-btn-gold px-4 py-1.5 rounded-xl text-xs font-black cursor-pointer"
              >
                暂存回大厅
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 规则、房间设置、设置与玩家档案弹窗 */}
      {showRoomConfig && (
        <RoomConfigModal
          activeRules={gameState.config.rules}
          onClose={() => setShowRoomConfig(false)}
        />
      )}
      {showRules && (
        <RulesModal
          activeRules={gameState.config.rules}
          targetCircles={gameState.config.targetCircles}
          onClose={() => setShowRules(false)}
        />
      )}
      {showSettings && (
        <SettingsModal
          speed={speed}
          cameraPreset={cameraPreset}
          onChangeSpeed={setSpeed}
          onChangeCameraPreset={setCameraPreset}
          onClose={() => setShowSettings(false)}
        />
      )}
      {inspectProfileSeat !== null && (
        <PlayerProfileModal
          seat={inspectProfileSeat}
          gameState={gameState}
          career={seatCareerStats[inspectProfileSeat]}
          onClose={() => setInspectProfileSeat(null)}
        />
      )}

      {/* 单局结算 */}
      {isResultModalReady && !inspectingTable && !showSummary && (
        <RoundResultModal
          gameState={gameState}
          onInspectTable={() => setInspectingTable(true)}
          onNextRound={nextRound}
          onFinishToSummary={() => setShowSummary(true)}
        />
      )}

      {/* 完圈总榜 */}
      {gameState.phase === 'match_over' && showSummary && (
        <MatchSummaryModal
          gameState={gameState}
          onPlayAgain={() => {
            setShowSummary(false);
            startMatch(gameState.config);
          }}
          onBackToLobby={() => {
            setShowSummary(false);
            exitToLobby();
          }}
        />
      )}
    </div>
  );
}
