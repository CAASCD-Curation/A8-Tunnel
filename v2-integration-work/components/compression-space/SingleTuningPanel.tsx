import {SINGLE_LIMITS,type SingleTuning} from './single-tuning';

export default function SingleTuningPanel({value,onChange}:{value:SingleTuning;onChange:(key:keyof SingleTuning,value:number)=>void}){
  const labels:Record<keyof SingleTuning,string>={denseSpacing:'压缩区纵深间隔',ordinarySpacing:'入口 / 出口纵深间隔',
    entranceRings:'入口案例数量',exitRings:'出口案例数量'};
  return <aside className="compression-tuning-panel" aria-label="单隧道分段测试面板"
    onPointerDown={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <header><span>单隧道分段测试</span><kbd>F1 / Alt+1 开关</kbd></header>
    {(Object.keys(labels) as (keyof SingleTuning)[]).map(key=>{
      const rings=key==='entranceRings'||key==='exitRings',limit=SINGLE_LIMITS[key];
      return <div key={key}>
        <label htmlFor={'single-'+key}><span>{labels[key]}</span>
          <output>{rings?`${value[key]} 圈 / ${value[key]*8} 张`:`${value[key].toFixed(2)} ×`}</output></label>
        <input id={'single-'+key} type="range" min={limit.min} max={limit.max} step={limit.step}
          value={value[key]} onChange={e=>onChange(key,e.currentTarget.valueAsNumber)}/>
      </div>;
    })}
    <p>仅作用于单隧道。每圈四面墙共八张图片；圈数与间隔独立调节，路段长度随参数更新。</p>
  </aside>;
}
