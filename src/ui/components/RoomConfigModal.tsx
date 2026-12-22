import { audioManager } from '../../audio/audioManager.ts';
import type { MatchRulesConfig } from '../../engine/types.ts';

interface RoomConfigModalProps {
  activeRules: MatchRulesConfig;
  onClose: () => void;
}

export function RoomConfigModal({
  activeRules,
  onClose,
}: RoomConfigModalProps) {
  const b = activeRules.additiveBonuses;

  const bonusItems = [
    { label: '七小对', value: b.sevenPairs },
    { label: '一条龙', value: b.pureStraight },
    { label: '清一色', value: b.pureSuit },
    { label: '豪华七对', value: b.luxurySevenPairs },
    { label: '十三幺', value: b.thirteenOrphans },
  ];

  const handleClose = () => {
    audioManager.playUiClick();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2b1f10]/55 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={handleClose}
    >
      <div
        className="tea-modal-panel rounded-2xl w-full max-w-sm max-h-[92dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 tea-modal-header px-4 py-2.5 [@media(max-height:500px)]:py-2 flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-black text-[#422a10]">
            当前房间设置
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="tea-pill px-3 py-1 rounded-lg text-xs font-bold cursor-pointer hover:bg-[#fffbf2]"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto tea-scroll p-3.5 [@media(max-height:500px)]:p-2.5 space-y-2 text-xs sm:text-sm">
          <div className="tea-card rounded-xl px-3 py-2.5 [@media(max-height:500px)]:py-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#73593a] font-bold">计分模式</span>
              <span className="font-black text-[#166341]">
                {activeRules.scoringMode === 'additive' ? '加点制' : '翻倍制'}
              </span>
            </div>
            {activeRules.scoringMode === 'additive' && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#c5a46c]/35">
                {bonusItems.map((item) => (
                  <span
                    key={item.label}
                    className="px-2 py-0.5 rounded-full bg-[#fffaf0] border border-[#c5a46c]/80 text-[11px] font-bold text-[#4a3014] tabular-nums"
                  >
                    {item.label}{' '}
                    <strong className="text-[#9e5508]">+{item.value}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="tea-card rounded-xl px-3 py-2.5 [@media(max-height:500px)]:py-2 flex items-center justify-between">
            <span className="text-[#73593a] font-bold">庄家连庄</span>
            <span className="font-black text-[#3b2713]">
              {activeRules.allowDealerStreak ? '开启' : '关闭'}
            </span>
          </div>

          <div className="tea-card rounded-xl px-3 py-2.5 [@media(max-height:500px)]:py-2 flex items-center justify-between">
            <span className="text-[#73593a] font-bold">听前点杠</span>
            <span className="font-black text-[#3b2713]">
              {activeRules.baoExposedKongBeforeTing ? '包杠' : '不包杠'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
