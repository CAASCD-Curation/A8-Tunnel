'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import TunnelToolbar from './TunnelToolbar';
import World, { type Motion } from './WorldTuned';
import { SPACE, type Archive, type Case } from './model-tuned';
import { createViews, viewEvents } from './views-tuned';
import { ArchiveDetailCard } from './ArchiveChrome';
import TuningPanel from './TuningPanel';
import DotTuningPanel from './DotTuningPanel';
import SingleTuningPanel from './SingleTuningPanel';
import TunnelMiniMap from './TunnelMiniMap';
import {layout} from './model-tuned';
import {anomalySites} from './anomaly-sites';
import {readTunnelReturn,saveTunnelReturn,clearTunnelReturn} from './tunnel-return';
import FifthArchiveSpace from './FifthArchiveSpace';
import type {ArchiveDestination} from './archive-destinations';
import type {PortalAnchor} from './time-tunnel';
import {DEFAULT_SINGLE_TUNING,type SingleTuning} from './single-tuning';
import { DEFAULT_TUNING, type Tuning } from './tuning';
import { DEFAULT_DOT_TUNING, type DotTuning } from './dot-tuning';
import ArchiveIndexWall, {type StripAnchor} from './ArchiveIndexWall';
import {INDEX_SCALES,type IndexArchiveItem} from './index-data';
import './space.css';
import './tuning.css';
import OpeningCircles from './OpeningCircles';
import {entranceProgress} from './world-anchors';

export default function TunnelCompressionHome({archive,skipOpening=false}:{archive:Archive;skipOpening?:boolean}) {
  // Prepare behind the opening, but never block entry on network/GPU readiness.
  const [entered,setEntered]=useState(()=>skipOpening||!!readTunnelReturn());
  const [opening,setOpening]=useState(()=>!entered);
  const [ready,setReady]=useState(false);
  const stage=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(stage.current)stage.current.inert=opening;},[opening]);
  useEffect(()=>{
    const prepared=()=>setReady(true);
    window.addEventListener('tunnel-scene-ready',prepared);
    // A child effect can publish readiness before this parent subscribes.
    if(document.documentElement.dataset.tunnelSceneReady==='true')prepared();
    return()=>window.removeEventListener('tunnel-scene-ready',prepared);
  },[]);
  const finishOpening=useCallback(()=>setOpening(false),[]);
  return <><div ref={stage} className={'tunnel-home-stage'+(entered?' is-revealed':'')} aria-hidden={opening||undefined} aria-busy={!ready}>
    <TunnelScene archive={archive} opening={opening}/></div>
    {opening&&<OpeningCircles ready={ready} onEnter={()=>setEntered(true)} onComplete={finishOpening}/>}</>;
}

function TunnelScene({archive,opening}:{archive:Archive;opening:boolean}) {
  const [resume]=useState(readTunnelReturn);
  const [initialProgress]=useState(()=>entranceProgress({...layout(
    typeof window==='undefined'?1253:window.innerWidth,typeof window==='undefined'?833:window.innerHeight),single:DEFAULT_SINGLE_TUNING}));
  const pane=useRef<HTMLElement>(null);
  const views=useMemo(createViews,[]);
  const events=useMemo(()=>viewEvents(views),[views]);
  const motion=useRef<Motion>({progress:resume?.progress??initialProgress,target:resume?.progress??initialProgress,yaw:0,pitch:0,dragging:false,paused:opening,
    mapDragging:false,seekHold:!!resume,spaceOpen:false,singleRange:null,singleOrigin:resume?.singleOrigin??0,
    pointerX:320,pointerY:360,pointerClientX:0,pointerClientY:0,pointerInside:false,hoveredId:null,hoveredInstanceId:null,dark:true,lamp:false});
  const gesture=useRef({down:false,pointerId:null as number|null,x:0,y:0,lastX:0,lastY:0});
  const [dark,setDark]=useState(resume?.dark??true);
  const lamp=false;
  const [tunnelMode,setTunnelMode]=useState<'dual'|'single'>(resume?.mode??'single');
  const [modeChanging,setModeChanging]=useState(false);
  const [panelOpen,setPanelOpen]=useState(false);
  const [dotPanelOpen,setDotPanelOpen]=useState(false);
  const [singlePanelOpen,setSinglePanelOpen]=useState(false);
  const [miniMapOpen,setMiniMapOpen]=useState(false);
  const [singleTuning,setSingleTuning]=useState<SingleTuning>({...DEFAULT_SINGLE_TUNING,...resume?.singleTuning});
  const [tuning,setTuning]=useState<Tuning>(()=>{
    if(resume)return {...DEFAULT_TUNING,...resume.tuning};
    try {const saved=Number(localStorage.getItem('tunnel-auto-speed-v3'));
      if(saved>=0.12&&saved<=3)return {...DEFAULT_TUNING,autoSpeed:saved};
    } catch {} return {...DEFAULT_TUNING};
  });
  useEffect(()=>{
    try {if(!resume&&localStorage.getItem('tunnel-auto-speed-v3')===null)
      setTuning(current=>({...current,autoSpeed:DEFAULT_TUNING.autoSpeed}));} catch {}
  },[]);
  useEffect(()=>{try{localStorage.setItem('tunnel-auto-speed-v3',String(tuning.autoSpeed));}catch{}},[tuning.autoSpeed]);
  const [dotTuning,setDotTuning]=useState<DotTuning>({...DEFAULT_DOT_TUNING,...resume?.dotTuning});
  useEffect(()=>{clearTunnelReturn();},[]);
  useEffect(()=>{
    let leavingForSearch=false;
    const save=()=>saveTunnelReturn({version:1,progress:motion.current.progress,
      singleOrigin:motion.current.singleOrigin,mode:tunnelMode,tuning,singleTuning,dotTuning,dark,lamp});
    const navigate=(event:MouseEvent)=>{
      if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const link=(event.target as Element).closest<HTMLAnchorElement>('a[href]');
      if(!link||link.target==='_blank'||link.hasAttribute('download'))return;
      const url=new URL(link.href,location.href);
      leavingForSearch=url.origin===location.origin&&url.pathname.replace(/\/+$/,'')==='/A8-Tunnel/search';
      if(leavingForSearch)save();
    };
    const leave=()=>{if(leavingForSearch)save();};
    document.addEventListener('click',navigate,true);window.addEventListener('pagehide',leave);
    return()=>{document.removeEventListener('click',navigate,true);window.removeEventListener('pagehide',leave);};
  },[tunnelMode,tuning,singleTuning,dotTuning,dark,lamp]);
  useEffect(()=>{
    const keydown=(event:KeyboardEvent)=>{
      if(motion.current.spaceOpen)return;
      const shortcut=event.key==='F1'||event.code==='F1'?'F1'
        :event.key==='F2'||event.code==='F2'?'F2'
        :event.key==='F3'||event.code==='F3'?'F3'
        :event.altKey&&!event.ctrlKey&&!event.metaKey
          ?event.code==='Digit1'||event.key==='1'?'F1'
            :event.code==='Digit2'||event.key==='2'?'F2'
            :event.code==='Digit3'||event.key==='3'?'F3':null
          :null;
      if(!shortcut)return;
      event.preventDefault();
      event.stopPropagation();
      if(event.repeat)return;
      if(shortcut==='F1'){setSinglePanelOpen(value=>!value);setPanelOpen(false);setDotPanelOpen(false);}
      else if(shortcut==='F2') {setPanelOpen(value=>!value);setDotPanelOpen(false);setSinglePanelOpen(false);}
      else {setDotPanelOpen(value=>!value);setPanelOpen(false);setSinglePanelOpen(false);}
      motion.current.pointerInside=false;
      motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;
    };
    window.addEventListener('keydown',keydown,true);
    return()=>window.removeEventListener('keydown',keydown,true);
  },[]);
  const [selected,setSelected]=useState<Case|null>(null);
  const [spaceEntries,setSpaceEntries]=useState<ArchiveDestination[]|null>(null);
  const [tunnelCovered,setTunnelCovered]=useState(false);
  const coverTunnel=useCallback(()=>setTunnelCovered(true),[]);
  const [spaceAnchor,setSpaceAnchor]=useState<PortalAnchor|null>(null);
  const [indexPhase,setIndexPhase]=useState<'closed'|'opening'|'open'|'closing'>('closed');
  const [indexStart,setIndexStart]=useState<{entry:Case;anchor:StripAnchor}|null>(null);
  const indexLock=useRef(false);
  const [detailPhase,setDetailPhase]=useState<'opening'|'open'|'closing'>('opening');
  const [origin,setOrigin]=useState({x:0,y:0});
  useEffect(()=>{motion.current.dark=dark;motion.current.lamp=lamp;},[dark,lamp]);
  useEffect(()=>{motion.current.paused=opening||!!selected||indexPhase!=='closed'||!!spaceEntries;},[opening,selected,indexPhase,spaceEntries]);
  useEffect(()=>{
    const surfaces=[pane.current,pane.current?.closest('main')?.querySelector<HTMLElement>('.archive-header')];
    for(const surface of surfaces)if(surface)surface.inert=!!spaceEntries;
    return()=>{for(const surface of surfaces)if(surface)surface.inert=false;};
  },[spaceEntries]);
  const enterFifth=useCallback((items:ArchiveDestination[],anchor:PortalAnchor)=>{
    if(motion.current.spaceOpen)return;
    setTunnelCovered(false);
    motion.current.paused=true;motion.current.spaceOpen=true;
    motion.current.entryFlight=anchor.direct?undefined:{progress:0,direction:anchor.approach?.direction??[0,0,-1],distance:anchor.approach?.distance??1};
    motion.current.target=motion.current.progress;motion.current.pointerInside=false;
    motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;
    setPanelOpen(false);setDotPanelOpen(false);setSinglePanelOpen(false);setSpaceAnchor(anchor);setSpaceEntries(items);
  },[]);
  const closeFifth=useCallback(()=>{
    setTunnelCovered(false);
    motion.current.spaceOpen=false;motion.current.seekHold=true;
    motion.current.entryFlight=undefined;motion.current.target=motion.current.progress;setSpaceEntries(null);setSpaceAnchor(null);
  },[]);
  const navigateFromFifth=useCallback((item:ArchiveDestination)=>{
    motion.current.progress=item.progress;motion.current.target=item.progress;
    motion.current.seekHold=true;motion.current.spaceOpen=false;
    motion.current.entryFlight=undefined;
    motion.current.pointerInside=false;motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;
    setSpaceEntries(null);setSpaceAnchor(null);setOrigin({x:0,y:0});setSelected(item.entry);setDetailPhase('opening');
  },[]);
  useEffect(()=>{if(!modeChanging)return;const timer=setTimeout(()=>setModeChanging(false),1050);return()=>clearTimeout(timer);},[modeChanging]);
  useEffect(()=>{
    if(!selected || detailPhase==='open')return;
    const timeout=setTimeout(()=>detailPhase==='closing'?setSelected(null):setDetailPhase('open'),560);
    return()=>clearTimeout(timeout);
  },[selected,detailPhase]);
  useEffect(()=>{
    const el=pane.current;if(!el)return;
    motion.current.pointerX=el.clientWidth/4;motion.current.pointerY=el.clientHeight/2;
    const wheel=(e:WheelEvent)=>{if(motion.current.mapDragging){e.preventDefault();return;}
      if(motion.current.paused||(e.target as Element).closest('.compression-tuning-panel,.tunnel-mini-map,.tunnel-toolbar,.tunnel-toolbar-drawer'))return;e.preventDefault();
      motion.current.seekHold=false;
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1);
      motion.current.target+=Math.sign(delta)*Math.min(Math.abs(delta),160)*SPACE.wheelScale;
    };
    const end=()=>{
      const g=gesture.current;g.down=false;
      if(g.pointerId!==null&&el.hasPointerCapture(g.pointerId))el.releasePointerCapture(g.pointerId);
      g.pointerId=null;delete el.dataset.lookDragging;
      // Keep click suppression through the pointer-up/click event sequence.
      setTimeout(()=>{motion.current.dragging=false;},0);
    };
    el.addEventListener('wheel',wheel,{passive:false});window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',end);
    window.addEventListener('blur',end);
    return()=>{el.removeEventListener('wheel',wheel);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);window.removeEventListener('blur',end);};
  },[]);
  const open=(entry:Case,x:number,y:number)=>{
    if(motion.current.dragging)return;
    setOrigin({x:x-window.innerWidth/2,y:y-(62+(window.innerHeight-62)/2)});
    setSelected(entry);setDetailPhase('opening');
  };
  const enterIndex=useCallback((entry:Case,anchor:StripAnchor)=>{
    if(indexLock.current||motion.current.paused||motion.current.dragging)return;
    indexLock.current=true;
    motion.current.paused=true;
    motion.current.target=motion.current.progress;
    setIndexStart({entry,anchor});
    setIndexPhase('opening');
  },[]);
  const indexExpanded=useCallback(()=>setIndexPhase(phase=>phase==='opening'?'open':phase),[]);
  const indexClosed=useCallback(()=>{
    setIndexPhase('closed');setIndexStart(null);
    indexLock.current=false;motion.current.paused=false;
  },[]);
  const exitIndex=useCallback(()=>{
    if(!selected)setIndexPhase(phase=>phase==='open'?'closing':phase);
  },[selected]);
  const openIndexItem=(item:IndexArchiveItem,x:number,y:number)=>{
    if(indexPhase!=='open'||selected)return;
    const base=archive.entries.find(entry=>entry.id===item.archiveId);
    if(!base)return;
    const scale=INDEX_SCALES.find(value=>value.id===item.scale);
    open({...base,title:item.title,image:item.image,description:item.description,
      category:item.scale,categoryLabel:scale?.name??item.scale},x,y);
  };
  const canShowMiniMap=tunnelMode==='single'&&indexPhase==='closed'&&!selected&&!spaceEntries;
  const showMiniMap=canShowMiniMap&&miniMapOpen;
  const mapSites=useMemo(()=>{
    const singleOrigin=motion.current.singleOrigin;
    if(singleOrigin===null)return [];
    const bounds=pane.current?.getBoundingClientRect();
    return anomalySites(singleOrigin,{...layout(bounds?.width??1024,bounds?.height??720,tuning),single:singleTuning});
  },[tuning,singleTuning,tunnelMode,showMiniMap,modeChanging]);
  return <main className={'tunnel-app compression-space-app'+(dark?' lights-off':'')}>
    <div className="tunnel-layout">
      <section ref={pane} className={'tunnel-pane compression-space-pane'+(showMiniMap?' has-mini-map':'')} aria-label={tunnelMode==='dual'?'三维双隧道压缩空间':'三维单隧道档案空间'}
        onPointerDownCapture={e=>{
          if(motion.current.paused||motion.current.mapDragging||modeChanging||selected||e.button!==0||(e.target as Element).closest('button,a,input,.compression-tuning-panel,.tunnel-mini-map,.tunnel-toolbar,.tunnel-toolbar-drawer'))return;
          gesture.current={down:true,pointerId:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY};motion.current.dragging=false;
        }}
        onPointerMoveCapture={e=>{
          const rect=pane.current!.getBoundingClientRect();motion.current.pointerX=e.clientX-rect.left;motion.current.pointerY=e.clientY-rect.top;
          motion.current.pointerClientX=e.clientX;motion.current.pointerClientY=e.clientY;
          if(e.target instanceof HTMLCanvasElement){
            const over=motion.current.anomalyTargets?.some(site=>Math.hypot(e.clientX-site.x,e.clientY-site.y)<site.radius);
            e.target.style.cursor=over?'pointer':'';
          }
          motion.current.pointerInside=!motion.current.mapDragging&&!(e.target as Element).closest('button,a,input,.tunnel-control-stack,.compression-tuning-panel,.tunnel-mini-map,.tunnel-toolbar,.tunnel-toolbar-drawer');
          const g=gesture.current;if(!g.down||g.pointerId!==e.pointerId)return;
          if(!motion.current.dragging&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>=6){
            motion.current.dragging=true;
            if(tunnelMode==='single'){
              e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.dataset.lookDragging='true';
              motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;
            }
          }
          if(motion.current.dragging && (tunnelMode==='single'||SPACE.cameraRotationEnabled)){
            e.preventDefault();
            motion.current.yaw=Math.max(-Math.PI/2,Math.min(Math.PI/2,motion.current.yaw-(e.clientX-g.lastX)*SPACE.dragScale));
            motion.current.pitch=Math.max(-Math.PI/2+.05,Math.min(Math.PI/2-.05,motion.current.pitch-(e.clientY-g.lastY)*SPACE.dragScale));
          }
          g.lastX=e.clientX;g.lastY=e.clientY;
        }} onClickCapture={e=>{
          if(!(e.target instanceof HTMLCanvasElement)||motion.current.dragging||motion.current.paused)return;
          const site=motion.current.anomalyTargets?.find(item=>Math.hypot(e.clientX-item.x,e.clientY-item.y)<item.radius);
          if(!site)return;
          e.stopPropagation();motion.current.activateAnomaly?.(site.id,e.clientX,e.clientY);
        }} onPointerLeave={()=>{motion.current.pointerInside=false;motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;}}>
        <Canvas key="compression-world-stencil-enabled" className="compression-space-world" camera={views.left} events={events}
          frameloop={tunnelCovered?'never':'always'}
          dpr={[1,1.5]} gl={{antialias:true,stencil:true,powerPreference:'high-performance'}}>
          <World archive={archive} motion={motion} pane={pane} views={views} tunnelMode={tunnelMode}
            tuning={tuning} dotTuning={dotTuning} singleTuning={singleTuning} onOpen={open} onIndex={enterIndex} onAnomaly={enterFifth}/>
        </Canvas>
        {panelOpen&&<TuningPanel value={tuning} onChange={(key,value)=>setTuning(previous=>({...previous,[key]:value}))}/>}
        {singlePanelOpen&&<SingleTuningPanel value={singleTuning}
          onChange={(key,value)=>setSingleTuning(previous=>({...previous,[key]:value}))}/>}
        {dotPanelOpen&&<DotTuningPanel value={dotTuning}
          onChange={(key,value)=>setDotTuning(previous=>({...previous,[key]:value}))}/>}
        <TunnelToolbar dark={dark} single={tunnelMode==='single'} mapOpen={showMiniMap}
          busy={modeChanging||indexPhase!=='closed'||!!selected}
          map={canShowMiniMap?<TunnelMiniMap motion={motion} sites={mapSites}/>:null}
          onMap={()=>{
            if(tunnelMode==='dual'){motion.current.seekHold=false;setModeChanging(true);setTunnelMode('single');setMiniMapOpen(true);}
            else setMiniMapOpen(value=>!value);
          }}
          onLight={()=>setDark(value=>!value)}
          onMode={()=>{motion.current.seekHold=false;setModeChanging(true);setTunnelMode(mode=>mode==='dual'?'single':'dual');}}
          onEnter={()=>{
            motion.current.openArchiveSpace?.({x:window.innerWidth/2,y:window.innerHeight/2,
              width:72,height:32,viewportWidth:window.innerWidth,viewportHeight:window.innerHeight});
          }}/>
        <p className="tunnel-interaction-hint">{tunnelMode==='single'||SPACE.cameraRotationEnabled?'按住左键拖动视角 / 滚轮前进 / 点击档案':'滚轮前进 / 点击档案'}</p>
        <div className="entry-total"><strong>{archive.entries.length}</strong> ENTRIES<br/>IN THIS TUNNEL</div>
        <div className="compression-space-accessibility">
          {archive.entries.map(entry=><button key={entry.id} onClick={()=>open(entry,window.innerWidth/2,window.innerHeight/2)}>{entry.title}</button>)}
        </div>
      </section>
      <FifthArchiveSpace items={spaceEntries} anchor={spaceAnchor} motion={motion} onClose={closeFifth} onCovered={coverTunnel} onNavigate={navigateFromFifth}/>
      {indexStart&&indexPhase!=='closed'&&<ArchiveIndexWall phase={indexPhase}
        clicked={indexStart.entry} anchor={{...indexStart.anchor,y:indexStart.anchor.y+(pane.current?.getBoundingClientRect().top??0)}} archive={archive}
        detailOpen={!!selected} onExpanded={indexExpanded} onClosed={indexClosed}
        onExit={exitIndex} onSelect={openIndexItem}/>}
      {selected&&<ArchiveDetailCard entry={selected} phase={detailPhase} origin={origin} theme="night"
        onClose={()=>setDetailPhase('closing')} onAnimationEnd={e=>{
          if(e.target!==e.currentTarget)return;
          if(detailPhase==='closing')setSelected(null);else setDetailPhase('open');
        }}/ >}
    </div>
  </main>;
}
