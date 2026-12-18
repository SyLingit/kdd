import { useEffect, useRef } from 'react';

export type EffectKind =
  | 'pong'
  | 'kong'
  | 'ting'
  | 'hu'
  | 'self_draw'
  | 'rob_kong'
  | 'draw';

export interface TableEffectEvent {
  id: number;
  kind: EffectKind;
  title: string;
  subtitle?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
  gravity: number;
}

interface EffectOverlayProps {
  effect: TableEffectEvent | null;
}

const EFFECT_STYLES: Record<
  EffectKind,
  {
    textGradient: string;
    ringColor: string;
    particleCount: number;
    celebrate: boolean;
    showRing: boolean;
  }
> = {
  pong: {
    textGradient: 'from-emerald-100 via-emerald-300 to-teal-400',
    ringColor: '#34d399',
    particleCount: 0,
    celebrate: false,
    showRing: false,
  },
  kong: {
    textGradient: 'from-amber-100 via-amber-300 to-orange-500',
    ringColor: '#fbbf24',
    particleCount: 0,
    celebrate: false,
    showRing: false,
  },
  ting: {
    textGradient: 'from-rose-100 via-amber-300 to-red-500',
    ringColor: '#f59e0b',
    particleCount: 44,
    celebrate: false,
    showRing: true,
  },
  hu: {
    textGradient: 'from-yellow-100 via-amber-300 to-red-500',
    ringColor: '#fde047',
    particleCount: 75,
    celebrate: true,
    showRing: true,
  },
  self_draw: {
    textGradient: 'from-yellow-50 via-amber-300 to-amber-500',
    ringColor: '#fcd34d',
    particleCount: 92,
    celebrate: true,
    showRing: true,
  },
  rob_kong: {
    textGradient: 'from-rose-100 via-amber-200 to-rose-500',
    ringColor: '#fb7185',
    particleCount: 80,
    celebrate: true,
    showRing: true,
  },
  draw: {
    textGradient: 'from-slate-100 via-emerald-200 to-teal-300',
    ringColor: '#94a3b8',
    particleCount: 20,
    celebrate: false,
    showRing: true,
  },
};

export function EffectOverlay({ effect }: EffectOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const ringRef = useRef<{ radius: number; alpha: number; color: string } | null>(null);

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

      if (ringRef.current && ringRef.current.alpha > 0.01) {
        const ring = ringRef.current;
        ctx.save();
        ctx.strokeStyle = ring.color;
        ctx.globalAlpha = ring.alpha;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.44, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ring.radius += 9.5;
        ring.alpha *= 0.91;
      }

      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          list.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };
    loop();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    if (!effect) return;
    const style = EFFECT_STYLES[effect.kind];
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.44;
    const palette =
      effect.kind === 'pong'
        ? ['#6ee7b7', '#34d399', '#fde047', '#ffffff']
        : ['#fde047', '#fbbf24', '#f59e0b', '#fef3c7', '#34d399'];

    ringRef.current = style.showRing
      ? { radius: 22, alpha: 0.9, color: style.ringColor }
      : null;

    for (let i = 0; i < style.particleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (style.celebrate ? 3.5 : 2.2) + Math.random() * 6.8;
      particlesRef.current.push({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (style.celebrate ? 2.4 : 0.6),
        size: 2 + Math.random() * 3.8,
        alpha: 0.95,
        decay: 0.015 + Math.random() * 0.016,
        color: palette[i % palette.length]!,
        gravity: style.celebrate ? 0.14 : 0.06,
      });
    }

    if (style.celebrate) {
      // 顶部额外飘落金雨粒子
      for (let i = 0; i < 36; i++) {
        particlesRef.current.push({
          x: Math.random() * window.innerWidth,
          y: -10 - Math.random() * 50,
          vx: (Math.random() - 0.5) * 1.8,
          vy: 2.2 + Math.random() * 3.4,
          size: 2.4 + Math.random() * 3.2,
          alpha: 0.92,
          decay: 0.008 + Math.random() * 0.007,
          color: palette[i % palette.length]!,
          gravity: 0.04,
        });
      }
    }
  }, [effect]);

  return (
    <div className="pointer-events-none fixed inset-0 z-35 overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full" />
      {effect && (
        <div
          key={effect.id}
          className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 text-center animate-calligraphy select-none"
        >
          <div className="px-7 py-2.5 rounded-full bg-gradient-to-r from-transparent via-black/65 to-transparent">
            <div
              className={`text-4xl sm:text-6xl font-black tracking-widest bg-gradient-to-b ${EFFECT_STYLES[effect.kind].textGradient} bg-clip-text text-transparent drop-shadow-[0_4px_14px_rgba(0,0,0,0.9)]`}
              style={{
                fontFamily: "'Songti SC', 'STSong', 'Noto Serif CJK SC', serif",
              }}
            >
              {effect.title}
            </div>
            {effect.subtitle && (
              <div className="mt-1 text-xs sm:text-sm font-bold text-amber-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                {effect.subtitle}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
