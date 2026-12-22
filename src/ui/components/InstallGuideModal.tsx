import { audioManager } from '../../audio/audioManager.ts';

interface InstallGuideModalProps {
  swReady: boolean;
  isStandalone: boolean;
  isOnline: boolean;
  onClose: () => void;
}

export function InstallGuideModal({
  swReady,
  isStandalone,
  isOnline,
  onClose,
}: InstallGuideModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="glass-panel rounded-2xl w-full max-w-lg max-h-[90dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="px-5 py-3 border-b border-amber-400/35 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            安装到 iPhone 桌面 · 离线畅玩
          </h2>
          <button
            type="button"
            onClick={() => {
              audioManager.playUiClick();
              onClose();
            }}
            className="px-3 py-1 rounded-lg bg-emerald-950/85 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 min-h-0 p-4 [@media(max-height:500px)]:p-3 overflow-y-auto tea-scroll space-y-3.5 [@media(max-height:500px)]:space-y-2.5 text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
          {/* 当前离线缓存状态 */}
          <div className="rounded-xl bg-emerald-950/80 border border-amber-400/30 p-3 flex items-center justify-between gap-2">
            <div>
              <div className="font-black text-amber-200">
                {swReady
                  ? '离线缓存已就绪（支持飞行模式单机）'
                  : '当前为开发预览模式 / 缓存准备中'}
              </div>
              <div className="text-[11px] text-emerald-200/75 mt-0.5">
                {isStandalone
                  ? '当前正在以桌面全屏独立 App 模式运行'
                  : `网络状态：${isOnline ? '在线' : '已断网（离线运行）'}`}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-black shrink-0 ${
                swReady
                  ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                  : 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
              }`}
            >
              {swReady ? '可离线' : '在线'}
            </span>
          </div>

          {/* 3 步添加到 iPhone 主屏幕 */}
          <div className="space-y-2.5">
            <div className="rounded-xl bg-emerald-950/65 border border-amber-400/20 p-3 flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-amber-400 text-amber-950 font-black flex items-center justify-center shrink-0 text-xs">
                1
              </span>
              <div>
                <div className="font-bold text-amber-100">使用 Safari 打开游戏网址</div>
                <p className="text-[11px] sm:text-xs text-emerald-200/80 mt-0.5">
                  用 iPhone 自带的 <strong>Safari 浏览器</strong> 打开部署后的 HTTPS 链接（注意：微信内置浏览器不支持直接添加到桌面，请点右上角「在 Safari 中打开」）。
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-950/65 border border-amber-400/20 p-3 flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-amber-400 text-amber-950 font-black flex items-center justify-center shrink-0 text-xs">
                2
              </span>
              <div>
                <div className="font-bold text-amber-100">点击底部「分享」→「添加到主屏幕」</div>
                <p className="text-[11px] sm:text-xs text-emerald-200/80 mt-0.5">
                  点击屏幕底部中间的方框向上箭头 <strong>分享按钮</strong>，往下滑找到 <strong>「添加到主屏幕」</strong>，右上角点「添加」。
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-950/65 border border-amber-400/20 p-3 flex gap-3 items-start">
              <span className="w-6 h-6 rounded-full bg-amber-400 text-amber-950 font-black flex items-center justify-center shrink-0 text-xs">
                3
              </span>
              <div>
                <div className="font-bold text-amber-100">从桌面图标启动，永久免签全屏离线玩</div>
                <p className="text-[11px] sm:text-xs text-emerald-200/80 mt-0.5">
                  桌面会出现「扣点麻将」高清图标。首次联网打开完成资源缓存后，以后<strong>关掉 Wi-Fi 和流量也能随时横屏全屏开打</strong>，永不过期、无需重签。
                </p>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-amber-200/70">
            小贴士：由于 iPhone 系统限制，Web App 无法强制锁定横屏；进入游戏后将手机横置并关闭控制中心“竖排方向锁定”即可满屏畅玩。
          </p>
        </div>
      </div>
    </div>
  );
}
