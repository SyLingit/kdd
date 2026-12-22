import { describe, expect, it } from 'vitest';
import {
  EFFECT_ASSET_MANIFEST,
  getActionEffectAssetKey,
  getLoadedEffectAssetCount,
  getPatternEffectAssetKey,
} from '../src/assets/effects/effectAssets.ts';

describe('2.5.1-C 18 张鎏金书法特效贴图注册表', () => {
  it('清单严格锁定 18 张且已移除「抢杠胡」与「一包三」', () => {
    expect(EFFECT_ASSET_MANIFEST.length).toBe(18);
    expect(EFFECT_ASSET_MANIFEST).not.toContain('act_rob_kong');
    expect(EFFECT_ASSET_MANIFEST).not.toContain('seal_bao');
  });

  it('rob_kong 复用 act_hu，ping_hu 不单独映射特殊牌型贴图', () => {
    expect(getActionEffectAssetKey('rob_kong')).toBe('act_hu');
    expect(getActionEffectAssetKey('hu')).toBe('act_hu');
    expect(getActionEffectAssetKey('self_draw')).toBe('act_self_draw');
    expect(getPatternEffectAssetKey('ping_hu')).toBeNull();
    expect(getPatternEffectAssetKey('pure_suit')).toBe('pat_pure_suit');
    expect(getPatternEffectAssetKey('triple_luxury_seven_pairs')).toBe(
      'pat_triple_luxury_7'
    );
    expect(getPatternEffectAssetKey('thirteen_orphans')).toBe(
      'pat_thirteen_orphans'
    );
  });

  it('全部 18 张透明 WebP 特效贴图均已被 Vite/Vitest 正确解析注册', () => {
    expect(getLoadedEffectAssetCount()).toBe(18);
  });
});
