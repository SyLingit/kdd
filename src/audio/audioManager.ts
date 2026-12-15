import type { TileKind } from '../engine/types.ts';
import { MahjongSoundSynth } from './soundSynth.ts';
import { MahjongVoicePlayer, type VoiceActionKey } from './voicePlayer.ts';

export interface AudioSettings {
  sfxEnabled: boolean;
  sfxVolume: number;
  voiceEnabled: boolean;
  voiceVolume: number;
}

const AUDIO_STORAGE_KEY = 'kdd_audio_settings_v1';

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
  private synth = new MahjongSoundSynth();
  private voice = new MahjongVoicePlayer();
  private settings: AudioSettings = loadAudioSettings();
  private unlockBound = false;

  constructor() {
    this.bindIosUnlock();
  }

  private bindIosUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx) {
        if (ctx.state !== 'running') {
          void ctx.resume().then(() => this.voice.preloadCore(ctx)).catch(() => {});
        } else {
          this.voice.preloadCore(ctx);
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
      this.synth.playUiClick(ctx, this.settings.sfxVolume)
    );
  }

  public playTileSelect(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.synth.playTileSelect(ctx, this.settings.sfxVolume)
    );
  }

  public playDealShuffle(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.synth.playDealShuffle(ctx, this.settings.sfxVolume)
    );
  }

  public playTileDraw(): void {
    if (!this.settings.sfxEnabled) return;
    this.runWithAudio((ctx) =>
      this.synth.playTileDraw(ctx, this.settings.sfxVolume)
    );
  }

  public playDiscard(kind: TileKind, isTingDiscard: boolean): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) => {
        if (isTingDiscard) {
          this.synth.playTingSlam(ctx, this.settings.sfxVolume);
        } else {
          this.synth.playTileDiscard(ctx, this.settings.sfxVolume);
        }
      });
    }
    if (this.settings.voiceEnabled) {
      const ctx = this.ensureContext();
      if (isTingDiscard) {
        this.voice.playAction(ctx, 'ting', this.settings.voiceVolume);
      } else {
        this.voice.playTile(ctx, kind, this.settings.voiceVolume);
      }
    }
  }

  public playPong(): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.synth.playPongOrKong(ctx, this.settings.sfxVolume, false)
      );
    }
    if (this.settings.voiceEnabled) {
      this.voice.playAction(this.ensureContext(), 'pong', this.settings.voiceVolume);
    }
  }

  public playKong(kongType: 'exposed_kong' | 'concealed_kong' | 'added_kong'): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.synth.playPongOrKong(ctx, this.settings.sfxVolume, true)
      );
    }
    if (this.settings.voiceEnabled) {
      const voiceKey: VoiceActionKey =
        kongType === 'concealed_kong'
          ? 'concealed_kong'
          : kongType === 'added_kong'
            ? 'added_kong'
            : 'kong';
      this.voice.playAction(this.ensureContext(), voiceKey, this.settings.voiceVolume);
    }
  }

  public playHu(isSelfDraw: boolean, isRobKong: boolean): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.synth.playHuFanfare(ctx, this.settings.sfxVolume, isSelfDraw)
      );
    }
    if (this.settings.voiceEnabled) {
      const voiceKey: VoiceActionKey = isRobKong
        ? 'rob_kong'
        : isSelfDraw
          ? 'self_draw'
          : 'hu';
      this.voice.playAction(this.ensureContext(), voiceKey, this.settings.voiceVolume);
    }
  }

  public playDrawRound(): void {
    if (this.settings.sfxEnabled) {
      this.runWithAudio((ctx) =>
        this.synth.playDrawRound(ctx, this.settings.sfxVolume)
      );
    }
    if (this.settings.voiceEnabled) {
      this.voice.playAction(this.ensureContext(), 'draw', this.settings.voiceVolume);
    }
  }

  public testSfx(): void {
    this.runWithAudio((ctx) =>
      this.synth.playTileDiscard(ctx, this.settings.sfxVolume)
    );
  }

  public testVoice(): void {
    this.voice.playAction(
      this.ensureContext(),
      'self_draw',
      this.settings.voiceVolume
    );
  }
}

export const audioManager = new AudioManager();
