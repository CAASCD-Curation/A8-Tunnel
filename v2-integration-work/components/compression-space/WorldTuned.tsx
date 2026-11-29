'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { SPACE, layout, makeTracks, sheetVertex, wallPose, smooth, type Archive, type Case, type Track, type Layout } from './model-tuned';
import { DENSE_ZONE,makeDenseTracks,densityOffset,restorePeak,baseCompression,readingDepth,type DenseTrack } from './single-density';
import { pictures, type Pictures } from './textures-square';
import { resizeViews, pointerRay, type Views } from './views-tuned';
import { poseV1Cycle as pose, ringWindow, innerWallBack } from './v1-cycle-tuned';
import { DEFAULT_TUNING, TUNING_LIMITS, type Tuning } from './tuning';
import type { DotTuning } from './dot-tuning';
import SceneReady from '../SceneReady';
import ScaleSigns from './ScaleSigns';
import {finiteSingleRange,finiteRowDepth,makeFiniteTail,clampFiniteMotion,type FiniteTrack} from './finite-single';
import type {SingleTuning} from './single-tuning';
import type {StripAnchor} from './ArchiveIndexWall';
import WallAnomaly,{WALL_ANOMALY} from './WallAnomaly';
import {anomalySites} from './anomaly-sites';
import {archiveDestinations,type ArchiveDestination} from './archive-destinations';
import type {PortalAnchor} from './time-tunnel';
import {orderedSize,compressedScale,layoutRestore} from './ordered-layout';
import {orderJourney,JOURNEY_FRACTIONS} from './journey-order';

export type Motion = { progress: number; target: number; yaw: number; pitch: number;
  dragging: boolean; paused: boolean; pointerX: number; pointerY: number;
  mapDragging:boolean;seekHold:boolean;spaceOpen:boolean;singleRange:{start:number;cameraEnd:number}|null;singleOrigin:number|null;
  entryFlight?:{progress:number;direction:[number,number,number];distance:number};
  pointerClientX:number;pointerClientY:number;pointerInside:boolean;hoveredId:string|null;hoveredInstanceId:string|null;
  dark: boolean; lamp: boolean;
  anomalyTargets?:{id:string;x:number;y:number;radius:number}[];
  openArchiveSpace?:(anchor:PortalAnchor)=>void;
  activateAnomaly?:(id:string,clientX:number,clientY:number)=>void };
type Shared = {
  uDark:{value:number}; uLamp:{value:number}; uNightBrightness:{value:number}; uPointer:{value:THREE.Vector2};
  uResolution:{value:THREE.Vector2}; uRadius:{value:number};
};
const lightGLSL=`
uniform float uDark, uLamp, uRadius, uNightBrightness;
uniform vec2 uPointer, uResolution;
float beam() {
  vec2 px=gl_FragCoord.xy/uResolution;
  float d=length((px-uPointer)*uResolution)/uRadius;
  return (1.0-smoothstep(0.58,1.0,d))*uLamp;
}
vec3 illuminate(vec3 c) { return c*mix(1.0,min(1.0,uNightBrightness+0.9*beam()),uDark); }
`;
const imageFragment=`${lightGLSL}
uniform sampler2D uColor, uLabel;
uniform float uHover, uLabelFraction, uStripHighlight, uContentSquash;
uniform vec3 uStripTint;
uniform vec2 uImageFit;
uniform float uLabelWidth;
varying vec2 vUv;
void main() {
  // Squeeze the image content ahead of the sheet's geometric narrowing.
  // The 0/1 UV endpoints stay fixed, so neither physical edge changes speed.
  vec2 imageUv=vec2(vUv.x-0.14*uContentSquash*sin(6.2831853*vUv.x),vUv.y);
  vec3 source=texture2D(uColor,(imageUv-.5)*uImageFit+.5).rgb;
  // Every archive image is shown at the same colour saturation in dark mode
  // that an opened image previously reached on hover. Day mode keeps the
  // existing grayscale-to-colour hover transition.
  float colourReveal=max(uHover,uDark);
  vec3 tile=mix(vec3(dot(source,vec3(0.2126,0.7152,0.0722))),source,colourReveal);
  if(vUv.y>1.0-uLabelFraction && vUv.x<uLabelWidth) {
    // Numbering has its own undistorted UVs; image compression never warps it.
    vec4 label=texture2D(uLabel,vec2(vUv.x/uLabelWidth,(vUv.y-1.0+uLabelFraction)/uLabelFraction));
    tile=mix(tile,label.rgb,label.a);
  }
  vec3 displayTile=mix(tile,uStripTint,uStripHighlight);
  vec3 litTile=illuminate(displayTile);
  // Archive images remain at their original brightness in dark mode while
  // the surrounding tunnel continues to use the dim corridor lighting.
  vec3 finalTile=mix(litTile,displayTile,uDark);
  gl_FragColor=vec4(finalTile,1.0);
  #include <colorspace_fragment>
}`;
const imageVertex=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const ignoreRay:THREE.Mesh['raycast']=()=>{};
function shader(shared:Shared) {
  return new THREE.ShaderMaterial({ uniforms:{...shared,
    uColor:{value:null},uLabel:{value:null},uLabelFraction:{value:0.1},uLabelWidth:{value:1},uImageFit:{value:new THREE.Vector2(1,1)},
    uHover:{value:0},uStripHighlight:{value:0},uContentSquash:{value:0},
    uStripTint:{value:new THREE.Color('#fff200')}}, vertexShader:imageVertex,fragmentShader:imageFragment,
    side:THREE.DoubleSide,depthWrite:true,depthTest:true,toneMapped:false,
    stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp });
}

function CaseMesh({track,rings,motion,shared,views,l,modeMix,rightProgress,horizontalPhase,denseOrigin,onAssetReady,onOpen,onIndex}: {
  track:Track|DenseTrack|FiniteTrack;rings:number;motion:MutableRefObject<Motion>;shared:Shared;views:Views;l:Layout;modeMix:MutableRefObject<number>;rightProgress:MutableRefObject<number>;horizontalPhase:MutableRefObject<number>;
  denseOrigin:number|null;
  onAssetReady:(id:string)=>void;
  onOpen:(entry:Case,x:number,y:number)=>void;
  onIndex:(entry:Case,anchor:StripAnchor)=>void;
}) {
  const {gl}=useThree(); const group=useRef<THREE.Group>(null);
  const face=useRef<THREE.Mesh>(null); const box=useRef<THREE.Mesh>(null);
  const amount=useRef(0), phase=useRef('wall');
  const isDense='denseDepth' in track;
  const isFinite='finiteOnly' in track;
  const instanceId=isDense?`dense:${track.side}:${track.slot}:${track.index}`
    :isFinite?`finite:${track.side}:${track.slot}:${track.index}`
    :`${track.transfer?'transport':track.side}:${track.slot}:${track.index}`;
  const lastShape=useRef('');
  const [maps,setMaps]=useState<Pictures|null>(null);
  const material=useMemo(()=>shader(shared),[shared]);
  // Keep real strip thickness without exposing untextured grey side bars.
  const sideMaterial=useMemo(()=>shader(shared),[shared]);
  // Flat repeated stations need no curved subdivisions; transport sheets keep them.
  const geometry=useMemo(()=>new THREE.PlaneGeometry(1,1,track.transfer?128:1,1),[track.transfer]);
  const baseQuat=useRef(new THREE.Quaternion()), targetQuat=useRef(new THREE.Quaternion());
  const euler=useMemo(()=>new THREE.Euler(0,0,0,'YXZ'),[]);
  useEffect(()=>{let live=true;pictures(track.entry,track.slot>=4,gl.capabilities.getMaxAnisotropy(),true).then(m=>{if(live){setMaps(m);onAssetReady(track.entry.id);}});return()=>{live=false;};},[track.entry,track.slot,gl,onAssetReady]);
  useEffect(()=>{
    if(!maps)return;
    material.uniforms.uColor.value=maps.color;material.uniforms.uLabel.value=maps.label;
    material.uniforms.uLabelFraction.value=maps.labelFraction;
    sideMaterial.uniforms.uColor.value=maps.color;
    sideMaterial.uniforms.uLabel.value=maps.label;
    sideMaterial.uniforms.uLabelFraction.value=0;
  },[maps,material,sideMaterial]);
  useEffect(()=>()=>{material.dispose();sideMaterial.dispose();geometry.dispose();},[material,sideMaterial,geometry]);
  useFrame((_,delta)=>{
    if(!group.current || !face.current || !box.current)return;
    const trackProgress=track.side===1&&!track.transfer
      ?rightProgress.current+horizontalPhase.current*(1-Math.pow(1-modeMix.current,1.5))
      :motion.current.progress;
    const modeWeight=smooth((modeMix.current-.02)/.98);
    const basePose=isDense
      ?wallPose(track.side,track.slot,track.denseDepth-motion.current.progress,l)
      :isFinite?wallPose(track.side,track.slot,track.finiteDepth-motion.current.progress,l)
      :pose(track,trackProgress,rings,l);
    const fixedDepth=!isDense&&!track.transfer&&denseOrigin!==null
      ?isFinite?track.finiteDepth:finiteRowDepth(track.index,denseOrigin,l):null;
    const p=fixedDepth!==null&&!isFinite?{...basePose,
      z:THREE.MathUtils.lerp(basePose.z,motion.current.progress-fixedDepth,modeWeight)}:basePose;
    phase.current=p.phase;
    const merge=1-Math.pow(1-modeMix.current,1.5);
    const joiningSheet=track.transfer || track.side===1&&track.slot>=4;
    const focus=denseOrigin===null?0:modeWeight;
    const bounds=denseOrigin===null?null:finiteSingleRange(denseOrigin,l);
    const normalAbsolute=isDense?track.normalDepth:fixedDepth;
    const inDense=isDense||!track.transfer&&bounds!==null&&normalAbsolute!==null&&
      normalAbsolute>=bounds.denseStart-1e-7&&normalAbsolute<=bounds.denseEnd+1e-7;
    const normalDistance=normalAbsolute===null?-p.z:normalAbsolute-motion.current.progress;
    const restore=inDense?modeWeight*layoutRestore(normalDistance,track.index*8+track.slot,depth=>restorePeak(depth,l)):0;
    const row=normalAbsolute!==null&&bounds!==null
      ?Math.round((normalAbsolute-bounds.denseStart)/bounds.step*DENSE_ZONE.readingSpacing):0;
    const lane=track.side===1?6+track.slot:track.slot<2?track.slot:track.slot-2;
    const order=isDense?track.denseOrder:1000+row*8+lane;
    const baseShape=inDense&&!isDense?baseCompression(order,l):null;
    const compressedDistance=-p.z+(baseShape?modeWeight*baseShape.depthOffset:0);
    const targetDepth=inDense?THREE.MathUtils.lerp(compressedDistance,normalDistance,restore):-p.z;
    const renderDepth=p.phase==='wall'&&!track.transfer
      ?readingDepth(targetDepth,focus,motion.current.progress,denseOrigin,l):-p.z;
    const inside=fixedDepth===null||bounds===null||fixedDepth>=bounds.start-1e-7&&fixedDepth<=bounds.end+1e-7;
    const presence=isDense||isFinite?modeWeight:inside?1:1-modeWeight;
    group.current.visible=p.visible && !!maps && (!joiningSheet || merge<.999)
      && presence>.001
      && (!(isDense||isFinite||modeWeight>=.999&&fixedDepth!==null)
        || renderDepth>=l.nearDepth && renderDepth<=l.farDepth+5);
    const side=track.transfer?(p.x<0?-1:1):track.side;
    const layer=p.phase==='compressed'?3:side<0?1:2;
    group.current.layers.set(layer);face.current.layers.set(layer);box.current.layers.set(layer);
    amount.current=THREE.MathUtils.damp(amount.current,motion.current.hoveredInstanceId===instanceId&&!motion.current.dragging?1:0,11,delta);
    const a=amount.current;
    group.current.position.set(track.transfer?p.x*(1-merge):p.x-track.side*l.axisOffset*merge,p.y,-renderDepth);
    if(inDense && presence>0) {
      // Different rows/columns that can overlap occupy distinct parallel planes.
      const surfaceLayer=track.slot%2*8+((row%8)+8)%8;
      const offset=densityOffset(surfaceLayer,track.slot,track.side,
        modeWeight*(1-restore),isDense?track.denseCrossOffset:baseShape!.crossOffset);
      group.current.position.x+=offset.x;
      group.current.position.y+=offset.y;
      group.current.position.z+=offset.z;
    }
    // A single tunnel has one two-column ceiling and floor. The extra pair
    // and the shared compression strips close into the join during merging.
    const densityScale=presence*THREE.MathUtils.lerp(1,inDense?compressedScale(order):1,modeWeight*(1-restore));
    const ordered=orderedSize(maps?.aspect??1,p.width,p.height);
    const sizeX=THREE.MathUtils.lerp(1,ordered.width/p.width,modeWeight);
    const sizeY=THREE.MathUtils.lerp(1,ordered.height/p.height,modeWeight);
    group.current.scale.set((joiningSheet?1-merge:1)*densityScale*sizeX,densityScale*sizeY,1);
    const faceAspect=p.width*sizeX/(p.height*sizeY);
    const labelWidth=Math.min(1,1/faceAspect);
    material.uniforms.uLabelWidth.value=labelWidth;
    material.uniforms.uLabelFraction.value=labelWidth*faceAspect*40/256;
    const aspect=maps?.aspect??1;
    material.uniforms.uImageFit.value.set(THREE.MathUtils.lerp(Math.min(1,1/aspect),1,modeWeight),
      THREE.MathUtils.lerp(Math.min(1,aspect),1,modeWeight));
    baseQuat.current.setFromEuler(euler.set(p.pitch,p.yaw,0));
    // Keep the resting image footprint for steady pointer tracking while the
    // visible panel rotates away from the original cursor position.
    const basePosition=group.current.userData.hoverBasePosition ??= new THREE.Vector3();
    const baseRotation=group.current.userData.hoverBaseRotation ??= new THREE.Quaternion();
    basePosition.copy(group.current.position);baseRotation.copy(baseQuat.current);
    group.current.userData.hoverBaseWidth=p.width*densityScale*sizeX;
    group.current.userData.hoverBaseHeight=p.height*densityScale*sizeY;
    if(p.phase==='compressed') {
      group.current.quaternion.copy(baseQuat.current);
    } else if(p.phase==='wall') {
      const viewCamera=side<0?views.left:views.right;
      viewCamera.getWorldQuaternion(targetQuat.current);
      // The group origin is the centre of the image: side walls turn around
      // their vertical centre line, ceiling/floor around the horizontal one.
      group.current.quaternion.slerpQuaternions(baseQuat.current,targetQuat.current,a);
    } else if(p.curve) group.current.quaternion.identity();
    else group.current.quaternion.copy(baseQuat.current);
    const raised=p.phase==='wall' && a>0.002;
    // The hovered complete image is rendered above neighbouring panels while
    // it opens; the resting corridor keeps its normal depth test and occlusion.
    // The lifted photo stays visually in front of its neighbours and still
    // writes depth, so later transparent dots cannot cover it.
    material.depthTest=true;
    material.depthFunc=raised?THREE.AlwaysDepth:THREE.LessEqualDepth;
    material.depthWrite=true;
    // At the exit the curved sheet and the last strip meet in the same depth
    // plane. Resolve their shared edge deterministically without moving it.
    material.polygonOffset=p.phase==='release';
    material.polygonOffsetFactor=-1;
    material.polygonOffsetUnits=-1;
    face.current.renderOrder=raised?10:p.phase==='release'?1:0;
    face.current.userData.expandedPhoto=raised;
    face.current.userData.activeExpandedPhoto=raised && motion.current.hoveredInstanceId===instanceId;
    // Keep the transport phase and its timing, but remove the visible centre
    // compression bars from the dual-tunnel scene.
    face.current.visible=p.phase!=='compressed';box.current.visible=false;
    face.current.scale.set(p.curve?1:p.width,p.curve?1:p.height,1);
    const shape=p.curve?`${p.curve.side}:${p.curve.row}:${p.curve.centre.toFixed(6)}:${p.curve.length.toFixed(6)}:${l.blockDepth}`:'flat';
    if(lastShape.current!==shape) {
      const positions=geometry.attributes.position as THREE.BufferAttribute;
      const uv=geometry.attributes.uv as THREE.BufferAttribute;
      for(let i=0;i<positions.count;i++) {
        const u=uv.getX(i),v=uv.getY(i);
        if(p.curve) {
          const vertex=sheetVertex(p,u,v,l);
          positions.setXYZ(i,vertex.x-p.x,vertex.y-p.y,vertex.z-p.z);
        } else positions.setXYZ(i,u-.5,v-.5,0);
      }
      positions.needsUpdate=true;geometry.computeBoundingSphere();lastShape.current=shape;
    }
    box.current.scale.set(p.width,p.height,SPACE.thickness);
    // The front face is at the SAME world Z as the calculated intake edge.
    box.current.position.z=-SPACE.thickness/2;
    const compressed=p.phase==='compressed';
    const stripHighlight=compressed&&!motion.current.dragging&&motion.current.hoveredId===track.entry.id?1:0;
    const squash=THREE.MathUtils.clamp(p.squash,0,1);
    material.uniforms.uContentSquash.value=1-(1-squash)*(1-squash);
    material.uniforms.uHover.value=compressed?0:a;
    sideMaterial.uniforms.uHover.value=compressed?0:a;
    material.uniforms.uStripHighlight.value=stripHighlight;
    sideMaterial.uniforms.uStripHighlight.value=stripHighlight;
    group.current.userData.caseId=track.entry.id;
    group.current.userData.dense=isDense;
    group.current.userData.instanceId=instanceId;
    group.current.userData.phase=p.phase;
    group.current.userData.slot=track.slot;
    group.current.userData.track=track.transfer?'transport':track.side<0?'left':'right';
    group.current.userData.height=p.height;
    group.current.userData.depth=renderDepth;
    group.current.userData.width=p.width;
    group.current.userData.textureSize=maps?[maps.color.image.width,maps.color.image.height]:null;
  });
  const click=(e:ThreeEvent<MouseEvent>)=>{
    e.stopPropagation();if(motion.current.dragging || Math.abs(e.delta)>6)return;
    if(phase.current==='compressed' && box.current) {
      const rect=gl.domElement.getBoundingClientRect();
      const isRight=e.nativeEvent.clientX-rect.left>=rect.width/2;
      const view=isRight?views.right:views.left;
      const viewOffset=isRight?rect.width/2:0;
      box.current.updateWorldMatrix(true,false);view.updateMatrixWorld();
      const xs:number[]=[],ys:number[]=[];
      for(const x of [-.5,.5])for(const y of [-.5,.5]) {
        const corner=box.current.localToWorld(new THREE.Vector3(x,y,.5)).project(view);
        xs.push(viewOffset+(corner.x+1)*rect.width/4);
        ys.push((1-corner.y)*rect.height/2);
      }
      onIndex(track.entry,{x:Math.min(...xs),y:Math.min(...ys),
        width:Math.max(2,Math.max(...xs)-Math.min(...xs)),
        height:Math.max(2,Math.max(...ys)-Math.min(...ys))});
      gl.domElement.style.cursor='';
      return;
    }
    onOpen(track.entry,e.nativeEvent.clientX,e.nativeEvent.clientY);
  };
  return <group ref={group}>
    <mesh ref={face} geometry={geometry} material={material}
      raycast={(ray,hits)=>{if(face.current?.visible&&group.current?.visible)THREE.Mesh.prototype.raycast.call(face.current,ray,hits);}}
      onClick={click}>
    </mesh>
    <mesh ref={box} material={[sideMaterial,sideMaterial,sideMaterial,sideMaterial,material,material]}
      raycast={(ray,hits)=>{if(box.current?.visible&&group.current?.visible)THREE.Mesh.prototype.raycast.call(box.current,ray,hits);}}
      onClick={click}
      onPointerOver={()=>{if(phase.current==='compressed')gl.domElement.style.cursor='pointer';}}
      onPointerOut={()=>{gl.domElement.style.cursor='';}}>
      <boxGeometry args={[1,1,1]}/>
    </mesh>
  </group>;
}


function InnerWallBacks({shared,l,modeMix}:{shared:Shared;l:ReturnType<typeof layout>;modeMix:MutableRefObject<number>}) {
  const walls=useRef<(THREE.Mesh|null)[]>([]);
  useFrame(()=>{for(const [index,side] of ([-1,1] as const).entries()){
    const wall=walls.current[index];if(wall){
      const merge=1-Math.pow(1-modeMix.current,1.5);
      wall.position.x=innerWallBack(l,side).x-side*l.axisOffset*merge;
      // These planes only hide the transport return route in the dual layout.
      // At full merge they sit on the single tunnel's real side walls and can
      // depth-occlude distant photos, leaving the empty corridor seen there.
      wall.visible=modeMix.current<0.7;
    }
  }});
  const material=useMemo(()=>new THREE.ShaderMaterial({uniforms:{...shared},
    vertexShader:imageVertex,
    fragmentShader:`${lightGLSL} void main(){gl_FragColor=vec4(illuminate(vec3(0.956)),1.0);\n#include <colorspace_fragment>\n}`,
    // Keep the white backing behind its coplanar photos in the depth buffer,
    // including fullscreen aspect ratios. It still occludes the return path.
    side:THREE.DoubleSide,depthWrite:true,depthTest:true,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:4,toneMapped:false}),[shared]);
  useEffect(()=>()=>material.dispose(),[material]);
  return <>{([-1,1] as const).map(side=>{
    const back=innerWallBack(l,side);
    return <mesh key={side} ref={mesh=>{walls.current[side<0?0:1]=mesh;}} material={material} raycast={ignoreRay} onUpdate={mesh=>mesh.layers.set(side<0?1:2)}
      position={[back.x,back.y,back.z]} rotation={[0,back.yaw,0]}
      onClick={e=>e.stopPropagation()}>
      <planeGeometry args={[back.width,back.height]}/>
    </mesh>;
  })}</>;
}

function Background({shared}:{shared:Shared}) {
  const mat=useMemo(()=>new THREE.ShaderMaterial({uniforms:{...shared},
    vertexShader:'void main(){gl_Position=vec4(position.xy,1.0,1.0);}',
    fragmentShader:`${lightGLSL} void main(){gl_FragColor=vec4(illuminate(vec3(0.956)),1.0);\n#include <colorspace_fragment>\n}`,
    depthTest:false,depthWrite:false,toneMapped:false}),[shared]);
  useEffect(()=>()=>mat.dispose(),[mat]);
  return <mesh material={mat} frustumCulled={false} renderOrder={-100} raycast={ignoreRay}>
    <planeGeometry args={[2,2]}/>
  </mesh>;
}

function Dots({motion,l,shared,tuning,modeMix}:{motion:MutableRefObject<Motion>;l:Layout;shared:Shared;tuning:DotTuning;modeMix:MutableRefObject<number>}) {
  const geometry=useMemo(()=>{
    // The dot lattice remains independent of the photo-count slider.
    const depthSteps=Math.max(6,Math.ceil(l.span/tuning.ringSpacing));
    const count=2*depthSteps*tuning.dotsPerRing;
    const positions=new Float32Array(count*3),sides=new Float32Array(count);
    const upperArc=new Float32Array(count);
    let index=0;
    for(const side of [-1,1])for(let ring=0;ring<depthSteps;ring++)for(let dot=0;dot<tuning.dotsPerRing;dot++) {
      const angle=dot/tuning.dotsPerRing*Math.PI*2;
      positions[index*3]=Math.cos(angle)*tuning.radius*(1-tuning.horizontalSquash);
      positions[index*3+1]=Math.sin(angle)*tuning.radius*(2.96/2.26)*(1-tuning.verticalSquash);
      positions[index*3+2]=ring*l.span/depthSteps;
      sides[index]=side;
      // The upper 240-degree arc glows at night; the bottom third stays day-style.
      upperArc[index]=Math.sin(angle)>=-0.5?1:0;
      index++;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(positions,3));
    g.setAttribute('aSide',new THREE.BufferAttribute(sides,1));
    g.setAttribute('aUpperArc',new THREE.BufferAttribute(upperArc,1));
    return g;
  },[l.span,tuning.ringSpacing,tuning.dotsPerRing,tuning.radius,tuning.verticalSquash,tuning.horizontalSquash]);
  const materials=useMemo(()=>{
    const vertexShader=`attribute float aSide,aUpperArc;
      uniform float uProgress,uAxisOffset,uViewSide,uSpan,uNear,uIntake,uFocal,uFadeStart,uFadeEnd;
      uniform float uDotSize,uGlowSize,uIsHalo,uDark;
      uniform float uBlockDepth,uBlockRowY;
      uniform vec3 uBlockHalfSize;
      varying float vFade,vFarSoftness,vNightGlow;
      void main(){
        vFade=0.0;
        vFarSoftness=0.0;
        vNightGlow=aUpperArc*uDark;
        if(aSide!=uViewSide){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=1.0;return;}
        float raw=uIntake+position.z+aSide*uProgress;
        float depth=raw+ceil((uNear-raw)/uSpan)*uSpan;
        vec3 worldPosition=vec3(position.x+aSide*uAxisOffset,position.y,-depth);
        vec4 v=modelViewMatrix*vec4(worldPosition,1.0);
        // Spread fading and night softening across the final four fifths.
        float farProgress=clamp((-v.z-uFadeStart)/max(0.001,uFadeEnd-uFadeStart),0.0,1.0);
        // Alpha reaches exactly zero at the same far endpoint as the photos.
        float farFade=1.0-farProgress;
        vFarSoftness=farProgress*vNightGlow;
        // Only fade near the two compression volumes, not the entire near ring.
        vec3 blockDistance=max(vec3(abs(worldPosition.x),
          abs(abs(worldPosition.y)-uBlockRowY),abs(depth-uBlockDepth))-uBlockHalfSize,vec3(0.0));
        float intakeFade=smoothstep(0.0,0.20,length(blockDistance));
        vFade=farFade*intakeFade*smoothstep(0.08,0.5,-v.z);
        gl_Position=projectionMatrix*v;
        float coreSize=clamp(uFocal*0.018/max(0.1,-v.z),1.0,3.5)*uDotSize;
        // Core size is identical by day and night; only the separate halo expands.
        gl_PointSize=clamp(coreSize*(uIsHalo>0.5?uGlowSize*(1.0+1.2*vFarSoftness):1.0),1.0,14.0);
      }`;
    const fragmentShader=`${lightGLSL}
      uniform float uIsHalo,uGlowBrightness;
      varying float vFade,vFarSoftness,vNightGlow;
      void main(){
        float d=length(gl_PointCoord-0.5);
        if(d>0.5)discard;
        float farDim=1.0-0.85*vFarSoftness;
        if(uIsHalo>0.5){
          float halo=exp(-mix(14.0,8.0,vFarSoftness)*d*d)*(1.0-smoothstep(0.36-0.16*vFarSoftness,0.5,d));
          // Compensate for the expanded blur area so distant halos do not accumulate brightness.
          float haloEnergy=farDim/pow(1.0+1.2*vFarSoftness,2.0);
          gl_FragColor=vec4(vec3(0.82),vFade*vNightGlow*uGlowBrightness*halo*0.42*haloEnergy);
        }else{
          // The lower night arc is black ink, not a grey luminous point.
          float glowGain=max(0.0,uGlowBrightness)/0.35;
          vec3 nightColor=vec3(min(1.0,(0.32+uNightBrightness+0.18*(1.0-d*2.0))*glowGain));
          vec3 plainColor=mix(vec3(0.25),vec3(0.0),uDark-vNightGlow);
          vec3 c=mix(plainColor,nightColor,vNightGlow);
          float edge=(1.0-smoothstep(0.38-0.26*vFarSoftness,0.5,d))*exp(-12.0*vFarSoftness*d*d);
          gl_FragColor=vec4(c,vFade*edge*mix(1.0,min(1.0,glowGain),vNightGlow)*farDim);
        }
        #include <colorspace_fragment>
      }`;
    const create=(halo:number)=>new THREE.ShaderMaterial({uniforms:{
      ...shared,uProgress:{value:0},uAxisOffset:{value:0},uViewSide:{value:-1},
      uSpan:{value:1},uNear:{value:-3},uIntake:{value:0},uFocal:{value:1},
      uBlockDepth:{value:0},uBlockRowY:{value:0},uBlockHalfSize:{value:new THREE.Vector3()},
      uFadeStart:{value:8},uFadeEnd:{value:40},uDotSize:{value:1},
      uGlowSize:{value:2.2},uGlowBrightness:{value:0.35},uIsHalo:{value:halo},
    // The wall backing is a white surface, not a photo. Draw the points over
    // that backing; the stencil made by actual photos masks both dot passes.
    },vertexShader,fragmentShader,transparent:true,depthTest:false,depthWrite:false,
    blending:halo?THREE.AdditiveBlending:THREE.NormalBlending,toneMapped:false,
    stencilWrite:true,stencilRef:1,stencilFunc:THREE.NotEqualStencilFunc});
    return {core:create(0),halo:create(1)};
  },[shared]);
  useFrame(({gl})=>{
    for(const material of [materials.core,materials.halo]){
      material.uniforms.uProgress.value=motion.current.progress;
      material.uniforms.uAxisOffset.value=l.axisOffset*Math.pow(1-modeMix.current,1.5);
      material.uniforms.uIntake.value=l.intake;
      material.uniforms.uBlockDepth.value=l.blockDepth;
      material.uniforms.uBlockRowY.value=l.blockRowY;
      material.uniforms.uBlockHalfSize.value.set(l.blockWidth/2,l.blockHeight/2,SPACE.thickness/2);
      material.uniforms.uFocal.value=l.focal*gl.getPixelRatio();
      material.uniforms.uSpan.value=l.span;material.uniforms.uNear.value=l.nearDepth;
      // Begin at one fifth, finish at the photo endpoint without changing near distance.
      material.uniforms.uFadeStart.value=l.nearDepth+l.span/5;
      material.uniforms.uFadeEnd.value=l.farDepth;
      material.uniforms.uDotSize.value=tuning.size;
      material.uniforms.uGlowSize.value=tuning.glowSize;
      material.uniforms.uGlowBrightness.value=tuning.glowBrightness;
    }
  });
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useEffect(()=>()=>{materials.core.dispose();materials.halo.dispose();},[materials]);
  return <>
    <points geometry={geometry} material={materials.halo} renderOrder={-1} frustumCulled={false} raycast={ignoreRay}
      onBeforeRender={(_gl,_scene,c)=>{materials.halo.uniforms.uViewSide.value=c.userData.viewSide;}}/>
    <points geometry={geometry} material={materials.core} frustumCulled={false} raycast={ignoreRay}
      onBeforeRender={(_gl,_scene,c)=>{materials.core.uniforms.uViewSide.value=c.userData.viewSide;}}/>
  </>;
}

export default function World({archive,motion,pane,views,tuning,dotTuning,singleTuning,tunnelMode,onOpen,onIndex,onAnomaly}:{archive:Archive;
  motion:MutableRefObject<Motion>;pane:RefObject<HTMLElement|null>;
  views:Views;tuning:Tuning;dotTuning:DotTuning;tunnelMode:'dual'|'single';
  singleTuning:SingleTuning;
  onOpen:(entry:Case,x:number,y:number)=>void;
  onIndex:(entry:Case,anchor:StripAnchor)=>void;
  onAnomaly:(items:ArchiveDestination[],anchor:PortalAnchor)=>void;
}) {
  const {size,gl,scene,camera}=useThree();
  const shared=useMemo<Shared>(()=>({uDark:{value:1},uLamp:{value:1},uNightBrightness:{value:0.08},
    uPointer:{value:new THREE.Vector2(.25,.5)},uResolution:{value:new THREE.Vector2(1,1)},uRadius:{value:90}}),[]);
  const reportAt=useRef(0);const frames=useRef<number[]>([]);
  const modeMix=useRef(tunnelMode==='single'?1:0);
  const rightProgress=useRef(motion.current.progress);
  const horizontalPhase=useRef(0);
  const lastProgress=useRef(motion.current.progress);
  const modeTarget=useRef(tunnelMode==='single'?1:0);modeTarget.current=tunnelMode==='single'?1:0;
  const l=useMemo(()=>({...layout(size.width,size.height,tuning),single:singleTuning}),[size.width,size.height,tuning,singleTuning]);
  const basePlan=useMemo(()=>makeTracks(archive.entries,l),[archive.entries,l]);
  // Keep a fixed cropped single-tunnel journey. Only a dual-mode visit outside
  // its range starts a new anchor; ordinary travel never recycles its rows.
  const [denseOrigin,setDenseOrigin]=useState<number|null>(()=>
    tunnelMode==='single'?(motion.current.singleOrigin??motion.current.progress):null);
  const [denseMounted,setDenseMounted]=useState(tunnelMode==='single');
  useEffect(()=>{
    if(tunnelMode==='single'){
      setDenseOrigin(previous=>previous===null ||
        motion.current.progress<finiteSingleRange(previous,l).start ||
        motion.current.progress>finiteSingleRange(previous,l).cameraEnd
        ?Math.floor(motion.current.progress/l.spacing)*l.spacing:previous);
      setDenseMounted(true);return;
    }
    const timer=setTimeout(()=>setDenseMounted(false),1400);
    return()=>clearTimeout(timer);
  },[tunnelMode]);
  const baseDensePlan=useMemo(()=>denseMounted&&denseOrigin!==null
    ?makeDenseTracks(archive.entries,l,denseOrigin):[],[archive.entries,l,denseMounted,denseOrigin]);
  const baseFiniteTail=useMemo(()=>denseMounted&&denseOrigin!==null
    ?makeFiniteTail(basePlan.tracks,denseOrigin,l):[],[basePlan,denseOrigin,l,denseMounted]);
  const journey=useMemo(()=>denseOrigin===null?null:orderJourney(basePlan.tracks,baseDensePlan,baseFiniteTail,archive.entries,denseOrigin,l),
    [basePlan,baseDensePlan,baseFiniteTail,archive.entries,denseOrigin,l]);
  const plan=useMemo(()=>({...basePlan,tracks:journey?.normal??basePlan.tracks}),[basePlan,journey]);
  const densePlan=journey?.dense??baseDensePlan;
  const finiteTail=journey?.tail??baseFiniteTail;
  const sites=useMemo(()=>denseOrigin===null?[]:anomalySites(denseOrigin,l),[denseOrigin,l]);
  motion.current.openArchiveSpace=anchor=>{
    if(motion.current.paused)return;
    onAnomaly(archiveDestinations(tunnelMode==='single'?[...plan.tracks,...densePlan,...finiteTail]:plan.tracks,
      l,denseOrigin,tunnelMode,motion.current.progress,rightProgress.current),anchor);
  };
  const enterAnomaly=(siteId:string)=>{
    if(motion.current.paused||motion.current.mapDragging||motion.current.dragging)return;
    const rect=gl.domElement.getBoundingClientRect();
    const anchor:PortalAnchor={x:rect.left+rect.width/2,y:rect.top+rect.height/2,width:72,height:32,
      viewportWidth:window.innerWidth,viewportHeight:window.innerHeight};
    scene.updateMatrixWorld(true);
    scene.traverse(object=>{
      if(object.userData.anomalyId!==siteId)return;
      const right=object.userData.viewSide===1&&modeMix.current<.5;
      const view=right?views.right:views.left,viewWidth=l.viewWidth*(right?1-modeMix.current:1+modeMix.current);
      const xs:number[]=[],ys:number[]=[];
      for(const x of [-.5,.5])for(const y of [-.5,.5]){
        const corner=object.localToWorld(new THREE.Vector3(x*object.userData.portalWidth,y*object.userData.portalHeight,0)).project(view);
        xs.push(rect.left+(right?l.viewWidth:0)+(corner.x+1)*viewWidth/2);ys.push(rect.top+(1-corner.y)*rect.height/2);
      }
      anchor.x=(Math.min(...xs)+Math.max(...xs))/2;anchor.y=(Math.min(...ys)+Math.max(...ys))/2;
      anchor.width=Math.max(1,Math.max(...xs)-Math.min(...xs));anchor.height=Math.max(1,Math.max(...ys)-Math.min(...ys));
      const direction=object.getWorldPosition(new THREE.Vector3()).sub(view.position),distance=direction.length();
      anchor.approach={direction:direction.normalize().toArray() as [number,number,number],distance:Math.min(1.2,distance*.18)};
    });
    onAnomaly(archiveDestinations(tunnelMode==='single'?[...plan.tracks,...densePlan,...finiteTail]:plan.tracks,
      l,denseOrigin,tunnelMode,motion.current.progress,rightProgress.current),anchor);
  };
  const [resolvedAssets,setResolvedAssets]=useState<Set<string>>(()=>new Set());
  const assetReady=useCallback((id:string)=>{
    setResolvedAssets(previous=>previous.has(id)?previous:new Set(previous).add(id));
  },[]);
  const sceneReady=plan.tracks.every(track=>resolvedAssets.has(track.entry.id));
  const hoverRay=useMemo(()=>new THREE.Raycaster(),[]);
  motion.current.activateAnomaly=(siteId,clientX,clientY)=>{
    scene.updateMatrixWorld(true);
    pointerRay(clientX,clientY,gl.domElement.getBoundingClientRect(),views,hoverRay);
    const hits=hoverRay.intersectObjects(scene.children,true);
    const rift=hits.find(hit=>hit.object.userData.anomalyId===siteId);
    const photo=hits.find(hit=>hit.object.parent?.userData.caseId);
    if(!rift||(photo&&photo.distance<rift.distance-.02))return;
    enterAnomaly(siteId);
  };
  const hoveredGroup=useRef<THREE.Group|null>(null);
  const hoverVectors=useMemo(()=>({normal:new THREE.Vector3(),offset:new THREE.Vector3(),point:new THREE.Vector3(),inverse:new THREE.Quaternion()}),[]);
  useLayoutEffect(()=>{resizeViews(views,l,size.height);},[views,l,size.height]);
  useFrame(({clock},dt)=>{
    const delta=Math.min(dt,0.05), state=motion.current;
    modeMix.current=THREE.MathUtils.damp(modeMix.current,modeTarget.current,4.5,delta);
    if(Math.abs(modeMix.current-modeTarget.current)<.001)modeMix.current=modeTarget.current;
    views.left.position.x=-l.axisOffset*(1-modeMix.current);
    views.right.position.x=l.axisOffset*(1-modeMix.current);
    for(const view of [views.left,views.right]){
      view.position.y=0;view.position.z=0;
      if(state.entryFlight&&state.entryFlight.progress<1){
        const f=state.entryFlight,d=f.distance*f.progress;
        view.position.x+=f.direction[0]*d;view.position.y=f.direction[1]*d;view.position.z=f.direction[2]*d;
      }
    }
    views.left.userData.modeMix=modeMix.current;
    // Show the approaching right wall from the start of the merge, instead
    // of leaving its place blank until the viewport is already nearly single.
    if(modeMix.current>.02)views.left.layers.enable(2);else views.left.layers.disable(2);
    const finiteBounds=tunnelMode==='single'&&denseOrigin!==null&&modeMix.current>.001
      ?finiteSingleRange(denseOrigin,l):null;
    state.singleRange=finiteBounds;
    state.singleOrigin=denseOrigin;
    if(finiteBounds)clampFiniteMotion(state,finiteBounds);
    if(!state.paused&&!state.mapDragging) {
      if(sceneReady&&!state.dragging&&!state.seekHold) {
        // Advance the shared world progress at a frame-rate-independent speed.
        // Its existing mirrored lanes move left inward and right outward.
        // Keep the established 1.18 reference motion unchanged. Above that
        // point, progressively add real world-space speed so the upper end of
        // the F2 slider is visibly faster instead of only showing a larger
        // number. At 3.00 this resolves to 9 world units per second.
        const fastRange=Math.max(0,
          (tuning.autoSpeed-1.18)/
          (TUNING_LIMITS.autoSpeed.max-1.18));
        const effectiveAutoSpeed=tuning.autoSpeed+6*fastRange*fastRange;
        const autoStep=finiteBounds?Math.min(effectiveAutoSpeed*delta,
          Math.max(0,finiteBounds.cameraEnd-Math.max(state.progress,state.target))):effectiveAutoSpeed*delta;
        state.progress+=autoStep;
        state.target+=autoStep;
      }
      state.progress=THREE.MathUtils.damp(state.progress,state.target,SPACE.smoothing,delta);
    }
    if(finiteBounds)clampFiniteMotion(state,finiteBounds);
    // In the paired layout the right tunnel runs in the opposite direction.
    // As the spaces join, reverse that lane's progress continuously so all
    // four walls travel together without resetting the current station.
    rightProgress.current+=(state.progress-lastProgress.current)*(1-2*modeMix.current);
    lastProgress.current=state.progress;
    if(modeMix.current>.001){
      // All four faces use the same depth station in a single tunnel. Select
      // the nearest equivalent right-lane phase so switching never jumps.
      const base=-state.progress-1.1*l.spacing;
      const nearest=base+Math.round((rightProgress.current+horizontalPhase.current-base)/l.spacing)*l.spacing;
      horizontalPhase.current=THREE.MathUtils.damp(horizontalPhase.current,nearest-rightProgress.current,7,delta);
    } else horizontalPhase.current=0;
    const leftWidth=l.viewWidth*(1+modeMix.current);
    const rightWidth=l.viewWidth*(1-modeMix.current);
    for(const [view,width] of [[views.left,leftWidth],[views.right,rightWidth]] as const){
      const aspect=Math.max(.001,width/size.height);
      if(Math.abs(view.aspect-aspect)>1e-5){view.aspect=aspect;view.updateProjectionMatrix();}
    }
    if(tunnelMode==='single'||SPACE.cameraRotationEnabled) {
      camera.rotation.y=THREE.MathUtils.damp(camera.rotation.y,state.yaw,7.2,delta);
      camera.rotation.x=THREE.MathUtils.damp(camera.rotation.x,state.pitch,7.2,delta);
    } else {
      state.yaw=0;state.pitch=0;
      camera.rotation.y=THREE.MathUtils.damp(camera.rotation.y,0,7.2,delta);
      camera.rotation.x=THREE.MathUtils.damp(camera.rotation.x,0,7.2,delta);
      if(Math.abs(camera.rotation.x)+Math.abs(camera.rotation.y)<.0001)camera.rotation.set(0,0,0,'YXZ');
    }
    views.right.quaternion.copy(views.left.quaternion);
    views.left.updateMatrixWorld();views.right.updateMatrixWorld();
    shared.uDark.value=THREE.MathUtils.damp(shared.uDark.value,state.dark?1:0,10,delta);
    shared.uLamp.value=THREE.MathUtils.damp(shared.uLamp.value,state.dark&&state.lamp?1:0,10,delta);
    shared.uNightBrightness.value=dotTuning.nightBrightness;
    const ratio=gl.getPixelRatio();shared.uResolution.value.set(size.width*ratio,size.height*ratio);
    shared.uPointer.value.set(state.pointerX/size.width,1-state.pointerY/size.height);
    shared.uRadius.value=90*ratio;
    frames.current.push(dt*1000);if(frames.current.length>180)frames.current.shift();
    if(clock.elapsedTime-reportAt.current>.25 && pane.current) {
      reportAt.current=clock.elapsedTime;
      const counts={wall:0,fold:0,compressed:0,release:0,return:0};
      const ids:string[]=[];let denseVisible=0;const picks:{id:string;phase:string;slot:number;x:number;y:number}[]=[];
      const widths:number[]=[];
      const p=new THREE.Vector3();
      const entrances:Record<string,unknown>[]=[];
      scene.traverse(o=>{
        if(o.userData.anomaly){
          const right=o.userData.viewSide===1&&modeMix.current<.5;
          o.getWorldPosition(p);p.project(right?views.right:views.left);
          pane.current!.dataset.anomaly=JSON.stringify({x:(right?l.viewWidth:0)+(p.x+1)*l.viewWidth*(right?1-modeMix.current:1+modeMix.current)/2,
            y:(1-p.y)*size.height/2,id:o.parent?.parent?.userData.caseId,...o.userData.anomalyState});
          entrances.push({...o.parent?.userData.anomalyState,visible:o.parent?.visible,
            x:(p.x+1)*size.width/2,y:(1-p.y)*size.height/2});
        }
        if(o.userData.caseId && o.visible){
        if(o.userData.dense)denseVisible++;
        ids.push(o.userData.caseId);counts[o.userData.phase as keyof typeof counts]++;
        if(o.userData.textureSize)widths.push(o.userData.textureSize[0]);
        for(const [view,c] of [[0,views.left],[1,views.right]] as const) {
          if(!c.layers.test(o.layers))continue;
          o.getWorldPosition(p);p.project(c);
          if(Math.abs(p.x)<1 && Math.abs(p.y)<1 && p.z>-1 && p.z<1) picks.push({id:o.userData.caseId,phase:o.userData.phase,slot:o.userData.slot,x:view*l.viewWidth+(p.x+1)*l.viewWidth/2,y:(1-p.y)*size.height/2});
        }
      }});
      pane.current.dataset.anomalies=JSON.stringify(entrances);
      pane.current.dataset.spaceState=JSON.stringify({progress:state.progress,
        yaw:camera.rotation.y,pitch:camera.rotation.x,counts,total:plan.tracks.length,modeMix:modeMix.current,
        cycle:{scheme:'adjustable-v1-square-ring',...ringWindow(l),rings:plan.rings},
        unique:new Set(ids).size,visible:ids.length,denseVisible,finite:finiteBounds,singleTuning,
        block:{depth:l.blockDepth,height:l.blockHeight,rowY:l.blockRowY,width:l.blockWidth,radius:l.radius},
        cameraRotationEnabled:tunnelMode==='single'||SPACE.cameraRotationEnabled,
        axes:{left:[-l.axisOffset,0,-1],right:[l.axisOffset,0,-1],parallel:true},
        cameras:{left:views.left.position.toArray(),right:views.right.position.toArray(),
          rotationMatch:views.left.quaternion.equals(views.right.quaternion)},
        frameMs:frames.current.reduce((s,n)=>s+n,0)/frames.current.length,
        hoveredId:state.hoveredId,textureWidth:SPACE.textureWidth,fov:l.fov,
        tuning:{...tuning,layers:plan.rings,spacing:l.spacing,farDepth:l.farDepth},
        textureStats:{loaded:widths.length,maxWidth:Math.max(0,...widths)},
        renderer:{contextLost:gl.getContext().isContextLost(),textures:gl.info.memory.textures},
        picks});
    }
  },-1);
  // A single scene, two genuine perspective cameras, one RAF and one progress.
  // Scissor only divides the two observation windows; ordinary depth testing
  // still handles the photos, compressed solids and their mutual occlusion.
  useFrame(()=>{
    // Pick against this frame's actual geometry, after all mesh transforms.
    // The same CSS-coordinate camera/ray mapping is used for hover and click.
    const state=motion.current;
    if(state.spaceOpen&&!state.entryFlight)return;
    scene.updateMatrixWorld(true);
    const targets:NonNullable<Motion['anomalyTargets']>=[];
    if(modeMix.current>.96){
      const rect=gl.domElement.getBoundingClientRect();
      scene.traverse(object=>{
        if(!object.userData.anomaly||!object.parent?.visible)return;
        const centre=object.getWorldPosition(new THREE.Vector3()).project(views.left);
        if(centre.z< -1||centre.z>1)return;
        const edge=object.localToWorld(new THREE.Vector3(WALL_ANOMALY.planeSize*.35,0,0)).project(views.left);
        targets.push({id:object.userData.anomalyId,x:rect.left+(centre.x+1)*rect.width/2,
          y:rect.top+(1-centre.y)*rect.height/2,
          radius:Math.max(12,Math.abs(edge.x-centre.x)*rect.width/2)});
      });
    }
    state.anomalyTargets=targets;
    if(state.pointerInside&&!state.dragging&&!state.mapDragging&&!state.paused) {
      pointerRay(state.pointerClientX,state.pointerClientY,gl.domElement.getBoundingClientRect(),views,hoverRay);
      const previous=hoveredGroup.current;
      const intersections=hoverRay.intersectObjects(scene.children,true);
      const rift=intersections.find(item=>item.object.userData.anomaly);
      const hits=intersections.filter(item=>item.object.parent?.userData.caseId&&
        (!rift||item.distance<rift.distance-.02));
      // The opened sheet is rendered over nearby panels, so its visible
      // footprint must also win hit testing outside its resting footprint.
      const hit=hits.find(item=>item.object.userData.activeExpandedPhoto)
        ?? hits.find(item=>item.object.userData.expandedPhoto)
        ?? hits[0];
      let owner=hit?.object.parent;
      // Once an opened sheet covers this ray, its actual visible surface owns
      // the pointer; neither a panel behind it nor the old resting footprint
      // may replace that hit.
      if(!rift&&!hit?.object.userData.expandedPhoto && previous?.parent && previous.visible && previous.userData.phase==='wall') {
        const basePosition=previous.userData.hoverBasePosition as THREE.Vector3;
        const baseRotation=previous.userData.hoverBaseRotation as THREE.Quaternion;
        const {normal,offset,point,inverse}=hoverVectors;
        normal.set(0,0,1).applyQuaternion(baseRotation);
        const denominator=normal.dot(hoverRay.ray.direction);
        if(Math.abs(denominator)>1e-6) {
          const distance=normal.dot(offset.copy(basePosition).sub(hoverRay.ray.origin))/denominator;
          if(distance>=hoverRay.near && distance<=hoverRay.far && (!hit || hit.distance>=distance-0.02 || owner===previous)) {
            point.copy(hoverRay.ray.direction).multiplyScalar(distance).add(hoverRay.ray.origin).sub(basePosition);
            inverse.copy(baseRotation).invert();point.applyQuaternion(inverse);
            if(Math.abs(point.x)<=previous.userData.hoverBaseWidth/2+0.04 &&
               Math.abs(point.y)<=previous.userData.hoverBaseHeight/2+0.04) owner=previous;
          }
        }
      }
      const id=owner?.userData.caseId??null;
      const instanceId=owner?.userData.instanceId??null;
      state.hoveredId=id;state.hoveredInstanceId=instanceId;
      hoveredGroup.current=owner instanceof THREE.Group?owner:null;
    } else {state.hoveredId=null;state.hoveredInstanceId=null;hoveredGroup.current=null;}
    const autoClear=gl.autoClear;gl.autoClear=false;
    gl.setScissorTest(false);gl.setViewport(0,0,size.width,size.height);gl.clear();
    gl.setScissorTest(true);
    for(const [view,c] of [[0,views.left],[1,views.right]] as const) {
      const width=Math.max(1,Math.round(l.viewWidth*(view===0?1+modeMix.current:1-modeMix.current)));
      if(view===1&&modeMix.current>=.999)continue;
      gl.setViewport(view*l.viewWidth,0,width,size.height);
      gl.setScissor(view*l.viewWidth,0,width,size.height);
      gl.render(scene,c);
    }
    gl.setScissorTest(false);gl.setViewport(0,0,size.width,size.height);gl.autoClear=autoClear;
    // Cache one restored main-tunnel frame after the portal fills the screen.
    // Exiting the archive therefore returns to the exact original camera.
    if(state.spaceOpen&&state.entryFlight&&state.entryFlight.progress>=1)state.entryFlight=undefined;
  },1);
  return <>
    <Background shared={shared}/><InnerWallBacks shared={shared} l={l} modeMix={modeMix}/>
    <Dots motion={motion} l={l} shared={shared} tuning={dotTuning} modeMix={modeMix}/>
    <ScaleSigns motion={motion} l={l} modeMix={modeMix} origin={denseOrigin}/>
    {sites.map(site=><WallAnomaly key={site.id} site={site} motion={motion} l={l} modeMix={modeMix} views={views}
      origin={denseOrigin} rightProgress={rightProgress} onEnter={enterAnomaly}/>)}
    {plan.tracks.map(track=><CaseMesh key={`${track.transfer?'transport':track.side}:${track.slot}:${track.index}`} track={track} rings={plan.rings}
      motion={motion} shared={shared} views={views} l={l} modeMix={modeMix} rightProgress={rightProgress} denseOrigin={denseOrigin}
      horizontalPhase={horizontalPhase} onAssetReady={assetReady} onOpen={onOpen} onIndex={onIndex}/>)}
    {densePlan.map(track=><CaseMesh key={`dense:${track.slot}:${track.denseOrder}`} track={track} rings={plan.rings}
      motion={motion} shared={shared} views={views} l={l} modeMix={modeMix} rightProgress={rightProgress} denseOrigin={denseOrigin}
      horizontalPhase={horizontalPhase} onAssetReady={assetReady} onOpen={onOpen} onIndex={onIndex}/>)}
    {finiteTail.map(track=><CaseMesh key={`finite:${track.side}:${track.slot}:${track.index}`} track={track} rings={plan.rings}
      motion={motion} shared={shared} views={views} l={l} modeMix={modeMix} rightProgress={rightProgress} denseOrigin={denseOrigin}
      horizontalPhase={horizontalPhase} onAssetReady={assetReady} onOpen={onOpen} onIndex={onIndex}/>)}
    <SceneReady ready={sceneReady} movingScene/>
  </>;
}
