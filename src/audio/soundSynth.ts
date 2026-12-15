/**
 * 基于 Web Audio API 的物理合成麻将音效引擎（零外部音频依赖，离线即时响应）
 */
export class MahjongSoundSynth {
  private noiseBuffer: AudioBuffer | null = null;

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public playUiClick(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.045);

    gain.gain.setValueAtTime(0.14 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playTileSelect(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1550, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.04);

    gain.gain.setValueAtTime(0.3 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playTileDraw(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playTileDiscard(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;

    // 1. 玉瓷清脆碰撞声
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(2200, now);
    clickOsc.frequency.exponentialRampToValueAtTime(660, now + 0.06);
    clickGain.gain.setValueAtTime(0.52 * volume, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.07);

    // 2. 绒布桌面低频落桌共鸣
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(240, now);
    thudOsc.frequency.exponentialRampToValueAtTime(72, now + 0.095);
    thudGain.gain.setValueAtTime(0.55 * volume, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thudOsc.connect(thudGain);
    thudGain.connect(ctx.destination);
    thudOsc.start(now);
    thudOsc.stop(now + 0.105);

    // 3. 瞬态冲击噪声
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18 * volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.04);
  }

  public playDealShuffle(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.052;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1600 + i * 95, t);
      osc.frequency.exponentialRampToValueAtTime(720, t + 0.035);
      gain.gain.setValueAtTime(0.16 * volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.045);
    }
  }

  public playTingSlam(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    // 扣牌重击
    const slam = ctx.createOscillator();
    const slamGain = ctx.createGain();
    slam.type = 'sine';
    slam.frequency.setValueAtTime(190, now);
    slam.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    slamGain.gain.setValueAtTime(0.55 * volume, now);
    slamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    slam.connect(slamGain);
    slamGain.connect(ctx.destination);
    slam.start(now);
    slam.stop(now + 0.19);

    // 金铃提示音
    [880, 1318.5].forEach((freq, idx) => {
      const t = now + 0.04 + idx * 0.055;
      const bell = ctx.createOscillator();
      const bGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, t);
      bGain.gain.setValueAtTime(0.2 * volume, t);
      bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      bell.connect(bGain);
      bGain.connect(ctx.destination);
      bell.start(t);
      bell.stop(t + 0.36);
    });
  }

  public playPongOrKong(ctx: AudioContext, volume: number, isKong: boolean): void {
    const now = ctx.currentTime;
    // 国风战鼓重音
    const drum = ctx.createOscillator();
    const dGain = ctx.createGain();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(isKong ? 165 : 145, now);
    drum.frequency.exponentialRampToValueAtTime(48, now + (isKong ? 0.24 : 0.18));
    dGain.gain.setValueAtTime((isKong ? 0.58 : 0.45) * volume, now);
    dGain.gain.exponentialRampToValueAtTime(0.001, now + (isKong ? 0.25 : 0.2));
    drum.connect(dGain);
    dGain.connect(ctx.destination);
    drum.start(now);
    drum.stop(now + 0.26);

    // 玉磬共鸣
    const chime = ctx.createOscillator();
    const cGain = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(isKong ? 784 : 659.25, now + 0.02);
    cGain.gain.setValueAtTime(0.22 * volume, now + 0.02);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    chime.connect(cGain);
    cGain.connect(ctx.destination);
    chime.start(now + 0.02);
    chime.stop(now + 0.34);
  }

  public playHuFanfare(
    ctx: AudioContext,
    volume: number,
    isSelfDraw: boolean
  ): void {
    const now = ctx.currentTime;
    // 中国五声音阶上行古筝琶音 (C5 D5 E5 G5 A5 C6)
    const notes = isSelfDraw
      ? [523.25, 587.33, 659.25, 783.99, 880, 1046.5]
      : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, i) => {
      const t = now + i * 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const dur = i === notes.length - 1 ? 0.65 : 0.28;
      gain.gain.setValueAtTime(0.24 * volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });

    // 金锣尾韵
    const gong = ctx.createOscillator();
    const gGain = ctx.createGain();
    gong.type = 'sine';
    gong.frequency.setValueAtTime(196, now + 0.12);
    gong.frequency.exponentialRampToValueAtTime(146.83, now + 0.75);
    gGain.gain.setValueAtTime(0.32 * volume, now + 0.12);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    gong.connect(gGain);
    gGain.connect(ctx.destination);
    gong.start(now + 0.12);
    gong.stop(now + 0.82);
  }

  public playDrawRound(ctx: AudioContext, volume: number): void {
    const now = ctx.currentTime;
    [392, 329.63].forEach((freq, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18 * volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}
