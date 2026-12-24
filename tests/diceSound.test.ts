import { afterEach, expect, it, vi } from 'vitest';
import { MahjongSfxPlayer } from '../src/audio/sfxPlayer.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  const starts: { key: string; offset: number }[] = [];
  const stop = vi.fn();
  const context = {
    state: 'running', currentTime: 0,
    decodeAudioData: async (key: string) => ({ key, duration: key.includes('fast') ? 0.54 : 0.75 }),
    createBufferSource: () => ({
      context, connect: vi.fn(), stop, buffer: { key: '' },
      start(this: { buffer: { key: string } }, _when: number, offset: number) {
        starts.push({ key: this.buffer.key, offset });
      },
    }),
    createGain: () => ({
      connect: vi.fn(),
      gain: {
        setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn(),
      },
    }),
  };
  vi.stubGlobal('fetch', async (url: string) => ({ ok: true, arrayBuffer: async () => url }));
  return { ctx: context as unknown as AudioContext, player: new MahjongSfxPlayer(), starts, stop };
}

it('每三局各听一套，跨组不连播同一套', async () => {
  const { player, ctx, starts } = setup();
  for (let i = 0; i < 12; i++) {
    await player.playDiceRoll(ctx, 1, 'normal', 0);
    player.stopDiceRoll();
  }
  expect(starts).toHaveLength(12);
  for (let i = 0; i < 12; i += 3) {
    expect(new Set(starts.slice(i, i + 3).map(s => s.key)).size).toBe(3);
    if (i) expect(starts[i]!.key).not.toBe(starts[i - 1]!.key);
  }
});

it('中途切速停止旧音，保持同一套和相对落骰进度', async () => {
  const { player, ctx, starts, stop } = setup();
  vi.spyOn(performance, 'now').mockReturnValue(100);
  await player.playDiceRoll(ctx, 1, 'normal', 0);
  await player.playDiceRoll(ctx, 1, 'fast', 0.5);
  expect(stop).toHaveBeenCalledOnce();
  expect(starts[1]).toEqual({ key: starts[0]!.key.replace('normal', 'fast'), offset: 0.27 });
});

it('解码期间退出牌桌或错过落骰时刻，不再补播', async () => {
  const { player, ctx, starts } = setup();
  const pending = player.playDiceRoll(ctx, 1, 'fast', 0);
  player.stopDiceRoll();
  await pending;
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const late = player.playDiceRoll(ctx, 1, 'normal', 0.5);
  now.mockReturnValue(400);
  await late;
  expect(starts).toHaveLength(0);
});
