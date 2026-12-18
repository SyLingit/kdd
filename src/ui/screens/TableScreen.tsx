import { useEffect, useMemo, useState } from 'react';
import tableBgUrl from '../../assets/images/table-bg.jpg';
import { audioManager } from '../../audio/audioManager.ts';
import type { SeatIndex } from '../../engine/types.ts';
import { ActionBar } from '../components/ActionBar.tsx';
import { EffectOverlay } from '../components/EffectOverlay.tsx';
import {
  OrnateCapsuleButton,
  OrnatePlaqueButton,
} from '../components/OrnateTeaUI.tsx';
import { PlayerProfileModal } from '../components/PlayerProfileModal.tsx';
import { PlayerSeat } from '../components/PlayerSeat.tsx';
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
  const [showSettings, setShowSettings] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [inspectingTable, setInspectingTable] = useState(false);
  const [readyResultRound, setReadyResultRound] = useState<number | null>(null);
  const [showTingWaits, setShowTingWaits] = useState(false);
  const [inspectProfileSeat, setInspectProfileSeat] = useState<SeatIndex | null>(null);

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

  // 终局先留 ~1.05s 给 3D 四家摊牌与胡牌/荒庄动画展示，再自动弹出结算面板
  useEffect(() => {
    if (!gameState) return;
    if (gameState.phase !== 'round_over' && gameState.phase !== 'match_over') {
      setInspectingTable(false);
      setReadyResultRound(null);
      return;
    }
    const roundNum = gameState.roundNumber;
    const timer = window.setTimeout(() => {
      setReadyResultRound(roundNum);
    }, 1050);
    return () => window.clearTimeout(timer);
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
        selectedTileId={selectedTileId}
        isTingSelectMode={isTingSelectMode}
        tingCandidateKinds={tingCandidateKinds}
        cameraPreset={cameraPreset}
        shakeToken={shakeToken}
        onTileClick={handleHumanTileClick}
        onTileSwipeDiscard={handleHumanTileSwipe}
      />

      {/* 上层轻量 2D HUD 叠加层 */}
      <div className="pointer-events-none relative z-10 h-full w-full safe-table-pad flex flex-col justify-between">
        {/* 顶栏 */}
        <div className="relative flex items-start justify-between gap-2 px-1 sm:px-2 pt-0.5">
          <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap">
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

          <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-0.5">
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
                title="点击查看本场房规明细"
                className="hidden md:inline-flex px-2.5 py-0.5 text-[10px] sm:text-[11px]"
                onClick={() => {
                  audioManager.playUiClick();
                  setShowRules(true);
                }}
              >
                {rulesChipText}
              </OrnateCapsuleButton>
            )}
          </div>
        </div>

        {/* 中部左右两家雕花肖像徽章贴边 */}
        <div className="flex items-center justify-between px-1 sm:px-2 my-auto">
          <div className="pointer-events-auto">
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
          <div className="pointer-events-auto">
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
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 mb-[clamp(76px,22dvh,128px)]">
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

      {/* 终局查看牌桌复盘悬浮栏（置于右上空域，不遮挡任何一家摊牌） */}
      {isRoundEnded && inspectingTable && !showSummary && (
        <div
          className="fixed z-30 flex items-center gap-2 tea-modal-panel px-2.5 py-1.5 rounded-full animate-modal-pop shadow-xl"
          style={{
            top: 'calc(52px + env(safe-area-inset-top))',
            right: 'max(8px, env(safe-area-inset-right))',
          }}
        >
          <OrnatePlaqueButton
            variant="gold"
            compact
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
              onClick={nextRound}
            >
              下一局
            </OrnatePlaqueButton>
          )}
        </div>
      )}

      {/* 碰杠听胡书法大字 + 金光粒子特效层 */}
      <EffectOverlay effect={latestEffect} />

      {/* 轻量动作播报条 */}
      {actionToast && (
        <div className="pointer-events-none fixed top-[60px] left-1/2 -translate-x-1/2 z-30 px-3.5 py-1 rounded-full bg-[#faf4e6]/95 border border-[#c5a46c] text-xs font-bold text-[#452c11] shadow-lg">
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

      {/* 规则、设置与玩家档案弹窗 */}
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
            startMatch(gameState.config.targetCircles, gameState.config.rules);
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
