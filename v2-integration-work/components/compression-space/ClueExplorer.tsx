'use client';
import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import {GripHorizontal} from 'lucide-react';
import type {ArchiveDestination} from './archive-destinations';
import {CLUE_WORDS,KEYWORD_ENGLISH} from './fifth-clue';
import {clueExplorerCases,clueExplorerBranches,centeredClueIndex,CLUE_RULER_STEP} from './clue-explorer';
import {cachedFifthPreview,loadFifthPreview} from './fifth-preview-cache';
import './clue-explorer.css';

const smoothBehavior=():ScrollBehavior=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';

function CaseNode({item,onInspect}:{item:ArchiveDestination;onInspect:(item:ArchiveDestination)=>void}){
 const [src,setSrc]=useState(()=>cachedFifthPreview(item.entry)?.src);
 useEffect(()=>{
  let live=true;
  loadFifthPreview(item.entry).then(preview=>{if(live)setSrc(preview.src)}).catch(()=>{});
  return()=>{live=false};
 },[item.entry]);
 return <button type="button" className="clue-case-node" onClick={()=>onInspect(item)}
  aria-label={'查看案例：'+item.entry.title} data-archive-id={item.entry.id}>
  <span className="clue-case-thumbnail"><img src={src} alt="" loading="lazy" decoding="async"/></span>
  <span className="clue-case-caption"><small>{item.entry.id}</small><span>{item.entry.title}</span></span>
 </button>;
}

type Props={items:ArchiveDestination[];keyword:string;
 onKeyword:(keyword:string)=>void;onInspect:(item:ArchiveDestination)=>void;onReturn:()=>void};

export default function ClueExplorer({items,keyword,onKeyword,onInspect,onReturn}:Props){
 const rail=useRef<HTMLDivElement>(null),allCases=useRef<HTMLDivElement>(null);
 const [railWidth,setRailWidth]=useState(0),[showAll,setShowAll]=useState(false),[query,setQuery]=useState('');
 const [dragging,setDragging]=useState(false);
 const drag=useRef({pointer:-1,x:0,left:0,moved:false});
 const selected=useRef(keyword),onSelect=useRef(onKeyword);selected.current=keyword;onSelect.current=onKeyword;
 const scrollDriven=useRef(false),programmatic=useRef<string|null>(null);
 const measuredWidth=useRef(0),resizing=useRef(false);
 const scrollFrame=useRef(0),settleTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const targetLeft=(word:string)=>{
  const el=rail.current,button=el?.querySelectorAll<HTMLButtonElement>('.clue-ruler-word')[CLUE_WORDS.indexOf(word as typeof CLUE_WORDS[number])];
  return el&&button?button.offsetLeft-(el.clientWidth-button.offsetWidth)/2:0;
 };
 const select=(word:string)=>{if(word!==selected.current){selected.current=word;onSelect.current(word)}};
 const centerOn=(word:string)=>{
  const el=rail.current;if(!el)return;
  programmatic.current=word;scrollDriven.current=false;
  const left=targetLeft(word);
  if(Math.abs(el.scrollLeft-left)<1){programmatic.current=null;return;}
  el.scrollTo({left,behavior:smoothBehavior()});
 };
 const choose=(word:string)=>{centerOn(word);select(word)};
 const selectCenter=()=>{
  const el=rail.current;if(!el)return;
  select(CLUE_WORDS[centeredClueIndex(el.scrollLeft,el.clientWidth)]);
 };
 const settle=()=>{
  const el=rail.current;if(!el||drag.current.pointer!==-1)return;
  if(programmatic.current){
   if(Math.abs(el.scrollLeft-targetLeft(programmatic.current))<2)programmatic.current=null;
   else centerOn(programmatic.current);
   return;
  }
  selectCenter();centerOn(selected.current);
 };
 const trackScroll=()=>{
  if(scrollFrame.current)return;
  scrollFrame.current=requestAnimationFrame(()=>{
   scrollFrame.current=0;const el=rail.current;if(!el||resizing.current||el.clientWidth!==measuredWidth.current)return;
   if(programmatic.current){if(Math.abs(el.scrollLeft-targetLeft(programmatic.current))<2)programmatic.current=null;}
   else {scrollDriven.current=true;selectCenter();}
   if(settleTimer.current)clearTimeout(settleTimer.current);
   if(drag.current.pointer===-1)settleTimer.current=setTimeout(settle,150);
  });
 };
 // The lower keyword index always spans the full archive, independently of the spatial filter above.
 const counts=useMemo(()=>Object.fromEntries(CLUE_WORDS.map(word=>[word,clueExplorerCases(items,word).length])),[items]);
 const cases=useMemo(()=>clueExplorerCases(items,keyword),[items,keyword]);
 const branches=useMemo(()=>clueExplorerBranches(cases),[cases]);
 const matches=useMemo(()=>cases.filter(item=>(item.entry.id+' '+item.entry.title).toLowerCase().includes(query.trim().toLowerCase())),[cases,query]);
 useEffect(()=>{
  const el=rail.current!;const resize=()=>{
   if(el.clientWidth===measuredWidth.current)return;
   measuredWidth.current=el.clientWidth;resizing.current=true;setRailWidth(el.clientWidth);
  };resize();
  const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  setShowAll(false);setQuery('');
 },[keyword]);
 useEffect(()=>{
  if(!railWidth)return;
  if(resizing.current){resizing.current=false;centerOn(keyword);return;}
  if(!scrollDriven.current&&drag.current.pointer===-1)centerOn(keyword);
 },[keyword,railWidth]);
 useEffect(()=>()=>{cancelAnimationFrame(scrollFrame.current);if(settleTimer.current)clearTimeout(settleTimer.current)},[]);
 useEffect(()=>{
  if(!showAll)return;
  const frame=requestAnimationFrame(()=>allCases.current?.scrollIntoView({behavior:smoothBehavior(),block:'start'}));
  return()=>cancelAnimationFrame(frame);
 },[showAll]);
 const release=(event:PointerEvent<HTMLDivElement>)=>{
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  drag.current.pointer=-1;
  setDragging(false);
  if(drag.current.moved){scrollDriven.current=true;selectCenter();centerOn(selected.current);}
  else scrollDriven.current=false;
 };
 return <section className="clue-explorer" aria-label="关键词尺子与案例树图" data-selected-keyword={keyword}
  data-match-count={cases.length} data-branch-count={branches.length}
  onKeyDown={event=>{if(event.key==='Escape'&&showAll){event.preventDefault();event.stopPropagation();setShowAll(false)}}}>
  <header className="clue-explorer-heading">
   <div><span className="clue-explorer-eyebrow">隧道.zip / 线索索引</span><h2>沿着线索，展开隧道。</h2></div>
   <button type="button" className="clue-explorer-return" onClick={onReturn}>返回线索空间</button>
  </header>
  <div className="clue-ruler-toolbar"><p><GripHorizontal size={16} aria-hidden="true"/>拖动尺子，中心关键词自动展开</p>
   <div><button type="button" aria-label="尺子向前移动" onClick={()=>choose(CLUE_WORDS[Math.max(0,centeredClueIndex(rail.current?.scrollLeft??0,rail.current?.clientWidth??railWidth)-3)])}>向前</button>
    <button type="button" aria-label="尺子向后移动" onClick={()=>choose(CLUE_WORDS[Math.min(15,centeredClueIndex(rail.current?.scrollLeft??0,rail.current?.clientWidth??railWidth)+3)])}>向后</button></div>
  </div>
  <div ref={rail} className={'clue-ruler'+(dragging?' is-dragging':'')} role="group" aria-label="可拖动的关键词尺子" onScroll={trackScroll}
   onPointerDown={event=>{
    if(event.button!==0)return;
    programmatic.current=null;scrollDriven.current=true;
    if(settleTimer.current)clearTimeout(settleTimer.current);
    event.currentTarget.scrollTo({left:event.currentTarget.scrollLeft,behavior:'auto'});
    drag.current={pointer:event.pointerId,x:event.clientX,left:event.currentTarget.scrollLeft,moved:false};
   }}
   onPointerMove={event=>{
    const state=drag.current;if(state.pointer!==event.pointerId)return;
    const delta=event.clientX-state.x;
    if(!state.moved&&Math.abs(delta)<5)return;
    if(!state.moved)setDragging(true);
    state.moved=true;event.currentTarget.setPointerCapture(event.pointerId);event.preventDefault();
    event.currentTarget.scrollLeft=state.left-delta;
   }}
   onPointerUp={release} onPointerCancel={release} onLostPointerCapture={()=>{drag.current.pointer=-1}}
   onWheel={event=>{if(event.deltaX||event.shiftKey){programmatic.current=null;scrollDriven.current=true}}}
   onClickCapture={event=>{if(drag.current.moved&&event.detail>0){drag.current.moved=false;event.preventDefault();event.stopPropagation()}}}
   onKeyDown={event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const at=CLUE_WORDS.indexOf(keyword as typeof CLUE_WORDS[number]);
    const next=event.key==='Home'?0:event.key==='End'?15:Math.max(0,Math.min(15,at+(event.key==='ArrowRight'?1:-1)));
    choose(CLUE_WORDS[next]);
    rail.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus({preventScroll:true});
   }}>
   <div className="clue-ruler-track" style={{paddingInline:Math.max(24,(railWidth-CLUE_RULER_STEP)/2)}}>
    {CLUE_WORDS.map(word=><button type="button" key={word} className="clue-ruler-word"
     aria-pressed={keyword===word} aria-label={'选择线索：'+word+'（'+counts[word]+' 个案例）'}
     onClick={()=>choose(word)}>
     <span className="clue-ruler-ticks" aria-hidden="true"/>
     <span className="clue-ruler-word-label">{word}</span>
     <small lang="en">{KEYWORD_ENGLISH[word]}</small><span className="clue-ruler-count">{counts[word]} 个案例</span>
    </button>)}
   </div>
  </div>
  <div className="clue-case-results" key={keyword}>
  <div className="clue-tree-heading">
   <span className="clue-visually-hidden" aria-live="polite">{keyword}，{cases.length} 个相关案例</span>
   {branches.length>2&&<span className="clue-tree-mobile-hint">横向滑动查看其他分支</span>}
   <button type="button" className="clue-view-all" disabled={!cases.length} aria-expanded={showAll} aria-controls="clue-all-cases"
    onClick={()=>setShowAll(value=>!value)}>{showAll?'收起全部案例':'查看所有对应案例'} <span>{cases.length}</span></button>
  </div>
  {branches.length?<>
   <div className="clue-tree-stem" aria-hidden="true"/>
   <div className="clue-tree-viewport" aria-label={keyword+'相关案例树图'}>
    <div className="clue-case-tree" style={{gridTemplateColumns:`repeat(${branches.length},minmax(140px,1fr))`}}>
     {branches.map(branch=><section className="clue-tree-branch" key={branch.id} aria-label={branch.label+'分支'}>
      <h3>{branch.label}<small>{branch.cases.length}</small></h3>
      <div className="clue-tree-leaves">{branch.cases.slice(0,2).map(item=><CaseNode key={item.entry.id} item={item} onInspect={onInspect}/>)}</div>
     </section>)}
    </div>
   </div>
   <p className="clue-tree-note">图中展示 {branches.reduce((sum,branch)=>sum+Math.min(2,branch.cases.length),0)} 个案例 · 点击小图查看档案详情</p>
  </>:<p className="clue-explorer-empty">全部档案中暂未标注“{keyword}”的案例，可选择其他关键词。</p>}
  </div>
  {showAll&&<div ref={allCases} id="clue-all-cases" className="clue-all-cases" aria-label={keyword+'全部对应案例'}>
   <div className="clue-all-heading"><h3>{keyword} / 全部对应案例 <small>{cases.length}</small></h3>
    <label><span className="clue-visually-hidden">查找对应案例</span><input type="search" placeholder="按名称或编号查找" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   </div>
   <div className="clue-all-grid">{matches.map(item=><CaseNode key={item.entry.id} item={item} onInspect={onInspect}/>)}</div>
   {!matches.length&&<p className="clue-explorer-empty">没有找到对应案例。</p>}
  </div>}
 </section>;
}
