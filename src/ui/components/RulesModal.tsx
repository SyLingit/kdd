interface RulesModalProps {
  onClose: () => void;
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="glass-panel rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="px-5 py-3.5 border-b border-amber-400/30 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            山西扣点麻将 · 规则速查
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-emerald-950/80 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer"
          >
            关闭
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">一、牌张、风位与圈数（B 方案）</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>共 136 张（万筒条 1–9 + 东南西北中发白），无花无耗子无百搭；<strong>字牌统一按 10 点计分</strong>。</li>
              <li>逆时针行牌：<strong>东 → 北 → 西 → 南</strong>（下 → 右 → 上 → 左），风位全场固定不变。</li>
              <li>庄家胡牌或荒庄无杠则连庄；闲家胡牌或荒庄有杠则轮到下家，<strong>转满 4 次换庄算 1 圈</strong>。</li>
              <li>牌尾保留 <strong>7 整墩</strong> 不摸（偶数次杠留 14 张；奇数次杠因末墩缺上面 1 张成残张不算墩，留 15 张）；荒庄时本局杠分作废退回（不计分）。</li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">二、扣点门槛与报听</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-rose-950/70 border border-rose-400/30 p-2">
                <div className="font-black text-rose-300">1、2 点</div>
                <div className="text-[11px] text-rose-200/80">不可胡（摸到自动打出）</div>
              </div>
              <div className="rounded-lg bg-amber-950/70 border border-amber-400/30 p-2">
                <div className="font-black text-amber-300">3、4、5 点</div>
                <div className="text-[11px] text-amber-200/80">只能自摸，不能接炮</div>
              </div>
              <div className="rounded-lg bg-emerald-900/70 border border-emerald-400/30 p-2">
                <div className="font-black text-emerald-300">6–9 点及字牌(10)</div>
                <div className="text-[11px] text-emerald-200/80">可自摸、可点炮</div>
              </div>
            </div>
            <ul className="list-disc pl-5 space-y-1 pt-1">
              <li>所有牌型（含七小对、十三幺）均须<strong>先扣牌报听才能胡</strong>（无天胡）。</li>
              <li>报听要求听口中至少有一张 <strong>≥6 点</strong> 牌；扣牌倒扣在牌河，不可被他家碰、杠、胡。</li>
              <li>报听后可杠，但必须保证新听口 <strong>⊆ 原听口范围</strong> 且仍保留至少一张 ≥6 点有效胡口。</li>
              <li>禁吃；可碰（报听后禁碰）；无一炮多响（逆时针最近者优先）。</li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">三、牌型倍率（乘算叠加）</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-xs">
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">平胡 ×1</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">清一色 ×2</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">一条龙 ×2</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">七小对 ×2</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">豪华七对 ×4</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">双豪华七对 ×8</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">三豪华七对 ×12</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">十三幺 ×4</div>
            </div>
            <p className="text-[11px] text-emerald-200/75">注：碰碰胡、杠上开花无额外加倍；豪七系列可叠加清一色 ×2；十三幺不叠加其他牌型。</p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">四、计分与一包三</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>单份 = (胡牌牌点 + 庄家加成5[若适用]) × 牌型总倍数</strong>，自摸再 <strong>×2</strong>。</li>
              <li>赢家是庄家时三家份额均 +5；赢家是闲家时仅庄家份额 +5。</li>
              <li><strong>自摸 / 点炮者已报听</strong>：三家各付各的份额；<strong>点炮者未报听</strong>：点炮者一人全包三家胡牌分及本局他家所有杠分（<strong>一包三，包胡包杠</strong>），且点炮者自己本局的杠分作废退回。</li>
              <li>杠分即时结算（不带庄）：明/补杠每人付牌点，暗杠每人付牌点×2；补杠被抢杠胡则取消该次杠分；荒庄时本局杠分作废退回（不计分）。</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
