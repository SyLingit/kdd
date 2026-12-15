import type { TileKind } from '../engine/types.ts';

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

const CORE_PRELOAD_KEYS: readonly string[] = [
  'act_pong',
  'act_kong',
  'act_concealed_kong',
  'act_added_kong',
  'act_ting',
  'act_hu',
  'act_self_draw',
  'act_rob_kong',
  'act_bao',
  'act_draw',
];

/**
 * 离线中文语音播放器（优先 Web Audio 解码缓冲零延迟播放，失败时平滑回退 HTMLAudioElement）
 */
export class MahjongVoicePlayer {
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingMap = new Map<string, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private preloaded = false;
  private playSeq = 0;

  private getUrl(key: string): string {
    return `${import.meta.env.BASE_URL}audio/voice/${key}.wav`;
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

  public preloadCore(ctx: AudioContext): void {
    if (this.preloaded) return;
    this.preloaded = true;
    for (const key of CORE_PRELOAD_KEYS) {
      void this.loadBuffer(ctx, key);
    }
    // 后台轻量化预加载全部 34 张牌名语音，消除首次出牌解码延迟
    for (let k = 0; k < 34; k++) {
      void this.loadBuffer(ctx, `tile_${k}`);
    }
  }

  private stopCurrent(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore
      }
      this.activeSource.disconnect();
      this.activeSource = null;
    }
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.pause();
      this.activeHtmlAudio.currentTime = 0;
      this.activeHtmlAudio = null;
    }
  }

  public async playKey(
    ctx: AudioContext | null,
    key: string,
    volume: number,
    interruptCurrent = true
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
        if (interruptCurrent) this.stopCurrent();
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = Math.min(1.8, volume * 1.35);
        src.connect(gain);
        gain.connect(ctx.destination);
        this.activeSource = src;
        src.onended = () => {
          if (this.activeSource === src) {
            this.activeSource = null;
          }
        };
        src.start();
        return;
      }
    }

    if (seq !== this.playSeq) return;
    try {
      if (interruptCurrent) this.stopCurrent();
      const audio = new Audio(this.getUrl(key));
      audio.volume = Math.min(1, volume);
      this.activeHtmlAudio = audio;
      await audio.play();
    } catch {
      // 忽略自动播放限制错误
    }
  }

  public playTile(ctx: AudioContext | null, kind: TileKind, volume: number): void {
    void this.playKey(ctx, `tile_${kind}`, volume, true);
  }

  public playAction(
    ctx: AudioContext | null,
    action: VoiceActionKey,
    volume: number
  ): void {
    void this.playKey(ctx, `act_${action}`, volume, true);
  }
}
