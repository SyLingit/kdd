import { useEffect, useState } from 'react';

export function OrientationGuard() {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(h > w && w < 640);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortraitMobile || dismissed) return null;

  return (
    <div className="fixed inset-0 z-50 bg-emerald-950/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-10 rounded-xl border-2 border-amber-300/80 flex items-center justify-center mb-4 animate-pulse">
        <div className="w-2 h-2 rounded-full bg-amber-300" />
      </div>
      <h2 className="text-lg font-black text-amber-200 mb-2">
        请横屏握持手机游玩
      </h2>
      <p className="text-sm text-emerald-100/80 max-w-xs leading-relaxed mb-5">
        山西扣点麻将采用经典横屏牌桌布局，横置手机即可获得最佳全屏手感与清晰牌面体验。
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="px-4 py-1.5 rounded-full border border-amber-400/40 text-xs text-amber-200/80"
      >
        暂不横屏，继续预览
      </button>
    </div>
  );
}
