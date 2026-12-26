'use client';

import { Check, CircleMinus, Crosshair, ListMinus, RotateCcw, ScanEye, ShieldCheck, Layers3, PaintBucket, PhoneCall, Plus, Sparkles, Zap } from 'lucide-react';
import type {ReactNode} from 'react';
import {HIVE_POWER_IDS, HIVE_POWER_LIMIT, hivePowerChoices, type HivePowerId} from '../../lib/hive-powers';
import PowerCardFace from './PowerCardFace';

const illustrations = {
  swap: {Icon: PaintBucket, tone: 'violet'},
  block: {Icon: CircleMinus, tone: 'amber'},
  friend: {Icon: PhoneCall, tone: 'mint'},
  trap: {Icon: ScanEye, tone: 'rose'},
  secondTry: {Icon: RotateCcw, tone: 'blue'},
  shield: {Icon: ShieldCheck, tone: 'mint'},
  eliminate: {Icon: ListMinus, tone: 'amber'},
} as const;

type PowerCardsProps = {
  selected: readonly HivePowerId[];
  used?: readonly HivePowerId[];
  mode: 'pick' | 'play' | 'reference';
  onChoose?: (id: HivePowerId) => void;
  allowed?: readonly HivePowerId[];
  enabled?: readonly HivePowerId[];
  disabled?: boolean;
  activeId?: HivePowerId | null;
  title?: string;
  limit?: number;
};

export default function PowerCards({selected,used=[],mode,onChoose,allowed=HIVE_POWER_IDS,enabled=allowed,disabled=false,activeId=null,title,limit=HIVE_POWER_LIMIT}: PowerCardsProps) {
  const picking = mode === 'pick';
  const cards = hivePowerChoices.filter(c => allowed.includes(c.id) && (mode !== 'play' || selected.includes(c.id)));
  const heading = title || (picking ? 'اختر بطاقات فريقك' : mode === 'play' ? 'بطاقات الفريق' : 'دليل بطاقات المساعدة');
  return <section className="power-deck" aria-label={heading} dir="rtl">
    <div className="power-deck-heading"><h3><Layers3 size={19}/>{heading}</h3>
      {picking&&<span className="power-deck-count" aria-live="polite">{selected.length.toLocaleString('ar-SA')} / {limit.toLocaleString('ar-SA')}</span>}
    </div>
    {picking&&<p className="power-deck-lead">{limit===0?'اختار المضيف اللعب دون بطاقات مساعدة.':<>اختر حتى {limit.toLocaleString('ar-SA')} بطاقات. يستطيع فريقك استخدام كل بطاقة مرة واحدة في المباراة.</>}</p>}
    {cards.length ? <div className="power-deck-grid">{cards.map(c => {
      const {Icon,tone}=illustrations[c.id];
      const selectedCard=selected.includes(c.id), spent=used.includes(c.id), targeting=activeId===c.id;
      const ended=mode==='play'&&spent;
      const unavailable=picking ? !selectedCard&&selected.length>=limit : !enabled.includes(c.id);
      const inactive=disabled||ended||unavailable||!onChoose;
      let status: ReactNode;
      if (picking) status=selectedCard?<><Check size={14}/>ضمن اختياراتك</>:unavailable?'وصلت إلى العدد المسموح':<><Plus size={14}/>اختيار البطاقة</>;
      if (mode==='play') status=ended?<><Check size={14}/>استُخدمت</>:targeting?<><Crosshair size={14}/>{c.id==='trap'?'اختر الفريق المنافس':c.id==='shield'?'اختر خلية لفريقك':'اختر خلية الخصم'}</>:unavailable?'غير متاحة الآن':<><Zap size={14}/>استخدام البطاقة</>;
      if (mode==='reference') status=<><Sparkles size={13}/>مرة لكل فريق</>;
      const face=<PowerCardFace icon={<Icon/>} tone={tone} name={c.name} timing={c.timing} description={c.description} status={status}/>;
      return mode==='reference' ? <article key={c.id} className="power-deck-entry">{face}</article> :
        <button type="button" key={c.id} className="power-deck-entry" disabled={inactive}
          aria-pressed={picking?selectedCard:['swap','block','trap','shield'].includes(c.id)?targeting:undefined}
          data-spent={ended||undefined} onClick={()=>onChoose?.(c.id)}>{face}</button>;
    })}</div> : <p className="power-deck-empty">{mode==='play'?'لم يختر هذا الفريق بطاقات مساعدة.':'بطاقات المساعدة معطّلة لهذه اللعبة.'}</p>}
  </section>;
}
