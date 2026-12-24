import type { PlaySpeedKey } from '../scene3d/SceneAnimationDirector.ts';

const DICE_VARIANTS = [0, 1, 2] as const;
type DiceVariant = typeof DICE_VARIANTS[number];
type DiceKey = `dice_roll_${DiceVariant}_${PlaySpeedKey}`;
interface DiceRoll {
  variant: DiceVariant;
  source?: AudioBufferSourceNode;
  gain?: GainNode;
}
const DICE_SPEEDS: PlaySpeedKey[] = ['normal', 'fast', 'slow'];

export type SfxKey =
  | 'discard_0'
  | 'discard_1'
  | 'discard_2'
  | 'select'
  | 'draw'
  | 'deal'
  | DiceKey
  | 'pong'
  | 'kong'
  | 'ting'
  | 'hu'
  | 'draw_round'
  | 'ui_click';

const ALL_SFX_KEYS: readonly SfxKey[] = [
  'discard_0',
  'discard_1',
  'discard_2',
  'select',
  'draw',
  'deal',
  ...DICE_SPEEDS.flatMap(speed => DICE_VARIANTS.map((id): DiceKey => `dice_roll_${id}_${speed}`)),
  'pong',
  'kong',
  'ting',
  'hu',
  'draw_round',
  'ui_click',
];

const DISCARD_VARIANTS: readonly SfxKey[] = ['discard_0', 'discard_1', 'discard_2'];

/**
 * 基于真实麻将牌碰撞采样的 Web Audio 零延迟物理音效播放器
 */
export class MahjongSfxPlayer {
  private bufferCache = new Map<SfxKey, AudioBuffer>();
  private loadingMap = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private preloaded = false;
  private noiseFallback: AudioBuffer | null = null;
  private diceBag: DiceVariant[] = [];
  private lastDice: DiceVariant | null = null;
  private roll: DiceRoll | null = null;

  private getUrl(key: SfxKey): string {
    return `${import.meta.env.BASE_URL}audio/sfx/${key}.wav`;
  }

  private async loadBuffer(
    ctx: AudioContext,
    key: SfxKey
  ): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(key);
    if (cached) return cached;

    const inflight = this.loadingMap.get(key);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const res = await fetch(this.getUrl(key));
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingMap.delete(key);
      }
    })();

    this.loadingMap.set(key, task);
    return task;
  }

  public preloadAll(ctx: AudioContext): void {
    if (this.preloaded) return;
    this.preloaded = true;
    for (const key of ALL_SFX_KEYS) {
      void this.loadBuffer(ctx, key);
    }
  }

  private playNoiseFallback(ctx: AudioContext, volume: number): void {
    if (!this.noiseFallback || this.noiseFallback.sampleRate !== ctx.sampleRate) {
      const len = Math.floor(ctx.sampleRate * 0.04);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.008));
      }
      this.noiseFallback = buf;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseFallback;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.value = Math.min(0.45, 0.35 * volume);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  private playBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    volume: number,
    rateJitter = 0,
    gainScale = 1.0
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (rateJitter > 0) {
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * rateJitter;
    }
    const gain = ctx.createGain();
    gain.gain.value = Math.min(1.6, volume * gainScale);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  public playKey(
    ctx: AudioContext,
    key: SfxKey,
    volume: number,
    options?: { rateJitter?: number; gainScale?: number }
  ): void {
    if (volume <= 0.01) return;
    const { rateJitter = 0, gainScale = 1.0 } = options ?? {};
    const cached = this.bufferCache.get(key);
    if (cached) {
      this.playBuffer(ctx, cached, volume, rateJitter, gainScale);
      return;
    }
    void this.loadBuffer(ctx, key).then((buf) => {
      if (buf) {
        this.playBuffer(ctx, buf, volume, rateJitter, gainScale);
      } else {
        this.playNoiseFallback(ctx, volume);
      }
    });
  }

  public playUiClick(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'ui_click', volume, { gainScale: 0.72 });
  }

  public playTileSelect(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'select', volume, { rateJitter: 0.03, gainScale: 0.85 });
  }

  public playTileDraw(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'draw', volume, { rateJitter: 0.03, gainScale: 0.8 });
  }

  public playTileDiscard(ctx: AudioContext, volume: number): void {
    const key =
      DISCARD_VARIANTS[Math.floor(Math.random() * DISCARD_VARIANTS.length)] ??
      'discard_0';
    this.playKey(ctx, key, volume, { rateJitter: 0.025, gainScale: 1.08 });
  }

  public playDealShuffle(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'deal', volume, { gainScale: 0.95 });
  }

  private nextDiceVariant(): DiceVariant {
    if (!this.diceBag.length) this.diceBag = [...DICE_VARIANTS];
    const choices = this.diceBag.filter(id => id !== this.lastDice);
    const id = choices[Math.floor(Math.random() * choices.length)]!;
    this.diceBag.splice(this.diceBag.indexOf(id), 1);
    this.lastDice = id;
    return id;
  }

  public stopDiceRoll(): void {
    const active = this.roll;
    this.roll = null; // 同时取消尚在解码的旧音效。
    if (!active?.source || !active.gain) return;
    const now = active.source.context.currentTime;
    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setTargetAtTime(0, now, 0.002);
    active.source.stop(now + 0.01);
  }

  // 三档分别剪辑，保留落骰的音高。中途切速沿用同一套，从画面所在进度接上。
  public async playDiceRoll(
    ctx: AudioContext, volume: number, speed: PlaySpeedKey, progress: number
  ): Promise<void> {
    const variant = this.roll?.variant ?? this.nextDiceVariant();
    this.stopDiceRoll();
    const roll: DiceRoll = { variant };
    this.roll = roll;
    const at = performance.now();
    const key: DiceKey = `dice_roll_${variant}_${speed}`;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    const buffer = this.bufferCache.get(key) ?? await this.loadBuffer(ctx, key);
    if (!buffer || this.roll !== roll || ctx.state !== 'running') return;
    const offset = buffer.duration * progress + (performance.now() - at) / 1000;
    if (offset >= buffer.duration) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(volume * 0.8, ctx.currentTime + 0.004);
    roll.source = source;
    roll.gain = gain;
    source.start(0, offset);
  }

  public playTingSlam(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'ting', volume, { gainScale: 1.05 });
  }

  public playPongOrKong(
    ctx: AudioContext,
    volume: number,
    isKong: boolean
  ): void {
    this.playKey(ctx, isKong ? 'kong' : 'pong', volume, { gainScale: 1.1 });
  }

  public playHuFanfare(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'hu', volume, { gainScale: 1.05 });
  }

  public playDrawRound(ctx: AudioContext, volume: number): void {
    this.playKey(ctx, 'draw_round', volume, { gainScale: 0.9 });
  }
}
