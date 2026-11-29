export type PortalAnchor={x:number;y:number;width:number;height:number;viewportWidth:number;viewportHeight:number;
  direct?:boolean;approach?:{direction:[number,number,number];distance:number}};
export type TransitState={active:boolean;elapsed:number;stage:'entering'|'accelerating'|'unfolding'|'arriving'|'ready';
  speed:number;distance:number;progress:number;cameraZ:number};

// World units / seconds. Smooth velocity interpolation gives continuous
// acceleration at every stage and an exact zero-speed, zero-acceleration stop.
export const TIME_TUNNEL={duration:3,gateDistance:18,ringSpacing:2.65,lastRingZ:25,
  width:7.8,height:5.2,trailSeconds:.007,
  speedKnots:[[0,0],[.45,50],[1.05,260],[1.55,245],[2,55],[2.55,12],[3,0]],
  colors:['#fff200','#fff200','#7e42ff','#345cff','#20ded6','#c2fff1']} as const;
export const ease=(value:number)=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
export function travelAt(seconds:number){
  const t=Math.max(0,Math.min(TIME_TUNNEL.duration,seconds));
  let distance=0,speed=0;
  const knots=TIME_TUNNEL.speedKnots;
  for(let i=1;i<knots.length;i++){
    const [a,va]=knots[i-1],[b,vb]=knots[i],length=b-a;
    const u=Math.max(0,Math.min(1,(t-a)/length));
    distance+=length*(va*u+(vb-va)*(u*u*u-.5*u*u*u*u));
    if(t>=a&&t<=b)speed=va+(vb-va)*ease(u);
  }
  if(t===TIME_TUNNEL.duration)speed=0;
  const stage=t<.45?'entering':t<1.55?'accelerating':t<2.55?'unfolding':t<TIME_TUNNEL.duration?'arriving':'ready';
  return {distance,speed,stage,progress:t/TIME_TUNNEL.duration};
}
export const TRAVEL_DISTANCE=travelAt(TIME_TUNNEL.duration).distance;
export function initialPortalClip(anchor:PortalAnchor){
  const w=anchor.viewportWidth,h=anchor.viewportHeight;
  const rw=Math.max(48,anchor.width),rh=Math.max(26,anchor.height);
  return `inset(${Math.max(0,anchor.y-rh/2)}px ${Math.max(0,w-anchor.x-rw/2)}px ${Math.max(0,h-anchor.y-rh/2)}px ${Math.max(0,anchor.x-rw/2)}px)`;
}
