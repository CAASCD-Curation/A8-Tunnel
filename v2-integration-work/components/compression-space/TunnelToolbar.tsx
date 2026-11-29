import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Map,Sun,Moon,Grid,Search,Plus} from 'lucide-react';
import TunnelAmbience from '../TunnelAmbience';
import './toolbar.css';
import './archive-navigation-label.css';

function PassageIcon({dual}:{dual:boolean}){
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    {!dual?<path d="M3 4h18v16H3z M8 8h8v8H8z M3 4l5 4m13-4-5 4m5 12-5-4M3 20l5-4"/>:[1,13].map(x=><g key={x}>
      <path d={`M${x} 4h10v16H${x}z M${x+3} 8h4v8h-4z M${x} 4l3 4m7-4-3 4m3 12-3-4m-7 4 3-4`}/>
    </g>)}
  </svg>;
}

type Props={dark:boolean;single:boolean;mapOpen:boolean;busy:boolean;map:ReactNode;
  onMap:()=>void;onLight:()=>void;onMode:()=>void;onEnter:()=>void};
export default function TunnelToolbar(p:Props){
  const [expanded,setExpanded]=useState(false);
  const drawer=useRef<HTMLElement>(null),heldPointer=useRef(false),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const release=(event:PointerEvent)=>{
      if(!heldPointer.current)return;heldPointer.current=false;
      if(event.type==='pointercancel'||!drawer.current?.contains(document.elementFromPoint(event.clientX,event.clientY)))setExpanded(false);
    };
    window.addEventListener('pointerup',release,true);window.addEventListener('pointercancel',release,true);
    return()=>{window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',release,true);};
  },[]);
  const modeLabel=`当前：${p.single?'单':'双'}隧道 · 点击切换${p.single?'双':'单'}隧道`;
  return <aside ref={drawer} className={'tunnel-toolbar-drawer'+(expanded?' is-expanded':'')} aria-label="隧道工具栏"
    onPointerEnter={e=>{if(e.pointerType==='mouse')setExpanded(true);}}
    onPointerLeave={e=>{if(e.pointerType==='mouse'&&!heldPointer.current&&!drawer.current?.querySelector(':focus-visible'))setExpanded(false);}}
    onBlurCapture={e=>{if(!(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget))&&!e.currentTarget.matches(':hover'))setExpanded(false);}}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setExpanded(false);trigger.current?.focus();}}}
    onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()}
    onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}
    onWheel={e=>e.stopPropagation()}>
    <div className="tunnel-toolbar-edge" aria-hidden="true"/>
    <button ref={trigger} type="button" className="tunnel-toolbar-trigger" aria-expanded={expanded}
      aria-controls="tunnel-toolbar-panel" aria-label={expanded?'收起隧道工具栏':'展开隧道工具栏'}
      title={expanded?'收起工具栏':'展开工具栏'} onClick={()=>setExpanded(value=>!value)}><Plus aria-hidden="true"/></button>
    <div id="tunnel-toolbar-panel" className="tunnel-toolbar tunnel-toolbar-panel" aria-hidden={!expanded}
      ref={node=>{if(node)node.inert=!expanded;}}
      onPointerDownCapture={()=>{heldPointer.current=true;}}>
    <div className="tunnel-toolbar-map-group">
      <button type="button" className="tunnel-tool tunnel-labelled-tool" data-tool-label="地图" aria-label={p.mapOpen?'收起地图':'展开地图'}
        title={p.single?'显示或收起地图':'切换到单隧道并展开地图'} aria-expanded={p.mapOpen}
        aria-controls="tunnel-mini-map-panel" aria-pressed={p.mapOpen} disabled={p.busy} onClick={p.onMap}><Map/></button>
      <div id="tunnel-mini-map-panel" className={'tunnel-toolbar-map'+(p.mapOpen?' is-open':'')}
        aria-hidden={!p.mapOpen} ref={node=>{if(node)node.inert=!p.mapOpen;}}>
        <div className="tunnel-toolbar-map-inner">{p.map}</div>
      </div>
    </div>
    <div className="tunnel-light-tools">
      <button type="button" className="tunnel-tool tunnel-labelled-tool" data-tool-label="光照" aria-label={p.dark?'开启灯光':'关闭灯光'}
        title={p.dark?'开启灯光':'关闭灯光'} aria-pressed={!p.dark} onClick={p.onLight}>{p.dark?<Moon/>:<Sun/>}</button>
    </div>
    <TunnelAmbience toolbar/>
    <button type="button" className="tunnel-tool tunnel-labelled-tool tunnel-mode-tool" data-tool-label="单/双隧道" aria-label={modeLabel} title={modeLabel}
      disabled={p.busy} onClick={p.onMode}><PassageIcon dual={!p.single}/></button>
    <a className="tunnel-tool tunnel-labelled-tool" data-tool-label="检索" href="/A8-Tunnel/search" aria-label="档案检索" title="档案检索"><Search aria-hidden="true"/></a>
    <button type="button" className="tunnel-tool tunnel-search-entry" aria-label="五维空间：进入档案检索"
      title="进入档案检索" disabled={p.busy} onClick={p.onEnter}>
      <span className="tunnel-search-label archive-navigation-label">五维空间</span>
      <span className="tunnel-search-symbol" aria-hidden="true"><Grid/><Search/></span>
    </button>
    </div>
  </aside>;
}
