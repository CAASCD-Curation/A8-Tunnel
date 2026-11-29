export const FIFTH_HOVER={restoreSeconds:.10,pullStart:.06,pullSeconds:.16,retractSeconds:.18,
  leaveGraceSeconds:.045,pullDepthFraction:.04,pullSizeFraction:.12,inset:.94} as const;
export const newCardMotion=()=>({age:0,leaving:false,resuming:false,startPull:0,startReveal:0,returnAge:0,fromPull:0,fromReveal:0,pull:0,reveal:0});
export type CardMotion=ReturnType<typeof newCardMotion>;
const ease=(value:number,start:number,end:number)=>{const t=Math.max(0,Math.min(1,(value-start)/(end-start)));return t*t*(3-2*t);};
export function openCard(a:CardMotion,resume:boolean):CardMotion{
  return {...newCardMotion(),resuming:resume,startPull:resume?a.pull:0,startReveal:resume?a.reveal:0,
    pull:resume?a.pull:0,reveal:resume?a.reveal:0};
}
export function closeCard(a:CardMotion){a.leaving=true;a.returnAge=0;a.fromPull=a.pull;a.fromReveal=a.reveal;}
export function stepCard(a:CardMotion,dt:number,ready:boolean){
  if(a.leaving){
    a.returnAge+=dt;a.pull=a.fromPull*(1-ease(a.returnAge,0,FIFTH_HOVER.retractSeconds));
    a.reveal=a.fromReveal*(1-ease(a.returnAge,FIFTH_HOVER.retractSeconds*.65,FIFTH_HOVER.retractSeconds));
    if(a.returnAge>=FIFTH_HOVER.retractSeconds){a.pull=0;a.reveal=0;return true;}
  }else if(ready){a.age+=dt;a.reveal=a.startReveal+(1-a.startReveal)*ease(a.age,0,FIFTH_HOVER.restoreSeconds);
    const start=a.resuming?0:FIFTH_HOVER.pullStart;
    a.pull=a.startPull+(1-a.startPull)*ease(a.age,start,start+FIFTH_HOVER.pullSeconds);}
  return false;
}
export function fitCard(width:number,height:number,aspect:number,distance:number){
  const w=Math.min(width,height*aspect)*FIFTH_HOVER.inset;
  return {width:w,height:w/aspect,pullDistance:Math.min(distance*FIFTH_HOVER.pullDepthFraction,
    Math.max(width,height)*FIFTH_HOVER.pullSizeFraction)};
}
