import type {Layout} from './model-tuned';
import {finiteRows,finiteSingleRange} from './finite-single';

export type AnomalySite={id:string;absolute:number;approach:number;side:-1|1;gapIndex:number;height:number};
export const ANOMALY_COUNT=5;

// Fixed, well separated stations. A tiny seeded variation avoids a repeated
// rhythm without changing positions while the visitor moves or reloads.
export function anomalySites(origin:number,l:Layout):AnomalySite[]{
  const rows=finiteRows(origin,l),range=finiteSingleRange(origin,l);
  const random=(n:number)=>{const x=Math.sin(n*127.1+71.9)*43758.5453;return x-Math.floor(x);};
  const available=Array.from({length:rows.length-1},(_,i)=>i);
  const gaps=Array.from({length:ANOMALY_COUNT},(_,i)=>{
    const target=range.start+(range.end-range.start)*(.1+i*.2+(random(i)-.5)*.025);
    available.sort((a,b)=>Math.abs((rows[a]+rows[a+1])/2-target)-Math.abs((rows[b]+rows[b+1])/2-target));
    return available.shift()!;
  }).sort((a,b)=>a-b);
  return gaps.map((gapIndex,i)=>{
    const seed=((Math.imul(i+17,1103515245)>>>0)%1000)/1000;
    const absolute=rows[gapIndex]+(rows[gapIndex+1]-rows[gapIndex])*(.43+.16*seed);
    const approach=Math.max(range.start,Math.min(range.cameraEnd,absolute-8));
    return {id:`rift-${i+1}`,absolute,approach,side:([1,-1,1,-1,1][i]) as -1|1,gapIndex,height:-.8+random(i+60)*2.1};
  });
}
