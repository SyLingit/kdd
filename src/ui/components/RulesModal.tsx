import type { MatchRulesConfig } from '../../engine/types.ts';

interface RulesModalProps {
  activeRules?: MatchRulesConfig;
  targetCircles?: 1 | 2 | 4 | null;
  onClose: () => void;
}

export function RulesModal({
  activeRules,
  targetCircles,
  onClose,
}: RulesModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6">
      <div className="glass-panel rounded-2xl w-full max-w-2xl max-h-[92dvh] [@media(max-height:500px)]:max-h-[96dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="shrink-0 px-5 py-3 border-b border-amber-400/30 flex items-center justify-between mahjong-wood-frame">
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

        <div className="flex-1 min-h-0 p-4 sm:p-5 [@media(max-height:500px)]:p-3 overflow-y-auto tea-scroll space-y-4 [@media(max-height:500px)]:space-y-2.5 text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
          {activeRules && (
            <section className="rounded-xl bg-amber-400/12 border border-amber-300/45 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-black text-amber-200">当前生效房规</h3>
                {targetCircles !== undefined && (
                  <span className="text-[11px] font-bold text-amber-300/90">
                    赛制：{targetCircles ? `${targetCircles} 圈` : '无限局'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-amber-400/40 text-amber-200 font-bold">
                  计分：{activeRules.scoringMode === 'additive' ? '加点制' : '翻倍制'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-amber-400/40 text-amber-200 font-bold">
                  庄家连庄：{activeRules.allowDealerStreak ? '开启' : '关闭（每局必轮庄）'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-amber-400/40 text-amber-200 font-bold">
                  听前点杠：{activeRules.baoExposedKongBeforeTing ? '包杠（点杠者独担）' : '不包杠（三家摊）'}
                </span>
              </div>
              {activeRules.scoringMode === 'additive' && (
                <p className="text-[11px] text-amber-100/85">
                  加点明细：七小对 +{activeRules.additiveBonuses.sevenPairs} · 一条龙 +
                  {activeRules.additiveBonuses.pureStraight} · 清一色 +
                  {activeRules.additiveBonuses.pureSuit} · 豪华七对 +
                  {activeRules.additiveBonuses.luxurySevenPairs}（双/三豪七按×2/×3）· 十三幺 +
                  {activeRules.additiveBonuses.thirteenOrphans}
                </p>
              )}
            </section>
          )}

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">一、牌张、风位与圈数</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>共 136 张（万筒条 1–9 + 东南西北中发白），无花无耗子无百搭；<strong>字牌统一按 10 点计分</strong>。</li>
              <li>逆时针行牌：<strong>东 → 北 → 西 → 南</strong>（下 → 右 → 上 → 左），风位全场固定不变。</li>
              <li><strong>连庄开</strong>：庄家胡牌或荒庄无杠则连庄，闲家胡或荒庄有杠轮庄；<strong>连庄关</strong>：每把固定轮换下家（4 圈固定 16 把）；<strong>转满 4 次换庄算 1 圈</strong>。</li>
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
              <li>禁吃；可碰（报听后禁碰）；无一炮多响（胡优先于碰杠，多胡逆时针近者优先）。</li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">三、胡牌牌型（翻倍 / 加点）</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-xs">
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">平胡 ×1 / +0</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">清一色 ×2 / 加点</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">一条龙 ×2 / 加点</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">七小对 ×2 / 加点</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">豪华七对 ×4 / 加点</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">双豪华七对 ×8 / 豪七×2</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">三豪华七对 ×12 / 豪七×3</div>
              <div className="bg-emerald-950/80 border border-amber-400/20 rounded p-1.5">十三幺 ×4 / 加点</div>
            </div>
            <p className="text-[11px] text-emerald-200/75">
              注：翻倍模式下复合牌型倍率乘算；加点模式下各特殊牌型加点数直接相加（平胡 +0）；碰碰胡、杠上开花均无额外加分。
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-black text-amber-300">四、计分、包杠与一包三</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>翻倍制</strong>：单份 = (牌点 + 庄5?) × 总倍数 × (自摸?2:1)；<strong>加点制</strong>：单份 = (牌点 + 庄5? + 加点总和) × (自摸?2:1)。</li>
              <li>赢家是庄家时三家份额均 +5；赢家是闲家时仅庄家份额 +5。</li>
              <li><strong>自摸 / 点炮者已报听</strong>：三家各付各的份额；<strong>点炮者未报听</strong>：点炮者一人全包三家胡牌分及本局他家所有杠分（<strong>一包三，包胡包杠</strong>），且点炮者自己本局的杠分作废退回。</li>
              <li>杠分随本局结束统一结算（不带庄）：暗杠每人付牌点×2，明/补杠默认三家摊；若开启<strong>听前包杠</strong>，未报听打牌被明杠由点杠者独担 3 倍（若本局最终触发一包三或荒庄则按全局重算/作废）；补杠被抢杠胡取消该次杠分；荒庄时本局杠分作废不计分。</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
