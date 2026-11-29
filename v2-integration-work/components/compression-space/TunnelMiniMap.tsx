'use client';
import {useEffect,useRef,type MutableRefObject,type PointerEvent as ReactPointerEvent} from 'react';
import type {Motion} from './WorldTuned';
import {MINI_MAP,mapProgress,tunnelPosition,locatorX,locatorY,clampProgress} from './mini-map';
import type {AnomalySite} from './anomaly-sites';
import './mini-map.css';

export default function TunnelMiniMap({motion,sites}:{motion:MutableRefObject<Motion>;sites:AnomalySite[]}){
  const svg=useRef<SVGSVGElement>(null),locator=useRef<SVGGElement>(null);
  const square=useRef<SVGRectElement>(null),distance=useRef<SVGTextElement>(null);
  const drag=useRef<{id:number;offset:number}|null>(null);
  const drawn=useRef<number|null>(null);

  const draw=()=>{
    const state=motion.current,range=state.singleRange;
    if(!range||!locator.current)return;
    const progress=mapProgress(state.progress,range);
    svg.current?.setAttribute('data-ready','true');
    if(progress===drawn.current)return;
    drawn.current=progress;
    const x=locatorX(progress),meters=Math.round(progress*MINI_MAP.totalMeters);
    locator.current.setAttribute('transform',`translate(${x} 0)`);
    locator.current.setAttribute('aria-valuenow',String(meters));
    locator.current.setAttribute('aria-valuetext',`${meters}m / ${MINI_MAP.totalMeters}m`);
    square.current?.setAttribute('y',String(locatorY(x)-MINI_MAP.squareSize/2));
    if(distance.current)distance.current.textContent=`${meters}m`;
  };
  const seek=(progress:number)=>{
    const state=motion.current;
    if(!state.singleRange||state.paused)return;
    state.progress=tunnelPosition(progress,state.singleRange);
    state.target=state.progress;
    // Keep the chosen location after release. The next wheel input resumes
    // the existing automatic travel, with no old smoothing target left over.
    state.seekHold=true;
    state.pointerInside=false;state.hoveredId=null;state.hoveredInstanceId=null;
    draw();
  };
  const navigateTo=(site:AnomalySite)=>{
    const state=motion.current,range=state.singleRange;
    if(!range||state.paused)return;
    state.mapDragging=false;
    state.seekHold=true;
    state.target=Math.max(range.start,Math.min(range.cameraEnd,site.approach));
    // Navigate along the tunnel's forward axis; ease any previous manual pan
    // back to the usual view instead of turning toward the wall entrance.
    state.yaw=0;state.pitch=0;
    state.pointerInside=false;state.hoveredId=null;state.hoveredInstanceId=null;
  };
  const svgX=(clientX:number,clientY:number)=>{
    const matrix=svg.current?.getScreenCTM();
    if(!matrix)return null;
    return new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse()).x;
  };
  const finish=()=>{
    if(!drag.current)return;
    drag.current=null;
    motion.current.mapDragging=false;
    motion.current.target=motion.current.progress;
  };
  useEffect(()=>{
    let frame=0;
    const tick=()=>{draw();frame=requestAnimationFrame(tick);};
    tick();
    return()=>{cancelAnimationFrame(frame);finish();};
  },[motion]);

  const begin=(event:ReactPointerEvent<SVGGElement>)=>{
    if(event.button!==0||drag.current||motion.current.paused||!motion.current.singleRange)return;
    const x=svgX(event.clientX,event.clientY);if(x===null)return;
    event.preventDefault();event.stopPropagation();
    const currentX=locatorX(mapProgress(motion.current.progress,motion.current.singleRange));
    drag.current={id:event.pointerId,offset:x-currentX};
    motion.current.mapDragging=true;
    seek(mapProgress(motion.current.progress,motion.current.singleRange));
    svg.current?.setPointerCapture(event.pointerId);
  };
  const move=(event:ReactPointerEvent<SVGSVGElement>)=>{
    const active=drag.current;if(!active||event.pointerId!==active.id)return;
    event.preventDefault();event.stopPropagation();
    const x=svgX(event.clientX,event.clientY);if(x===null)return;
    seek(clampProgress((x-active.offset-MINI_MAP.startX)/(MINI_MAP.endX-MINI_MAP.startX)));
  };
  const end=(event:ReactPointerEvent<SVGSVGElement>)=>{
    if(event.pointerId!==drag.current?.id)return;
    event.stopPropagation();finish();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return <div id="tunnel-mini-map" className="tunnel-mini-map">
    <svg ref={svg} viewBox={`0 0 ${MINI_MAP.width} ${MINI_MAP.height}`} preserveAspectRatio="xMidYMid meet"
      aria-label="隧道实时小地图" onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={finish}>
      <rect width={MINI_MAP.width} height={MINI_MAP.height} fill="#fff" fillOpacity={0.6}/>
      <g stroke="#dcdede" strokeWidth="2" aria-hidden="true">
        {Array.from({length:23},(_,i)=><path key={`v${i}`} d={`M${(i+1)*MINI_MAP.gridX} 0V885`}/>)}
        {Array.from({length:13},(_,i)=><path key={`h${i}`} d={`M0 ${(i+1)*MINI_MAP.gridY}H1260`}/>)}
      </g>
      <g aria-hidden="true">{MINI_MAP.outlines.map((shape,i)=><path key={i} {...shape}/>)}</g>
      <g ref={locator} className="tunnel-mini-map-locator" transform={`translate(${MINI_MAP.startX} 0)`}
        role="slider" tabIndex={0} aria-label="隧道位置" aria-orientation="horizontal"
        aria-valuemin={0} aria-valuemax={MINI_MAP.totalMeters} aria-valuenow={0}
        onPointerDown={begin} onClick={event=>event.stopPropagation()}
        onKeyDown={event=>{
          const range=motion.current.singleRange;if(!range)return;
          const p=mapProgress(motion.current.progress,range),step=event.shiftKey?.05:.01;
          const next=event.key==='Home'?0:event.key==='End'?1:event.key==='ArrowLeft'?p-step:event.key==='ArrowRight'?p+step:null;
          if(next===null)return;event.preventDefault();event.stopPropagation();seek(next);
        }}>
        <rect x="-30" width="60" height="885" fill="transparent"/>
        <path d="M0 0V885" stroke="#ff0090" strokeWidth="2" aria-hidden="true"/>
        <rect ref={square} x={-MINI_MAP.squareSize/2} y={407-MINI_MAP.squareSize/2}
          width={MINI_MAP.squareSize} height={MINI_MAP.squareSize} fill="#e90980" aria-hidden="true"/>
      </g>
      {motion.current.singleRange&&sites.map((site,i)=>{
        const x=locatorX(mapProgress(site.absolute,motion.current.singleRange!));
        const y=locatorY(x)+site.side*(52+site.height*15);
        return <g key={site.id} className="tunnel-mini-map-anomaly" role="button" tabIndex={0}
          aria-label={`定位到黑洞入口 ${i+1}，${site.side<0?'左':'右'}侧${site.height>.3?'上方':'下方'}`}
          onClick={event=>{event.stopPropagation();navigateTo(site);}}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();navigateTo(site);}}}>
          <rect x={x-24} y={y-24} width="48" height="48" fill="transparent"/>
          <title>{`黑洞入口 ${i+1} · ${site.side<0?'左':'右'}侧 · ${Math.round(mapProgress(site.absolute,motion.current.singleRange!)*100)}%`}</title>
          <circle cx={x} cy={y} r="17" fill="#173689" stroke="#fff" strokeWidth="4"/>
        </g>;
      })}
      <text ref={distance} x="1239" y="861" textAnchor="end" fill="#000" fontFamily="Arial, sans-serif" fontSize="34">0m</text>
      <rect x="0" y="0" width={MINI_MAP.width} height={MINI_MAP.height} fill="none"
        stroke="#fff200" strokeWidth="2" vectorEffect="non-scaling-stroke" aria-hidden="true"/>
    </svg>
  </div>;
}
