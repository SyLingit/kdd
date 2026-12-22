import { getTileName, tileKindOf } from '../../engine/tiles.ts';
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
  onSelfDrawHu: () => void;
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
  onSelfDrawHu,
  onConcealedKong,
  onAddedKong,
  onTingAutoPass,
  onClaim,
}: ActionBarProps) {
  const human = gameState.players[0];

  // 1. 报听扣牌选择模式
  if (isTingSelectMode) {
    return (
      <div className="flex items-center gap-1.5 tea-modal-panel px-2.5 py-1 rounded-full animate-modal-pop">
        {hasSelectedTingOption && (
          <button
            type="button"
            onClick={onConfirmTing}
            className="tea-btn-gold px-2.5 py-0.5 rounded-full text-[11px] font-black cursor-pointer"
          >
            确认报听
          </button>
        )}
        <button
          type="button"
          onClick={onCancelTingMode}
          className="px-2.5 py-0.5 rounded-full bg-[#e8dcc5] border border-[#bfa270] text-[11px] font-bold text-[#4a341b] cursor-pointer hover:bg-[#efe4ce]"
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
      <div className="flex items-center gap-1.5 tea-modal-panel px-2.5 py-1 rounded-xl animate-modal-pop">
        {targetKind !== undefined && (
          <div className="flex items-center gap-1 pr-1.5 border-r border-[#c8ab76]/60">
            <MahjongTile kind={targetKind} variant="mini" />
            <span className="text-[11px] font-bold text-[#3b2713]">
              {getTileName(targetKind)}
            </span>
          </div>
        )}

        {humanClaimOptions.includes('hu') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'hu' })}
            className="crimson-btn px-3 py-1 rounded-lg text-xs font-black tracking-wider cursor-pointer animate-pulse-glow"
          >
            {isRobKong ? '抢杠胡' : '胡'}
          </button>
        )}
        {humanClaimOptions.includes('exposed_kong') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'exposed_kong' })}
            className="tea-btn-gold px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-black cursor-pointer"
          >
            杠
          </button>
        )}
        {humanClaimOptions.includes('pong') && (
          <button
            type="button"
            onClick={() => onClaim({ type: 'pong' })}
            className="tea-btn-jade px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-black cursor-pointer"
          >
            碰
          </button>
        )}
        <button
          type="button"
          onClick={() => onClaim({ type: 'pass' })}
          className="px-2.5 py-1 rounded-lg bg-[#e8dcc5] border border-[#bfa270] text-[11px] font-bold text-[#4a341b] cursor-pointer hover:bg-[#efe4ce]"
        >
          过
        </button>
      </div>
    );
  }

  // 3. 自己出牌阶段（未报听：可报听 / 暗杠 / 补杠；已报听刚摸牌可自摸/杠/过）
  if (!humanLegalActions) return null;

  const hasTing = !human.isTing && humanLegalActions.tingDiscardOptions.length > 0;
  const hasSelfDrawHu = human.isTing && humanLegalActions.canSelfDrawHu;
  const hasConcealedKong = humanLegalActions.canConcealedKongKinds.length > 0;
  const hasAddedKong = humanLegalActions.canAddedKongKinds.length > 0;
  const showTingPass =
    human.isTing &&
    humanLegalActions.mustChooseTingAutoPass &&
    (hasSelfDrawHu || hasConcealedKong || hasAddedKong);

  if (
    !hasTing &&
    !hasSelfDrawHu &&
    !hasConcealedKong &&
    !hasAddedKong &&
    !showTingPass
  ) {
    return null;
  }

  const drawnKind =
    hasSelfDrawHu && human.drawnTileId !== null
      ? tileKindOf(human.drawnTileId)
      : undefined;

  const totalKongChoices =
    humanLegalActions.canConcealedKongKinds.length +
    humanLegalActions.canAddedKongKinds.length;

  return (
    <div className="flex items-center gap-1.5 tea-modal-panel px-2.5 py-1 rounded-xl animate-modal-pop">
      {drawnKind !== undefined && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-[#c8ab76]/60">
          <MahjongTile kind={drawnKind} variant="mini" />
          <span className="text-[11px] font-bold text-[#3b2713]">
            {getTileName(drawnKind)}
          </span>
        </div>
      )}
      {hasTing && (
        <button
          type="button"
          onClick={onEnterTingMode}
          className="crimson-btn px-3 py-1 rounded-lg text-xs font-black tracking-wider cursor-pointer animate-pulse-glow"
        >
          报听
        </button>
      )}
      {hasSelfDrawHu && (
        <button
          type="button"
          onClick={onSelfDrawHu}
          className="crimson-btn px-3 py-1 rounded-lg text-xs font-black tracking-wider cursor-pointer animate-pulse-glow"
        >
          自摸
        </button>
      )}
      {humanLegalActions.canConcealedKongKinds.map((k) => (
        <button
          key={`ck-${k}`}
          type="button"
          onClick={() => onConcealedKong(k)}
          className="tea-btn-gold px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-black cursor-pointer"
        >
          {totalKongChoices > 1 ? `杠 ${getTileName(k)}` : '杠'}
        </button>
      ))}
      {humanLegalActions.canAddedKongKinds.map((k) => (
        <button
          key={`ak-${k}`}
          type="button"
          onClick={() => onAddedKong(k)}
          className="tea-btn-gold px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-black cursor-pointer"
        >
          {totalKongChoices > 1 ? `杠 ${getTileName(k)}` : '杠'}
        </button>
      ))}
      {showTingPass && (
        <button
          type="button"
          onClick={onTingAutoPass}
          className="px-2.5 py-1 rounded-lg bg-[#e8dcc5] border border-[#bfa270] text-[11px] font-bold text-[#4a341b] cursor-pointer hover:bg-[#efe4ce]"
        >
          过
        </button>
      )}
    </div>
  );
}
