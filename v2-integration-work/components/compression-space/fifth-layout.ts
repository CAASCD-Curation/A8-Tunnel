import * as THREE from 'three';
import type {ArchiveDestination} from './archive-destinations';
import composition from './fifth-composition.json';
import profiles from './fifth-image-colors.json';

export const FIFTH_SPACE={branches:8,cameraZ:13,fov:54,far:1200,unfoldSeconds:1.05,hitPixels:8} as const;
export const FIFTH_COMPOSITION=composition;
export type ArchiveFrame={destination:ArchiveDestination|null;strokeEntryId:string;index:number;branch:number;depthIndex:number;
 position:THREE.Vector3;quaternion:THREE.Quaternion;width:number;height:number;corners:THREE.Vector3[];
 tint:THREE.Color;edgeWidth:number;opacity:number;depthFraction:number;channelId:string};
type Profile={primary:number[];hue:number;value:number;family:string;image:string};
const families=['blue','red','light','cyan','yellow','purple','green','dark'];
const familyByChannel:Record<string,string>={'left-blue':'blue','upper-left-red':'red','top-white':'light',
 'right-teal':'cyan','lower-left-red-orange':'yellow','lower-right-yellow':'purple','bottom-cyan':'green','upper-right-small':'dark'};

// Compare the projected distance travelled by each stack's furthest corner.
// Coloured stacks repeat their own cases to approach the white stack's spacing.
const contourRun=(channel:typeof composition.channels[number])=>{
 const [x,y,w,h]=channel.outer,[cx,cy]=channel.innerCenter;
 return Math.max(...[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>
  Math.hypot(cx+u*w*channel.endScale-(x+w/2+u*w),cy+v*h*channel.endScale-(y+h/2+v*h))));
};

export function archiveFrames(items:ArchiveDestination[],aspect:number):ArchiveFrame[]{
 const unique=[...new Map(items.map(item=>[item.entry.id,item])).values()];
 const white=composition.channels.find(channel=>familyByChannel[channel.id]==='light')!;
 const whiteCount=Math.max(unique.filter(item=>(profiles as Record<string,Profile>)[item.entry.id]?.family==='light').length,Math.ceil(white.count/2));
 const viewportH=composition.referenceHeight,viewportW=viewportH*aspect;
 const fit=Math.min(viewportW/composition.referenceWidth,1),offsetX=(viewportW-composition.referenceWidth*fit)/2,offsetY=(viewportH-viewportH*fit)/2;
 const tan=Math.tan(FIFTH_SPACE.fov*Math.PI/360),frames:ArchiveFrame[]=[];
 for(const channel of [...composition.channels].sort((a,b)=>a.layer-b.layer)){
  const family=familyByChannel[channel.id];
  const pool=unique.filter(item=>(profiles as Record<string,Profile>)[item.entry.id]?.family===family)
   .sort((a,b)=>{const pa=(profiles as Record<string,Profile>)[a.entry.id],pb=(profiles as Record<string,Profile>)[b.entry.id];
    return pa.hue-pb.hue||pb.value-pa.value||a.entry.id.localeCompare(b.entry.id);});
  if(!pool.length)continue;
  const [x,y,w,h]=channel.outer,outerCenter=[x+w/2,y+h/2];
  const width=w*fit/viewportH*2*tan*channel.nearDistance,height=h*fit/viewportH*2*tan*channel.nearDistance;
  const extraCount=family==='light'||family==='dark'?0:Math.ceil(whiteCount*Math.max(.94,contourRun(channel)/contourRun(white)));
  const count=Math.max(pool.length,Math.ceil(channel.count/2),extraCount);
  for(let depthIndex=0;depthIndex<count;depthIndex++){
   const item=pool[depthIndex%pool.length],profile=(profiles as Record<string,Profile>)[item.entry.id];
   const t=depthIndex/Math.max(1,count-1),scale=1-t*(1-channel.endScale),distance=channel.nearDistance/scale;
   const cx=(outerCenter[0]*(1-t)+channel.innerCenter[0]*t)*fit+offsetX;
   const cy=(outerCenter[1]*(1-t)+channel.innerCenter[1]*t)*fit+offsetY;
   const position=new THREE.Vector3((cx/viewportW*2-1)*tan*distance*aspect,(1-cy/viewportH*2)*tan*distance,FIFTH_SPACE.cameraZ-distance);
   const quaternion=new THREE.Quaternion(),corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>new THREE.Vector3(u*width,v*height,0).add(position));
   const tint=new THREE.Color().setRGB(profile.primary[0],profile.primary[1],profile.primary[2],THREE.SRGBColorSpace);
   frames.push({destination:item,strokeEntryId:item.entry.id,index:frames.length,branch:families.indexOf(family),depthIndex,
    position,quaternion,width,height,corners,tint,edgeWidth:channel.edgeWidth,opacity:channel.opacity,depthFraction:t,channelId:'hue-'+family});
  }
 }
 frames.sort((a,b)=>a.position.z-b.position.z);frames.forEach((frame,index)=>{frame.index=index;});
 return frames;
}
export function segmentDistance(x:number,y:number,ax:number,ay:number,bx:number,by:number){
 const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy;
 const t=den?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/den)):0;
 return Math.hypot(x-ax-t*dx,y-ay-t*dy);
}
