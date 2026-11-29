import {useEffect,useRef,useState} from 'react';
import {Plus,Minus} from 'lucide-react';
import type {ClueScale} from './fifth-clue';
import './clue-scale-controller.css';

const SCALES=['Mm','M','Km','Ly'] as const;
const LABELS=['mm','m','km','ly'];
type Props={scale:ClueScale;disabled:boolean;onChange:(scale:ClueScale)=>void;onInteract:()=>void};
export default function ClueScaleController({scale,disabled,onChange,onInteract}:Props){
  const selected=SCALES.findIndex(value=>value===scale);
  const [draft,setDraft]=useState<number|null>(null);
  const track=useRef<HTMLDivElement>(null),drag=useRef<{id:number;index:number;startX:number;moved:boolean}|null>(null);
  const shown=draft??selected;
  useEffect(()=>{setDraft(null);drag.current=null;},[scale,disabled]);
  const change=(index:number)=>{if(!disabled&&index!==selected)onChange(SCALES[index]);};
  const indexAt=(clientX:number)=>{
    const box=track.current!.getBoundingClientRect();
    return Math.max(0,Math.min(3,Math.round((clientX-box.left-box.width/8)/(box.width*3/4)*3)));
  };
  return <aside className="clue-scale-controller" aria-label="尺度检索"
    onPointerEnter={onInteract} onFocus={onInteract}
    onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()}
    onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <button type="button" className="clue-scale-step" aria-label="放大 · 查看更细尺度"
      title="放大 · 查看更细尺度" disabled={disabled||selected===0} onClick={()=>change(selected<0?0:selected-1)}><Plus aria-hidden="true"/></button>
    <div ref={track} className={'clue-scale-track'+(draft!==null?' is-dragging':'')}>
      <span className="clue-scale-rail" aria-hidden="true"/>
      {SCALES.map((value,index)=><button key={value} type="button" className="clue-scale-tick"
        disabled={disabled} aria-pressed={selected===index} aria-label={LABELS[index]}
        data-indicated={shown===index} title={selected===index?'再次点击显示全部尺度':LABELS[index]} onClick={()=>{if(!disabled)onChange(selected===index?'all':value);}}>
        <span>{LABELS[index]}</span><i aria-hidden="true"/>
      </button>)}
      {shown>=0&&<div className="clue-scale-thumb" role="slider" tabIndex={disabled?-1:0}
        aria-label="当前尺度" aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={3}
        aria-valuenow={shown} aria-valuetext={LABELS[shown]} aria-disabled={disabled}
        style={{left:`${12.5+shown*25}%`}}
        onKeyDown={e=>{
          const next=(e.key==='ArrowLeft'||e.key==='ArrowUp')?Math.max(0,selected-1):(e.key==='ArrowRight'||e.key==='ArrowDown')?Math.min(3,selected+1):e.key==='Home'?0:e.key==='End'?3:null;
          if(next!==null){e.preventDefault();e.stopPropagation();change(next);}
        }}
        onPointerDown={e=>{
          if(disabled||e.button!==0)return;e.preventDefault();e.stopPropagation();
          drag.current={id:e.pointerId,index:selected,startX:e.clientX,moved:false};setDraft(selected);e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{
          if(drag.current?.id!==e.pointerId)return;e.stopPropagation();
          const index=indexAt(e.clientX);drag.current.index=index;
          if(Math.abs(e.clientX-drag.current.startX)>4)drag.current.moved=true;
          setDraft(index);
        }}
        onPointerUp={e=>{
          if(drag.current?.id!==e.pointerId)return;e.stopPropagation();
          const index=indexAt(e.clientX),moved=drag.current.moved;drag.current=null;setDraft(null);
          if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
          if(!disabled&&!moved&&index===selected)onChange('all');else change(index);
        }}
        onPointerCancel={()=>{drag.current=null;setDraft(null);}}
        onLostPointerCapture={()=>{drag.current=null;setDraft(null);}}
      ><span aria-hidden="true"/></div>}
    </div>
    <button type="button" className="clue-scale-step" aria-label="缩小 · 查看更大尺度"
      title="缩小 · 查看更大尺度" disabled={disabled||selected===3} onClick={()=>change(selected<0?3:selected+1)}><Minus aria-hidden="true"/></button>
  </aside>;
}
