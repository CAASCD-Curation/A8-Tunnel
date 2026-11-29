import {screenEdgeDepth,denseSection,DENSE_ZONE} from './single-density';
import {DEFAULT_SINGLE_TUNING} from './single-tuning';
import type {Layout,Track} from './model-tuned';

export type FiniteTrack=Track&{finiteOnly:true;finiteDepth:number};

export function finiteSingleRange(origin:number,l:Layout){
  const section=denseSection(origin,l);
  return {...section,cameraEnd:Math.max(section.start,section.end-screenEdgeDepth(l))};
}

const rowCache=new WeakMap<Layout,Map<number,number[]>>();
export function finiteRows(origin:number,l:Layout){
  const anchor=Math.floor(origin/l.spacing)*l.spacing;
  let cache=rowCache.get(l);if(!cache){cache=new Map();rowCache.set(l,cache);}
  const previous=cache.get(anchor);if(previous)return previous;
  const r=finiteSingleRange(anchor,l),value=l.single??DEFAULT_SINGLE_TUNING;
  const rows:number[]=[];
  const distance=(k:number,count:number,length:number)=>{
    const base=l.spacing*value.ordinarySpacing;
    return count<=1?length*k:base*k+(length-count*base)*k*(k-1)/(count*(count-1));
  };
  for(let k=value.entranceRings;k>=1;k--)
    rows.push(r.denseStart-distance(k,value.entranceRings,r.entranceLength));
  for(let k=0;k<=DENSE_ZONE.lengthStations;k++)rows.push(r.denseStart+k*r.step);
  for(let k=1;k<=value.exitRings;k++)
    rows.push(r.denseEnd+distance(k,value.exitRings,r.exitLength));
  cache.set(anchor,rows);return rows;
}

export function finiteRowDepth(index:number,origin:number,l:Layout){
  const rows=finiteRows(origin,l);
  return rows[index]??finiteSingleRange(origin,l).end+(index-rows.length+1)*l.spacing;
}

export function clampFiniteMotion(state:{progress:number;target:number},range:ReturnType<typeof finiteSingleRange>){
  state.target=Math.max(range.start,Math.min(range.cameraEnd,state.target));
  state.progress=Math.max(range.start,Math.min(range.cameraEnd,state.progress));
}

export function makeFiniteTail(tracks:Track[],origin:number,l:Layout):FiniteTrack[]{
  const rows=finiteRows(origin,l),out:FiniteTrack[]=[];
  const lanes=[[-1,0],[-1,1],[-1,4],[-1,5],[-1,6],[-1,7],[1,0],[1,1]] as const;
  for(const [side,slot] of lanes){
    const pool=tracks.filter(t=>!t.transfer&&t.side===side&&t.slot===slot);
    for(let row=l.layers;row<rows.length;row++){
      const index=row-l.layers;
      out.push({...pool[index%pool.length],index,finiteOnly:true,finiteDepth:rows[row]});
    }
  }
  return out;
}
