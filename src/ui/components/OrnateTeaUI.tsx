import { useId, type ReactNode } from 'react';

export type TeaIconName =
  | 'home'
  | 'book'
  | 'gear'
  | 'phone'
  | 'cube'
  | 'coin'
  | 'help';

export function TeaIcon({
  name,
  className = 'w-3.5 h-3.5',
}: {
  name: TeaIconName;
  className?: string;
}) {
  switch (name) {
    case 'home':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path d="M10.7 2.3a1 1 0 0 0-1.4 0l-6.5 6a.75.75 0 0 0 .5 1.3H4v6.6c0 .6.4 1 1 1h3.2v-4.2c0-.4.3-.8.8-.8h2c.5 0 .8.4.8.8v4.2H15c.6 0 1-.4 1-1V9.6h.7a.75.75 0 0 0 .5-1.3l-6.5-6Z" />
        </svg>
      );
    case 'book':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path d="M5 2.75A2.25 2.25 0 0 0 2.75 5v10A2.25 2.25 0 0 0 5 17.25h11a.75.75 0 0 0 .75-.75V3.5a.75.75 0 0 0-.75-.75H5Zm1 3.5a.75.75 0 0 1 .75-.75h6.5a.75.75 0 0 1 0 1.5h-6.5A.75.75 0 0 1 6 6.25Zm0 3.25a.75.75 0 0 1 .75-.75h6.5a.75.75 0 0 1 0 1.5h-6.5A.75.75 0 0 1 6 9.5Zm-1.75 5a1 1 0 0 1 1-1h10v1.75h-10a1 1 0 0 1-1-1Z" />
        </svg>
      );
    case 'gear':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M8.34 1.8a1 1 0 0 1 1-.8h1.32a1 1 0 0 1 1 .8l.25 1.32c.38.13.75.29 1.09.48l1.15-.74a1 1 0 0 1 1.25.13l.93.93a1 1 0 0 1 .13 1.25l-.74 1.15c.19.34.35.7.48 1.09l1.32.25a1 1 0 0 1 .8 1v1.32a1 1 0 0 1-.8 1l-1.32.25c-.13.38-.29.75-.48 1.09l.74 1.15a1 1 0 0 1-.13 1.25l-.93.93a1 1 0 0 1-1.25.13l-1.15-.74c-.34.19-.7.35-1.09.48l-.25 1.32a1 1 0 0 1-1 .8H9.34a1 1 0 0 1-1-.8l-.25-1.32a6.6 6.6 0 0 1-1.09-.48l-1.15.74a1 1 0 0 1-1.25-.13l-.93-.93a1 1 0 0 1-.13-1.25l.74-1.15a6.6 6.6 0 0 1-.48-1.09L1.8 11.66a1 1 0 0 1-.8-1V9.34a1 1 0 0 1 .8-1l1.32-.25c.13-.38.29-.75.48-1.09l-.74-1.15a1 1 0 0 1 .13-1.25l.93-.93a1 1 0 0 1 1.25-.13l1.15.74c.34-.19.7-.35 1.09-.48L8.34 1.8ZM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
            clipRule="evenodd"
          />
        </svg>
      );
    case 'phone':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6.25 2A1.75 1.75 0 0 0 4.5 3.75v12.5C4.5 17.22 5.28 18 6.25 18h7.5c.97 0 1.75-.78 1.75-1.75V3.75C15.5 2.78 14.72 2 13.75 2h-7.5ZM6 4.25c0-.41.34-.75.75-.75h6.5c.41 0 .75.34.75.75v9.5a.75.75 0 0 1-.75.75h-6.5A.75.75 0 0 1 6 13.75v-9.5Zm4 12.25a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z" />
        </svg>
      );
    case 'cube':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path d="M9.6 2.15a.9.9 0 0 1 .8 0l6 3a.9.9 0 0 1 0 1.6l-6 3a.9.9 0 0 1-.8 0l-6-3a.9.9 0 0 1 0-1.6l6-3ZM3.2 8.9a.75.75 0 0 1 .8-.08l5.25 2.63v5.75a.75.75 0 0 1-1.08.67l-4.9-2.45a1.25 1.25 0 0 1-.69-1.12V9.55a.75.75 0 0 1 .62-.65Zm7.55 2.55 5.25-2.63a.75.75 0 0 1 1.08.67v4.81c0 .47-.27.9-.69 1.12l-4.9 2.45a.75.75 0 0 1-1.08-.67v-5.75h.34Z" />
        </svg>
      );
    case 'coin':
      return (
        <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="teaCoinGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="55%" stopColor="#e5a93b" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
          </defs>
          <circle cx="10" cy="10" r="8.5" fill="url(#teaCoinGrad)" stroke="#92400e" strokeWidth="1.2" />
          <rect x="7.5" y="7.5" width="5" height="5" rx="0.6" fill="#fef3c7" stroke="#92400e" strokeWidth="1" />
        </svg>
      );
    case 'help':
      return (
        <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-11.25a1.5 1.5 0 0 0-1.45 1.11.75.75 0 0 1-1.45-.38 3 3 0 1 1 3.74 3.63c-.12.03-.17.1-.17.18v.46a.75.75 0 0 1-1.5 0v-.46c0-.77.52-1.42 1.24-1.62A1.5 1.5 0 0 0 10 6.75Zm0 7.75a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
            clipRule="evenodd"
          />
        </svg>
      );
  }
}

export function OrnateTitleLogo({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 640 132"
      className={`select-none overflow-visible drop-shadow-[0_6px_14px_rgba(74,44,10,0.28)] ${className}`}
      role="img"
      aria-label="山西扣点麻将"
    >
      <defs>
        <linearGradient id="titleGoldFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff9df" />
          <stop offset="35%" stopColor="#f4d88c" />
          <stop offset="72%" stopColor="#d9a64c" />
          <stop offset="100%" stopColor="#a8701d" />
        </linearGradient>
        <linearGradient id="cloudGoldFill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fbe9b4" />
          <stop offset="100%" stopColor="#be8934" />
        </linearGradient>
      </defs>

      {/* 左侧金色祥云托纹 */}
      <g opacity="0.96">
        <path
          d="M78 104c-11 0-18-6-18-13 0-7 6-12 13-12 4 0 8 2 10 5 3-7 10-12 19-12 11 0 20 7 22 17 4-2 9-2 13 0 6 3 9 9 6 15H78Z"
          fill="url(#cloudGoldFill)"
          stroke="#754912"
          strokeWidth="2.5"
        />
        <path
          d="M90 100c-5 0-9-3-9-7 0-4 4-7 9-7"
          fill="none"
          stroke="#fff3cb"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>

      {/* 右侧金色祥云托纹 */}
      <g opacity="0.96">
        <path
          d="M446 105c-4-5-2-12 4-15 4-2 9-2 13 0 2-10 11-17 22-17 9 0 16 5 19 12 2-3 6-5 10-5 7 0 13 5 13 12 0 7-7 13-18 13h-63Z"
          fill="url(#cloudGoldFill)"
          stroke="#754912"
          strokeWidth="2.5"
        />
        <path
          d="M498 100c5 0 9-3 9-7 0-4-4-7-9-7"
          fill="none"
          stroke="#fff3cb"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>

      {/* 书法鎏金大字（带暖铜描边厚度） */}
      <text
        x="298"
        y="84"
        textAnchor="middle"
        fontSize="74"
        fontWeight="900"
        letterSpacing="8"
        fill="url(#titleGoldFill)"
        stroke="#6e4814"
        strokeWidth="9"
        strokeLinejoin="round"
        paintOrder="stroke fill"
        style={{
          fontFamily:
            "'Kaiti SC', 'STKaiti', 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif",
        }}
      >
        山西扣点麻将
      </text>

      {/* 朱红雕花「晋」字方印 */}
      <g transform="translate(556, 62)">
        <rect
          x="0"
          y="0"
          width="34"
          height="34"
          rx="5"
          fill="#b91c1c"
          stroke="#f8d8ce"
          strokeWidth="1.6"
        />
        <rect
          x="3.5"
          y="3.5"
          width="27"
          height="27"
          rx="3"
          fill="none"
          stroke="#fca5a5"
          strokeWidth="0.9"
          opacity="0.7"
        />
        <text
          x="17"
          y="24"
          textAnchor="middle"
          fontSize="19"
          fontWeight="900"
          fill="#fff5f2"
          style={{
            fontFamily:
              "'Songti SC', 'STSong', 'Kaiti SC', 'Noto Serif CJK SC', serif",
          }}
        >
          晋
        </text>
      </g>
    </svg>
  );
}

export type PlaqueVariant = 'gold' | 'jade' | 'celadon';

const PLAQUE_PALETTES: Record<
  PlaqueVariant,
  {
    top: string;
    mid: string;
    bot: string;
    outerStroke: string;
    innerStroke: string;
    textClass: string;
    glow: string;
  }
> = {
  gold: {
    top: '#fcf1cf',
    mid: '#e7c77c',
    bot: '#cfa651',
    outerStroke: '#9d7227',
    innerStroke: '#fff7de',
    textClass: 'text-[#462a08]',
    glow: 'drop-shadow-[0_6px_12px_rgba(92,58,14,0.28)]',
  },
  jade: {
    top: '#47c88d',
    mid: '#239864',
    bot: '#167349',
    outerStroke: '#b98f3f',
    innerStroke: '#e8d7a6',
    textClass: 'text-[#fffef8]',
    glow: 'drop-shadow-[0_6px_12px_rgba(20,84,54,0.3)]',
  },
  celadon: {
    top: '#71b797',
    mid: '#438c6d',
    bot: '#2d7054',
    outerStroke: '#c5a25b',
    innerStroke: '#f0e2bd',
    textClass: 'text-[#fffef8]',
    glow: 'drop-shadow-[0_5px_10px_rgba(28,82,58,0.26)]',
  },
};

/**
 * 1:1 复刻方案 A 的中式花格内折角耳饰牌匾按钮
 */
export function OrnatePlaqueButton({
  variant = 'gold',
  children,
  onClick,
  className = '',
  compact = false,
}: {
  variant?: PlaqueVariant;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const p = PLAQUE_PALETTES[variant];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex items-center justify-center cursor-pointer select-none transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5 active:scale-[0.98] ${
        compact ? 'h-10 px-5' : 'h-[54px] sm:h-[60px] px-7'
      } ${p.glow} ${className}`}
    >
      <svg
        viewBox="0 0 320 68"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.top} />
            <stop offset="52%" stopColor={p.mid} />
            <stop offset="100%" stopColor={p.bot} />
          </linearGradient>
          <linearGradient id={`sheen-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
        </defs>

        {/* 中式海棠花格内折角牌匾轮廓 */}
        <path
          d="M28 6 H292 C298 6 301 11 301 16 C309 19 314 26 314 34 C314 42 309 49 301 52 C301 57 298 62 292 62 H28 C22 62 19 57 19 52 C11 49 6 42 6 34 C6 26 11 19 19 16 C19 11 22 6 28 6 Z"
          fill={`url(#bg-${uid})`}
          stroke={p.outerStroke}
          strokeWidth="2.4"
        />

        {/* 上半高光玻璃质感 */}
        <path
          d="M30 9 H290 C295 9 298 13 298 17 C305 20 309 25 310 31 H10 C11 25 15 20 22 17 C22 13 25 9 30 9 Z"
          fill={`url(#sheen-${uid})`}
        />

        {/* 内层金线细边 + 左右云耳小勾 */}
        <path
          d="M32 11 H288 C293 11 296 15 296 19 C303 21 308 27 308 34 C308 41 303 47 296 49 C296 53 293 57 288 57 H32 C27 57 24 53 24 49 C17 47 12 41 12 34 C12 27 17 21 24 19 C24 15 27 11 32 11 Z"
          fill="none"
          stroke={p.innerStroke}
          strokeWidth="1.25"
          opacity="0.88"
        />

        {/* 左右对称云纹小卷耳 */}
        <path
          d="M20 28c4-3 8 0 8 6s-4 9-8 6M300 28c-4-3-8 0-8 6s4 9 8 6"
          fill="none"
          stroke={p.innerStroke}
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.65"
        />
      </svg>

      <span
        className={`relative z-10 flex items-center justify-center gap-2 font-black tracking-wider ${
          compact ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'
        } ${p.textClass}`}
        style={{
          textShadow:
            variant === 'gold'
              ? '0 1px 0 rgba(255,252,240,0.65)'
              : '0 1px 2px rgba(6,44,28,0.45)',
        }}
      >
        {children}
      </span>
    </button>
  );
}

/**
 * 方案 A 双金边暖白玉圆头胶囊按钮
 */
export function OrnateCapsuleButton({
  icon,
  children,
  onClick,
  title,
  accent = false,
  className = '',
}: {
  icon?: TeaIconName;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  accent?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs sm:text-sm font-bold cursor-pointer select-none transition-all hover:brightness-105 active:scale-[0.98] ${className}`}
      style={{
        background:
          'linear-gradient(180deg, #fffdf7 0%, #f7edd9 62%, #ebd9b8 100%)',
        border: accent
          ? '1.5px solid #4fa67a'
          : '1.5px solid #c29e5a',
        boxShadow:
          '0 3px 10px rgba(72, 48, 16, 0.16), inset 0 0 0 1.5px rgba(255, 251, 240, 0.85)',
        color: accent ? '#166341' : '#422b12',
      }}
    >
      {icon && (
        <TeaIcon
          name={icon}
          className={`w-3.5 h-3.5 shrink-0 ${
            accent ? 'text-[#1e7b52]' : 'text-[#9e6e24]'
          }`}
        />
      )}
      <span>{children}</span>
    </button>
  );
}

/**
 * 大厅左上角圆形探边肖像 + 双金边暖玉档案胶囊
 */
export function OrnateAvatarBadge({
  avatar,
  name,
  balance,
  winRate,
  onClick,
}: {
  avatar: string;
  name: string;
  balance: number;
  winRate: number;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative inline-flex items-center cursor-pointer select-none group text-left pl-10 sm:pl-11 pr-4 py-1.5 rounded-full transition-all hover:brightness-105 active:scale-[0.99]"
      style={{
        background:
          'linear-gradient(180deg, #fffdf7 0%, #f7edd9 62%, #ebd9b8 100%)',
        border: '1.5px solid #c29e5a',
        boxShadow:
          '0 4px 12px rgba(72, 48, 16, 0.18), inset 0 0 0 1.5px rgba(255, 251, 240, 0.88)',
      }}
    >
      {/* 左侧探出圆形双金边肖像 */}
      <span
        className="absolute left-0 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 rounded-full p-[2px] shadow-md"
        style={{
          background: 'linear-gradient(180deg, #fae8b4 0%, #b8842e 100%)',
          border: '1.5px solid #8c5e18',
        }}
      >
        <img
          src={avatar}
          alt={name}
          className="w-full h-full rounded-full object-cover border border-[#fffbeb]"
        />
      </span>

      <div className="pl-2 leading-tight">
        <div className="text-xs sm:text-sm font-black text-[#3b2713]">
          {name}
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#6b5134] tabular-nums">
          <TeaIcon name="coin" className="w-3.5 h-3.5 shrink-0" />
          <span>余额</span>
          <span
            className={
              balance < 0
                ? 'text-rose-700 font-black'
                : 'text-[#9a5c14] font-black'
            }
          >
            {balance}
          </span>
          <span>·</span>
          <span>胜率 {winRate}%</span>
        </div>
      </div>
    </button>
  );
}
