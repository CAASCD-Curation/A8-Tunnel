import type {Case,Layout,Track} from './model-tuned';
import {denseSection,type DenseTrack} from './single-density';
import {finiteRowDepth,type FiniteTrack} from './finite-single';
import catalogue from './journey-catalogue.json';

type JourneyTrack=Track|DenseTrack|FiniteTrack;
export const JOURNEY_SCALES=['MM','M','KM','LY'] as const;
export const JOURNEY_FRACTIONS=catalogue.fractions;
const visitSeed=Math.floor(Math.random()*0x7fffffff);
function shuffledBag(pool:Case[],band:string,cycle:number){
  let seed=visitSeed+cycle*7919+[...band].reduce((n,c)=>n*31+c.charCodeAt(0),17);
  const next=()=>{seed=Math.imul(seed^seed>>>15,2246822519);return (seed>>>0)/4294967296;};
  const out=[...pool];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(next()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}

export function journeyBand(depth:number,origin:number,l:Layout):string {
  const section=denseSection(origin,l);
  if(depth<section.denseStart-1e-7)return 'E1';
  if(depth>section.denseEnd+1e-7)return 'E2';
  const fraction=(depth-section.denseStart)/(section.denseEnd-section.denseStart);
  let band=0;
  for(let i=1;i<JOURNEY_FRACTIONS.length;i++)if(fraction>=JOURNEY_FRACTIONS[i]-1e-9)band=i;
  return JOURNEY_SCALES[band];
}

// Assign the actual visible stations together, so hidden dual-tunnel lanes
// cannot consume cases or mix the entrance, four scales and exit pools.
export function orderJourney(normal:Track[],dense:DenseTrack[],tail:FiniteTrack[],entries:Case[],origin:number,l:Layout){
  const groups=new Map<string,Case[]>();
  for(const entry of entries){
    const scale=String(entry.scale??entry.category);
    groups.set(scale,[...(groups.get(scale)??[]),entry]);
  }
  const lane=(track:Track)=>track.side===1?6+track.slot:track.slot<2?track.slot:track.slot-2;
  const depth=(track:JourneyTrack)=>'normalDepth' in track?track.normalDepth:
    'finiteDepth' in track?track.finiteDepth:finiteRowDepth(track.index,origin,l);
  const assignments=new Map<JourneyTrack,Case>();
  const used=new Map<string,number>();
  const bags=new Map<string,Case[]>(),last=new Map<string,string>();
  const visible=[...normal,...dense,...tail].filter(track=>!track.transfer&&(track.side===-1||track.slot<2))
    .sort((a,b)=>depth(a)-depth(b)||lane(a)-lane(b));
  for(const track of visible){
    const band=journeyBand(depth(track),origin,l),pool=groups.get(band)??[];
    if(!pool.length)continue;
    const index=used.get(band)??0;
    if(band==='E1'||band==='E2'){
      if(index%pool.length===0){
        const bag=shuffledBag(pool,band,Math.floor(index/pool.length));
        const previous=bags.get(band);
        if(previous&&bag.every((entry,i)=>entry.id===previous[i].id))bag.push(bag.shift()!);
        if(bag.length>1&&bag[0].id===last.get(band))bag.push(bag.shift()!);
        bags.set(band,bag);
      }
      const entry=bags.get(band)![index%pool.length];assignments.set(track,entry);last.set(band,entry.id);
    }else assignments.set(track,pool[index%pool.length]);
    used.set(band,index+1);
  }
  const assign=<T extends JourneyTrack>(track:T):T=>({...track,entry:assignments.get(track)??track.entry});
  return {normal:normal.map(assign),dense:dense.map(assign),tail:tail.map(assign)};
}
