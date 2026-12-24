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
  'act_ting',
  'act_hu',
  'act_self_draw',
  'act_rob_kong',
];

const STALE_PENDING_TILE_MS = 380;
const MAX_TILE_VOICE_DELAY_MS = 150;
const BREATH_GAP_MS = 25;
const AI_PRELOAD_BATCH_SIZE = 4;
const AI_PRELOAD_BATCH_GAP_MS = 70;
const ON_ENDED_SAFETY_MS = 1800;

interface PendingTileVoice {
  key: string;
  volume: number;
  queuedAt: number;
}

interface PlayNowOptions {
  requestedAt?: number;
  maxDelayMs?: number;
  onEnded?: () => void;
  seat?: SeatIndex;
}

/**
 * 裁剪神经网络语音自带的前导/尾随静音，保留完整字头字尾，
 * 避免起音滞后或吞字截断。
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

  const thresh = peak * 0.012;
  let first = 0;
  while (first < len && Math.abs(data0[first]!) <= thresh) {
    first++;
  }
  let last = len - 1;
  while (last > first && Math.abs(data0[last]!) <= thresh) {
    last--;
  }

  const padIn = Math.floor(sr * 0.012);
  const padOut = Math.floor(sr * 0.045);
  const start = Math.max(0, first - padIn);
  const end = Math.min(len - 1, last + padOut);
  const outLen = Math.max(1, end - start + 1);

  if (outLen >= len - Math.floor(sr * 0.04)) {
    return buffer;
  }

  const trimmed = ctx.createBuffer(chCount, outLen, sr);
  const fadeInSamples = Math.min(outLen, Math.floor(sr * 0.004));
  const fadeOutSamples = Math.min(outLen, Math.floor(sr * 0.015));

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
 * - 解锁后分批低并发预解码四家全部语音，消除手机端现拉现解延迟
 * - 静音温和裁剪 + 异步解码时效守卫 + 最新 1 槽位衔接队列，杜绝错拍与半截腰斩
 * - 碰/杠/听/胡高优先级动作淡出切换即时喊出
 */
export class MahjongVoicePlayer {
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingMap = new Map<string, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private isLoadingVoice = false;
  private activeSeat: SeatIndex | null = null;
  private voiceEndListeners = new Set<() => void>();
  private pendingTile: PendingTileVoice | null = null;
  private pendingTimer: number | null = null;
  private preloaded = false;
  private playSeq = 0;

  private get isBusy(): boolean {
    return this.isPlaying || this.isLoadingVoice;
  }

  public isSeatPlaying(seat: SeatIndex): boolean {
    return this.isBusy && this.activeSeat === seat;
  }

  public onCurrentVoiceEnd(listener: () => void): () => void {
    if (!this.isBusy) {
      listener();
      return () => {};
    }
    this.voiceEndListeners.add(listener);
    return () => {
      this.voiceEndListeners.delete(listener);
    };
  }

  private notifyVoiceEnd(): void {
    if (this.voiceEndListeners.size === 0) return;
    const snapshot = Array.from(this.voiceEndListeners);
    this.voiceEndListeners.clear();
    for (const fn of snapshot) {
      fn();
    }
  }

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

  private preloadAiTilesInBatches(ctx: AudioContext): void {
    const keys: string[] = [];
    for (let seat = 1; seat < 4; seat++) {
      for (let k = 0; k < 34; k++) {
        keys.push(`s${seat}/tile_${k}`);
      }
    }
    let idx = 0;
    const nextBatch = () => {
      if (idx >= keys.length) return;
      const slice = keys.slice(idx, idx + AI_PRELOAD_BATCH_SIZE);
      idx += AI_PRELOAD_BATCH_SIZE;
      Promise.all(slice.map((k) => this.loadBuffer(ctx, k))).finally(() => {
        if (idx < keys.length) {
          if (typeof window !== 'undefined') {
            window.setTimeout(nextBatch, AI_PRELOAD_BATCH_GAP_MS);
          } else {
            nextBatch();
          }
        }
      });
    };
    if (typeof window !== 'undefined') {
      window.setTimeout(nextBatch, 180);
    } else {
      nextBatch();
    }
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
    // 优先预加载玩家自己的 34 张出牌语音，随后低并发分批补齐 3 位 AI 语音
    for (let k = 0; k < 34; k++) {
      void this.loadBuffer(ctx, `s0/tile_${k}`);
    }
    this.preloadAiTilesInBatches(ctx);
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
    this.activeSeat = null;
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
      if (!this.isBusy) {
        void this.playNow(ctx, next.key, next.volume);
      }
    }, BREATH_GAP_MS);
  }

  private async playNow(
    ctx: AudioContext | null,
    key: string,
    volume: number,
    options?: PlayNowOptions
  ): Promise<void> {
    let endedCalled = false;
    let safetyTimer: number | null = null;
    const fireEnded = () => {
      if (endedCalled) return;
      endedCalled = true;
      if (safetyTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      options?.onEnded?.();
    };

    if (volume <= 0.01) {
      fireEnded();
      return;
    }

    if (options?.onEnded && typeof window !== 'undefined') {
      safetyTimer = window.setTimeout(fireEnded, ON_ENDED_SAFETY_MS);
    }

    const seq = ++this.playSeq;
    const requestedAt = options?.requestedAt ?? performance.now();
    this.activeSeat = options?.seat ?? null;

    if (ctx) {
      this.isLoadingVoice = true;
      let buffer: AudioBuffer | null = null;
      try {
        if (ctx.state !== 'running') {
          try {
            await ctx.resume();
          } catch {
            // ignore
          }
        }
        buffer = await this.loadBuffer(ctx, key);
      } finally {
        if (seq === this.playSeq) {
          this.isLoadingVoice = false;
        }
      }

      if (seq !== this.playSeq) {
        fireEnded();
        return;
      }

      // 若普通报牌在未缓存解码期间已严重滞后，直接放弃补播（已写入缓存供下次零延迟使用）
      if (
        options?.maxDelayMs !== undefined &&
        performance.now() - requestedAt > options.maxDelayMs
      ) {
        this.activeSeat = null;
        this.notifyVoiceEnd();
        if (!this.isBusy) {
          this.schedulePendingIfFresh(ctx);
        }
        fireEnded();
        return;
      }

      if (buffer) {
        this.stopCurrent(ctx, 15);
        this.activeSeat = options?.seat ?? null;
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
            this.activeSeat = null;
            this.notifyVoiceEnd();
            this.schedulePendingIfFresh(ctx);
          }
          fireEnded();
        };
        src.start();
        return;
      }
    }

    if (seq !== this.playSeq) {
      fireEnded();
      return;
    }

    try {
      this.stopCurrent(ctx, 15);
      this.activeSeat = options?.seat ?? null;
      const audio = new Audio(this.getUrl(key));
      audio.volume = Math.min(1, volume);
      this.activeHtmlAudio = audio;
      this.isPlaying = true;
      audio.onended = () => {
        if (this.activeHtmlAudio === audio) {
          this.activeHtmlAudio = null;
          this.isPlaying = false;
          this.activeSeat = null;
          this.notifyVoiceEnd();
          if (ctx) this.schedulePendingIfFresh(ctx);
        }
        fireEnded();
      };
      audio.onerror = () => {
        if (this.activeHtmlAudio === audio) {
          this.activeHtmlAudio = null;
          this.isPlaying = false;
          this.activeSeat = null;
          this.notifyVoiceEnd();
        }
        fireEnded();
      };
      await audio.play();
    } catch {
      if (seq === this.playSeq) {
        this.isPlaying = false;
        this.activeSeat = null;
        this.notifyVoiceEnd();
      }
      fireEnded();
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

    if (this.isBusy && ctx) {
      // 当前正在播放或解码中：不打断、不叠加，仅保留最新一张待报的牌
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
    void this.playNow(ctx, key, volume, {
      requestedAt: performance.now(),
      maxDelayMs: MAX_TILE_VOICE_DELAY_MS,
      seat,
    });
  }

  public playAction(
    ctx: AudioContext | null,
    action: VoiceActionKey,
    volume: number,
    seat: SeatIndex = 0,
    onEnded?: () => void
  ): void {
    if (volume <= 0.01) {
      onEnded?.();
      return;
    }
    this.clearPending();
    const key = action === 'draw' ? 'act_draw' : `s${seat}/act_${action}`;
    void this.playNow(ctx, key, volume, { onEnded, seat });
  }
}
