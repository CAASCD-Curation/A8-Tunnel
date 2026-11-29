'use client';
import { DOT_TUNING_LIMITS, type DotTuning } from './dot-tuning';

const controls: {key: keyof DotTuning; label: string; format: (value:number)=>string}[] = [
  {key:'size', label:'圆点大小', format:value=>`${value.toFixed(2)}×`},
  {key:'ringSpacing', label:'纵深每圈间距（越小越密）', format:value=>value.toFixed(2)},
  {key:'dotsPerRing', label:'每圈圆点数量', format:value=>`${value} 个`},
  {key:'radius', label:'圆点圈半径', format:value=>value.toFixed(2)},
  {key:'verticalSquash', label:'上下压扁 / 拉长', format:value=>value<0?`拉长 ${Math.round(-value*100)}%`:`压扁 ${Math.round(value*100)}%`},
  {key:'horizontalSquash', label:'左右压扁 / 拉宽', format:value=>value<0?`拉宽 ${Math.round(-value*100)}%`:`压扁 ${Math.round(value*100)}%`},
  {key:'nightBrightness', label:'夜间画面亮度（越低越暗）', format:value=>value.toFixed(2)},
  {key:'glowBrightness', label:'夜间圆点发光亮度', format:value=>value.toFixed(2)},
  {key:'glowSize', label:'夜间圆点光晕大小', format:value=>`${value.toFixed(2)}×`},
];

export default function DotTuningPanel({value,onChange}:{
  value:DotTuning;onChange:(key:keyof DotTuning,value:number)=>void;
}) {
  return <aside className="compression-tuning-panel compression-dot-panel" aria-label="背景圆点测试面板"
    onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
    <header><span>背景圆点测试面板</span><kbd>F3 / Alt+3 开关</kbd></header>
    {controls.map(({key,label,format})=>{
      const id=`tunnel-dot-${key}`;
      const limit=DOT_TUNING_LIMITS[key];
      return <div key={key}>
        <label htmlFor={id}><span>{label}</span><output>{format(value[key])}</output></label>
        <input id={id} type="range" min={limit.min} max={limit.max} step={limit.step}
          value={value[key]} onChange={event=>onChange(key,event.currentTarget.valueAsNumber)}/>
      </div>;
    })}
    <p>仅作用于 V2 背景圆点与夜间明暗，不改变案例或压缩块。</p>
  </aside>;
}
