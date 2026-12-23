import { TileFaceSvg } from '../../assets/tiles/TileFaceSvg.tsx';
import { getTileName, tileKindOf } from '../../engine/tiles.ts';
import type {
  ClaimDecision,
  GameState,
  LegalTurnActions,
  TileKind,
} from '../../engine/types.ts';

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
    size: 'w-[50px] h-[50px] sm:w-[58px] sm:h-[58px] [@media(max-height:500px)]:w-[44px] [@media(max-height:500px)]:h-[44px]',
    shadow: '0 6px 18px rgba(110, 14, 11, 0.58)',
  },
  gold: {
    bg: 'linear-gradient(155deg, #fce494 0%, #d89b28 58%, #9c6510 100%)',
    border: '2px solid #fff3c7',
    ring: 'inset 0 0 0 1.5px rgba(255, 248, 220, 0.55), inset 0 2px 5px rgba(255, 255, 240, 0.4)',
    text: '#3b1e03',
    size: 'w-[46px] h-[46px] sm:w-[54px] sm:h-[54px] [@media(max-height:500px)]:w-[42px] [@media(max-height:500px)]:h-[42px]',
    shadow: '0 6px 16px rgba(92, 56, 8, 0.48)',
  },
  jade: {
    bg: 'linear-gradient(155deg, #3bbd84 0%, #1d8657 58%, #115c3a 100%)',
    border: '2px solid #f0d797',
    ring: 'inset 0 0 0 1.5px rgba(255, 246, 214, 0.4), inset 0 2px 5px rgba(210, 255, 232, 0.3)',
    text: '#fffdf2',
    size: 'w-[46px] h-[46px] sm:w-[54px] sm:h-[54px] [@media(max-height:500px)]:w-[42px] [@media(max-height:500px)]:h-[42px]',
    shadow: '0 6px 16px rgba(14, 72, 46, 0.5)',
  },
  ivory: {
    bg: 'linear-gradient(155deg, #fffdf6 0%, #efe2c8 62%, #dcc6a0 100%)',
    border: '1.5px solid #b59254',
    ring: 'inset 0 0 0 1.5px rgba(255, 253, 246, 0.85)',
    text: '#4a3217',
    size: 'w-[38px] h-[38px] sm:w-[44px] sm:h-[44px] [@media(max-height:500px)]:w-[36px] [@media(max-height:500px)]:h-[36px]',
    shadow: '0 5px 14px rgba(58, 38, 12, 0.36)',
  },
};

function MedallionVisual({
  label,
  variant,
  glow = false,
}: {
  label: string;
  variant: MedallionVariant;
  glow?: boolean;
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
    <span
      className={`relative rounded-full flex items-center justify-center leading-none overflow-hidden ${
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
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[18%] top-[3px] h-[34%] rounded-full bg-gradient-to-b from-white/40 to-transparent"
      />
      <span
        className={`relative font-black tracking-wide ${textSize}`}
        style={{
          textShadow:
            variant === 'crimson' || variant === 'jade'
              ? '0 1.5px 3px rgba(0, 0, 0, 0.45)'
              : '0 1px 0 rgba(255, 252, 240, 0.6)',
        }}
      >
        {label}
      </span>
    </span>
  );
}

function ActionMedallion({
  label,
  variant,
  glow = false,
  onClick,
}: {
  label: string;
  variant: MedallionVariant;
  glow?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer select-none focus:outline-none transition-transform duration-150 hover:scale-105 active:scale-95"
    >
      <MedallionVisual label={label} variant={variant} glow={glow} />
    </button>
  );
}

function FloatingActionTile({ kind }: { kind: TileKind }) {
  const tileName = getTileName(kind);
  return (
    <div
      role="img"
      aria-label={tileName}
      title={tileName}
      className="relative shrink-0 w-[32px] h-[44px] sm:w-[37px] sm:h-[50px] [@media(max-height:500px)]:w-[29px] [@media(max-height:500px)]:h-[40px] rounded-[5px] select-none overflow-hidden"
      style={{
        background: 'linear-gradient(180deg, #fffef9 0%, #f6efe0 72%, #e9ddc4 100%)',
        border: '1px solid #d5c49f',
        boxShadow:
          '0 3px 0 #136d4c, 0 4px 0 #083d29, 0 7px 14px rgba(15, 10, 4, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[4px] bg-gradient-to-b from-[#1fb582] to-[#0d6c4a] border-b border-emerald-950/20"
      />
      <div className="w-full h-full pt-[5px] px-[2px] pb-[2px] flex items-center justify-center">
        <TileFaceSvg kind={kind} className="w-full h-full" />
      </div>
    </div>
  );
}

function PairedTileAction({
  kind,
  label,
  variant,
  glow = false,
  onClick,
}: {
  kind: TileKind;
  label: string;
  variant: MedallionVariant;
  glow?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} ${getTileName(kind)}`}
      className="group flex items-center gap-1.5 cursor-pointer select-none focus:outline-none transition-transform duration-150 hover:scale-105 active:scale-95"
    >
      <FloatingActionTile kind={kind} />
      <MedallionVisual label={label} variant={variant} glow={glow} />
    </button>
  );
}

const FLOATING_RIGHT_CLS =
  'pointer-events-auto fixed right-[23vw] [@media(max-aspect-ratio:4/3)]:right-[10vw] bottom-[clamp(92px,26.5dvh,235px)] [@media(max-height:500px)]:bottom-[clamp(78px,21.5dvh,106px)] z-25 flex items-center gap-2.5 sm:gap-3 animate-modal-pop';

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
        {targetKind !== undefined && <FloatingActionTile kind={targetKind} />}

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

  return (
    <div className={FLOATING_RIGHT_CLS}>
      {hasTing && (
        <ActionMedallion
          label="报听"
          variant="crimson"
          glow
          onClick={onEnterTingMode}
        />
      )}
      {hasSelfDrawHu &&
        (drawnKind !== undefined ? (
          <PairedTileAction
            kind={drawnKind}
            label="自摸"
            variant="crimson"
            glow
            onClick={onSelfDrawHu}
          />
        ) : (
          <ActionMedallion
            label="自摸"
            variant="crimson"
            glow
            onClick={onSelfDrawHu}
          />
        ))}
      {humanLegalActions.canConcealedKongKinds.map((k) => (
        <PairedTileAction
          key={`ck-${k}`}
          kind={k}
          label="杠"
          variant="gold"
          onClick={() => onConcealedKong(k)}
        />
      ))}
      {humanLegalActions.canAddedKongKinds.map((k) => (
        <PairedTileAction
          key={`ak-${k}`}
          kind={k}
          label="杠"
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
