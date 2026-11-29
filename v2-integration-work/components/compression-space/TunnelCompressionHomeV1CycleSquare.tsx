'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import ArchiveHeader from '../ArchiveHeader';
import TunnelAmbience from '../TunnelAmbience';
import World, { type Motion } from './WorldV1CycleSquare';
import { SPACE, type Archive, type Case } from './model-square';
import { createViews, viewEvents } from './views';
import { WallLightSwitch,WallFlashlightSwitch,ArchiveDetailCard } from './ArchiveChrome';
import './space.css';

export default function TunnelCompressionHome({archive}:{archive:Archive}) {
  const pane=useRef<HTMLElement>(null);
  const views=useMemo(createViews,[]);
  const events=useMemo(()=>viewEvents(views),[views]);
  const motion=useRef<Motion>({progress:0,target:0,yaw:0,pitch:0,dragging:false,paused:false,
    pointerX:320,pointerY:360,pointerClientX:0,pointerClientY:0,pointerInside:false,hoveredId:null,hoveredInstanceId:null,dark:true,lamp:true});
  const gesture=useRef({down:false,x:0,y:0,lastX:0,lastY:0});
  const [dark,setDark]=useState(true),[lamp,setLamp]=useState(true);
  const [selected,setSelected]=useState<Case|null>(null);
  const [detailPhase,setDetailPhase]=useState<'opening'|'open'|'closing'>('opening');
  const [origin,setOrigin]=useState({x:0,y:0});
  useEffect(()=>{motion.current.dark=dark;motion.current.lamp=lamp;},[dark,lamp]);
  useEffect(()=>{motion.current.paused=!!selected;},[selected]);
  useEffect(()=>{
    if(!selected || detailPhase==='open')return;
    const timeout=setTimeout(()=>detailPhase==='closing'?setSelected(null):setDetailPhase('open'),560);
    return()=>clearTimeout(timeout);
  },[selected,detailPhase]);
  useEffect(()=>{
    const el=pane.current;if(!el)return;
    motion.current.pointerX=el.clientWidth/4;motion.current.pointerY=el.clientHeight/2;
    const wheel=(e:WheelEvent)=>{if(motion.current.paused)return;e.preventDefault();
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1);
      motion.current.target+=Math.sign(delta)*Math.min(Math.abs(delta),160)*SPACE.wheelScale;
    };
    const end=()=>{gesture.current.down=false;setTimeout(()=>{motion.current.dragging=false;},0);};
    el.addEventListener('wheel',wheel,{passive:false});window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',end);
    return()=>{el.removeEventListener('wheel',wheel);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);};
  },[]);
  const open=(entry:Case,x:number,y:number)=>{
    if(motion.current.dragging)return;
    setOrigin({x:x-window.innerWidth/2,y:y-(62+(window.innerHeight-62)/2)});
    setSelected(entry);setDetailPhase('opening');
  };
  return <main className={'tunnel-app compression-space-app'+(dark?' lights-off':'')}>
    <ArchiveHeader active="首页"/>
    <div className="tunnel-layout">
      <section ref={pane} className="tunnel-pane compression-space-pane" aria-label="三维双隧道压缩空间"
        onPointerDownCapture={e=>{
          if(selected||e.button!==0||(e.target as HTMLElement).closest('button,a'))return;
          gesture.current={down:true,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY};motion.current.dragging=false;
        }}
        onPointerMoveCapture={e=>{
          const rect=pane.current!.getBoundingClientRect();motion.current.pointerX=e.clientX-rect.left;motion.current.pointerY=e.clientY-rect.top;
          motion.current.pointerClientX=e.clientX;motion.current.pointerClientY=e.clientY;
          motion.current.pointerInside=!(e.target as HTMLElement).closest('button,a,.tunnel-control-stack');
          const g=gesture.current;if(!g.down)return;
          if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>=6)motion.current.dragging=true;
          if(motion.current.dragging && SPACE.cameraRotationEnabled){
            motion.current.yaw=Math.max(-Math.PI/2,Math.min(Math.PI/2,motion.current.yaw-(e.clientX-g.lastX)*SPACE.dragScale));
            motion.current.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,motion.current.pitch-(e.clientY-g.lastY)*SPACE.dragScale));
          }
          g.lastX=e.clientX;g.lastY=e.clientY;
        }} onPointerLeave={()=>{motion.current.pointerInside=false;motion.current.hoveredId=null;motion.current.hoveredInstanceId=null;}}>
        <Canvas className="compression-space-world" camera={views.left} events={events}
          dpr={[1,2]} gl={{antialias:true,powerPreference:'high-performance'}}>
          <World archive={archive} motion={motion} pane={pane} views={views} onOpen={open}/>
        </Canvas>
        <div className="tunnel-control-stack">
          <WallLightSwitch lightsOff={dark} onToggle={()=>{setDark(v=>!v);setLamp(false);}}/>
          {dark&&<WallFlashlightSwitch enabled={lamp} lightsOff onToggle={()=>setLamp(v=>!v)}/>}
        </div>
        <p className="tunnel-interaction-hint">{SPACE.cameraRotationEnabled?'拖动旋转 / 滚轮前进 / 点击档案':'滚轮前进 / 点击档案'}</p>
        <TunnelAmbience/>
        <div className="entry-total"><strong>{archive.entries.length}</strong> ENTRIES<br/>IN THIS TUNNEL</div>
        <div className="compression-space-accessibility">
          {archive.entries.map(entry=><button key={entry.id} onClick={()=>open(entry,window.innerWidth/2,window.innerHeight/2)}>{entry.title}</button>)}
        </div>
      </section>
      {selected&&<ArchiveDetailCard entry={selected} phase={detailPhase} origin={origin}
        onClose={()=>setDetailPhase('closing')} onAnimationEnd={e=>{
          if(e.target!==e.currentTarget)return;
          if(detailPhase==='closing')setSelected(null);else setDetailPhase('open');
        }}/ >}
    </div>
  </main>;
}
