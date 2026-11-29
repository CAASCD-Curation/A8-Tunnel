import catalogue from './journey-catalogue.json';
import { SPACE, shuffle, type Case, type Layout, type Track } from './model-tuned';
import {DEFAULT_SINGLE_TUNING,ORDINARY_REFERENCE_RINGS} from './single-tuning';

// World distances. The zone is encountered once; the ordinary tunnel loop
// continues unchanged before and after it.
export const DENSE_ZONE = {
  startStation: 2,
  lengthStations: 14,
  surfaceOffset: 0.02,
  surfaceLayerGap: 0.005,
  smallScale: 0.84,
  largeScale: 1.20,
  crossScatter: 0.56,
  depthScatter: 0.16,
  readingSpacing: 4,
  peakDepth: 1,
  peakPlateauRows: 0.08,
  peakFalloffRows: 2.6,
} as const;

export type DenseTrack = Track & {denseDepth:number; normalDepth:number; denseOrder:number; denseScale:number; denseCrossOffset:number};

export function denseSection(origin:number,l:Layout){
  const value=l.single??DEFAULT_SINGLE_TUNING;
  const start=Math.floor(origin/l.spacing)*l.spacing;
  const lead=l.intake+(DENSE_ZONE.startStation+0.45)*l.spacing;
  const entranceLength=lead*value.entranceRings/ORDINARY_REFERENCE_RINGS*value.ordinarySpacing;
  const exitLength=lead*value.exitRings/ORDINARY_REFERENCE_RINGS*value.ordinarySpacing;
  const step=l.spacing*value.denseSpacing;
  const denseStart=start+entranceLength,denseEnd=denseStart+DENSE_ZONE.lengthStations*step;
  return {start,denseStart,denseEnd,end:denseEnd+exitLength,step,entranceLength,exitLength};
}

export function screenEdgeDepth(l:Layout) {
  const tanV=Math.tan(l.fov*Math.PI/360);
  // Full single-tunnel viewport; include the photo's near longitudinal edge.
  return Math.max(l.wallX*l.focal/l.viewWidth,l.horizontalY/tanV)
    +Math.max(SPACE.wallWidth,l.horizontalWidth)/2;
}

export function restorePeak(depth:number,l:Layout){
  const row=l.spacing*(l.single??DEFAULT_SINGLE_TUNING).denseSpacing/DENSE_ZONE.readingSpacing;
  const distance=Math.max(0,Math.abs(depth-DENSE_ZONE.peakDepth)-row*DENSE_ZONE.peakPlateauRows);
  const x=Math.min(1,distance/(row*DENSE_ZONE.peakFalloffRows));
  return (1-x*x)*(1-x*x);
}

// Integrate extra spacing ONLY inside the dense section and local reading
// window. Ordinary rows keep their original spacing even at the zone boundary.
export function readingDepth(depth:number,focus:number,progress:number,origin:number|null,l:Layout) {
  if(!focus||origin===null)return depth;
  const section=denseSection(origin,l);
  const start=section.denseStart-progress,end=section.denseEnd-progress;
  const lo=Math.max(Math.min(0,depth),start),hi=Math.min(Math.max(0,depth),end);
  if(hi<=lo)return depth;
  const row=section.step/DENSE_ZONE.readingSpacing;
  const plateau=row*DENSE_ZONE.peakPlateauRows,radius=row*DENSE_ZONE.peakFalloffRows;
  const primitive=(x:number)=>{
    const offset=x-DENSE_ZONE.peakDepth,d=Math.abs(offset);
    const u=Math.min(radius,Math.max(0,d-plateau));
    const area=Math.min(d,plateau)+u-2*u*u*u/(3*radius*radius)+Math.pow(u,5)/(5*Math.pow(radius,4));
    return Math.sign(offset)*area;
  };
  return depth+Math.sign(depth)*focus*(DENSE_ZONE.readingSpacing-1)*(primitive(hi)-primitive(lo));
}

const hash=(value:number)=>{
  const x=Math.sin(value*127.1+SPACE_SEED)*43758.5453;
  return x-Math.floor(x);
};
const SPACE_SEED=11.47;
export function baseCompression(order:number,l:Layout){
  return {scale:0.86+hash(order*3+5)*0.38,
    crossOffset:(hash(order*3+11)*2-1)*DENSE_ZONE.crossScatter,
    depthOffset:(hash(order*3+7)*2-1)*DENSE_ZONE.depthScatter*l.spacing*(l.single??DEFAULT_SINGLE_TUNING).denseSpacing};
}
export function makeDenseTracks(entries:Case[],l:Layout,origin=0):DenseTrack[] {
  if(!entries.length)return [];
  // Match the existing photos' world station lattice, including after F2 edits.
  origin=Math.floor(origin/l.spacing)*l.spacing;
  const section=denseSection(origin,l);
  const pool=shuffle(entries);
  const lanes=[
    [-1,0],[-1,1],[-1,4],[-1,5],[-1,6],[-1,7],
    [1,0],[1,1],
  ] as const;
  const inserted=DENSE_ZONE.readingSpacing-1;
  const perLane=DENSE_ZONE.lengthStations*inserted;
  return lanes.flatMap(([side,slot],lane)=>
    Array.from({length:perLane},(_,index)=>{
      const station=Math.floor(index/inserted);
      const phase=index%inserted;
      const order=lane*perLane+index;
      const large=hash(lane*31+station*17+phase*11)>0.4;
      const sizeVariation=0.85+hash(order*3+5)*0.30;
      const depthJitter=(hash(order*3+7)*2-1)*DENSE_ZONE.depthScatter;
      const fraction=(station+(phase+1)/DENSE_ZONE.readingSpacing)/DENSE_ZONE.lengthStations;
      let band=0;
      for(let i=1;i<catalogue.fractions.length;i++)if(fraction>=catalogue.fractions[i])band=i;
      const length=section.denseEnd-section.denseStart;
      const min=section.denseStart+catalogue.fractions[band]*length;
      const max=section.denseStart+(catalogue.fractions[band+1]??1)*length;
      const normalDepth=section.denseStart+(station+(phase+1)/DENSE_ZONE.readingSpacing)*section.step;
      return {
        entry:pool[order%pool.length],
        index, count:perLane, side, slot, transfer:false,
        // Keep the visible collage overlap. Separate intersecting sheets along
        // the wall normal instead of cutting gaps between their screen edges.
        denseDepth:Math.max(min+.01*section.step,Math.min(max-.01*section.step,normalDepth+depthJitter*section.step)),
        normalDepth:section.denseStart+(station+(phase+1)/DENSE_ZONE.readingSpacing)*section.step,
        denseOrder:order,
        denseScale:(large?DENSE_ZONE.largeScale:DENSE_ZONE.smallScale)*sizeVariation,
        denseCrossOffset:(hash(order*3+11)*2-1)*DENSE_ZONE.crossScatter,
      };
    }));
}

export function densityOffset(surfaceLayer:number,slot:number,side:-1|1,amount:number,crossOffset:number) {
  const vertical=slot<4;
  // Opaque sheets stay on distinct, fixed depth layers even where their
  // projected images overlap. Adjacent station/row sheets use different layers.
  const surfaceGap=DENSE_ZONE.surfaceOffset+DENSE_ZONE.surfaceLayerGap*surfaceLayer;
  return {
    x:amount*(vertical?-side*surfaceGap:crossOffset),
    y:amount*(vertical?crossOffset:(slot<6?-1:1)*surfaceGap),
    z:0,
  };
}

export const DENSE_EXTRA_COUNT = 8*(DENSE_ZONE.readingSpacing-1)*DENSE_ZONE.lengthStations;
