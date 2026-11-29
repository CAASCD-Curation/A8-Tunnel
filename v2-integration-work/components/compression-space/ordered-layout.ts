// Each ordered slot owns a bounded rectangle on its wall. Fitting inside that
// rectangle prevents collisions across rows and depth stations, even for panoramas.
export const ORDERED_LAYOUT={fill:.96,area:.84,tiers:[.54,.76,1.04,1.38]} as const;
export function orderedSize(aspect:number,width:number,height:number){
  const a=Number.isFinite(aspect)&&aspect>0?aspect:1;
  const area=width*height*ORDERED_LAYOUT.area;
  let w=Math.sqrt(area*a),h=w/a;
  const fit=Math.min(1,width*ORDERED_LAYOUT.fill/w,height*ORDERED_LAYOUT.fill/h);
  return {width:w*fit,height:h*fit};
}
export function compressedScale(order:number){
  // Stable, ID-independent slot seed: never change on scrolling or hovering.
  const n=((Math.imul(order+71,1664525)+1013904223)>>>0)%100;
  return ORDERED_LAYOUT.tiers[n<12?0:n<35?1:n<87?2:3];
}
export function layoutRestore(depth:number,order:number,peak:(depth:number)=>number){
  // A small per-image phase difference in the transition, with the same exact
  // ordered endpoint. Nearest images finish completely and stay ordered behind.
  if(depth<=1.12)return 1;
  const t=peak(depth-.12);
  const bias=(((order*37)%17+17)%17)/16*.18;
  return Math.min(1,t+(1-t)*t*bias);
}
