import type { SeatIndex, TileKind } from '../engine/types.ts';

export type VoiceActionKey =
  | 'pong'
  | 'kong'
  | 'concealed_kong'
  | 'added_kong'
  | 'ting'
  | 'hu'
  | 'self_draw'
  | 'rob_kong'
  | 'bao'
  | 'draw';

const SEAT_ACTION_PRELOAD_KEYS: readonly string[] = [
  'act_pong',
  'act_kong',
  'act_concealed_kong',
  'act_added_kong',
  'act_ting',
  'act_hu',
  'act_self_draw',
  'act_rob_kong',
];

const STALE_PENDING_TILE_MS = 380;
const BREATH_GAP_MS = 25;

interface PendingTileVoice {
  key: string;
  volume: number;
  queuedAt: number;
}

/**
 * 裁剪神经网络语音自带的前导/尾随静音，消除 150-190ms 起音延迟与 700ms 空尾，
 * 让每条报牌干脆控制在 ~400ms 内，避免快速出牌时被截断。
 */
function trimSilenceBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer
): AudioBuffer {
  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const data0 = buffer.getChannelData(0);
  const len = data0.length;

  let peak = 0;
  for (let i = 0; i < len; i++) {
    const abs = Math.abs(data0[i]!);
    if (abs > peak) peak = abs;
  }
  if (peak < 1e-4) return buffer;

  const thresh = peak * 0.025;
  let first = 0;
  while (first < len && Math.abs(data0[first]!) <= thresh) {
    first++;
  }
  let last = len - 1;
  while (last > first && Math.abs(data0[last]!) <= thresh) {
    last--;
  }

  const padIn = Math.floor(sr * 0.006);
  const padOut = Math.floor(sr * 0.03);
  const start = Math.max(0, first - padIn);
  const end = Math.min(len - 1, last + padOut);
  const outLen = Math.max(1, end - start + 1);

  if (outLen >= len - Math.floor(sr * 0.04)) {
    return buffer;
  }

  const trimmed = ctx.createBuffer(chCount, outLen, sr);
  const fadeInSamples = Math.min(outLen, Math.floor(sr * 0.003));
  const fadeOutSamples = Math.min(outLen, Math.floor(sr * 0.012));

  for (let ch = 0; ch < chCount; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    for (let i = 0; i < outLen; i++) {
      let s = src[start + i]!;
      if (i < fadeInSamples) {
        s *= i / fadeInSamples;
      }
      if (i >= outLen - fadeOutSamples) {
        s *= (outLen - 1 - i) / fadeOutSamples;
      }
      dst[i] = s;
    }
  }

  return trimmed;
}

/**
 * 离线四人分角色神经网络中文语音播放器：
 * - 单声道严格防重叠（绝不“百家争鸣”）
 * - 静音裁剪 + 最新 1 槽位衔接队列：前一句完整说完后顺滑衔接最新报牌，绝不被半截顶掉
 * - 碰/杠/听/胡高优先级动作淡出切换即时喊出
 */
export class MahjongVoicePlayer {
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingMap = new Map<string, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private pendingTile: PendingTileVoice | null = null;
  private pendingTimer: number | null = null;
  private preloaded = false;
  private playSeq = 0;

  private getUrl(key: string): string {
    return `${import.meta.env.BASE_URL}audio/voice/${key}.mp3`;
  }

  private async loadBuffer(
    ctx: AudioContext,
    key: string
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
        const trimmed = trimSilenceBuffer(ctx, decoded);
        this.bufferCache.set(key, trimmed);
        return trimmed;
      } catch {
        return null;
      } finally {
        this.loadingMap.delete(key);
      }
    })();

    this.loadingMap.set(key, task);
    return task;
  }

  public preloadCore(ctx: AudioContext): void {
    if (this.preloaded) return;
    this.preloaded = true;

    void this.loadBuffer(ctx, 'act_draw');
    for (let seat = 0; seat < 4; seat++) {
      for (const actionKey of SEAT_ACTION_PRELOAD_KEYS) {
        void this.loadBuffer(ctx, `s${seat}/${actionKey}`);
      }
    }
    // 优先预加载玩家自己的 34 张出牌语音，其余 AI 座位按需异步解码并缓存
    for (let k = 0; k < 34; k++) {
      void this.loadBuffer(ctx, `s0/tile_${k}`);
    }
  }

  private clearPending(): void {
    this.pendingTile = null;
    if (this.pendingTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
  }

  private stopCurrent(ctx: AudioContext | null, fadeMs = 15): void {
    if (this.activeSource && this.activeGain && ctx) {
      const src = this.activeSource;
      const gain = this.activeGain;
      this.activeSource = null;
      this.activeGain = null;
      const now = ctx.currentTime;
      const fadeSec = Math.max(0.005, fadeMs / 1000);
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        src.stop(now + fadeSec + 0.005);
      } catch {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
    } else if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore
      }
      this.activeSource = null;
      this.activeGain = null;
    }

    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.pause();
      this.activeHtmlAudio.currentTime = 0;
      this.activeHtmlAudio = null;
    }
    this.isPlaying = false;
  }

  private schedulePendingIfFresh(ctx: AudioContext): void {
    const next = this.pendingTile;
    if (!next) return;
    this.pendingTile = null;

    const age = performance.now() - next.queuedAt;
    if (age > STALE_PENDING_TILE_MS) {
      return;
    }

    if (typeof window === 'undefined') {
      void this.playNow(ctx, next.key, next.volume);
      return;
    }

    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
    }
    this.pendingTimer = window.setTimeout(() => {
      this.pendingTimer = null;
      if (!this.isPlaying) {
        void this.playNow(ctx, next.key, next.volume);
      }
    }, BREATH_GAP_MS);
  }

  private async playNow(
    ctx: AudioContext | null,
    key: string,
    volume: number
  ): Promise<void> {
    if (volume <= 0.01) return;
    const seq = ++this.playSeq;

    if (ctx) {
      if (ctx.state !== 'running') {
        try {
          await ctx.resume();
        } catch {
          // ignore
        }
      }
      const buffer = await this.loadBuffer(ctx, key);
      if (seq !== this.playSeq) return;
      if (buffer) {
        this.stopCurrent(ctx, 15);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = Math.min(1.45, volume * 1.15);
        src.connect(gain);
        gain.connect(ctx.destination);
        this.activeSource = src;
        this.activeGain = gain;
        this.isPlaying = true;
        src.onended = () => {
          if (this.activeSource === src) {
            this.activeSource = null;
            this.activeGain = null;
            this.isPlaying = false;
            this.schedulePendingIfFresh(ctx);
          }
        };
        src.start();
        return;
      }
    }

    if (seq !== this.playSeq) return;
    try {
      this.stopCurrent(ctx, 15);
      const audio = new Audio(this.getUrl(key));
      audio.volume = Math.min(1, volume);
      this.activeHtmlAudio = audio;
      this.isPlaying = true;
      audio.onended = () => {
        if (this.activeHtmlAudio === audio) {
          this.activeHtmlAudio = null;
          this.isPlaying = false;
          if (ctx) this.schedulePendingIfFresh(ctx);
        }
      };
      await audio.play();
    } catch {
      this.isPlaying = false;
    }
  }

  public playTile(
    ctx: AudioContext | null,
    kind: TileKind,
    volume: number,
    seat: SeatIndex = 0
  ): void {
    if (volume <= 0.01) return;
    const key = `s${seat}/tile_${kind}`;

    if (ctx) {
      void this.loadBuffer(ctx, key);
    }

    if (this.isPlaying && ctx) {
      // 当前有人正在说话：不打断、不叠加，只保留最新一张待报的牌
      this.pendingTile = {
        key,
        volume,
        queuedAt: performance.now(),
      };
      return;
    }

    if (this.pendingTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    this.pendingTile = null;
    void this.playNow(ctx, key, volume);
  }

  public playAction(
    ctx: AudioContext | null,
    action: VoiceActionKey,
    volume: number,
    seat: SeatIndex = 0
  ): void {
    if (volume <= 0.01) return;
    this.clearPending();
    const key = action === 'draw' ? 'act_draw' : `s${seat}/act_${action}`;
    void this.playNow(ctx, key, volume);
  }
}
