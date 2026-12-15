import { useState } from 'react';
import { type AudioSettings, audioManager } from '../../audio/audioManager.ts';
import type { CameraPreset } from '../../scene3d/MahjongScene3D.ts';
import type { PlaySpeed } from '../hooks/useMahjongController.ts';

interface SettingsModalProps {
  speed: PlaySpeed;
  cameraPreset: CameraPreset;
  onChangeSpeed: (s: PlaySpeed) => void;
  onChangeCameraPreset: (p: CameraPreset) => void;
  onOpenScoreReset?: () => void;
  onClose: () => void;
}

export function SettingsModal({
  speed,
  cameraPreset,
  onChangeSpeed,
  onChangeCameraPreset,
  onOpenScoreReset,
  onClose,
}: SettingsModalProps) {
  const [audio, setAudio] = useState<AudioSettings>(() =>
    audioManager.getSettings()
  );

  const updateAudio = (partial: Partial<AudioSettings>) => {
    const next = audioManager.updateSettings(partial);
    setAudio(next);
  };

  const resetAll = () => {
    setAudio(audioManager.resetSettings());
    onChangeSpeed('normal');
    onChangeCameraPreset('classic3d');
    audioManager.playUiClick();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="glass-panel rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="shrink-0 px-5 py-2.5 border-b border-amber-400/35 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            游戏设置
          </h2>
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="px-3 py-1 rounded-lg bg-emerald-950/85 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
          >
            完成
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 text-xs sm:text-sm">
          {/* 音效设置 */}
          <div className="rounded-xl bg-emerald-950/70 border border-amber-400/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-100">麻将碰撞音效</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => audioManager.testSfx()}
                  className="px-2 py-0.5 rounded bg-emerald-800/80 border border-emerald-400/40 text-[11px] text-emerald-100 cursor-pointer"
                >
                  试听
                </button>
                <button
                  type="button"
                  onClick={() => updateAudio({ sfxEnabled: !audio.sfxEnabled })}
                  className={`px-3 py-0.5 rounded-full text-xs font-black cursor-pointer ${
                    audio.sfxEnabled
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {audio.sfxEnabled ? '开启' : '静音'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-emerald-200/75 w-10">音量</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.sfxVolume}
                disabled={!audio.sfxEnabled}
                onChange={(e) =>
                  updateAudio({ sfxVolume: Number(e.target.value) })
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[11px] tabular-nums text-amber-200 w-9 text-right">
                {Math.round(audio.sfxVolume * 100)}%
              </span>
            </div>
          </div>

          {/* 语音播报设置 */}
          <div className="rounded-xl bg-emerald-950/70 border border-amber-400/20 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-100">中文牌面语音播报</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => audioManager.testVoice()}
                  className="px-2 py-0.5 rounded bg-emerald-800/80 border border-emerald-400/40 text-[11px] text-emerald-100 cursor-pointer"
                >
                  试听
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateAudio({ voiceEnabled: !audio.voiceEnabled })
                  }
                  className={`px-3 py-0.5 rounded-full text-xs font-black cursor-pointer ${
                    audio.voiceEnabled
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {audio.voiceEnabled ? '开启' : '静音'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-emerald-200/75 w-10">音量</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.voiceVolume}
                disabled={!audio.voiceEnabled}
                onChange={(e) =>
                  updateAudio({ voiceVolume: Number(e.target.value) })
                }
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[11px] tabular-nums text-amber-200 w-9 text-right">
                {Math.round(audio.voiceVolume * 100)}%
              </span>
            </div>
          </div>

          {/* AI 节奏与 3D 视角 */}
          <div className="rounded-xl bg-emerald-950/70 border border-amber-400/20 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-100">AI 出牌节奏</span>
              <div className="flex gap-1 bg-black/30 p-0.5 rounded-lg">
                {(['slow', 'normal', 'fast'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      audioManager.playUiClick();
                      onChangeSpeed(sp);
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold cursor-pointer ${
                      speed === sp
                        ? 'bg-amber-400 text-amber-950'
                        : 'text-emerald-100/80'
                    }`}
                  >
                    {sp === 'slow' ? '慢速' : sp === 'normal' ? '标准' : '极速'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-100">默认 3D 视角</span>
              <div className="flex gap-1 bg-black/30 p-0.5 rounded-lg">
                {(['classic3d', 'high3d'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      audioManager.playUiClick();
                      onChangeCameraPreset(preset);
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold cursor-pointer ${
                      cameraPreset === preset
                        ? 'bg-amber-400 text-amber-950'
                        : 'text-emerald-100/80'
                    }`}
                  >
                    {preset === 'classic3d' ? '经典3D' : '高俯3D'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center pt-1 gap-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetAll}
                className="text-xs text-emerald-200/75 hover:text-amber-200 underline cursor-pointer"
              >
                恢复默认设置
              </button>
              {onOpenScoreReset && (
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playUiClick();
                    onOpenScoreReset();
                  }}
                  className="text-xs text-amber-300 hover:text-amber-200 underline cursor-pointer"
                >
                  重置/调整积分
                </button>
              )}
            </div>
            <span className="text-[11px] text-emerald-300/60">
              设置自动保存于本机
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
