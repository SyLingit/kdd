import { getTileName } from '../../engine/tiles.ts';
import type {
  ClaimDecision,
  GameState,
  LegalTurnActions,
  TileKind,
} from '../../engine/types.ts';
import { MahjongTile } from './MahjongTile.tsx';

interface ActionBarProps {
  gameState: GameState;
  humanLegalActions: LegalTurnActions | null;
  humanClaimOptions: ClaimDecision['type'][];
  isTingSelectMode: boolean;
  selectedTileId: number | null;
  hasSelectedTingOption: boolean;
  onEnterTingMode: () => void;
  onCancelTingMode: () => void;
  onConfirmTing: () => void;
  onConcealedKong: (kind: TileKind) => void;
  onAddedKong: (kind: TileKind) => void;
  onTingAutoPass: () => void;
  onClaim: (decision: ClaimDecision) => void;
}

export function ActionBar({
  gameState,
  humanLegalActions,
  humanClaimOptions,
  isTingSelectMode,
  hasSelectedTingOption,
  onEnterTingMode,
  onCancelTingMode,
  onConfirmTing,
  onConcealedKong,
  onAddedKong,
  onTingAutoPass,
  onClaim,
}: ActionBarProps) {
  const human = gameState.players[0];

  // 1. 报听扣牌选择模式
  if (isTingSelectMode) {
    return (
      <div className="flex items-center gap-2 glass-panel px-3 py-1.5 rounded-full animate-modal-pop">
        <span className="text-xs text-amber-200 font-bold">
          请选择带「听」角标的牌扣牌报听
        </span>
        {hasSelectedTingOption && (
          <button
            type="button"
            onClick={onConfirmTing}
            className="gold-btn px-3.5 py-1 rounded-full text-xs font-black cursor-pointer"
          >
            确认扣牌报听
          </button>
        )}
        <button
          type="button"
          onClick={onCancelTingMode}
          className="px-3 py-1 rounded-full bg-emerald-900/90 border border-emerald-400/40 text-xs font-bold text-emerald-100 cursor-pointer"
        >
          取消
        </button>
      </div>
    );
  }

  // 2. 响应窗口（点炮胡 / 抢杠胡 / 明杠 / 碰 / 过）
  if (humanClaimOptions.length > 0) {
    const isRobKong = gameState.phase === 'awaiting_rob_kong';
    const targetKind = isRobKong
      ? gameState.pendingRobKong?.kind
      : gameState.pendingClaim?.kind;

    return (
      <div className="flex items-center gap-2.5 glass-panel px-3.5 py-2 rounded-2xl animate-modal-pop">
        {targetKind !== undefined && (
          <div className="flex items-center gap-1.5 pr-2 border-r border-amber-400/30">
            <MahjongTile kind={targetKind} variant="mini" />
            <span className="text-xs font-bold text-amber-100">
              {getTileName(targetKind)}
            </span>
          </div>
        )}

        {humanClaimOptions.includes('hu') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'hu' })}
            className="crimson-btn px-4 py-1.5 rounded-xl text-sm font-black tracking-wider cursor-pointer animate-pulse-glow"
          >
            {isRobKong ? '抢杠胡' : '胡'}
          </button>
        )}
        {humanClaimOptions.includes('exposed_kong') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'exposed_kong' })}
            className="gold-btn px-4 py-1.5 rounded-xl text-sm font-black cursor-pointer"
          >
            明杠
          </button>
        )}
        {humanClaimOptions.includes('pong') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'pong' })}
            className="emerald-btn px-4 py-1.5 rounded-xl text-sm font-black cursor-pointer"
          >
            碰
          </button>
        )}
        <button
          type="button"
          onClick={() => onClaim({ type: 'pass' })}
          className="px-3.5 py-1.5 rounded-xl bg-slate-800/90 border border-slate-400/40 text-xs font-bold text-slate-200 cursor-pointer hover:bg-slate-700"
        >
          过
        </button>
      </div>
    );
  }

  // 3. 自己出牌阶段（未报听：可报听 / 暗杠 / 补杠；已报听刚摸牌可杠）
  if (!humanLegalActions) return null;

  const hasTing = !human.isTing && humanLegalActions.tingDiscardOptions.length > 0;
  const hasConcealedKong = humanLegalActions.canConcealedKongKinds.length > 0;
  const hasAddedKong = humanLegalActions.canAddedKongKinds.length > 0;
  const showTingKongPass =
    human.isTing &&
    humanLegalActions.mustChooseTingAutoPass &&
    (hasConcealedKong || hasAddedKong);

  if (!hasTing && !hasConcealedKong && !hasAddedKong && !showTingKongPass) {
    return null;
  }

  return (
    <div className="flex items-center gap-2 glass-panel px-3 py-1.5 rounded-2xl animate-modal-pop">
      {hasTing && (
        <button
          type="button"
          onClick={onEnterTingMode}
          className="crimson-btn px-4 py-1.5 rounded-xl text-sm font-black tracking-wider cursor-pointer animate-pulse-glow"
        >
          报听
        </button>
      )}
      {humanLegalActions.canConcealedKongKinds.map((k) => (
        <button
          key={`ck-${k}`}
          type="button"
          onClick={() => onConcealedKong(k)}
          className="gold-btn px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black cursor-pointer"
        >
          暗杠 {getTileName(k)}
        </button>
      ))}
      {humanLegalActions.canAddedKongKinds.map((k) => (
        <button
          key={`ak-${k}`}
          type="button"
          onClick={() => onAddedKong(k)}
          className="gold-btn px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black cursor-pointer"
        >
          补杠 {getTileName(k)}
        </button>
      ))}
      {showTingKongPass && (
        <button
          type="button"
          onClick={onTingAutoPass}
          className="px-3.5 py-1.5 rounded-xl bg-slate-800/90 border border-slate-400/40 text-xs font-bold text-slate-200 cursor-pointer"
        >
          过（自动打出）
        </button>
      )}
    </div>
  );
}
