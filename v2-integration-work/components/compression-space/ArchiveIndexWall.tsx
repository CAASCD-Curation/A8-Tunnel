'use client';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import type {Archive,Case} from './model-tuned';
import {INDEX_SCALES,indexArchivesFor,scaleOfArchiveEntry,type IndexArchiveItem,type IndexScale} from './index-data';
import './index-wall.css';

export type StripAnchor={x:number;y:number;width:number;height:number};
type Phase='opening'|'open'|'closing';
const ANIMATION_MS=1300;
const SWITCH_MS=220;
const MAX_STRIPS=40;
const DRAG_HOLD_MS=320;
const letters=(index:number)=>{
  let value=index+1,label='';
  while(value>0){value--;label=String.fromCharCode(65+value%26)+label;value=Math.floor(value/26);}
  return label;
};

export default function ArchiveIndexWall({phase,clicked,anchor,archive,detailOpen,onExpanded,onClosed,onExit,onSelect}:{
  phase:Phase;clicked:Case;anchor:StripAnchor;archive:Archive;detailOpen:boolean;
  onExpanded:()=>void;onClosed:()=>void;onExit:()=>void;
  onSelect:(item:IndexArchiveItem,x:number,y:number)=>void;
}) {
  const root=useRef<HTMLDivElement>(null);
  const wall=useRef<HTMLDivElement>(null);
  const frame=useRef(0);
  const switchTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const holdTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const dragRef=useRef<{id:string;pointerId:number;active:boolean;lastX:number}|null>(null);
  const suppressClick=useRef(false);
  const clickedScale=useMemo(()=>scaleOfArchiveEntry(clicked.id,clicked.category),[clicked]);
  const [activeScale,setActiveScale]=useState<IndexScale>(clickedScale);
  const [frontScale,setFrontScale]=useState<IndexScale>(clickedScale);
  const [switching,setSwitching]=useState(false);
  const [hovered,setHovered]=useState<number|null>(null);
  const [fontPanelOpen,setFontPanelOpen]=useState(false);
  const [labelFonts,setLabelFonts]=useState<Record<IndexScale,number>>(()=>{
    const defaults={Mm:63,M:63,Km:63,Ly:63};
    try {const saved=JSON.parse(localStorage.getItem('archive-index-label-fonts-v2')||'null');
      if(saved&&Object.keys(defaults).every(key=>Number.isFinite(saved[key])))return saved;
    } catch {} return defaults;
  });
  const [orderByScale,setOrderByScale]=useState<Partial<Record<IndexScale,string[]>>>({});
  const [dragging,setDragging]=useState<{id:string;pointerX:number;target:number}|null>(null);
  const [size,setSize]=useState({width:window.innerWidth,height:Math.max(1,window.innerHeight-62)});
  const [spread,setSpread]=useState(false);
  const allItems=useMemo(()=>indexArchivesFor(archive),[archive]);
  const sourceItems=useMemo(()=>allItems.filter(item=>item.scale===activeScale).slice(0,MAX_STRIPS),[allItems,activeScale]);
  const items=useMemo(()=>{
    const order=orderByScale[activeScale];
    if(!order)return sourceItems;
    const byId=new Map(sourceItems.map(item=>[item.id,item]));
    return [...order.map(id=>byId.get(id)).filter((item):item is IndexArchiveItem=>!!item),
      ...sourceItems.filter(item=>!order.includes(item.id))];
  },[sourceItems,orderByScale,activeScale]);
  const seedIndex=items.findIndex(item=>item.archiveId===clicked.id);
  const activeInfo=INDEX_SCALES.find(scale=>scale.id===activeScale)!;

  useEffect(()=>{
    if(!root.current)return;
    const observer=new ResizeObserver(entries=>{
      const box=entries[0]?.contentRect;
      if(box)setSize({width:box.width,height:box.height});
    });
    observer.observe(root.current);
    return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(phase==='opening'){
      setSpread(false);
      const first=requestAnimationFrame(()=>{frame.current=requestAnimationFrame(()=>setSpread(true));});
      const timer=setTimeout(onExpanded,ANIMATION_MS);
      return()=>{cancelAnimationFrame(first);cancelAnimationFrame(frame.current);clearTimeout(timer);};
    }
    if(phase==='closing'){
      setHovered(null);setSpread(false);
      const timer=setTimeout(onClosed,ANIMATION_MS);
      return()=>clearTimeout(timer);
    }
    setSpread(true);
  },[phase,onExpanded,onClosed]);
  useEffect(()=>()=>{
    if(switchTimer.current)clearTimeout(switchTimer.current);
    if(holdTimer.current)clearTimeout(holdTimer.current);
  },[]);
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.shiftKey&&event.code==='KeyW'&&phase==='open'&&!detailOpen){event.preventDefault();event.stopPropagation();if(!event.repeat)setFontPanelOpen(open=>!open);return;}
      if(event.key==='Escape'&&fontPanelOpen){event.preventDefault();setFontPanelOpen(false);return;}
      if(event.key==='Escape'&&phase==='open'&&!detailOpen){event.preventDefault();onExit();}
    };
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[phase,detailOpen,onExit,fontPanelOpen]);
  useEffect(()=>{try{localStorage.setItem('archive-index-label-fonts-v2',JSON.stringify(labelFonts));}catch{}},[labelFonts]);

  const chooseScale=(scale:IndexScale)=>{
    if(scale===activeScale||phase!=='open'||detailOpen||switching||dragRef.current?.active)return;
    if(holdTimer.current)clearTimeout(holdTimer.current);
    dragRef.current=null;setDragging(null);
    setHovered(null);setFrontScale(scale);setSwitching(true);
    switchTimer.current=setTimeout(()=>{
      if(wall.current)wall.current.scrollLeft=0;
      setActiveScale(scale);setSwitching(false);switchTimer.current=null;
    },SWITCH_MS);
  };
  const dragTarget=(clientX:number)=>{
    const rect=wall.current?.getBoundingClientRect();
    if(!rect)return 0;
    return Math.max(0,Math.min(items.length-1,Math.round((clientX-rect.left)/stripWidth)));
  };
  const startHold=(event:PointerEvent<HTMLButtonElement>,item:IndexArchiveItem)=>{
    if(event.button!==0||phase!=='open'||detailOpen||switching)return;
    if(holdTimer.current)clearTimeout(holdTimer.current);
    dragRef.current={id:item.id,pointerId:event.pointerId,active:false,lastX:event.clientX};
    event.currentTarget.setPointerCapture(event.pointerId);
    holdTimer.current=setTimeout(()=>{
      if(!dragRef.current||dragRef.current.id!==item.id)return;
      dragRef.current.active=true;
      setHovered(null);
      const clientX=dragRef.current.lastX;
      setDragging({id:item.id,pointerX:clientX-(wall.current?.getBoundingClientRect().left??0),target:dragTarget(clientX)});
    },DRAG_HOLD_MS);
  };
  const moveDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(!dragRef.current||dragRef.current.pointerId!==event.pointerId)return;
    dragRef.current.lastX=event.clientX;
    if(!dragRef.current.active)return;
    const rect=wall.current?.getBoundingClientRect();
    setDragging({id:dragRef.current.id,pointerX:event.clientX-(rect?.left??0),target:dragTarget(event.clientX)});
  };
  const endDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(holdTimer.current){clearTimeout(holdTimer.current);holdTimer.current=null;}
    const current=dragRef.current;
    if(!current||current.pointerId!==event.pointerId)return;
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current=null;
    if(!current.active){setDragging(null);return;}
    const from=items.findIndex(item=>item.id===current.id);
    const target=dragTarget(event.clientX);
    if(from>=0&&target!==from){
      const ordered=items.map(item=>item.id);
      const [moved]=ordered.splice(from,1);
      ordered.splice(target,0,moved);
      setOrderByScale(previous=>({...previous,[activeScale]:ordered}));
    }
    setDragging(null);
    suppressClick.current=true;
    setTimeout(()=>{suppressClick.current=false;},0);
  };
  const cancelDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(holdTimer.current){clearTimeout(holdTimer.current);holdTimer.current=null;}
    if(dragRef.current?.pointerId!==event.pointerId)return;
    dragRef.current=null;setDragging(null);
  };
  const compact=size.width<760;
  const railWidth=compact?Math.min(305,Math.max(255,size.width*.46)):Math.min(405,Math.max(330,size.width*.235));
  const tabWidth=railWidth/2;
  const wallWidth=Math.max(1,size.width-railWidth);
  const stripWidth=wallWidth/MAX_STRIPS;
  const expandedWidth=compact?Math.min(212,wallWidth*.8):Math.min(260,Math.max(205,wallWidth*.24));
  const closingScroll=phase==='closing'?(wall.current?.scrollLeft??0):0;
  const scaleX=Math.min(1,Math.max(.02,anchor.width/stripWidth));
  const scaleY=Math.min(1,Math.max(.03,anchor.height/size.height));
  const previewSlots=useMemo(()=>{
    if(!dragging)return null;
    const others:(IndexArchiveItem|null)[]=items.filter(item=>item.id!==dragging.id);
    others.splice(dragging.target,0,null);
    return new Map(others.map((item,index)=>[item?.id??'__drop__',index]));
  },[dragging,items]);
  const scaleColor:Record<IndexScale,string>={Mm:'#a4a4a4',M:'#fff200',Km:'#eb2d78',Ly:'#fff'};
  return <div ref={root} className={`archive-index-layer${spread?' is-spread':''}${phase==='closing'?' is-closing':''}${switching?' is-switching':''}`}
    role="dialog" aria-modal="true" aria-label="档案尺度索引"
    style={{'--index-rail-width':`${railWidth}px`,'--index-tab-width':`${tabWidth}px`,'--index-strip-width':`${stripWidth}px`,'--active-scale-color':scaleColor[frontScale]} as CSSProperties}>
    <div className="archive-index-paper"/>
    <aside className="archive-index-rail" aria-label="四个档案尺度">
      <div className="archive-index-folders" role="tablist" aria-label="档案分类">
        <div className="archive-index-sheet-stack" aria-hidden="true">
          {INDEX_SCALES.map(scale=><div key={scale.id}
            className={`archive-index-stack-sheet scale-${scale.id.toLowerCase()}`}
            style={{'--folder-color':scaleColor[scale.id]} as CSSProperties}/>)}
          <div className="archive-index-stack-endcap"/>
        </div>
        {INDEX_SCALES.map((scale,i)=><div className={`archive-index-folder scale-${scale.id.toLowerCase()}${frontScale===scale.id?' is-front':''}`}
          key={scale.id} style={{'--folder-layer':frontScale===scale.id?20:i+1,'--folder-color':scaleColor[scale.id]} as CSSProperties}>
          <div id={`archive-scale-intro-${scale.id}`} className="archive-index-folder-body" role="tabpanel"
            aria-labelledby={`archive-scale-tab-${scale.id}`} aria-hidden={frontScale!==scale.id}>
            {frontScale===scale.id&&<>
              <div className="archive-index-intro">
                <p className="archive-index-intro-count">{String(allItems.filter(item=>item.scale===scale.id).slice(0,MAX_STRIPS).length).padStart(2,'0')} / {scale.fullName}</p>
                <h2>{scale.fullName} · {scale.name.split('｜')[1]}</h2>
                <small>{scale.english}</small>
                <p>{scale.description}</p>
                <b>{scale.question}</b>
              </div>
              <button type="button" className="archive-index-reset" disabled={phase!=='open'||detailOpen||!orderByScale[activeScale]}
                onClick={()=>{setHovered(null);setOrderByScale(previous=>({...previous,[activeScale]:undefined}));}}>恢复原始顺序</button>
              <button type="button" className="archive-index-exit" onClick={onExit} disabled={phase!=='open'}>← 返回隧道</button>
            </>}
          </div>
          <button type="button" role="tab"
          id={`archive-scale-tab-${scale.id}`} aria-controls={`archive-scale-intro-${scale.id}`}
          aria-selected={activeScale===scale.id} disabled={phase!=='open'||detailOpen}
          className={`archive-index-folder-tab${frontScale===scale.id?' is-active':''}`}
          style={{fontSize:`${labelFonts[scale.id]}px`}}
          onClick={()=>chooseScale(scale.id)}><span className="archive-index-tab-label">{scale.fullName}</span></button>
        </div>)}
      </div>
    </aside>
    {fontPanelOpen&&phase==='open'&&<aside className="archive-index-font-panel" aria-label="索引标签字号调节">
      <header>标签文字大小 <button type="button" onClick={()=>setFontPanelOpen(false)}>×</button></header>
      {INDEX_SCALES.map(scale=><label key={scale.id}><span>{scale.fullName}　{labelFonts[scale.id]}px</span>
        <input type="range" min="24" max="100" step="1" value={labelFonts[scale.id]}
          onChange={event=>{const size=event.currentTarget.valueAsNumber;
            setLabelFonts(previous=>({...previous,[scale.id]:size}));}}/></label>)}
    </aside>}
    <div ref={wall} className="archive-index-wall" aria-label={`${activeInfo.name}档案面板阵列`}>
      <div className="archive-index-track">
        {dragging&&<div className="archive-index-drop-slot" style={{left:`${dragging.target*stripWidth}px`,width:`${stripWidth}px`}} aria-hidden="true"/>}
        {items.map((item,i)=>{
          const isDragging=dragging?.id===item.id;
          const left=(previewSlots&&!isDragging?(previewSlots.get(item.id)??i):i)*stripWidth;
          const shownLeft=isDragging?Math.max(0,Math.min(wallWidth-stripWidth,dragging.pointerX-stripWidth/2)):
            hovered===i?Math.min(left,Math.max(0,wallWidth-expandedWidth)):left;
          const delay=phase==='closing'?Math.max(0,(items.length-i-1)*.011):Math.min(.36,Math.abs(i-(seedIndex<0?0:seedIndex))*.012);
          const panelStyle={left:`${shownLeft}px`,width:`${hovered===i?expandedWidth:stripWidth}px`,
            zIndex:isDragging?110:hovered===i?65:item.archiveId===clicked.id?35:i+1,
            '--index-dx':`${anchor.x-railWidth-left+closingScroll}px`,'--index-dy':`${anchor.y}px`,
            '--index-sx':scaleX,'--index-sy':scaleY,'--index-delay':`${delay}s`,
          } as CSSProperties;
          return <div key={item.id} className="archive-index-panel-slot">
            <div className={`archive-index-panel variant-${i%5}${item.archiveId===clicked.id?' is-seed':''}${hovered===i?' is-hovered':''}${isDragging?' is-dragging':''}`}
              style={panelStyle} aria-hidden="true">
              <span className="archive-index-panel-letter">{letters(i)}</span>
              <span className="archive-index-panel-code">{letters(i)}{String(i+1).padStart(2,'0')}</span>
              <span className="archive-index-panel-rule"/>
              <span className="archive-index-panel-image"><img src={item.image} alt="" loading={i<22?'eager':'lazy'}/></span>
              <span className="archive-index-panel-title">{item.title}</span>
              <span className="archive-index-panel-description">{item.description}</span>
              <span className="archive-index-panel-footer"><span>TUNNEL / ARCHIVE</span><span>{item.id}</span></span>
            </div>
            <button type="button" className="archive-index-hit" aria-label={`${letters(i)} ${item.id} ${item.title}`}
              style={{left:`${shownLeft}px`,width:`${hovered===i?expandedWidth:stripWidth}px`,zIndex:isDragging?120:hovered===i?100:90}}
              disabled={phase!=='open'||detailOpen||switching}
              onMouseEnter={()=>{if(!dragRef.current?.active)setHovered(i);}} onMouseLeave={()=>setHovered(null)}
              onFocus={()=>setHovered(i)} onBlur={()=>setHovered(null)}
              onPointerDown={event=>startHold(event,item)} onPointerMove={moveDrag}
              onPointerUp={endDrag} onPointerCancel={cancelDrag}
              onClick={event=>{if(suppressClick.current){event.preventDefault();suppressClick.current=false;return;}onSelect(item,event.clientX,event.clientY);}}/>
          </div>;
        })}
      </div>
    </div>
  </div>;
}
