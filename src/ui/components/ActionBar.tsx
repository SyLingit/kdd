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

type MedallionVariant = 'crimson' | 'gold' | 'jade' | 'ivory';

const MEDALLION_STYLES: Record<
  MedallionVariant,
  {
    bg: string;
    border: string;
    ring: string;
    text: string;
    size: string;
    shadow: string;
  }
> = {
  crimson: {
    bg: 'linear-gradient(155deg, #e03c2c 0%, #a31814 58%, #6e0e0b 100%)',
    border: '2px solid #fae09b',
    ring: 'inset 0 0 0 1.5px rgba(255, 232, 176, 0.45), inset 0 2px 6px rgba(255, 224, 180, 0.35)',
    text: '#fff6d6',
    size: 'w-12 h-12 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-11 [@media(max-height:500px)]:h-11',
    shadow: '0 6px 18px rgba(110, 14, 11, 0.58)',
  },
  gold: {
    bg: 'linear-gradient(155deg, #fce494 0%, #d89b28 58%, #9c6510 100%)',
    border: '2px solid #fff3c7',
    ring: 'inset 0 0 0 1.5px rgba(255, 248, 220, 0.55), inset 0 2px 5px rgba(255, 255, 240, 0.4)',
    text: '#3b1e03',
    size: 'w-11 h-11 sm:w-[52px] sm:h-[52px] [@media(max-height:500px)]:w-10 [@media(max-height:500px)]:h-10',
    shadow: '0 6px 16px rgba(92, 56, 8, 0.48)',
  },
  jade: {
    bg: 'linear-gradient(155deg, #3bbd84 0%, #1d8657 58%, #115c3a 100%)',
    border: '2px solid #f0d797',
    ring: 'inset 0 0 0 1.5px rgba(255, 246, 214, 0.4), inset 0 2px 5px rgba(210, 255, 232, 0.3)',
    text: '#fffdf2',
    size: 'w-11 h-11 sm:w-[52px] sm:h-[52px] [@media(max-height:500px)]:w-10 [@media(max-height:500px)]:h-10',
    shadow: '0 6px 16px rgba(14, 72, 46, 0.5)',
  },
  ivory: {
    bg: 'linear-gradient(155deg, #fffdf6 0%, #efe2c8 62%, #dcc6a0 100%)',
    border: '1.5px solid #b59254',
    ring: 'inset 0 0 0 1.5px rgba(255, 253, 246, 0.85)',
    text: '#4a3217',
    size: 'w-10 h-10 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9',
    shadow: '0 5px 14px rgba(58, 38, 12, 0.36)',
  },
};

function ActionMedallion({
  label,
  subLabel,
  variant,
  glow = false,
  onClick,
}: {
  label: string;
  subLabel?: string;
  variant: MedallionVariant;
  glow?: boolean;
  onClick: () => void;
}) {
  const st = MEDALLION_STYLES[variant];
  const textLen = Array.from(label).length;
  const textSize =
    textLen >= 3
      ? 'text-[11px] sm:text-xs'
      : textLen === 2
        ? 'text-xs sm:text-sm'
        : 'text-base sm:text-lg [@media(max-height:500px)]:text-base';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative rounded-full flex flex-col items-center justify-center leading-none cursor-pointer select-none transition-transform duration-150 hover:scale-105 active:scale-95 ${
        st.size
      } ${glow ? 'animate-pulse-glow' : ''}`}
      style={{
        background: st.bg,
        border: st.border,
        boxShadow: `${st.shadow}, ${st.ring}`,
        color: st.text,
        fontFamily: "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif",
      }}
    >
      <span
        className={`font-black tracking-wide ${textSize}`}
        style={{
          textShadow:
            variant === 'crimson' || variant === 'jade'
              ? '0 1.5px 3px rgba(0, 0, 0, 0.45)'
              : '0 1px 0 rgba(255, 252, 240, 0.6)',
        }}
      >
        {label}
      </span>
      {subLabel && (
        <span
          className="mt-0.5 text-[9px] font-bold leading-none opacity-90"
          style={{
            fontFamily:
              "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
          }}
        >
          {subLabel}
        </span>
      )}
    </button>
  );
}

function TargetTilePill({ kind }: { kind: TileKind }) {
  return (
    <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#faf3e3]/92 border border-[#c8a666] shadow-[0_4px_12px_rgba(46,28,8,0.28)] backdrop-blur-sm">
      <MahjongTile kind={kind} variant="mini" />
      <span className="text-[10px] sm:text-[11px] font-black text-[#452c11] pr-0.5">
        {getTileName(kind)}
      </span>
    </div>
  );
}

const FLOATING_RIGHT_CLS =
  'pointer-events-auto fixed right-[23vw] [@media(max-aspect-ratio:4/3)]:right-[10vw] bottom-[clamp(92px,26.5dvh,235px)] [@media(max-height:500px)]:bottom-[clamp(78px,21.5dvh,106px)] z-25 flex items-center gap-2 sm:gap-2.5 animate-modal-pop';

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
      <div className={FLOATING_RIGHT_CLS}>
        {hasSelectedTingOption && (
          <ActionMedallion
            label="确认"
            variant="crimson"
            glow
            onClick={onConfirmTing}
          />
        )}
        <ActionMedallion label="取消" variant="ivory" onClick={onCancelTingMode} />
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
      <div className={FLOATING_RIGHT_CLS}>
        {targetKind !== undefined && <TargetTilePill kind={targetKind} />}

        {humanClaimOptions.includes('hu') && (
          <ActionMedallion
            label={isRobKong ? '抢杠胡' : '胡'}
            variant="crimson"
            glow
            onClick={() => onClaim({ type: 'hu' })}
          />
        )}
        {humanClaimOptions.includes('exposed_kong') && (
          <ActionMedallion
            label="杠"
            variant="gold"
            onClick={() => onClaim({ type: 'exposed_kong' })}
          />
        )}
        {humanClaimOptions.includes('pong') && (
          <ActionMedallion
            label="碰"
            variant="jade"
            onClick={() => onClaim({ type: 'pong' })}
          />
        )}
        <ActionMedallion
          label="过"
          variant="ivory"
          onClick={() => onClaim({ type: 'pass' })}
        />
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
    <div className={FLOATING_RIGHT_CLS}>
      {drawnKind !== undefined && <TargetTilePill kind={drawnKind} />}

      {hasTing && (
        <ActionMedallion
          label="报听"
          variant="crimson"
          glow
          onClick={onEnterTingMode}
        />
      )}
      {hasSelfDrawHu && (
        <ActionMedallion
          label="自摸"
          variant="crimson"
          glow
          onClick={onSelfDrawHu}
        />
      )}
      {humanLegalActions.canConcealedKongKinds.map((k) => (
        <ActionMedallion
          key={`ck-${k}`}
          label="杠"
          subLabel={totalKongChoices > 1 ? getTileName(k) : undefined}
          variant="gold"
          onClick={() => onConcealedKong(k)}
        />
      ))}
      {humanLegalActions.canAddedKongKinds.map((k) => (
        <ActionMedallion
          key={`ak-${k}`}
          label="杠"
          subLabel={totalKongChoices > 1 ? getTileName(k) : undefined}
          variant="gold"
          onClick={() => onAddedKong(k)}
        />
      ))}
      {showTingPass && (
        <ActionMedallion label="过" variant="ivory" onClick={onTingAutoPass} />
      )}
    </div>
  );
}
