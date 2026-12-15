import type { TileKind } from '../../engine/types.ts';

interface TileFaceSvgProps {
  kind: TileKind;
  className?: string;
}

const WAN_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const HONOR_CHARS = ['東', '南', '西', '北', '中', '發', '白'] as const;

const C_BLUE = '#1b3b73';
const C_GREEN = '#0e7c47';
const C_RED = '#c81e1e';
const C_INK = '#17233b';
const C_GOLD = '#c48a1d';

function Dot({
  cx,
  cy,
  r,
  color,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
}) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.7}
        fill="none"
        stroke="#fffdf7"
        strokeWidth={Math.max(1.1, r * 0.16)}
      />
      <circle cx={cx} cy={cy} r={r * 0.34} fill="#fffdf7" />
      <circle cx={cx} cy={cy} r={r * 0.18} fill={color} />
    </g>
  );
}

function BambooStick({
  x,
  y,
  h,
  color,
  w = 6.2,
  rotate = 0,
}: {
  x: number;
  y: number;
  h: number;
  color: string;
  w?: number;
  rotate?: number;
}) {
  const cx = x;
  const cy = y + h / 2;
  return (
    <g transform={rotate ? `rotate(${rotate} ${cx} ${cy})` : undefined}>
      <rect
        x={x - w / 2}
        y={y}
        width={w}
        height={h}
        rx={w * 0.42}
        fill={color}
      />
      {/* 竹节高光与节环 */}
      <line
        x1={x - w * 0.12}
        y1={y + 2}
        x2={x - w * 0.12}
        y2={y + h - 2}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <rect
        x={x - w * 0.65}
        y={y + h * 0.44}
        width={w * 1.3}
        height={2.2}
        rx={1}
        fill={color}
      />
      <line
        x1={x - w * 0.55}
        y1={y + h * 0.49}
        x2={x + w * 0.55}
        y2={y + h * 0.49}
        stroke="#fffdf7"
        strokeWidth={0.9}
      />
      <rect
        x={x - w * 0.62}
        y={y + 0.3}
        width={w * 1.24}
        height={2.2}
        rx={1}
        fill={color}
      />
      <rect
        x={x - w * 0.62}
        y={y + h - 2.5}
        width={w * 1.24}
        height={2.2}
        rx={1}
        fill={color}
      />
    </g>
  );
}

function renderDots(rank: number) {
  switch (rank) {
    case 1:
      return (
        <g>
          <circle cx={30} cy={40} r={21} fill={C_BLUE} />
          <circle cx={30} cy={40} r={17.5} fill="#fffdf7" />
          <circle cx={30} cy={40} r={15.2} fill={C_GREEN} />
          {/* 花瓣纹 */}
          {Array.from({ length: 8 }, (_, i) => {
            const angle = (i * 45 * Math.PI) / 180;
            const px = 30 + Math.cos(angle) * 10.5;
            const py = 40 + Math.sin(angle) * 10.5;
            return (
              <circle
                key={i}
                cx={px}
                cy={py}
                r={2.5}
                fill={i % 2 === 0 ? '#fffdf7' : C_GOLD}
              />
            );
          })}
          <circle cx={30} cy={40} r={7.2} fill={C_RED} />
          <circle cx={30} cy={40} r={3.6} fill="#fffdf7" />
          <circle cx={30} cy={40} r={1.8} fill={C_RED} />
        </g>
      );
    case 2:
      return (
        <g>
          <Dot cx={30} cy={23} r={10.5} color={C_GREEN} />
          <Dot cx={30} cy={57} r={10.5} color={C_BLUE} />
        </g>
      );
    case 3:
      return (
        <g>
          <Dot cx={18} cy={20} r={8.6} color={C_GREEN} />
          <Dot cx={30} cy={40} r={8.6} color={C_RED} />
          <Dot cx={42} cy={60} r={8.6} color={C_BLUE} />
        </g>
      );
    case 4:
      return (
        <g>
          <Dot cx={19} cy={24} r={8.6} color={C_BLUE} />
          <Dot cx={41} cy={24} r={8.6} color={C_GREEN} />
          <Dot cx={19} cy={56} r={8.6} color={C_GREEN} />
          <Dot cx={41} cy={56} r={8.6} color={C_BLUE} />
        </g>
      );
    case 5:
      return (
        <g>
          <Dot cx={17.5} cy={20} r={7.8} color={C_BLUE} />
          <Dot cx={42.5} cy={20} r={7.8} color={C_GREEN} />
          <Dot cx={30} cy={40} r={7.8} color={C_RED} />
          <Dot cx={17.5} cy={60} r={7.8} color={C_GREEN} />
          <Dot cx={42.5} cy={60} r={7.8} color={C_BLUE} />
        </g>
      );
    case 6:
      return (
        <g>
          <Dot cx={19} cy={17} r={7.4} color={C_GREEN} />
          <Dot cx={41} cy={17} r={7.4} color={C_GREEN} />
          <Dot cx={19} cy={43} r={7.4} color={C_RED} />
          <Dot cx={41} cy={43} r={7.4} color={C_RED} />
          <Dot cx={19} cy={63} r={7.4} color={C_RED} />
          <Dot cx={41} cy={63} r={7.4} color={C_RED} />
        </g>
      );
    case 7:
      return (
        <g>
          <Dot cx={17} cy={15} r={6.4} color={C_GREEN} />
          <Dot cx={30} cy={22} r={6.4} color={C_GREEN} />
          <Dot cx={43} cy={29} r={6.4} color={C_GREEN} />
          <Dot cx={19} cy={47} r={7} color={C_RED} />
          <Dot cx={41} cy={47} r={7} color={C_RED} />
          <Dot cx={19} cy={65} r={7} color={C_RED} />
          <Dot cx={41} cy={65} r={7} color={C_RED} />
        </g>
      );
    case 8:
      return (
        <g>
          {[15, 31.6, 48.3, 65].map((cy, idx) => (
            <g key={idx}>
              <Dot cx={19} cy={cy} r={6.6} color={C_BLUE} />
              <Dot cx={41} cy={cy} r={6.6} color={C_BLUE} />
            </g>
          ))}
        </g>
      );
    default:
      return (
        <g>
          {[16, 40, 64].map((cy, row) => {
            const color = row === 0 ? C_GREEN : row === 1 ? C_RED : C_BLUE;
            return (
              <g key={row}>
                <Dot cx={14.5} cy={cy} r={6.2} color={color} />
                <Dot cx={30} cy={cy} r={6.2} color={color} />
                <Dot cx={45.5} cy={cy} r={6.2} color={color} />
              </g>
            );
          })}
        </g>
      );
  }
}

function renderBamboo(rank: number) {
  switch (rank) {
    case 1:
      // 经典国风幺鸡小鸟停立竹枝
      return (
        <g>
          {/* 底部青竹栖枝 */}
          <path
            d="M11 61 Q29 55 48 63"
            fill="none"
            stroke={C_GREEN}
            strokeWidth={3.2}
            strokeLinecap="round"
          />
          <path d="M16 58 Q10 51 18 48 Q20 54 16 58 Z" fill={C_GREEN} />
          <path d="M45 61 Q51 54 44 50 Q41 56 45 61 Z" fill={C_GREEN} />
          {/* 尾羽 */}
          <path d="M23 47 Q13 55 12 69 Q19 61 25 51 Z" fill={C_BLUE} />
          <path d="M25 49 Q19 60 19 71 Q25 63 29 52 Z" fill={C_GREEN} />
          {/* 身躯 */}
          <ellipse cx={30} cy={41} rx={9.5} ry={12} fill={C_GREEN} />
          <ellipse cx={32} cy={42} rx={6} ry={8.2} fill="#eef7e8" />
          {/* 翅膀 */}
          <path d="M23 36 Q33 34 36 47 Q27 49 23 36 Z" fill={C_BLUE} />
          <path d="M25 38 Q31 38 33 44" fill="none" stroke={C_GOLD} strokeWidth={1.6} />
          {/* 红冠头部 */}
          <circle cx={31} cy={23} r={7.5} fill={C_GREEN} />
          <path d="M27 17 Q29 10 34 14 Q36 11 37 17 Z" fill={C_RED} />
          {/* 眼睛与嘴喙 */}
          <circle cx={34} cy={22} r={1.8} fill="#fffdf7" />
          <circle cx={34.4} cy={22} r={1} fill={C_INK} />
          <path d="M38 22 L46 24.5 L37.5 26.5 Z" fill={C_GOLD} />
          {/* 胸前朱红点缀 */}
          <circle cx={32} cy={35} r={2.4} fill={C_RED} />
          {/* 爪子 */}
          <path d="M28 52 L27 59 M33 52 L34 59" stroke={C_GOLD} strokeWidth={1.8} strokeLinecap="round" />
        </g>
      );
    case 2:
      return (
        <g>
          <BambooStick x={30} y={11} h={25} color={C_GREEN} w={7} />
          <BambooStick x={30} y={44} h={25} color={C_BLUE} w={7} />
        </g>
      );
    case 3:
      return (
        <g>
          <BambooStick x={30} y={11} h={25} color={C_GREEN} w={6.6} />
          <BambooStick x={19} y={44} h={25} color={C_BLUE} w={6.6} />
          <BambooStick x={41} y={44} h={25} color={C_GREEN} w={6.6} />
        </g>
      );
    case 4:
      return (
        <g>
          <BambooStick x={19} y={11} h={25} color={C_BLUE} w={6.6} />
          <BambooStick x={41} y={11} h={25} color={C_GREEN} w={6.6} />
          <BambooStick x={19} y={44} h={25} color={C_GREEN} w={6.6} />
          <BambooStick x={41} y={44} h={25} color={C_BLUE} w={6.6} />
        </g>
      );
    case 5:
      return (
        <g>
          <BambooStick x={15} y={11} h={24} color={C_GREEN} w={5.8} />
          <BambooStick x={45} y={11} h={24} color={C_BLUE} w={5.8} />
          <BambooStick x={30} y={28} h={24} color={C_RED} w={5.8} />
          <BambooStick x={15} y={45} h={24} color={C_BLUE} w={5.8} />
          <BambooStick x={45} y={45} h={24} color={C_GREEN} w={5.8} />
        </g>
      );
    case 6:
      return (
        <g>
          {[16, 30, 44].map((x, i) => (
            <g key={i}>
              <BambooStick x={x} y={11} h={25} color={C_GREEN} w={5.8} />
              <BambooStick x={x} y={44} h={25} color={C_GREEN} w={5.8} />
            </g>
          ))}
        </g>
      );
    case 7:
      return (
        <g>
          <BambooStick x={30} y={7.5} h={19} color={C_RED} w={5.6} />
          {[16, 30, 44].map((x, i) => (
            <g key={i}>
              <BambooStick x={x} y={30} h={18.5} color={C_GREEN} w={5.6} />
              <BambooStick x={x} y={53} h={18.5} color={i === 1 ? C_BLUE : C_GREEN} w={5.6} />
            </g>
          ))}
        </g>
      );
    case 8:
      return (
        <g>
          {/* 经典八条对称造型 */}
          <BambooStick x={14} y={11} h={24} color={C_GREEN} w={5.2} />
          <BambooStick x={46} y={11} h={24} color={C_GREEN} w={5.2} />
          <BambooStick x={23} y={12} h={23} color={C_BLUE} w={5} rotate={24} />
          <BambooStick x={37} y={12} h={23} color={C_BLUE} w={5} rotate={-24} />

          <BambooStick x={14} y={45} h={24} color={C_GREEN} w={5.2} />
          <BambooStick x={46} y={45} h={24} color={C_GREEN} w={5.2} />
          <BambooStick x={23} y={45} h={23} color={C_BLUE} w={5} rotate={-24} />
          <BambooStick x={37} y={45} h={23} color={C_BLUE} w={5} rotate={24} />
        </g>
      );
    default:
      return (
        <g>
          {[15, 30, 45].map((x, col) => {
            const color = col === 1 ? C_RED : col === 2 ? C_BLUE : C_GREEN;
            return (
              <g key={col}>
                <BambooStick x={x} y={8} h={18.5} color={color} w={5.4} />
                <BambooStick x={x} y={30.5} h={18.5} color={color} w={5.4} />
                <BambooStick x={x} y={53} h={18.5} color={color} w={5.4} />
              </g>
            );
          })}
        </g>
      );
  }
}

export function TileFaceSvg({ kind, className = 'w-full h-full' }: TileFaceSvgProps) {
  // 万子 (0..8)
  if (kind >= 0 && kind < 9) {
    const numeral = WAN_NUMERALS[kind]!;
    return (
      <svg viewBox="0 0 60 80" className={className} aria-hidden="true">
        <text
          x="30"
          y="33"
          textAnchor="middle"
          fill={C_INK}
          fontSize="27"
          fontWeight="800"
          fontFamily="'Songti SC', 'STSong', 'Noto Serif CJK SC', serif"
        >
          {numeral}
        </text>
        <text
          x="30"
          y="67"
          textAnchor="middle"
          fill={C_RED}
          fontSize="30"
          fontWeight="900"
          fontFamily="'Songti SC', 'STSong', 'Noto Serif CJK SC', serif"
        >
          萬
        </text>
      </svg>
    );
  }

  // 筒子 (9..17)
  if (kind >= 9 && kind < 18) {
    const rank = kind - 9 + 1;
    return (
      <svg viewBox="0 0 60 80" className={className} aria-hidden="true">
        {renderDots(rank)}
      </svg>
    );
  }

  // 条子 (18..26)
  if (kind >= 18 && kind < 27) {
    const rank = kind - 18 + 1;
    return (
      <svg viewBox="0 0 60 80" className={className} aria-hidden="true">
        {renderBamboo(rank)}
      </svg>
    );
  }

  // 字牌 (27..33)
  const honorIdx = kind - 27;
  const char = HONOR_CHARS[honorIdx] ?? '?';

  if (kind === 33) {
    // 经典宝蓝双线框白板
    return (
      <svg viewBox="0 0 60 80" className={className} aria-hidden="true">
        <rect
          x="10"
          y="11"
          width="40"
          height="58"
          rx="4"
          fill="none"
          stroke={C_BLUE}
          strokeWidth="3.2"
        />
        <rect
          x="14.5"
          y="15.5"
          width="31"
          height="49"
          rx="2"
          fill="none"
          stroke={C_BLUE}
          strokeWidth="1.4"
        />
        <path
          d="M14.5 23 H22 V15.5 M45.5 23 H38 V15.5 M14.5 57 H22 V64.5 M45.5 57 H38 V64.5"
          fill="none"
          stroke={C_BLUE}
          strokeWidth="1.4"
        />
      </svg>
    );
  }

  const fillColor =
    kind === 31 ? C_RED : kind === 32 ? C_GREEN : C_INK;

  return (
    <svg viewBox="0 0 60 80" className={className} aria-hidden="true">
      <text
        x="30"
        y="53"
        textAnchor="middle"
        fill={fillColor}
        fontSize="40"
        fontWeight="900"
        fontFamily="'Songti SC', 'STSong', 'Noto Serif CJK SC', serif"
      >
        {char}
      </text>
    </svg>
  );
}
