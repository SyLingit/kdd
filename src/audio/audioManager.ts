import type { SeatIndex, TileKind } from '../engine/types.ts';
import type { PlaySpeedKey } from '../scene3d/SceneAnimationDirector.ts';
import { MahjongSfxPlayer } from './sfxPlayer.ts';
import { MahjongVoicePlayer, type VoiceActionKey } from './voicePlayer.ts';

export interface AudioSettings {
  sfxEnabled: boolean;
  sfxVolume: number;
  voiceEnabled: boolean;
  voiceVolume: number;
}

const AUDIO_STORAGE_KEY = 'kdd_audio_settings_v1';
const AI_HU_POST_VOICE_GAP_MS = 500;
const HUMAN_DISCARD_MIN_LEAD_MS = 550;
const HUMAN_VOICE_BREATH_MS = 150;
const HUMAN_DISCARD_MAX_WAIT_MS = 900;

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  sfxEnabled: true,
  sfxVolume: 0.85,
  voiceEnabled: true,
  voiceVolume: 0.95,
};

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    return {
      ...DEFAULT_AUDIO_SETTINGS,
      ...(JSON.parse(raw) as Partial<AudioSettings>),
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

function saveAudioSettings(settings: AudioSettings): void {
  try {
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

class AudioManager {
  private ctx: AudioContext | null = null;
  private sfx = new MahjongSfxPlayer();
  private voice = new MahjongVoicePlayer();
  private settings: AudioSettings = loadAudioSettings();
  private unlockBound = false;
  private aiHuCueToken = 0;
  private aiHuCueTimer: number | null = null;
  private aiHuLeadInTimer: number | null = null;
  private aiHuLeadInCapTimer: number | null = null;
  private aiHuLeadInUnsub: (() => void) | null = null;
  private lastHumanDiscardAt = 0;
  private aiHuCuePending = false;
  private aiHuCueListeners = new Set<() => void>();

  constructor() {
    this.bindIosUnlock();
  }

  public isAiHuCuePending(): boolean {
    return this.aiHuCuePending;
  }

  public subscribeAiHuRevealCue(listener: () => void): () => void {
    this.aiHuCueListeners.add(listener);
    return () => {
      this.aiHuCueListeners.delete(listener);
    };
  }

  public cancelPendingAiHuCue(): void {
    this.aiHuCueToken++;
    if (this.aiHuCueTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.aiHuCueTimer);
      this.aiHuCueTimer = null;
    }
    if (this.aiHuLeadInTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.aiHuLeadInTimer);
      this.aiHuLeadInTimer = null;
    }
    if (this.aiHuLeadInCapTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.aiHuLeadInCapTimer);
      this.aiHuLeadInCapTimer = null;
    }
    if (this.aiHuLeadInUnsub) {
      this.aiHuLeadInUnsub();
      this.aiHuLeadInUnsub = null;
    }
    this.aiHuCuePending = false;
  }

  private bindIosUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const preloadAllAudio = (ctx: AudioContext) => {
      this.sfx.preloadAll(ctx);
      this.voice.preloadCore(ctx);
    };

    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx) {
        if (ctx.state !== 'running') {
          void ctx.resume().then(() => preloadAllAudio(ctx)).catch(() => {});
        } else {
          preloadAllAudio(ctx);
        }
      }
    };

    const resumeIfVisible = () => {
      if (document.visibilityState === 'visible' && this.ctx && this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('pageshow', resumeIfVisible, { passive: true });
    document.addEventListener('visibilitychange', resumeIfVisible);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private runWithAudio(fn: (ctx: AudioContext) => void): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      void ctx.resume().then(() => fn(ctx)).catch(() => {});
      return;
    }
    fn(ctx);
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = { ...this.settings, ...partial };
    if (!this.settings.sfxEnabled || this.settings.sfxVolume <= 0.01) this.stopDiceRoll();
    saveAudioSettings(this.settings);
    return this.getSettings();
  }

  public resetSettings(): AudioSettings {
    this.settings = { ...DEFAULT_AUDIO_SETTINGS };
    saveAudioSettings(this.settings);
    return this.getSettings();
  }

  public playUiClick(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.sfx.playUiClick(ctx, this.settings.sfxVolume)
    );
  }

  public playTileSelect(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.sfx.playTileSelect(ctx, this.settings.sfxVolume)
    );
  }

  public playDiceRoll(speed: PlaySpeedKey, progress: number): void {
    if (!this.settings.sfxEnabled || this.settings.sfxVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (ctx) void this.sfx.playDiceRoll(ctx, this.settings.sfxVolume, speed, progress);
  }

  public stopDiceRoll(): void {
    this.sfx.stopDiceRoll();
  }

  public playTileSort(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.sfx.playDealShuffle(ctx, this.settings.sfxVolume)
    );
  }

  public playTileDraw(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.sfx.playTileDraw(ctx, this.settings.sfxVolume)
    );
  }

  public playDiscard(
    kind: TileKind,
    isTingDiscard: boolean,
    seat: SeatIndex = 0
  ): void {
    if (seat === 0) {
      this.lastHumanDiscardAt =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) => {
        if (isTingDiscard) {
          this.sfx.playTingSlam(ctx, this.settings.sfxVolume);
        } else {
          this.sfx.playTileDiscard(ctx, this.settings.sfxVolume);
        }
      });
    }
    if (this.settings.voiceEnabled) {
      const ctx = this.ensureContext();
      if (isTingDiscard) {
        this.voice.playAction(ctx, 'ting', this.settings.voiceVolume, seat);
      } else {
        this.voice.playTile(ctx, kind, this.settings.voiceVolume, seat);
      }
    }
  }

  public playPong(seat: SeatIndex = 0): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.sfx.playPongOrKong(ctx, this.settings.sfxVolume, false)
      );
    }
    if (this.settings.voiceEnabled) {
      this.voice.playAction(
        this.ensureContext(),
        'pong',
        this.settings.voiceVolume,
        seat
      );
    }
  }

  public playKong(
    kongType: 'exposed_kong' | 'concealed_kong' | 'added_kong',
    seat: SeatIndex = 0
  ): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.sfx.playPongOrKong(ctx, this.settings.sfxVolume, true)
      );
    }
    if (this.settings.voiceEnabled) {
      // 补杠语音统一使用「杠」
      const voiceKey: VoiceActionKey =
        kongType === 'concealed_kong' ? 'concealed_kong' : 'kong';
      this.voice.playAction(
        this.ensureContext(),
        voiceKey,
        this.settings.voiceVolume,
        seat
      );
    }
  }

  public playHu(
    isSelfDraw: boolean,
    isRobKong: boolean,
    seat: SeatIndex = 0
  ): void {
    this.cancelPendingAiHuCue();
    const voiceKey: VoiceActionKey = isRobKong
      ? 'rob_kong'
      : isSelfDraw
        ? 'self_draw'
        : 'hu';

    // 玩家自己胡牌维持即时音效与特效
    if (seat === 0) {
      if (this.settings.sfxEnabled) {
        this.runWithAudio((ctx) =>
          this.sfx.playHuFanfare(ctx, this.settings.sfxVolume)
        );
      }
      if (this.settings.voiceEnabled) {
        this.voice.playAction(
          this.ensureContext(),
          voiceKey,
          this.settings.voiceVolume,
          seat
        );
      }
      return;
    }

    // AI 胡牌：若玩家刚出牌尚未报完，先留出自然衔接，再喊「胡了/自摸」，停顿 0.5 秒后触发特效/推牌
    this.aiHuCuePending = true;
    const token = ++this.aiHuCueToken;
    const scheduleEffectAfterVoice = () => {
      if (token !== this.aiHuCueToken) return;
      const fireCue = () => {
        if (token !== this.aiHuCueToken) return;
        this.aiHuCuePending = false;
        this.aiHuCueTimer = null;
        if (this.settings.sfxEnabled) {
          this.runWithAudio((ctx) =>
            this.sfx.playHuFanfare(ctx, this.settings.sfxVolume)
          );
        }
        for (const fn of this.aiHuCueListeners) {
          fn();
        }
      };
      if (typeof window !== 'undefined') {
        this.aiHuCueTimer = window.setTimeout(fireCue, AI_HU_POST_VOICE_GAP_MS);
      } else {
        fireCue();
      }
    };

    let voiceStarted = false;
    const startAiHuVoice = () => {
      if (voiceStarted || token !== this.aiHuCueToken) return;
      voiceStarted = true;
      if (this.aiHuLeadInTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(this.aiHuLeadInTimer);
        this.aiHuLeadInTimer = null;
      }
      if (this.aiHuLeadInCapTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(this.aiHuLeadInCapTimer);
        this.aiHuLeadInCapTimer = null;
      }
      if (this.aiHuLeadInUnsub) {
        this.aiHuLeadInUnsub();
        this.aiHuLeadInUnsub = null;
      }
      if (this.settings.voiceEnabled) {
        this.voice.playAction(
          this.ensureContext(),
          voiceKey,
          this.settings.voiceVolume,
          seat,
          scheduleEffectAfterVoice
        );
      } else {
        scheduleEffectAfterVoice();
      }
    };

    const nowMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsed =
      this.lastHumanDiscardAt > 0 ? nowMs - this.lastHumanDiscardAt : Infinity;
    const minWaitMs =
      elapsed < HUMAN_DISCARD_MIN_LEAD_MS
        ? HUMAN_DISCARD_MIN_LEAD_MS - elapsed
        : 0;
    const humanSpeaking =
      this.settings.voiceEnabled && this.voice.isSeatPlaying(0);

    if (typeof window !== 'undefined' && (humanSpeaking || minWaitMs > 0)) {
      this.aiHuLeadInCapTimer = window.setTimeout(
        startAiHuVoice,
        HUMAN_DISCARD_MAX_WAIT_MS
      );
      if (humanSpeaking) {
        this.aiHuLeadInUnsub = this.voice.onCurrentVoiceEnd(() => {
          if (token !== this.aiHuCueToken || voiceStarted) return;
          const now2 =
            typeof performance !== 'undefined' ? performance.now() : Date.now();
          const remMin =
            this.lastHumanDiscardAt > 0
              ? Math.max(
                  0,
                  HUMAN_DISCARD_MIN_LEAD_MS - (now2 - this.lastHumanDiscardAt)
                )
              : 0;
          const wait = Math.max(HUMAN_VOICE_BREATH_MS, remMin);
          this.aiHuLeadInTimer = window.setTimeout(startAiHuVoice, wait);
        });
      } else {
        this.aiHuLeadInTimer = window.setTimeout(startAiHuVoice, minWaitMs);
      }
    } else {
      startAiHuVoice();
    }
  }

  public playDrawRound(): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.sfx.playDrawRound(ctx, this.settings.sfxVolume)
      );
    }
    if (this.settings.voiceEnabled) {
      this.voice.playAction(this.ensureContext(), 'draw', this.settings.voiceVolume, 2);
    }
  }

  public testSfx(sample: 'discard' | 'pong' | 'kong' | 'hu' = 'discard'): void {
    this.runWithAudio((ctx) => {
      if (sample === 'pong') {
        this.sfx.playPongOrKong(ctx, this.settings.sfxVolume, false);
      } else if (sample === 'kong') {
        this.sfx.playPongOrKong(ctx, this.settings.sfxVolume, true);
      } else if (sample === 'hu') {
        this.sfx.playHuFanfare(ctx, this.settings.sfxVolume);
      } else {
        this.sfx.playTileDiscard(ctx, this.settings.sfxVolume);
      }
    });
  }

  public testVoice(seat: SeatIndex = 0): void {
    const sampleBySeat: Record<SeatIndex, VoiceActionKey> = {
      0: 'self_draw',
      1: 'kong',
      2: 'hu',
      3: 'pong',
    };
    this.voice.playAction(
      this.ensureContext(),
      sampleBySeat[seat],
      this.settings.voiceVolume,
      seat
    );
  }
}

export const audioManager = new AudioManager();
