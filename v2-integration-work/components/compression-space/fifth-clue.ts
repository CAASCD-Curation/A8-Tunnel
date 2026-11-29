import * as THREE from 'three';
import type {ArchiveDestination} from './archive-destinations';
import {FIFTH_SPACE,type ArchiveFrame} from './fifth-layout';
import {scaleOfArchiveEntry,type IndexScale} from './index-data';
export const CLUE_SECONDS=1.1;
export type ClueScale='all'|IndexScale;
export const CLUE_AXES={hubZ:-1050,maxTunnels:16} as const;
// Reference: roughly 2–3 px between adjacent projected contours, with
// subpixel strokes. Capacity is reused across filters; no per-hover allocation.
export const CLUE_DENSITY={minFrames:100,maxFrames:200,spacingPixels:2.6,strokePixels:.63,depthExponent:1,capacity:3200} as const;
export function clueFrameCapacity(base:ArchiveFrame[]):ArchiveFrame[]{
 if(!base.length)return base;
 return Array.from({length:Math.max(base.length,CLUE_DENSITY.capacity)},(_,i)=>i<base.length?base[i]:{
  ...base[i%base.length],index:i,opacity:0,position:base[i%base.length].position.clone(),
  quaternion:base[i%base.length].quaternion.clone(),corners:base[i%base.length].corners.map(c=>c.clone())});
}
export const CLUE_WORDS=[
 '生存','劳动','阈限','异化',
 '交往','感知','记忆','想象',
 '构造','掘进','遮蔽','跳转',
 '输运','联通','循环','折叠',
] as const;
const words=[...CLUE_WORDS];
export const KEYWORD_ENGLISH:Record<string,string>={
 '生存':'Survival','劳动':'Labor','交往':'Interaction','感知':'Perception',
 '阈限':'Liminality','异化':'Alienation','记忆':'Memory','想象':'Imagination',
 '构造':'Construction','掘进':'Excavation','输运':'Conveyance','联通':'Connection',
 '遮蔽':'Concealment','跳转':'Jump','循环':'Loop','折叠':'Folding',
};
export const KEYWORD_COORDINATES:Record<string,[number,number]>=Object.fromEntries(words.map((w,i)=>[w,[[-.82,-.28,.28,.82][i%4],[.78,.30,-.30,-.78][Math.floor(i/4)]]]));
export const SCALE_KEYWORDS:Record<ClueScale,string[]>={all:words,Mm:words,M:words,Km:words,Ly:words};

export function clueLayout(base:ArchiveFrame[],aspect:number,scale:ClueScale='all',viewportHeight=940,destinations?:ArchiveDestination[]){
 const all=[...new Map((destinations??base.filter(f=>f.destination).map(f=>f.destination!)).map(d=>[d.entry.id,d])).values()].sort((a,b)=>a.entry.id.localeCompare(b.entry.id,undefined,{numeric:true}));
 const unique=all.filter(d=>scale==='all'||!['E1','E2'].includes(d.entry.category)&&scaleOfArchiveEntry(d.entry.id,d.entry.category)===scale);
 const allowed=SCALE_KEYWORDS[scale].slice(0,CLUE_AXES.maxTunnels);
 const anchors=words.map((id,index)=>({id,keywordId:id,label:id,english:KEYWORD_ENGLISH[id],x:KEYWORD_COORDINATES[id][0],y:KEYWORD_COORDINATES[id][1],count:0,relatedArchiveIds:[] as string[],primaryGroup:id,weight:0,outer:[0,0,0,0],secondary:false,index,active:false,displayCount:0}));
 const records=new Map<string,{primary:string;secondary:string[];evidence:string[]}>();
 for(const d of unique){
  // Exact workbook tags, including every membership of multi-tag cases.
  const matches=words.filter(w=>(d.entry.tags??[]).includes(w));
  records.set(d.entry.id,{primary:matches[0]??'待整理',secondary:matches.slice(1),evidence:matches.map(w=>'表格标签：'+w)});
  for(const word of matches){
   const anchor=anchors.find(a=>a.id===word)!;
   anchor.relatedArchiveIds.push(d.entry.id);anchor.count++;
  }
 }
 anchors.forEach(a=>{a.weight=a.count;a.active=allowed.includes(a.id)&&a.count>0;});
 const unresolved=unique.filter(d=>records.get(d.entry.id)!.primary==='待整理');
 const frames=new Map<number,ArchiveFrame>(),anchorPoints=new Map<string,THREE.Vector3>();
 const axes=new Map<string,{origin:THREE.Vector3;direction:THREE.Vector3;length:number}>();
 const tan=Math.tan(FIFTH_SPACE.fov*Math.PI/360),active=anchors.filter(a=>a.active);
 let slot=0;
 // Reuse the existing instanced frame capacity. Repetition changes presentation
 // slots only; real archive IDs, resources and tunnel destinations stay intact.
 for(const a of active){
  const pool=unique.filter(d=>(d.entry.tags??[]).includes(a.id));
  const available=Math.floor(base.length/Math.max(1,active.length));
  const projectedLength=Math.max(Math.abs(a.x)*.44*viewportHeight*aspect,Math.abs(a.y)*.41*viewportHeight);
  const count=Math.min(available,CLUE_DENSITY.maxFrames,Math.max(pool.length,CLUE_DENSITY.minFrames,Math.round(projectedLength/CLUE_DENSITY.spacingPixels)));
  a.displayCount=count;
  const near=25+Math.min(20,pool.length*.8)+(a.index%3)*2;
  const outside=Math.abs(a.x)>.6;
  const sw=(outside?.115:.09)+(Math.min(12,pool.length)/12)*.018;
  const sh=(outside?.11:.075)+(a.index%3)*.009;
  // The label is stationary immediately above its docked front aperture.
  const cx=a.x*.88,cy=a.y*.82-sh-.032;
  const origin=new THREE.Vector3(cx*tan*near*aspect,cy*tan*near,FIFTH_SPACE.cameraZ-near);
  anchorPoints.set(a.id,origin.clone());axes.set(a.id,{origin,direction:new THREE.Vector3(0,0,-1),length:1050-near});
  for(let rank=0;rank<count;rank++){
   const destination=pool[rank%pool.length],template=base[slot],index=slot++;
   const u=.001+.999*Math.pow(1-rank/(count-1),CLUE_DENSITY.depthExponent);
   const distance=Math.min(1060,near/(.025+.975*u)),factor=u*distance/near;
   const position=new THREE.Vector3(origin.x*factor,origin.y*factor,FIFTH_SPACE.cameraZ-distance);
   const width=sw*2*tan*near*aspect*factor,height=sh*2*tan*near*factor;
   const quaternion=new THREE.Quaternion();
   const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>new THREE.Vector3(x*width,y*height,0).add(position));
   frames.set(index,{...template,index,destination,strokeEntryId:destination.entry.id,position,quaternion,width,height,corners,channelId:a.id,depthIndex:rank,depthFraction:rank/(count-1),opacity:.40});
  }
 }
 return {frames,anchors,records,anchorPoints,axes,unresolved,uniqueCount:unique.length,visibleCount:frames.size,scale};
}
