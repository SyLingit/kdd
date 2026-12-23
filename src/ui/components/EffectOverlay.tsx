import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import {
  EFFECT_ASSET_DIMENSIONS,
  getActionEffectAsset,
  getActionEffectAssetKey,
  getBackdropEffectAsset,
  getKongSealAsset,
  getPatternEffectAsset,
  getPatternEffectAssetKey,
  preloadEffectAssets,
} from '../../assets/effects/effectAssets.ts';
import type { PatternKey, SeatIndex } from '../../engine/types.ts';
import type { SeatScreenAnchors } from '../../scene3d/MahjongScene3D.ts';
import { PATTERN_LABELS } from '../constants/players.ts';

export type EffectKind =
  | 'pong'
  | 'kong'
  | 'ting'
  | 'hu'
  | 'self_draw'
  | 'rob_kong'
  | 'draw';

export type KongSubType = 'exposed_kong' | 'concealed_kong' | 'added_kong';

export interface TableEffectEvent {
  id: number;
  kind: EffectKind;
  title: string;
  subtitle?: string;
  seat?: SeatIndex;
  kongSubType?: KongSubType;
  patterns?: PatternKey[];
}

type ParticleShape = 'ink_mist' | 'cinnabar_drop' | 'gold_foil' | 'bamboo_leaf';

interface TeaParticle {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  swayPhase: number;
  swayAmp: number;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  color: string;
  highlightColor?: string;
}

interface EffectOverlayProps {
  effect: TableEffectEvent | null;
  seatAnchors?: SeatScreenAnchors | null;
}

const DEFAULT_SEAT_ANCHORS: SeatScreenAnchors = {
  0: { x: 0.5, y: 0.72 },
  1: { x: 0.78, y: 0.48 },
  2: { x: 0.5, y: 0.24 },
  3: { x: 0.22, y: 0.48 },
};

const KONG_SEAL_TEXT: Record<KongSubType, string> = {
  exposed_kong: '明杠',
  concealed_kong: '暗杠',
  added_kong: '补杠',
};

const HIGH_TIER_PATTERNS = new Set<PatternKey>([
  'luxury_seven_pairs',
  'double_luxury_seven_pairs',
  'triple_luxury_seven_pairs',
  'thirteen_orphans',
]);

function getGoldFoilCount(patterns?: PatternKey[]): number {
  const specials = (patterns ?? []).filter((p) => p !== 'ping_hu');
  if (specials.some((p) => HIGH_TIER_PATTERNS.has(p))) return 85;
  if (specials.length > 0) return 60;
  return 35;
}

export function EffectOverlay({
  effect: rawEffect,
  seatAnchors = null,
}: EffectOverlayProps) {
  const [effect, setEffect] = useState<TableEffectEvent | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<TeaParticle[]>([]);

  // AI 胡牌：等「胡了/自摸」语音播完并停顿 1 秒后，再触发书法大字与金箔粒子特效
  useEffect(() => {
    if (!rawEffect) {
      setEffect(null);
      return;
    }
    const isAiHu =
      (rawEffect.kind === 'hu' ||
        rawEffect.kind === 'self_draw' ||
        rawEffect.kind === 'rob_kong') &&
      rawEffect.seat !== undefined &&
      rawEffect.seat !== 0;

    if (isAiHu && audioManager.isAiHuCuePending()) {
      setEffect(null);
      return audioManager.subscribeAiHuRevealCue(() => {
        setEffect(rawEffect);
      });
    }
    setEffect(rawEffect);
  }, [rawEffect]);

  // 预解码书法贴图，消除首帧异步解码引起的布局抖动
  useEffect(() => {
    preloadEffectAssets();
  }, []);

  // 轻量 60fps Canvas 2D 物理粒子层：翻面金箔 / 极淡墨雾 / 朱砂墨点 / 飘落竹叶（彻底告别圆环+圆点）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.rot += p.vRot;
        p.tilt += p.vTilt;
        p.alpha -= p.decay;

        if (p.shape === 'gold_foil' || p.shape === 'bamboo_leaf') {
          p.swayPhase += 0.06;
          p.x += Math.sin(p.swayPhase) * p.swayAmp;
        }

        if (p.alpha <= 0.01 || p.y > h + 40) {
          list.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));

        if (p.shape === 'ink_mist') {
          // 柔和羽化淡墨微雾（碰/杠极克制使用）
          const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size);
          grad.addColorStop(0, p.color);
          grad.addColorStop(1, 'rgba(30, 42, 36, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'cinnabar_drop') {
          // 报听重顿朱砂/墨滴飞溅椭圆
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.45, p.size * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'gold_foil') {
          // 绕轴翻面透视闪烁的菱形金箔片
          ctx.rotate(p.rot);
          const flip = Math.cos(p.tilt);
          const halfW = p.size * (0.28 + Math.abs(flip) * 0.92);
          const halfH = p.size * 0.56;
          ctx.fillStyle = flip > 0 ? p.color : (p.highlightColor ?? '#fff7d6');
          ctx.beginPath();
          ctx.moveTo(0, -halfH);
          ctx.lineTo(halfW, -halfH * 0.12);
          ctx.lineTo(0, halfH);
          ctx.lineTo(-halfW, halfH * 0.12);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'bamboo_leaf') {
          // 呼应窗外竹院的青竹叶剪影
          ctx.rotate(p.rot);
          const flip = 0.45 + 0.55 * Math.abs(Math.cos(p.tilt));
          ctx.scale(1, flip);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(-p.size * 1.6, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.52, p.size * 1.6, 0);
          ctx.quadraticCurveTo(0, p.size * 0.52, -p.size * 1.6, 0);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    };
    loop();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // 按事件档位发射对应粒子
  useEffect(() => {
    if (!effect) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const anchors = seatAnchors ?? DEFAULT_SEAT_ANCHORS;
    const seatAnchor =
      effect.seat !== undefined ? anchors[effect.seat] : { x: 0.5, y: 0.44 };
    const ax =
      effect.kind === 'pong' || effect.kind === 'kong'
        ? seatAnchor.x * w
        : w * 0.5;
    const ay =
      effect.kind === 'pong' || effect.kind === 'kong'
        ? seatAnchor.y * h
        : effect.kind === 'ting'
          ? h * 0.36
          : h * 0.44;

    if (effect.kind === 'pong') {
      // 极少量青黛水墨微雾，干脆克制
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.5;
        const spd = 0.8 + Math.random() * 1.4;
        particlesRef.current.push({
          shape: 'ink_mist',
          x: ax + (Math.random() - 0.5) * 26,
          y: ay + (Math.random() - 0.5) * 14,
          vx: Math.cos(ang) * spd * 1.35,
          vy: Math.sin(ang) * spd * 0.65,
          size: 14 + Math.random() * 14,
          rot: 0,
          vRot: 0,
          tilt: 0,
          vTilt: 0,
          swayPhase: 0,
          swayAmp: 0,
          alpha: 0.28 + Math.random() * 0.14,
          decay: 0.014 + Math.random() * 0.008,
          gravity: -0.01,
          drag: 0.93,
          color: i % 2 === 0 ? 'rgba(26, 66, 52, 0.55)' : 'rgba(42, 34, 24, 0.38)',
        });
      }
      return;
    }

    if (effect.kind === 'kong') {
      // 极少量暖墨轻雾 + 10 片细碎金箔
      for (let i = 0; i < 7; i++) {
        const ang = (Math.PI * 2 * i) / 7 + (Math.random() - 0.5) * 0.4;
        const spd = 0.9 + Math.random() * 1.5;
        particlesRef.current.push({
          shape: 'ink_mist',
          x: ax + (Math.random() - 0.5) * 28,
          y: ay + (Math.random() - 0.5) * 16,
          vx: Math.cos(ang) * spd * 1.4,
          vy: Math.sin(ang) * spd * 0.7,
          size: 16 + Math.random() * 14,
          rot: 0,
          vRot: 0,
          tilt: 0,
          vTilt: 0,
          swayPhase: 0,
          swayAmp: 0,
          alpha: 0.28 + Math.random() * 0.12,
          decay: 0.012 + Math.random() * 0.006,
          gravity: -0.01,
          drag: 0.93,
          color: 'rgba(48, 38, 22, 0.46)',
        });
      }
      for (let i = 0; i < 10; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.6 + Math.random() * 2.8;
        particlesRef.current.push({
          shape: 'gold_foil',
          x: ax + (Math.random() - 0.5) * 24,
          y: ay + (Math.random() - 0.5) * 16,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.2,
          size: 3.5 + Math.random() * 3,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.14,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 0.12 + Math.random() * 0.16,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.4 + Math.random() * 0.6,
          alpha: 0.95,
          decay: 0.016 + Math.random() * 0.01,
          gravity: 0.09,
          drag: 0.96,
          color: '#e5b84b',
          highlightColor: '#fff6cc',
        });
      }
      return;
    }

    if (effect.kind === 'ting') {
      // 朱砂印章重顿溅出的 15 滴朱红/黛墨斑点
      for (let i = 0; i < 15; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.6 + Math.random() * 4.2;
        particlesRef.current.push({
          shape: 'cinnabar_drop',
          x: ax + (Math.random() - 0.5) * 18,
          y: ay + (Math.random() - 0.5) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2.2 + Math.random() * 3.2,
          rot: ang,
          vRot: 0,
          tilt: 0,
          vTilt: 0,
          swayPhase: 0,
          swayAmp: 0,
          alpha: 0.88,
          decay: 0.02 + Math.random() * 0.014,
          gravity: 0.06,
          drag: 0.9,
          color: i % 3 === 0 ? '#3a2b1c' : '#b8251e',
        });
      }
      return;
    }

    if (effect.kind === 'draw') {
      // 荒庄：右上窗光方向飘落 10 片青竹叶
      for (let i = 0; i < 10; i++) {
        particlesRef.current.push({
          shape: 'bamboo_leaf',
          x: w * (0.45 + Math.random() * 0.6),
          y: -15 - Math.random() * 90,
          vx: -(1.2 + Math.random() * 1.4),
          vy: 1.5 + Math.random() * 1.6,
          size: 6.5 + Math.random() * 4.5,
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 0.05,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 0.05 + Math.random() * 0.06,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.85 + Math.random() * 0.9,
          alpha: 0.82,
          decay: 0.005 + Math.random() * 0.004,
          gravity: 0.008,
          drag: 0.996,
          color: i % 2 === 0 ? '#5c8f68' : '#7ba67e',
        });
      }
      return;
    }

    // 胡 / 自摸 / 抢杠胡（统一走胡的鎏金视觉）：按番型大小飘洒翻面菱形金箔雨
    const foilCount = getGoldFoilCount(effect.patterns);
    const goldPalette = ['#e5b543', '#f5cb5c', '#c9932a', '#d9a43a'];
    for (let i = 0; i < foilCount; i++) {
      const fromTop = i >= Math.floor(foilCount * 0.45);
      if (fromTop) {
        particlesRef.current.push({
          shape: 'gold_foil',
          x: w * (0.1 + Math.random() * 0.8),
          y: -16 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 1.6,
          vy: 1.8 + Math.random() * 2.4,
          size: 4 + Math.random() * 4.2,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.09,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 0.09 + Math.random() * 0.14,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.8 + Math.random() * 1.1,
          alpha: 0.95,
          decay: 0.006 + Math.random() * 0.005,
          gravity: 0.025,
          drag: 0.99,
          color: goldPalette[i % goldPalette.length]!,
          highlightColor: '#fff9df',
        });
      } else {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.4 + Math.random() * 4.8;
        particlesRef.current.push({
          shape: 'gold_foil',
          x: ax + (Math.random() - 0.5) * 60,
          y: ay + (Math.random() - 0.5) * 28,
          vx: Math.cos(ang) * spd * 1.25,
          vy: Math.sin(ang) * spd - 1.8,
          size: 4.2 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.14,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 0.12 + Math.random() * 0.18,
          swayPhase: Math.random() * Math.PI * 2,
          swayAmp: 0.65 + Math.random() * 0.9,
          alpha: 0.98,
          decay: 0.009 + Math.random() * 0.007,
          gravity: 0.06,
          drag: 0.97,
          color: goldPalette[i % goldPalette.length]!,
          highlightColor: '#fff9df',
        });
      }
    }
  }, [effect, seatAnchors]);

  const renderEffectContent = () => {
    if (!effect) return null;
    const anchors = seatAnchors ?? DEFAULT_SEAT_ANCHORS;
    const actionAssetUrl = getActionEffectAsset(effect.kind);
    const actionDim = EFFECT_ASSET_DIMENSIONS[getActionEffectAssetKey(effect.kind)];
    const brushUrl = getBackdropEffectAsset('brush');
    const brushDim = EFFECT_ASSET_DIMENSIONS.brush_sweep;

    // 1. 碰 / 杠：3D 座位锚点精准投影（外层静态居中，内层独立做缩放动画）
    if (effect.kind === 'pong' || effect.kind === 'kong') {
      const anchor =
        effect.seat !== undefined ? anchors[effect.seat] : { x: 0.5, y: 0.5 };
      const kongSealUrl =
        effect.kind === 'kong' && effect.kongSubType
          ? getKongSealAsset(effect.kongSubType)
          : null;
      const sealLabel =
        effect.kind === 'kong' && effect.kongSubType
          ? KONG_SEAL_TEXT[effect.kongSubType]
          : null;

      return (
        <div
          key={effect.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 select-none"
          style={{
            left: `${anchor.x * 100}%`,
            top: `${anchor.y * 100}%`,
          }}
        >
          <div className="animate-effect-seat-pop relative flex flex-col items-center">
            {brushUrl && (
              <img
                src={brushUrl}
                alt=""
                width={brushDim.width}
                height={brushDim.height}
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-36 sm:w-44 h-auto max-w-none opacity-85 -z-10"
              />
            )}

            <div className="relative px-3 py-1">
              <div className="relative overflow-hidden">
                {actionAssetUrl ? (
                  <img
                    src={actionAssetUrl}
                    alt={effect.title}
                    width={actionDim.width}
                    height={actionDim.height}
                    className="h-14 sm:h-20 w-auto max-w-none object-contain drop-shadow-[0_4px_10px_rgba(32,20,8,0.45)]"
                  />
                ) : (
                  <div
                    className={`text-5xl sm:text-6xl font-black leading-none tracking-wider ${
                      effect.kind === 'pong'
                        ? 'text-[#1c6b4d]'
                        : 'text-[#d49622]'
                    }`}
                    style={{
                      fontFamily:
                        "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif",
                      textShadow:
                        effect.kind === 'pong'
                          ? '0 2px 0 #fefaf0, 0 5px 14px rgba(15, 45, 32, 0.55)'
                          : '0 2px 0 #fff7dc, 0 4px 0 #7a4c08, 0 7px 16px rgba(38, 22, 4, 0.6)',
                    }}
                  >
                    {effect.kind === 'pong' ? '碰' : '杠'}
                  </div>
                )}

                {effect.kind === 'kong' && (
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#fff4c2]/65 to-transparent animate-effect-sheen" />
                )}
              </div>

              {sealLabel &&
                (kongSealUrl ? (
                  <img
                    src={kongSealUrl}
                    alt={sealLabel}
                    width={192}
                    height={192}
                    className="absolute -bottom-1.5 -right-4 w-7 h-7 sm:w-9 sm:h-9 object-contain drop-shadow-[0_2px_6px_rgba(40,12,8,0.5)]"
                  />
                ) : (
                  <span
                    className="absolute -bottom-0.5 -right-3 px-1 py-0.5 rounded-[3px] border border-[#f8d8c8] bg-[#b4261f] text-[9px] sm:text-[10px] font-black text-[#fff7ed] leading-none shadow-md"
                    style={{
                      fontFamily: "'Kaiti SC', 'STKaiti', 'KaiTi', serif",
                    }}
                  >
                    {sealLabel}
                  </span>
                ))}
            </div>
          </div>
        </div>
      );
    }

    // 2. 报听：中上部朱砂篆楷印章重顿弹印（外层 flex 静态居中）
    if (effect.kind === 'ting') {
      return (
        <div
          key={effect.id}
          className="absolute inset-x-0 top-[35%] -translate-y-1/2 flex justify-center select-none"
        >
          <div className="animate-effect-stamp relative flex flex-col items-center">
            {brushUrl && (
              <img
                src={brushUrl}
                alt=""
                width={brushDim.width}
                height={brushDim.height}
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 sm:w-60 h-auto max-w-none opacity-85 -z-10"
              />
            )}
            {actionAssetUrl ? (
              <img
                src={actionAssetUrl}
                alt="听"
                width={actionDim.width}
                height={actionDim.height}
                className="h-20 sm:h-24 w-auto max-w-none object-contain drop-shadow-[0_6px_16px_rgba(68,14,10,0.48)]"
              />
            ) : (
              <div
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl flex items-center justify-center border-2 border-[#f7d89c] shadow-[0_8px_22px_rgba(92,16,12,0.52)]"
                style={{
                  background:
                    'linear-gradient(145deg, #c93228 0%, #961b16 100%)',
                }}
              >
                <span
                  className="text-4xl sm:text-5xl font-black text-[#fff5d6] leading-none"
                  style={{
                    fontFamily:
                      "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif",
                    textShadow: '0 2px 4px rgba(52, 8, 6, 0.6)',
                  }}
                >
                  听
                </span>
              </div>
            )}
            {effect.subtitle && (
              <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-[#fffaf0]/92 border border-[#c5a46c] text-[10px] sm:text-xs font-bold text-[#4a3014] whitespace-nowrap shadow">
                {effect.subtitle}
              </span>
            )}
          </div>
        </div>
      );
    }

    // 3. 荒庄：清雅青灰水墨缓入缓出（外层 flex 静态居中）
    if (effect.kind === 'draw') {
      return (
        <div
          key={effect.id}
          className="absolute inset-x-0 top-[43%] -translate-y-1/2 flex justify-center select-none"
        >
          <div className="animate-effect-draw flex flex-col items-center">
            {actionAssetUrl ? (
              <img
                src={actionAssetUrl}
                alt="荒庄"
                width={actionDim.width}
                height={actionDim.height}
                className="h-16 sm:h-22 w-auto max-w-none object-contain drop-shadow-[0_0_10px_rgba(248,244,230,0.65)]"
              />
            ) : (
              <div
                className="px-7 py-2 rounded-full border border-[#b5c2b6]/80 shadow-lg"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(242,246,242,0.12) 0%, rgba(242,246,242,0.88) 25%, rgba(242,246,242,0.88) 75%, rgba(242,246,242,0.12) 100%)',
                }}
              >
                <span
                  className="text-4xl sm:text-5xl font-black tracking-[0.22em] text-[#30453b]"
                  style={{
                    fontFamily:
                      "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif",
                  }}
                >
                  荒庄
                </span>
              </div>
            )}
          </div>
        </div>
      );
    }

    // 4. 胡 / 自摸（抢杠胡按拍板复用「胡」）：去卷轴，外层 flex 静态居中，鎏金书法字与牌型直接浮于桌面上（不含「一包三」印）
    const specialPatterns = (effect.patterns ?? []).filter(
      (p) => p !== 'ping_hu'
    );
    const displayLabel = effect.kind === 'self_draw' ? '自摸' : '胡';

    return (
      <div
        key={effect.id}
        className="absolute inset-x-0 top-[42%] -translate-y-1/2 flex justify-center select-none"
      >
        <div className="animate-effect-scroll relative flex flex-col items-center justify-center">
          <div className="relative flex flex-col items-center overflow-hidden px-3 py-1">
            {actionAssetUrl ? (
              <img
                src={actionAssetUrl}
                alt={displayLabel}
                width={actionDim.width}
                height={actionDim.height}
                className="h-20 sm:h-28 w-auto max-w-none object-contain drop-shadow-[0_6px_18px_rgba(32,16,4,0.65)]"
              />
            ) : (
              <div
                className="text-6xl sm:text-8xl font-black tracking-[0.18em] leading-none"
                style={{
                  fontFamily:
                    "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif",
                  background:
                    'linear-gradient(180deg, #fff0b8 0%, #e6aa2e 48%, #a65c08 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  filter: 'drop-shadow(0 4px 10px rgba(32, 16, 4, 0.72))',
                }}
              >
                {displayLabel}
              </div>
            )}

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#fff7d1]/65 to-transparent animate-effect-sheen" />
          </div>

          {/* 复合特殊牌型横幅（平胡不显示） */}
          {specialPatterns.length > 0 && (
            <div className="mt-2 flex items-center justify-center gap-2.5 flex-wrap">
              {specialPatterns.map((pat) => {
                const patUrl = getPatternEffectAsset(pat);
                const patKey = getPatternEffectAssetKey(pat);
                const patDim = patKey ? EFFECT_ASSET_DIMENSIONS[patKey] : null;
                const patLabel = PATTERN_LABELS[pat]?.name ?? pat;
                return patUrl ? (
                  <img
                    key={pat}
                    src={patUrl}
                    alt={patLabel}
                    width={patDim?.width}
                    height={patDim?.height}
                    className="h-8 sm:h-10 w-auto max-w-none object-contain drop-shadow-[0_4px_12px_rgba(24,12,4,0.62)]"
                  />
                ) : (
                  <span
                    key={pat}
                    className="px-2.5 py-0.5 rounded-full bg-gradient-to-b from-[#fce6a6] to-[#d9a63c] border border-[#8e5c12] text-xs sm:text-sm font-black text-[#472905] shadow-md"
                    style={{
                      fontFamily: "'Kaiti SC', 'STKaiti', 'KaiTi', serif",
                    }}
                  >
                    {patLabel}
                  </span>
                );
              })}
            </div>
          )}

          {effect.subtitle && (
            <div className="mt-2 px-3 py-0.5 rounded-full bg-[#24180c]/75 border border-[#e6c47a]/60 text-[11px] sm:text-xs font-bold text-[#fef3c7] tracking-wide whitespace-nowrap shadow">
              {effect.subtitle}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-35 overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full" />
      {renderEffectContent()}
    </div>
  );
}
