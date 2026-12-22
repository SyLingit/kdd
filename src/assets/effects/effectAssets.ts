import type { PatternKey } from '../../engine/types.ts';

export type EffectActionAssetKey =
  | 'act_pong'
  | 'act_kong'
  | 'act_ting'
  | 'act_hu'
  | 'act_self_draw'
  | 'act_draw';

export type EffectSealAssetKey =
  | 'seal_ming_kong'
  | 'seal_an_kong'
  | 'seal_bu_kong';

export type EffectPatternAssetKey =
  | 'pat_pure_suit'
  | 'pat_pure_straight'
  | 'pat_seven_pairs'
  | 'pat_luxury_7'
  | 'pat_double_luxury_7'
  | 'pat_triple_luxury_7'
  | 'pat_thirteen_orphans';

export type EffectBackdropAssetKey = 'banner_scroll' | 'brush_sweep';

export type EffectAssetKey =
  | EffectActionAssetKey
  | EffectSealAssetKey
  | EffectPatternAssetKey
  | EffectBackdropAssetKey;

/**
 * 已拍板定稿的 18 张透明底鎏金/水墨书法贴图清单（不含「抢杠胡」与「一包三」）。
 * 将同名 .webp 或 .png 放入 src/assets/effects/ 后，Vite 自动打包并热切换生效，零代码修改。
 */
export const EFFECT_ASSET_MANIFEST: readonly EffectAssetKey[] = [
  // 6 张核心动作大字
  'act_pong',
  'act_kong',
  'act_ting',
  'act_hu',
  'act_self_draw',
  'act_draw',
  // 3 张杠落款朱砂小印
  'seal_ming_kong',
  'seal_an_kong',
  'seal_bu_kong',
  // 7 张特殊牌型大字
  'pat_pure_suit',
  'pat_pure_straight',
  'pat_seven_pairs',
  'pat_luxury_7',
  'pat_double_luxury_7',
  'pat_triple_luxury_7',
  'pat_thirteen_orphans',
  // 2 张宣纸卷轴 / 水墨横扫底纹
  'banner_scroll',
  'brush_sweep',
] as const;

const rawGlob: Record<string, string> = import.meta.glob('./*.{webp,png}', {
  eager: true,
  import: 'default',
});

function resolveAssetUrl(key: EffectAssetKey): string | null {
  return rawGlob[`./${key}.webp`] ?? rawGlob[`./${key}.png`] ?? null;
}

export const EFFECT_ASSET_URLS: Record<EffectAssetKey, string | null> =
  Object.fromEntries(
    EFFECT_ASSET_MANIFEST.map((k) => [k, resolveAssetUrl(k)])
  ) as Record<EffectAssetKey, string | null>;

/**
 * 各透明底贴图的原始像素尺寸（用于首帧锁定占位宽高，防止 CSS w-auto 异步解码偏移）。
 */
export const EFFECT_ASSET_DIMENSIONS: Record<
  EffectAssetKey,
  { width: number; height: number }
> = {
  act_pong: { width: 384, height: 330 },
  act_kong: { width: 384, height: 325 },
  act_ting: { width: 384, height: 384 },
  act_hu: { width: 512, height: 489 },
  act_self_draw: { width: 560, height: 272 },
  act_draw: { width: 520, height: 300 },
  seal_ming_kong: { width: 192, height: 192 },
  seal_an_kong: { width: 192, height: 192 },
  seal_bu_kong: { width: 192, height: 192 },
  pat_pure_suit: { width: 520, height: 247 },
  pat_pure_straight: { width: 520, height: 218 },
  pat_seven_pairs: { width: 520, height: 215 },
  pat_luxury_7: { width: 560, height: 219 },
  pat_double_luxury_7: { width: 640, height: 181 },
  pat_triple_luxury_7: { width: 640, height: 183 },
  pat_thirteen_orphans: { width: 520, height: 208 },
  banner_scroll: { width: 960, height: 296 },
  brush_sweep: { width: 720, height: 125 },
};

let preloaded = false;

/**
 * 提前解码所有已加载的书法贴图，避免首帧弹出时因异步解码造成闪烁或布局抖动。
 */
export function preloadEffectAssets(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const key of EFFECT_ASSET_MANIFEST) {
    if (key === 'banner_scroll') continue;
    const url = EFFECT_ASSET_URLS[key];
    if (!url) continue;
    const img = new Image();
    img.src = url;
    img.decode?.().catch(() => {});
  }
}

const ACTION_TO_KEY: Record<
  'pong' | 'kong' | 'ting' | 'hu' | 'self_draw' | 'rob_kong' | 'draw',
  EffectActionAssetKey
> = {
  pong: 'act_pong',
  kong: 'act_kong',
  ting: 'act_ting',
  hu: 'act_hu',
  self_draw: 'act_self_draw',
  // 按拍板：不单独制作「抢杠胡」贴图，复用「胡」
  rob_kong: 'act_hu',
  draw: 'act_draw',
};

const KONG_SEAL_TO_KEY: Record<
  'exposed_kong' | 'concealed_kong' | 'added_kong',
  EffectSealAssetKey
> = {
  exposed_kong: 'seal_ming_kong',
  concealed_kong: 'seal_an_kong',
  added_kong: 'seal_bu_kong',
};

const PATTERN_TO_KEY: Record<Exclude<PatternKey, 'ping_hu'>, EffectPatternAssetKey> = {
  pure_suit: 'pat_pure_suit',
  pure_straight: 'pat_pure_straight',
  seven_pairs: 'pat_seven_pairs',
  luxury_seven_pairs: 'pat_luxury_7',
  double_luxury_seven_pairs: 'pat_double_luxury_7',
  triple_luxury_seven_pairs: 'pat_triple_luxury_7',
  thirteen_orphans: 'pat_thirteen_orphans',
};

export function getActionEffectAssetKey(
  kind: 'pong' | 'kong' | 'ting' | 'hu' | 'self_draw' | 'rob_kong' | 'draw'
): EffectActionAssetKey {
  return ACTION_TO_KEY[kind];
}

export function getActionEffectAsset(
  kind: 'pong' | 'kong' | 'ting' | 'hu' | 'self_draw' | 'rob_kong' | 'draw'
): string | null {
  return EFFECT_ASSET_URLS[ACTION_TO_KEY[kind]];
}

export function getKongSealAsset(
  subType: 'exposed_kong' | 'concealed_kong' | 'added_kong'
): string | null {
  return EFFECT_ASSET_URLS[KONG_SEAL_TO_KEY[subType]];
}

export function getPatternEffectAssetKey(
  pattern: PatternKey
): EffectPatternAssetKey | null {
  if (pattern === 'ping_hu') return null;
  return PATTERN_TO_KEY[pattern];
}

export function getPatternEffectAsset(pattern: PatternKey): string | null {
  const key = getPatternEffectAssetKey(pattern);
  return key ? EFFECT_ASSET_URLS[key] : null;
}

export function getBackdropEffectAsset(
  kind: 'scroll' | 'brush'
): string | null {
  return EFFECT_ASSET_URLS[kind === 'scroll' ? 'banner_scroll' : 'brush_sweep'];
}

export function getLoadedEffectAssetCount(): number {
  return EFFECT_ASSET_MANIFEST.filter((k) => EFFECT_ASSET_URLS[k] !== null).length;
}
