'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type MutableRefObject,type CSSProperties} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {ArchiveDestination} from './archive-destinations';
import {cachedFifthPreview,loadFifthPreview,warmFifthPreviews,type FifthPreview} from './fifth-preview-cache';
import {archiveFrames,FIFTH_SPACE,segmentDistance,type ArchiveFrame} from './fifth-layout';
import type {Motion} from './WorldTuned';
import TimeTunnelTransit from './TimeTunnelTransit';
import FifthTopNavigation from './FifthTopNavigation';
import ClueScaleController from './ClueScaleController';
import {initialPortalClip,TRAVEL_DISTANCE,type PortalAnchor,type TransitState} from './time-tunnel';
import './fifth-space.css';
import {FIFTH_HOVER,coverUV,isForegroundFrame} from './fifth-hover-layers';
import {createFramePicker} from './fifth-picking';
import {clueLayout,clueFrameCapacity,CLUE_DENSITY,CLUE_SECONDS,type ClueScale} from './fifth-clue';
import ClueRelations from './ClueRelations';
import ClueExplorer from './ClueExplorer';
import {ArchiveDetailCard} from './ArchiveChrome';
export {FIFTH_HOVER} from './fifth-hover-layers';
const FRAME_STROKE_PIXELS=1;

type Input={x:number;y:number;inside:boolean;revision:number;manual:number|null;click:boolean;keyboard:boolean;zoom:number};
const compressedVertex=`
attribute vec4 archiveTile;
attribute vec3 archiveTint;
attribute vec2 archiveStyle;
attribute vec2 archiveStroke;
attribute vec2 inset;
attribute vec3 archiveIdentity;
attribute float archiveDepth;
varying vec2 vUv;
varying vec4 vTile;
varying vec3 vTint;
varying vec2 vStyle;
varying vec2 vStroke;
varying float vIndex,vDepth;
varying float vTunnel,vLocalDepth;
void main(){
 vec3 p=position;p.xy+=inset*min(archiveStroke*2.2,vec2(0.5));
 vUv=p.xy+0.5;vTile=archiveTile;vTint=archiveTint;vStyle=archiveStyle;vStroke=archiveStroke;
 vIndex=archiveIdentity.x;vDepth=archiveDepth;
 vTunnel=archiveIdentity.y;vLocalDepth=archiveIdentity.z;
 gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.0);}`;
// Every archive uses the same continuous, flat-colour hairline border.
const compressedFragment=`
uniform sampler2D uAtlas;uniform float uActive,uSelectedTunnel,uSelectedLocalDepth,uFrontBlend,uClueNight;
varying vec2 vUv;varying vec4 vTile;varying vec3 vTint;varying float vIndex,vDepth;
varying vec2 vStyle;
varying vec2 vStroke;
varying float vTunnel,vLocalDepth;
void main(){
 float selected=1.0-step(0.1,abs(vIndex-uActive));
 if(vStyle.y<0.0001)discard;
 vec2 width=vStroke*(1.0+selected*0.45);
 float edge=min(min(vUv.x,1.0-vUv.x)/width.x,min(vUv.y,1.0-vUv.y)/width.y);
 if(edge>1.0)discard;
 vec3 c=vTint;
 float core=1.0-smoothstep(0.65,1.0,edge);
 // First restrict to the selected passage, then compare local ordering.
 // A world/view depth comparison would incorrectly fade unrelated tunnels.
 float sameTunnel=1.0-step(0.1,abs(vTunnel-uSelectedTunnel));
 float foreground=sameTunnel*(1.0-step(uSelectedLocalDepth,vLocalDepth));
 float fade=mix(1.0,${FIFTH_HOVER.frontOpacity.toFixed(2)},foreground*uFrontBlend);
 c=mix(c,vec3(1.0)-c,uClueNight);
 gl_FragColor=vec4(c*(1.0+selected*0.6),
   core*vStyle.y*(1.0-vDepth*0.15)*fade);
 #include <colorspace_fragment>
}`;
const filledImageFragment=`
uniform sampler2D uImage;uniform vec2 uCover;varying vec2 vUv;
void main(){
 vec2 uv=(vUv-0.5)*uCover+0.5;
 gl_FragColor=vec4(texture2D(uImage,uv).rgb,1.0);
 #include <colorspace_fragment>
}`;
const imageVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';

function Frames({items,input,root,transit,onActive,onInspect,detailOpen,mode,focus,onLayout,onSettled,clueScale,clueNight}:{items:ArchiveDestination[];input:MutableRefObject<Input>;
  onInspect:(item:ArchiveDestination)=>void;detailOpen:boolean;
  clueNight:boolean;
  clueScale:ClueScale;mode:'color'|'clue';focus:string|null;onLayout:(value:ReturnType<typeof clueLayout>)=>void;onSettled:()=>void;
  transit:MutableRefObject<TransitState>;
  root:MutableRefObject<HTMLDivElement|null>;onActive:(frame:ArchiveFrame|null)=>void}){
  const {camera,size,gl,scene}=useThree();
  const colorFrames=useMemo(()=>archiveFrames(items,size.width/size.height),[items,size.width,size.height]);
  const baseFrames=useMemo(()=>clueFrameCapacity(colorFrames),[colorFrames]);
  const clue=useMemo(()=>clueLayout(baseFrames,size.width/size.height,clueScale,size.height,items),[baseFrames,size.width,size.height,clueScale,items]);
  useEffect(()=>onLayout(clue),[clue,onLayout]);
  const frames=useMemo(()=>baseFrames.map(f=>({...f,position:f.position.clone(),quaternion:f.quaternion.clone(),corners:f.corners.map(c=>c.clone())})),[baseFrames]);
  const layoutMix=useRef(0),wasMoving=useRef(false);
  const layoutDirty=useRef(true);
  useEffect(()=>{layoutDirty.current=true;},[clue,baseFrames,focus,clueNight]);
  const reflow=useRef<{layout:ReturnType<typeof clueLayout>;progress:number;from:ArchiveFrame[];opacities:number[]}>({layout:clue,progress:1,from:[],opacities:[]});
  const transform=useMemo(()=>new THREE.Object3D(),[]);
  const tunnelIds=useMemo(()=>new Map([...new Set([...frames.map(f=>f.channelId),...clue.anchors.map(a=>a.id)])].map((id,i)=>[id,i])),[frames]);
  const picker=useMemo(()=>createFramePicker(frames),[frames]);
  useEffect(()=>()=>picker.dispose(),[picker]);
  const [atlas,setAtlas]=useState<THREE.Texture|null>(null);
  const [active,setActive]=useState<number|null>(null);
  const current=useRef<number|null>(null),leaveAge=useRef(0);
  const inputRevision=useRef(-1),manual=useRef<number|null>(null);
  const lastCameraZ=useRef(FIFTH_SPACE.cameraZ);
  const expanded=useRef<THREE.Mesh>(null);
  const frontFade=useRef({progress:0,depth:-1,tunnel:-1,channel:''});
  const [image,setImage]=useState<{texture:THREE.Texture;aspect:number;archiveId:string}|null>(null);
  const sourceCache=useRef(new Map<string,{texture:THREE.Texture;aspect:number}>());
  const ownedTextures=useRef<THREE.Texture[]>([]);
  const liveSpace=useRef(true);
  const tiles=useMemo(()=>Array.from(new Map(items.map(item=>[item.entry.id,item.entry])).values()),[items]);
  const tileIndex=useMemo(()=>new Map(tiles.map((entry,i)=>[entry.id,i])),[tiles]);
  const cols=16,rows=Math.max(1,Math.ceil(tiles.length/cols)),tileSize=64;
  const geometry=useMemo(()=>{
    // Rasterize only four border bands, not hundreds of full transparent
    // interiors. All bands keep real perspective depth.
    const geometry=new THREE.BufferGeometry();
    const positions:number[]=[],insets:number[]=[],triangleIndices:number[]=[];
    const bands=[
      [[-.5,-.5,0,0],[-.5,-.5,1,0],[-.5,.5,1,0],[-.5,.5,0,0]],
      [[.5,-.5,-1,0],[.5,-.5,0,0],[.5,.5,0,0],[.5,.5,-1,0]],
      [[-.5,-.5,0,0],[.5,-.5,0,0],[.5,-.5,0,1],[-.5,-.5,0,1]],
      [[-.5,.5,0,-1],[.5,.5,0,-1],[.5,.5,0,0],[-.5,.5,0,0]],
    ];
    bands.forEach((band,i)=>{band.forEach(([x,y,ix,iy])=>{positions.push(x,y,0);insets.push(ix,iy);});
      const n=i*4;triangleIndices.push(n,n+1,n+2,n,n+2,n+3);});
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('inset',new THREE.Float32BufferAttribute(insets,2));geometry.setIndex(triangleIndices);
    const uv=new Float32Array(frames.length*4),colors=new Float32Array(frames.length*3);
    // Pack identity into one attribute to stay within WebGL vertex-attribute
    // limits alongside the four locations consumed by instanceMatrix.
    const identities=new Float32Array(frames.length*3),depths=new Float32Array(frames.length),styles=new Float32Array(frames.length*2),strokes=new Float32Array(frames.length*2);
    frames.forEach((frame,i)=>{
      const tile=tileIndex.get(frame.strokeEntryId)??0;
      // CanvasTexture flips Y. Inset each tile to avoid neighbouring pictures.
      uv.set([(tile%cols+.5/tileSize)/cols,1-(Math.floor(tile/cols)+1-.5/tileSize)/rows,
        (1-1/tileSize)/cols,(1-1/tileSize)/rows],i*4);
      frame.tint.toArray(colors,i*3);styles.set([frame.edgeWidth,frame.opacity],i*2);
      const distance=FIFTH_SPACE.cameraZ-frame.position.z;
      const pixelScale=size.height/(2*Math.tan(FIFTH_SPACE.fov*Math.PI/360)*distance);
      const stroke=FRAME_STROKE_PIXELS*(frame.channelId==='hue-light'?1:1.25);
      strokes.set([Math.min(.49,stroke/(frame.width*pixelScale)),
        Math.min(.49,stroke/(frame.height*pixelScale))],i*2);
      identities.set([i,tunnelIds.get(frame.channelId)!,frame.depthIndex],i*3);depths[i]=frame.depthFraction;
    });
    geometry.setAttribute('archiveTile',new THREE.InstancedBufferAttribute(uv,4));
    geometry.setAttribute('archiveTint',new THREE.InstancedBufferAttribute(colors,3));
    geometry.setAttribute('archiveIdentity',new THREE.InstancedBufferAttribute(identities,3));
    geometry.setAttribute('archiveDepth',new THREE.InstancedBufferAttribute(depths,1));
    geometry.setAttribute('archiveStyle',new THREE.InstancedBufferAttribute(styles,2));
    geometry.setAttribute('archiveStroke',new THREE.InstancedBufferAttribute(strokes,2));
    return geometry;
  },[frames,tileIndex,rows,size.height,tunnelIds]);
  const material=useMemo(()=>new THREE.ShaderMaterial({vertexShader:compressedVertex,fragmentShader:compressedFragment,
    uniforms:{uAtlas:{value:null},uActive:{value:-1},uSelectedTunnel:{value:-1},uSelectedLocalDepth:{value:-1},uFrontBlend:{value:0},uClueNight:{value:0}},transparent:true,
    blending:THREE.NormalBlending,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}),[]);
  // Transparent queue + last renderOrder guarantees this pass runs after ALL
  // frame instances. NoBlending writes opaque RGB over every foreground stroke
  // in the photo's projected rectangle, without changing its real coordinates.
  const imageMaterial=useMemo(()=>new THREE.ShaderMaterial({vertexShader:imageVertex,fragmentShader:filledImageFragment,
    uniforms:{uImage:{value:null},uCover:{value:new THREE.Vector2(1,1)}},transparent:true,
    blending:THREE.NoBlending,depthTest:false,depthWrite:false,
    side:THREE.DoubleSide,toneMapped:false}),[]);
  const instanced=useRef<THREE.InstancedMesh>(null);
  useEffect(()=>{
    if(!instanced.current)return;
    const dummy=new THREE.Object3D();
    frames.forEach(frame=>{dummy.position.copy(frame.position);dummy.quaternion.copy(frame.quaternion);
      dummy.scale.set(frame.width,frame.height,1);dummy.updateMatrix();instanced.current!.setMatrixAt(frame.index,dummy.matrix);});
    instanced.current.instanceMatrix.needsUpdate=true;
    current.current=null;setActive(null);onActive(null);
  },[frames,atlas,geometry]);
  useEffect(()=>{
    let live=true;const canvas=document.createElement('canvas');canvas.width=cols*tileSize;canvas.height=rows*tileSize;
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='#333';ctx.fillRect(0,0,canvas.width,canvas.height);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    setAtlas(texture);material.uniforms.uAtlas.value=texture;
    Promise.all(tiles.map(async(entry,i)=>{
      try {
        const loaded=await loadFifthPreview(entry);if(!live)return;
        // Preserve the original square cover sampling without allocating the
        // full-size wall/strip/label textures for every atlas tile.
        const w=loaded.image.naturalWidth,h=loaded.image.naturalHeight,s=Math.min(w,h);
        ctx.drawImage(loaded.image,(w-s)/2,(h-s)/2,s,s,i%cols*tileSize,Math.floor(i/cols)*tileSize,tileSize,tileSize);
      }catch{/* keep the neutral tile when an archive asset is unavailable */}
    })).then(()=>{if(live)texture.needsUpdate=true;});
    return()=>{live=false;texture.dispose();};
  },[tiles,rows,gl,material]);
  useEffect(()=>{
    let live=true;setImage(null);
    if(active===null)return;
    const entry=frames[active].destination?.entry;
    if(!entry)return;
    const show=(preview:FifthPreview)=>{
      if(!live||!liveSpace.current)return;
      let value=sourceCache.current.get(entry.image);
      if(!value){const texture=new THREE.Texture(preview.image);texture.colorSpace=THREE.SRGBColorSpace;
        texture.needsUpdate=true;texture.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
        ownedTextures.current.push(texture);value={texture,aspect:preview.aspect};sourceCache.current.set(entry.image,value);}
      imageMaterial.uniforms.uImage.value=value.texture;setImage({...value,archiveId:entry.id});
    };
    const cached=cachedFifthPreview(entry);
    if(cached)show(cached);else loadFifthPreview(entry).then(show).catch(()=>{});
    return()=>{live=false;};
  },[active,frames,gl,imageMaterial]);
  useEffect(()=>{
    if(root.current)root.current.dataset.colorAssignment=JSON.stringify({
      assigned:colorFrames.filter(f=>f.destination).length,empty:colorFrames.filter(f=>!f.destination).length,
      slots:colorFrames.filter(f=>f.destination).map(f=>({index:f.index,channel:f.channelId,depth:f.depthIndex,
        archiveId:f.destination!.entry.id,image:f.destination!.entry.image,progress:f.destination!.progress,
        instanceId:f.destination!.instanceId,color:'#'+f.tint.getHexString()}))});
  },[frames,root]);
  useEffect(()=>()=>{geometry.dispose();},[geometry]);
  useEffect(()=>{liveSpace.current=true;return()=>{liveSpace.current=false;material.dispose();imageMaterial.dispose();ownedTextures.current.forEach(t=>t.dispose());};},[material,imageMaterial]);
  const work=useMemo(()=>({ray:new THREE.Raycaster(),ndc:new THREE.Vector2(),v:new THREE.Vector3(),target:new THREE.Vector3(),
    rotation:new THREE.Quaternion(),points:Array.from({length:4},()=>new THREE.Vector2())}),[]);
  const activate=(index:number|null)=>{
    if(index===current.current){leaveAge.current=0;return;}
    current.current=index;setActive(index);onActive(index===null?null:frames[index]);leaveAge.current=0;
  };
  useFrame((_,dt)=>{
    const state=input.current;
    if(transit.current.active){
      if(root.current)root.current.dataset.fifthState=JSON.stringify({count:frames.length,branches:8,active:null,
        archiveId:null,unfold:0,destination:null,interactive:false});
      return;
    }
    const target=mode==='clue'?1:0;
    const before=layoutMix.current;
    const layoutStep=Math.min(dt,.05)/CLUE_SECONDS;
    layoutMix.current=target>before?Math.min(target,before+layoutStep):Math.max(target,before-layoutStep);
    if(Math.abs(layoutMix.current-target)<.00001)layoutMix.current=target;
    const regroup=reflow.current;
    if(regroup.layout!==clue){
      regroup.layout=clue;regroup.progress=mode==='clue'&&before===1?0:1;
      regroup.from=frames.map(f=>({...f,position:f.position.clone(),quaternion:f.quaternion.clone()}));
      regroup.opacities=frames.map((_,i)=>geometry.getAttribute('archiveStyle').getY(i));
    }
    regroup.progress=Math.min(1,regroup.progress+Math.min(dt,.05)/CLUE_SECONDS);

    const moving=layoutMix.current!==target||regroup.progress<1;
    if(moving&&!wasMoving.current){activate(null);state.manual=null;state.click=false;manual.current=null;}
    const mix=THREE.MathUtils.smoothstep(layoutMix.current,0,1);
    if(scene.background instanceof THREE.Color)scene.background.setScalar(mix*(clueNight?0:1));
    material.uniforms.uClueNight.value=clueNight?mix:0;
    const colors=geometry.getAttribute('archiveTint'),styles=geometry.getAttribute('archiveStyle'),identities=geometry.getAttribute('archiveIdentity'),strokes=geometry.getAttribute('archiveStroke');
    // Static slots need no matrix/attribute upload or picking-plane rebuild.
    // Only mode/scale/focus changes and their interpolation change the layout.
    if(moving||wasMoving.current||layoutDirty.current){
    frames.forEach((f,i)=>{
      const base=baseFrames[i],end=clue.frames.get(i)??base;
      const t=mix;
      f.position.lerpVectors(base.position,end.position,t);f.quaternion.slerpQuaternions(base.quaternion,end.quaternion,t);
      f.width=THREE.MathUtils.lerp(base.width,end.width,t);f.height=THREE.MathUtils.lerp(base.height,end.height,t);
      if(regroup.progress<1||mode==='clue'&&layoutMix.current<1){
        const progress=regroup.progress<1?regroup.progress:layoutMix.current;
        const collapsing=progress<.38;
        const source=collapsing?(regroup.progress<1?regroup.from[i]:base):end;
        const amount=collapsing?1-THREE.MathUtils.smoothstep(progress,0,.38):THREE.MathUtils.smoothstep(progress,.46,1);
        if(source){
          f.position.set(source.position.x*amount,source.position.y*amount,THREE.MathUtils.lerp(-1050,source.position.z,amount));
          f.quaternion.copy(source.quaternion);
          f.width=Math.max(.0001,source.width*amount);f.height=Math.max(.0001,source.height*amount);
        }
      }
      const record=end.destination?clue.records.get(end.destination.entry.id):null;
      const awakened=!!focus&&end.channelId===focus;
      const alpha=THREE.MathUtils.lerp(base.opacity,clue.frames.has(i)?end.opacity:0,mix)*(awakened?1+.28*mix:1);
      const animation=regroup.progress<1?regroup.progress:mode==='clue'?layoutMix.current:1;
      styles.setY(i,animation<1?(animation<.38?(regroup.progress<1?regroup.opacities[i]??0:base.opacity)*(1-THREE.MathUtils.smoothstep(animation,0,.38)):alpha*THREE.MathUtils.smoothstep(animation,.46,1)):alpha);
      const px=size.height/(2*Math.tan(FIFTH_SPACE.fov*Math.PI/360)*Math.max(.1,FIFTH_SPACE.cameraZ-f.position.z));
      const stroke=FRAME_STROKE_PIXELS*(base.channelId==='hue-light'?1:1+.25*(1-mix))*(awakened?1.22:1);
      strokes.setXY(i,Math.min(.2,stroke/(f.width*px)),Math.min(.2,stroke/(f.height*px)));
      const neutral=.08;
      colors.setXYZ(i,THREE.MathUtils.lerp(base.tint.r,neutral,mix),THREE.MathUtils.lerp(base.tint.g,neutral,mix),THREE.MathUtils.lerp(base.tint.b,neutral,mix));
      f.channelId=mix===1?end.channelId:base.channelId;f.depthIndex=mix===1?end.depthIndex:base.depthIndex;
      f.destination=mix===1?(clue.frames.get(i)?.destination??null):i<colorFrames.length?base.destination:null;
      const tile=tileIndex.get((mix>.5?end.destination?.entry.id:base.strokeEntryId)??base.strokeEntryId)??0;
      geometry.getAttribute('archiveTile').setXYZW(i,(tile%cols+.5/tileSize)/cols,1-(Math.floor(tile/cols)+1-.5/tileSize)/rows,(1-1/tileSize)/cols,(1-1/tileSize)/rows);
      identities.setXYZ(i,i,tunnelIds.get(f.channelId)!,f.depthIndex);
      f.corners.forEach((c,k)=>{const u=k===0||k===3?-.5:.5,v=k<2?-.5:.5;c.set(u*f.width,v*f.height,0).applyQuaternion(f.quaternion).add(f.position);});
      transform.position.copy(f.position);transform.quaternion.copy(f.quaternion);transform.scale.set(f.width,f.height,1);transform.updateMatrix();
      instanced.current?.setMatrixAt(i,transform.matrix);
    });
    if(instanced.current)instanced.current.instanceMatrix.needsUpdate=true;
    geometry.getAttribute('archiveTile').needsUpdate=true;colors.needsUpdate=true;styles.needsUpdate=true;identities.needsUpdate=true;strokes.needsUpdate=true;
    picker.update(frames);layoutDirty.current=false;
    }
    if(wasMoving.current&&!moving){onSettled();inputRevision.current=-1;}
    wasMoving.current=moving;
    if(moving){state.manual=null;state.click=false;state.keyboard=false;if(root.current)root.current.dataset.clueState=JSON.stringify({mode,transition:layoutMix.current,unique:clue.uniqueCount});return;}
    if(detailOpen){state.click=false;state.keyboard=false;state.manual=null;return;}
    if(root.current)root.current.dataset.clueState=JSON.stringify({mode,transition:layoutMix.current,unique:clue.uniqueCount,groups:clue.anchors.map(a=>({keyword:a.id,count:a.count,active:a.active,frames:a.displayCount})),unresolved:clue.unresolved.length,scale:clueScale,focus});
    camera.position.x=THREE.MathUtils.damp(camera.position.x,mode==='clue'?0:state.inside?(state.x/size.width-.5)*.45:0,5,dt);
    camera.position.y=THREE.MathUtils.damp(camera.position.y,mode==='clue'?0:state.inside?(.5-state.y/size.height)*.3:0,5,dt);
    camera.position.z=THREE.MathUtils.damp(camera.position.z,FIFTH_SPACE.cameraZ+state.zoom,7,dt);
    const zoomMoved=Math.abs(camera.position.z-lastCameraZ.current)>.0001;lastCameraZ.current=camera.position.z;
    camera.lookAt(0,0,-85);camera.updateMatrixWorld();
    if(mode==='clue'&&root.current)root.current.dataset.clueProjection=JSON.stringify([...clue.frames.values()].filter(f=>f.depthIndex===0).map(f=>({id:f.channelId,xy:f.position.clone().project(camera).toArray(),size:[f.width,f.height]})));
    const pointerChanged=state.revision!==inputRevision.current;
    if(pointerChanged){manual.current=null;inputRevision.current=state.revision;}
    if(state.manual!==null){
      const base=current.current===null?(frames.find(f=>f.destination&&(!focus||f.channelId===focus))??frames.find(f=>f.destination)):frames[current.current];
      if(!base){state.manual=null;return;}
      const lane=frames.filter(f=>f.destination&&f.channelId===base.channelId).sort((a,b)=>a.depthIndex-b.depthIndex);
      const at=lane.findIndex(f=>f.index===base.index);
      const next=lane[Math.max(0,Math.min(lane.length-1,at+state.manual))];
      manual.current=next.index;activate(next.index);state.manual=null;
    }
    let closest:number|null=current.current;
    if(state.inside&&manual.current===null){
      if(pointerChanged||state.click||zoomMoved){
        work.ndc.set(state.x/size.width*2-1,1-state.y/size.height*2);
        work.ray.setFromCamera(work.ndc,camera);
        closest=picker.pick(work.ray,current.current,index=>{
          const candidate=frames[index];
          candidate.corners.forEach((corner,i)=>{work.v.copy(corner).project(camera);
            work.points[i].set((work.v.x+1)*size.width/2,(1-work.v.y)*size.height/2);});
          return work.points.some((a,i)=>{const b=work.points[(i+1)%4];return segmentDistance(state.x,state.y,a.x,a.y,b.x,b.y)<=4;});
        });
      }
      if(closest!==null)activate(closest);
      else {leaveAge.current+=dt;if(leaveAge.current>FIFTH_HOVER.leaveGraceSeconds)activate(null);}
    }else if(!state.inside&&manual.current===null){
      leaveAge.current+=dt;if(leaveAge.current>FIFTH_HOVER.leaveGraceSeconds)activate(null);
    }
    const frame=current.current===null?null:frames[current.current];
    material.uniforms.uActive.value=current.current??-1;
    const displayFrame=active===null?null:frames[active];
    const photoVisible=!!frame&&active===frame.index&&image?.archiveId===frame.destination?.entry.id&&!!expanded.current;
    const fade=frontFade.current;
    if(photoVisible){
      const tunnel=tunnelIds.get(frame.channelId)!;
      if(fade.tunnel!==tunnel)fade.progress=0;
      fade.tunnel=tunnel;fade.depth=frame.depthIndex;fade.channel=frame.channelId;
    }
    fade.progress=THREE.MathUtils.clamp(fade.progress+(photoVisible?1:-1)*dt/FIFTH_HOVER.transitionSeconds,0,1);
    material.uniforms.uSelectedTunnel.value=fade.progress>0?fade.tunnel:-1;
    material.uniforms.uSelectedLocalDepth.value=fade.depth;
    material.uniforms.uFrontBlend.value=THREE.MathUtils.smoothstep(fade.progress,0,1);
    if(displayFrame&&image?.archiveId===displayFrame.destination?.entry.id&&expanded.current){
      imageMaterial.uniforms.uCover.value.set(...coverUV(image.aspect,displayFrame.width/displayFrame.height));
      expanded.current.position.copy(displayFrame.position);
      expanded.current.quaternion.copy(displayFrame.quaternion);
      expanded.current.scale.set(displayFrame.width,displayFrame.height,1);
    }
    if(state.click){state.click=false;
      if(mode==='clue'&&frame?.destination&&(state.inside||state.keyboard))onInspect(frame.destination);
      state.keyboard=false;
    }
    if(root.current){root.current.dataset.fifthState=JSON.stringify({count:mode==='clue'?clue.visibleCount:colorFrames.length,branches:mode==='clue'?clue.anchors.filter(a=>a.active).length:8,interactive:true,active:frame?.index??null,
      archiveId:frame?.destination?.entry.id??null,instanceId:frame?.destination?.instanceId??null,
      cameraZ:camera.position.z,cameraFov:(camera as THREE.PerspectiveCamera).fov,zoom:state.zoom,
      imageSource:image?.texture.image?.src??null,
      channel:frame?.channelId??null,depthIndex:frame?.depthIndex??null,
      unfold:photoVisible?1:0,imageAspect:image?.aspect??null,imageScale:expanded.current?.scale.toArray()??null,
      displayedIndex:photoVisible?displayFrame?.index??null:null,returning:false,reveal:photoVisible?1:0,pull:0,
      coverUV:imageMaterial.uniforms.uCover.value.toArray(),foregroundBlend:material.uniforms.uFrontBlend.value,
      selectedTunnel:fade.channel,selectedLocalDepth:fade.depth,frontOpacity:FIFTH_HOVER.frontOpacity,
      pickingPlanes:picker.planes.length,pickingArchiveId:frame?.destination?.entry.id??null,
      fadedFrames:fade.progress>0?frames.filter(f=>isForegroundFrame(f,fade.channel,fade.depth)).length:0,
      cardPosition:expanded.current?.position.toArray()??null,slotPosition:displayFrame?.position.toArray()??null,
      slotSize:displayFrame?[displayFrame.width,displayFrame.height]:null,
      destination:frame?.destination?.progress??null});
      root.current.style.cursor='default';}
  });
  return <>
    <color attach="background" args={['#000']}/>
    {mode==='clue'&&!wasMoving.current&&<ClueRelations layout={clue} focus={focus} archiveId={null}/> }
    {atlas&&<instancedMesh ref={instanced} args={[geometry,material,frames.length]} frustumCulled={false} raycast={()=>{}}/>}
    {active!==null&&image?.archiveId===frames[active].destination?.entry.id&&<mesh ref={expanded} material={imageMaterial} renderOrder={1000}><planeGeometry args={[1,1]}/></mesh>}
  </>;
}

export default function FifthArchiveSpace({items,anchor,motion,onClose,onCovered}:{items:ArchiveDestination[]|null;
  anchor:PortalAnchor|null;motion:MutableRefObject<Motion>;
  onClose:()=>void;onCovered:()=>void;onNavigate:(item:ArchiveDestination)=>void}){
  const root=useRef<HTMLDivElement>(null),input=useRef<Input>({x:0,y:0,inside:false,revision:0,manual:null,click:false,keyboard:false,zoom:0});
  const [active,setActive]=useState<ArchiveFrame|null>(null);
  const [detail,setDetail]=useState<ArchiveDestination|null>(null);
  const [detailPhase,setDetailPhase]=useState<'opening'|'open'|'closing'>('opening');
  const detailRef=useRef(false);detailRef.current=!!detail;
  const inspect=useCallback((item:ArchiveDestination)=>{
    input.current.inside=false;input.current.click=false;input.current.manual=null;
    setDetail(item);setDetailPhase('opening');
  },[]);
  useEffect(()=>{
    if(!detail||detailPhase==='open')return;
    const timer=setTimeout(()=>detailPhase==='closing'?setDetail(null):setDetailPhase('open'),560);
    return()=>clearTimeout(timer);
  },[detail,detailPhase]);
  useEffect(()=>{if(!items)setDetail(null);},[items]);
  const [preview,setPreview]=useState<{destination:ArchiveDestination;resource:FifthPreview}|null>(null);
  const requestedPreview=useRef<string|null>(null);
  const showArchivePreview=useCallback((destination:ArchiveDestination|null)=>{
    requestedPreview.current=destination?.entry.id??null;
    if(!destination)return; // Keep the last complete preview on pointer leave.
    const show=(resource:FifthPreview)=>{
      if(requestedPreview.current===destination.entry.id)setPreview({destination,resource});
    };
    const cached=cachedFifthPreview(destination.entry);
    if(cached)show(cached);else loadFifthPreview(destination.entry).then(show).catch(()=>{});
  },[]);
  const showPreview=useCallback((frame:ArchiveFrame|null)=>{
    setActive(frame);showArchivePreview(frame?.destination??null);
  },[showArchivePreview]);
  const [mode,setMode]=useState<'color'|'clue'>('color');
  const modeRef=useRef(mode);modeRef.current=mode;
  const explorer=useRef<HTMLDivElement>(null);
  const [explorerKeyword,setExplorerKeyword]=useState('生存');
  const scrollToExplorer=useCallback((keyword?:string)=>{
    if(keyword){setExplorerKeyword(keyword);setPinned(keyword);setKeywordHover(null);}
    input.current.inside=false;input.current.click=false;input.current.manual=null;input.current.revision++;
    explorer.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  },[]);
  const clueNight=true;
  const [reordering,setReordering]=useState(false);
  const [clueScale,setClueScale]=useState<ClueScale>('all');
  const [unresolvedOpen,setUnresolvedOpen]=useState(false);
  const [clueData,setClueData]=useState<ReturnType<typeof clueLayout>|null>(null);
  const [pinned,setPinned]=useState<string|null>(null),[keywordHover,setKeywordHover]=useState<string|null>(null);
  const settled=useCallback(()=>setReordering(false),[]);
  const [arrived,setArrived]=useState(false);
  useLayoutEffect(()=>{root.current?.scrollTo({top:0,behavior:'auto'});},[mode,items]);
  const [previewSettingsOpen,setPreviewSettingsOpen]=useState(false);
  const settingsOpen=useRef(false);settingsOpen.current=previewSettingsOpen;
  const [previewScale,setPreviewScale]=useState(()=>{
    try{const saved=localStorage.getItem('fifth-preview-scale-v1');const n=Number(saved);
      return saved!==null&&Number.isFinite(n)?Math.max(.4,Math.min(2,n)):1;}catch{return 1;}
  });
  useEffect(()=>{try{localStorage.setItem('fifth-preview-scale-v1',String(previewScale));}catch{}},[previewScale]);
  const transit=useRef<TransitState>({active:true,elapsed:0,stage:'entering',speed:0,distance:0,progress:0,cameraZ:FIFTH_SPACE.cameraZ+TRAVEL_DISTANCE});
  const open=!!items&&!!anchor;
  const previousItems=useRef(items);
  if(previousItems.current!==items){
    previousItems.current=items;
    transit.current={active:!anchor?.direct,elapsed:0,stage:'entering',speed:0,distance:0,progress:0,cameraZ:FIFTH_SPACE.cameraZ+TRAVEL_DISTANCE};
    input.current={x:0,y:0,inside:false,revision:0,manual:null,click:false,keyboard:false,zoom:0};
    setArrived(!!anchor?.direct);if(active)setActive(null);
    if(preview)setPreview(null);requestedPreview.current=null;
    if(previewSettingsOpen)setPreviewSettingsOpen(false);
  }
  useLayoutEffect(()=>{
    if(root.current){delete root.current.dataset.transit;delete root.current.dataset.fifthState;}
  },[items]);
  useEffect(()=>{
    if(items)void warmFifthPreviews(items.map(item=>item.entry));
    return()=>{requestedPreview.current=null;};
  },[items]);
  useEffect(()=>{if(open&&anchor?.direct)onCovered();},[open,anchor,onCovered]);
  const finishTransit=useCallback(()=>{
    input.current.inside=false;input.current.manual=null;input.current.click=false;input.current.keyboard=false;
    setArrived(true);
  },[]);
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement as HTMLElement|null;root.current?.focus({preventScroll:true});
    const surface=root.current;
    const wheel=(event:WheelEvent)=>{if(detailRef.current||(event.target as Element).closest('.fifth-preview-controls,.fifth-top-navigation,.clue-scale-controller,.clue-explorer'))return;
      if(modeRef.current==='clue'&&!transit.current.active&&!event.shiftKey)return;
      event.preventDefault();event.stopPropagation();if(!transit.current.active&&event.deltaY){if(event.shiftKey)input.current.manual=Math.sign(event.deltaY);else input.current.zoom=THREE.MathUtils.clamp(input.current.zoom+event.deltaY*.025,-5,22);}};
    surface?.addEventListener('wheel',wheel,{passive:false});
    const key=(event:KeyboardEvent)=>{
      if(detailRef.current)return;
      if((event.target as Element)?.closest('.clue-explorer')&&event.key!=='Escape'&&event.key!=='Tab')return;
      if(event.key==='F4'){event.preventDefault();if(!event.repeat&&!transit.current.active)setPreviewSettingsOpen(value=>!value);return;}
      if(event.key==='Escape'){event.preventDefault();if(settingsOpen.current)setPreviewSettingsOpen(false);else onClose();}
      else if((event.target as Element)?.closest('input,.fifth-preview-controls'))return;
      else if(transit.current.active&&['ArrowUp','ArrowDown','Enter'].includes(event.key)){event.preventDefault();}
      else if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();input.current.manual=event.key==='ArrowDown'?1:-1;}
      else if(event.key==='Enter'&&event.target===root.current){event.preventDefault();input.current.keyboard=true;input.current.click=true;}
      else if(event.key==='Tab'){
        const buttons=[...root.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input')].filter(button=>button.getClientRects().length>0);
        const at=buttons.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();buttons[(at+(event.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus();
      }
    };
    window.addEventListener('keydown',key);return()=>{surface?.removeEventListener('wheel',wheel);window.removeEventListener('keydown',key);previous?.focus({preventScroll:true});};
  },[onClose,open]);
  return <section ref={root} className={open?'fifth-archive-space'+(mode==='clue'?' is-clue'+(clueNight?' is-clue-night':''):'')+(detail?' has-detail':'')+(arrived?'':' is-in-transit'):'fifth-archive-prewarm'}
    style={!open?{clipPath:'none'}:arrived?undefined:{clipPath:initialPortalClip(anchor!)}}
    tabIndex={open?-1:undefined} aria-hidden={!open} aria-label="五维档案空间"
    onPointerMove={event=>{
      if(transit.current.active||detailRef.current)return;
      if(event.currentTarget.scrollTop>10||(event.target as Element).closest('button,input,.fifth-preview-controls,.fifth-space-preview,.fifth-top-navigation,.clue-scale-controller,.clue-explorer')){input.current.inside=false;input.current.revision++;return;}
      const r=event.currentTarget.getBoundingClientRect();const x=event.clientX-r.left,y=event.clientY-r.top;
      if(Math.hypot(x-input.current.x,y-input.current.y)>.2||!input.current.inside)input.current.revision++;
      input.current.x=x;input.current.y=y;input.current.inside=true;
    }} onPointerLeave={()=>{input.current.inside=false;input.current.revision++;}}
    onClick={event=>{if(!detailRef.current&&!transit.current.active&&event.currentTarget.scrollTop<10&&!(event.target as Element).closest('button,input,.fifth-preview-controls,.fifth-space-preview,.fifth-top-navigation,.clue-scale-controller,.clue-explorer')){
      const r=event.currentTarget.getBoundingClientRect();input.current.x=event.clientX-r.left;input.current.y=event.clientY-r.top;
      input.current.click=true;
    }}}>
    <Canvas frameloop={open?'always':'never'} camera={{position:[0,0,FIFTH_SPACE.cameraZ],fov:FIFTH_SPACE.fov,near:.1,far:FIFTH_SPACE.far}}
      dpr={[1,1.5]} gl={{antialias:true,powerPreference:'high-performance'}}>
      {items&&anchor&&<>
        {!arrived&&<TimeTunnelTransit anchor={anchor} state={transit} motion={motion} root={root} onCovered={onCovered} onArrived={finishTransit}/>}
        <Frames detailOpen={!!detail} onInspect={inspect} clueNight={clueNight} clueScale={clueScale} mode={mode} focus={keywordHover??pinned} onLayout={setClueData} onSettled={settled} items={items} input={input} root={root} transit={transit} onActive={showPreview}/>
      </>}
    </Canvas>
    {open&&<>
    <FifthTopNavigation
      scaleControls={mode==='clue'&&<ClueScaleController scale={clueScale} disabled={!arrived||reordering}
      onInteract={()=>{input.current.inside=false;input.current.revision++;}}
      onChange={value=>{if(value!==clueScale){setReordering(true);setPinned(null);setKeywordHover(null);setUnresolvedOpen(false);setClueScale(value);}}}/>}
      mode={mode} busy={reordering} arrived={arrived}
      settingsOpen={previewSettingsOpen} onSettings={()=>setPreviewSettingsOpen(value=>!value)} onBack={onClose}
      onInteract={()=>{input.current.inside=false;input.current.revision++;}}
      onMode={value=>{if(mode!==value){setReordering(true);setPinned(null);setKeywordHover(null);setMode(value);setPreviewSettingsOpen(false);}}}
    />
    <div className="fifth-secondary-controls">
      {mode==='clue'&&<button type="button" disabled={reordering} aria-pressed={clueScale==='all'}
        onClick={()=>{if(clueScale!=='all'){setReordering(true);setPinned(null);setKeywordHover(null);setUnresolvedOpen(false);setClueScale('all');}}}>全部</button>}
      {mode==='clue'&&clueData&&<button type="button" onClick={()=>setUnresolvedOpen(value=>!value)}>待整理 {clueData.unresolved.length}</button>}
      {mode==='clue'&&pinned&&<button type="button" onClick={()=>setPinned(null)}>取消选择 ×</button>}

    </div>
    {mode==='clue'&&arrived&&<div className="fifth-clue-coordinate" role="img" aria-label="现实、概念、人文、技术坐标轴">
      <svg className="fifth-clue-axes" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        <path d="M 35 500 H 965 M 500 125 V 925"/><circle cx="500" cy="500" r="2"/>
      </svg>
      <span className="fifth-axis-label axis-reality">现实</span>
      <span className="fifth-axis-label axis-concept">概念</span>
      <span className="fifth-axis-label axis-humanities">人文</span>
      <span className="fifth-axis-label axis-technology">技术</span>
      <i className="fifth-axis-arrow axis-arrow-right" aria-hidden="true"/>
      <i className="fifth-axis-arrow axis-arrow-up" aria-hidden="true"/>
    </div>}
    {mode==='clue'&&unresolvedOpen&&clueData&&<aside className="fifth-unresolved fifth-preview-controls" aria-label="待整理档案">
      <button type="button" onClick={()=>setUnresolvedOpen(false)}>关闭 ×</button><p>以下档案保留原始数据，不参与主线索隧道。</p>
      {clueData.unresolved.map(d=><button type="button" key={d.entry.id} onClick={()=>showArchivePreview(d)}>{d.entry.id} · {d.entry.title}</button>)}
      {!clueData.unresolved.length&&<p>当前尺度没有待整理档案。</p>}
    </aside>}
    {mode==='clue'&&arrived&&clueData&&<div className="fifth-clue-anchors">
      {clueData.anchors.map((a,i)=><button type="button" key={a.id} data-keyword-id={a.id} className={(pinned===a.id?' selected':'')+(a.active?' active-tunnel':'')}
        style={{left:(50+a.x*44)+'%',top:(50-a.y*41)+'%'}}
        aria-pressed={pinned===a.id} onPointerEnter={()=>setKeywordHover(a.id)} onPointerLeave={()=>setKeywordHover(null)}
        onFocus={()=>setKeywordHover(a.id)} onBlur={()=>setKeywordHover(null)} onClick={()=>scrollToExplorer(a.id)}>{a.label}<span className="fifth-keyword-en" lang="en">{a.english}</span></button>)}
    </div>}
    {mode==='clue'&&arrived&&<button type="button" className="fifth-clue-explore-link" onClick={()=>scrollToExplorer()}>向下滚动，沿尺子展开线索</button>}
    {mode==='clue'&&arrived&&items&&<div ref={explorer} className="clue-explorer-host">
      <ClueExplorer items={items} keyword={explorerKeyword}
        onKeyword={value=>{setExplorerKeyword(value);setPinned(value);setKeywordHover(null);}}
        onInspect={inspect} onReturn={()=>root.current?.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}/>
    </div>}
    {previewSettingsOpen&&<aside className="fifth-preview-controls" id="fifth-preview-controls" aria-label="预览图片设置">
      <div className="fifth-preview-controls-heading"><span>预览图片设置</span>
        <button type="button" aria-label="关闭预览设置" onClick={()=>setPreviewSettingsOpen(false)}>×</button></div>
      <label htmlFor="fifth-preview-size">图片整体大小 <output>{Math.round(previewScale*100)}%</output></label>
      <input id="fifth-preview-size" aria-label="预览图片整体大小" type="range" min="0.4" max="2" step="0.05"
        value={previewScale} onChange={event=>setPreviewScale(Number(event.target.value))}/>
      <button type="button" className="fifth-preview-reset" onClick={()=>setPreviewScale(1)}>恢复 100%</button>
    </aside>}
    <div role="group" className="fifth-space-preview"
      onClick={()=>{if(mode==='clue'&&preview)inspect(preview.destination);}}
      style={{'--fifth-preview-scale':previewScale} as CSSProperties}
      data-archive-id={preview?.destination.entry.id??''}
      aria-label={preview?'档案预览：'+preview.destination.entry.title:'HOVER TO PREVIEW'}>
      {preview?<>
        <img src={preview.resource.src} alt={preview.destination.entry.title} decoding="sync"
          width={preview.resource.image.naturalWidth} height={preview.resource.image.naturalHeight}/>
        <span className="fifth-preview-caption"><span>{preview.destination.entry.id}</span>{preview.destination.entry.title}</span>
      </>:<span className="fifth-preview-empty">HOVER TO PREVIEW</span>}
    </div>
    <p className="fifth-space-hint">{mode==='clue'?'悬停预览 · 滚轮下滑探索线索 · Shift+滚轮选择纵深':'悬停预览 · 滚轮推拉 · Shift+滚轮选择纵深'}</p>
    {detail&&<div className="fifth-detail-host" onClick={event=>event.stopPropagation()}>
      <ArchiveDetailCard entry={detail.entry} phase={detailPhase} origin={{x:0,y:0}} theme={clueNight?'night':'day'}
        onClose={()=>setDetailPhase('closing')}
        onAnimationEnd={event=>{if(event.target!==event.currentTarget)return;
          if(detailPhase==='closing')setDetail(null);else setDetailPhase('open');}}/>
    </div>}
    </>}
  </section>;
}
