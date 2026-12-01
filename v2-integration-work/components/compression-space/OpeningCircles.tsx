'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Mouse,MousePointer2} from 'lucide-react';

const FOREWORD=[
 '我们总以为，隧道是一条通往别处的捷径：它穿透山体，潜入地下，跨越边界，将漫长的距离折叠成短暂的经过。然而，每一条隧道，都不止于一条通道。',
 '一毫米的缝隙里，凝结着材料、技术与时代的角力；一米的幽暗中，留存着身体的劳作、恐惧与渴望；相隔千米的两端，交织着城市、文明与身份的相遇；而在光年之外，隧道挣脱了物理的边界，成为人类理解未知、想象彼岸的隐喻。',
 '我们试图打开被折叠的过程，让隐没于通道之中的故事重新显影。',
];
// Red, yellow, green and blue, sampled from the exhibition's four posters.
const PALETTES=[
 [[255,22,29],[255,93,131],[250,103,245],[203,186,255]],
 [[209,219,0],[239,251,112],[248,252,112],[213,214,210]],
 [[37,121,46],[94,187,60],[106,223,194],[191,252,105]],
 [[72,32,218],[88,75,199],[98,162,252],[188,232,222]],
];
const colourAt=(phase:number,stop:number)=>{
 const wrapped=((phase%4)+4)%4,index=Math.floor(wrapped),t=wrapped-index;
 const a=PALETTES[index][stop],b=PALETTES[(index+1)%4][stop];
 return `rgb(${a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')})`;
};

export default function OpeningCircles({ready,onEnter,onComplete}:{ready:boolean;onEnter:()=>void;onComplete:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),surface=useRef<HTMLElement>(null);
 const pointer=useRef({x:.72,y:.52}),scroll=useRef(0),activated=useRef(false);
 const [requested,setRequested]=useState(false);
 const enter=()=>{if(activated.current)return;activated.current=true;setRequested(true);onEnter();};
 // Entry is a visitor action, not an asset-loading barrier. A slow image or
 // shader must never leave an acknowledged click waiting indefinitely.
 const entering=requested;
 const flight=useRef({active:false,started:0});
 useEffect(()=>{flight.current.active=entering;},[entering]);
 useEffect(()=>{
  const el=canvas.current!,ctx=el.getContext('2d');if(!ctx)return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let width=1,height=1,frame=0,previous=0,phase=0,cx=.72,cy=.52,colour=0,previousTravel=0;
  const trail:{x:number;y:number;time:number}[]=[];
  const resize=()=>{
   const rect=el.getBoundingClientRect();
   width=Math.max(1,rect.width);height=Math.max(1,rect.height);
   // Bound the full-screen gradient cost on Retina/4K screens.
   const dpr=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(2400000/(width*height)));
   el.width=Math.max(1,Math.floor(width*dpr));el.height=Math.max(1,Math.floor(height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);
  };
  resize();const observer=new ResizeObserver(resize);observer.observe(el);
  const draw=(now:number)=>{
   if(document.hidden||(!flight.current.active&&previous&&now-previous<32)){frame=requestAnimationFrame(draw);return;}
   const dt=Math.min(.05,previous?(now-previous)/1000:0);previous=now;
   const flying=flight.current.active;
   if(flying&&!flight.current.started)flight.current.started=now;
   const elapsed=flying?(now-flight.current.started)/1000:0;
   const duration=reduced.matches?.2:2,progress=Math.min(1,elapsed/duration);
   const follow=reduced.matches?1:1-Math.exp(-dt*4.5);
   cx+=((flying?.5:pointer.current.x)-cx)*follow;cy+=((flying?.5:pointer.current.y)-cy)*follow;
   trail.push({x:cx,y:cy,time:now});while(trail.length>2&&trail[1].time<now-550)trail.shift();
   const travel=scroll.current+(flying?elapsed*1.8:0);
   colour+=(travel*.75-colour)*(1-Math.exp(-dt*6));
   if(!reduced.matches)phase+=dt*(flying?1.5+progress*3.2:.25)+(travel-previousTravel)*1.35;
   previousTravel=travel;
   const x=cx*width,y=cy*height,reach=Math.hypot(width,height)*1.15;
   const gradient=ctx.createRadialGradient(x,y,0,x,y,reach*.58);
   gradient.addColorStop(0,colourAt(colour,0));gradient.addColorStop(.28,colourAt(colour,1));
   gradient.addColorStop(.62,colourAt(colour,2));gradient.addColorStop(.87,colourAt(colour,3));gradient.addColorStop(1,'#fff');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);ctx.strokeStyle='#050505';ctx.lineJoin='miter';
   const minimum=Math.min(width,height)*.014;
   const fraction=((phase%1)+1)%1;
   const rotation=(reduced.matches?0:Math.sin(now*.00018)*.055)*(1-progress);
   // Remove three inner contours, including at viewports where the outer
   // radius cutoff is reached before the loop's maximum layer count.
   for(let i=3;i<34;i++){
    const level=i+fraction,radius=minimum*Math.pow(1.28,level);if(radius>reach*2)break;
    // Outer layers follow a slightly older pointer position. Radius-based
    // delays remain continuous as each polygon passes to the next depth.
    const delayedTime=now-(reduced.matches?0:Math.min(460,level*24))*(1-progress);
    const index=Math.max(0,trail.findIndex(point=>point.time>=delayedTime));
    const after=trail[index],before=trail[Math.max(0,index-1)];
    const t=after.time===before.time?0:Math.max(0,Math.min(1,(delayedTime-before.time)/(after.time-before.time)));
    const lagX=(before.x+(after.x-before.x)*t)*width,lagY=(before.y+(after.y-before.y)*t)*height;
    const bend=Math.min(1,radius/reach)*.4;
    const offset=reduced.matches?0:Math.min(68,radius*.2)*(1-progress);
    const ringX=lagX+(width*.66-lagX)*bend+(Math.sin(now*.00065-level*.85)+Math.sin(now*.00023+level*.44)*.32)*offset;
    const ringY=lagY+(height*.52-lagY)*bend+Math.cos(now*.00053-level*.72)*offset*.85;
    const angle=rotation+(reduced.matches?0:Math.sin(level*.62+now*.0004)*.085)*(1-progress);
    ctx.lineWidth=Math.max(1.05,Math.min(2.15,radius*.0035));
    ctx.save();ctx.translate(ringX,ringY);ctx.rotate(angle);ctx.strokeRect(-radius,-radius,radius*2,radius*2);ctx.restore();
   }
   // The real, prepared homepage is revealed through the square vanishing
   // point. Only the final portion opens the aperture; no route-loader frame.
   if(flying&&progress>.58){
    const t=Math.min(1,(progress-.58)/.42),ease=t*t*(3-2*t);
    const extent=Math.max(x,width-x,y,height-y)*1.08;
    const aperture=2+extent*ease;
    ctx.clearRect(x-aperture,y-aperture,aperture*2,aperture*2);
   }
   if(surface.current){surface.current.style.setProperty('--opening-x',`${cx*100}%`);surface.current.style.setProperty('--opening-y',`${cy*100}%`);
    surface.current.dataset.colourPhase=String(((colour%4)+4)%4);surface.current.dataset.polygonSides='4';
    surface.current.dataset.entryProgress=progress.toFixed(3);}
   frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);
  const wheel=(event:WheelEvent)=>{
   if(activated.current){event.preventDefault();return;}
   const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1);
   scroll.current+=delta/900;
   const copy=(event.target as Element).closest('.tunnel-opening-copy');
   if(copy&&copy.scrollHeight>copy.clientHeight)return;
   event.preventDefault();
  };
  const button=surface.current;button?.addEventListener('wheel',wheel,{passive:false});
  return()=>{cancelAnimationFrame(frame);observer.disconnect();button?.removeEventListener('wheel',wheel);};
 },[]);
 useEffect(()=>{
  if(!entering)return;
  const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches?220:2020;
  const timer=setTimeout(onComplete,duration);return()=>clearTimeout(timer);
 },[entering,onComplete]);
 return <section ref={surface} className={'tunnel-opening'+(entering?' is-entering':'')}
  aria-label="隧道.zip 展览开屏" data-state={entering?'entering':requested?'preparing':'intro'} data-home-ready={ready}
  style={{'--opening-x':'72%','--opening-y':'52%'} as CSSProperties}
  onPointerDown={event=>{if(event.pointerType==='mouse'&&event.button===0){event.stopPropagation();enter();}}}
  onPointerMove={event=>{const rect=event.currentTarget.getBoundingClientRect();
   pointer.current={x:rect.width<700?.5:Math.max(.53,Math.min(.94,(event.clientX-rect.left)/rect.width)),y:Math.max(.14,Math.min(.86,(event.clientY-rect.top)/rect.height))};}}
  onClick={event=>{event.stopPropagation();enter();}}>
  <canvas ref={canvas} aria-hidden="true"/>
  <div className="tunnel-opening-veil" aria-hidden="true"/>
  <div className="tunnel-opening-copy">
   <h1>隧道<span> .zip</span></h1>
   <p className="tunnel-opening-slogan">此间之外，别有洞天。</p>
   <div className="tunnel-opening-foreword">{FOREWORD.map(paragraph=><p key={paragraph}>{paragraph}</p>)}</div>
  </div>
  <div className="tunnel-opening-instructions">
   <span className="tunnel-opening-hint">滑动滚轮切换色调<Mouse aria-hidden="true"/></span>
   <span className="tunnel-opening-hint">点击屏幕任意处进入<MousePointer2 aria-hidden="true"/></span>
  </div>
  <button type="button" className="tunnel-opening-enter" aria-label="点击任意位置进入隧道"/>
  {requested&&<p className="tunnel-entry-feedback" role="status">正在进入隧道…</p>}
 </section>;
}
