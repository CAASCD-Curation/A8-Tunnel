'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { SPACE, layout, makeTracks, sheetVertex, type Archive, type Case, type Track } from './model-square';
import { pictures, type Pictures } from './textures-square';
import { resizeViews, pointerRay, type Views } from './views';
import { poseV1Cycle as pose, ringWindow, innerWallBack } from './v1-cycle-square';

export type Motion = { progress: number; target: number; yaw: number; pitch: number;
  dragging: boolean; paused: boolean; pointerX: number; pointerY: number;
  pointerClientX:number;pointerClientY:number;pointerInside:boolean;hoveredId:string|null;hoveredInstanceId:string|null;
  dark: boolean; lamp: boolean };
type Shared = {
  uDark:{value:number}; uLamp:{value:number}; uPointer:{value:THREE.Vector2};
  uResolution:{value:THREE.Vector2}; uRadius:{value:number};
};
const lightGLSL=`
uniform float uDark, uLamp, uRadius;
uniform vec2 uPointer, uResolution;
float beam() {
  vec2 px=gl_FragCoord.xy/uResolution;
  float d=length((px-uPointer)*uResolution)/uRadius;
  return (1.0-smoothstep(0.58,1.0,d))*uLamp;
}
vec3 illuminate(vec3 c) { return c*mix(1.0,0.08+0.9*beam(),uDark); }
`;
const imageFragment=`${lightGLSL}
uniform sampler2D uColor, uLabel, uStripColor;
uniform float uHover, uSquash, uLabelFraction;
varying vec2 vUv;
void main() {
  vec3 source=texture2D(uColor,vUv).rgb;
  vec3 tile=mix(vec3(dot(source,vec3(0.2126,0.7152,0.0722))),source,uHover);
  vec3 compressed=texture2D(uStripColor,vUv).rgb;
  vec3 strip=mix(vec3(dot(compressed,vec3(0.2126,0.7152,0.0722))),compressed,uHover);
  if(vUv.y>1.0-uLabelFraction) {
    vec4 label=texture2D(uLabel,vec2(vUv.x,(vUv.y-1.0+uLabelFraction)/uLabelFraction));
    tile=mix(tile,label.rgb,label.a);
  }
  gl_FragColor=vec4(illuminate(mix(tile,strip,uSquash)),1.0);
  #include <colorspace_fragment>
}`;
const imageVertex=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const ignoreRay:THREE.Mesh['raycast']=()=>{};
function shader(shared:Shared) {
  return new THREE.ShaderMaterial({ uniforms:{...shared,
    uColor:{value:null},uLabel:{value:null},uStripColor:{value:null},uLabelFraction:{value:0.1},
    uHover:{value:0},uSquash:{value:0}}, vertexShader:imageVertex,fragmentShader:imageFragment,
    side:THREE.DoubleSide,depthWrite:true,depthTest:true,toneMapped:false });
}

function CaseMesh({track,rings,motion,shared,onOpen}: {
  track:Track;rings:number;motion:MutableRefObject<Motion>;shared:Shared;
  onOpen:(entry:Case,x:number,y:number)=>void;
}) {
  const {size,camera,gl}=useThree(); const group=useRef<THREE.Group>(null);
  const face=useRef<THREE.Mesh>(null); const box=useRef<THREE.Mesh>(null);
  const amount=useRef(0), phase=useRef('wall');
  const instanceId=`${track.transfer?'transport':track.side}:${track.slot}:${track.index}`;
  const anchor=useMemo(()=>new THREE.Vector3(),[]),baseAnchor=useMemo(()=>new THREE.Vector3(),[]);
  const lastShape=useRef('');
  const [maps,setMaps]=useState<Pictures|null>(null);
  const material=useMemo(()=>shader(shared),[shared]);
  const sideMaterial=useMemo(()=>new THREE.ShaderMaterial({uniforms:{...shared},
    vertexShader:imageVertex,fragmentShader:`${lightGLSL} void main(){gl_FragColor=vec4(illuminate(vec3(0.28)),1.0);#include <colorspace_fragment>}`.replace(';#include',';\n#include'),
    toneMapped:false}),[shared]);
  // Flat repeated stations need no curved subdivisions; transport sheets keep them.
  const geometry=useMemo(()=>new THREE.PlaneGeometry(1,1,track.transfer?128:1,1),[track.transfer]);
  const baseQuat=useRef(new THREE.Quaternion()), targetQuat=useRef(new THREE.Quaternion());
  const euler=useMemo(()=>new THREE.Euler(0,0,0,'YXZ'),[]);
  const l=useMemo(()=>layout(size.width,size.height),[size.width,size.height]);
  useEffect(()=>{let live=true;pictures(track.entry,track.slot>=4,gl.capabilities.getMaxAnisotropy()).then(m=>{if(live)setMaps(m);});return()=>{live=false;};},[track.entry,track.slot,gl]);
  useEffect(()=>{
    if(!maps)return;
    material.uniforms.uColor.value=maps.color;material.uniforms.uLabel.value=maps.label;
    material.uniforms.uStripColor.value=maps.stripColor;material.uniforms.uLabelFraction.value=maps.labelFraction;
  },[maps,material]);
  useEffect(()=>()=>{material.dispose();sideMaterial.dispose();geometry.dispose();},[material,sideMaterial,geometry]);
  useFrame((_,delta)=>{
    if(!group.current || !face.current || !box.current)return;
    const p=pose(track,motion.current.progress,rings,l); phase.current=p.phase;
    group.current.visible=p.visible && !!maps;
    const side=track.transfer?(p.x<0?-1:1):track.side;
    const layer=p.phase==='compressed'?3:side<0?1:2;
    group.current.layers.set(layer);face.current.layers.set(layer);box.current.layers.set(layer);
    amount.current=THREE.MathUtils.damp(amount.current,motion.current.hoveredInstanceId===instanceId&&!motion.current.dragging?1:0,8,delta);
    const a=amount.current;
    group.current.position.set(p.x,p.y,p.z);
    baseQuat.current.setFromEuler(euler.set(p.pitch,p.yaw,0));
    if(p.phase==='compressed') {
      group.current.quaternion.copy(baseQuat.current);
      group.current.position.y+=(track.slot===2?1:-1)*p.height*SPACE.pull*a;
    } else if(p.phase==='wall') {
      camera.getWorldQuaternion(targetQuat.current);
      group.current.quaternion.slerpQuaternions(baseQuat.current,targetQuat.current,a);
      // Rotate about the actual contact point. The image does not drift out
      // from under the pointer as its surface turns to face the camera.
      const hit=group.current.userData.hoverAnchor as THREE.Vector3|undefined;
      if(hit) {
        baseAnchor.copy(hit).applyQuaternion(baseQuat.current);
        anchor.copy(hit).applyQuaternion(group.current.quaternion);
        group.current.position.add(baseAnchor.sub(anchor));
      }
    } else if(p.curve) group.current.quaternion.identity();
    else group.current.quaternion.copy(baseQuat.current);
    face.current.visible=p.phase!=='compressed';box.current.visible=p.phase==='compressed';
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
    material.uniforms.uSquash.value=p.squash;
    material.uniforms.uHover.value=a;
    group.current.userData.caseId=track.entry.id;
    group.current.userData.instanceId=instanceId;
    group.current.userData.phase=p.phase;
    group.current.userData.slot=track.slot;
    group.current.userData.track=track.transfer?'transport':track.side<0?'left':'right';
    group.current.userData.height=p.height;
    group.current.userData.depth=-p.z;
    group.current.userData.width=p.width;
    group.current.userData.textureSize=maps?[maps.color.image.width,maps.color.image.height]:null;
  });
  const click=(e:ThreeEvent<MouseEvent>)=>{
    e.stopPropagation();if(motion.current.dragging || Math.abs(e.delta)>6)return;
    onOpen(track.entry,e.nativeEvent.clientX,e.nativeEvent.clientY);
  };
  return <group ref={group}>
    <mesh ref={face} geometry={geometry} material={material}
      raycast={(ray,hits)=>{if(face.current?.visible&&group.current?.visible)THREE.Mesh.prototype.raycast.call(face.current,ray,hits);}}
      onClick={click}/>
    <mesh ref={box} material={[sideMaterial,sideMaterial,sideMaterial,sideMaterial,material,material]}
      raycast={(ray,hits)=>{if(box.current?.visible&&group.current?.visible)THREE.Mesh.prototype.raycast.call(box.current,ray,hits);}}
      onClick={click}>
      <boxGeometry args={[1,1,1]}/>
    </mesh>
  </group>;
}


function InnerWallBacks({shared,l}:{shared:Shared;l:ReturnType<typeof layout>}) {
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
    return <mesh key={side} material={material} onUpdate={mesh=>mesh.layers.set(side<0?1:2)}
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

function Dots({motion,rings,shared}:{motion:MutableRefObject<Motion>;rings:number;shared:Shared}) {
  const {size}=useThree();const l=useMemo(()=>layout(size.width,size.height),[size.width,size.height]);
  const geometry=useMemo(()=>{
    const values:number[]=[];
    for(const side of [-1,1])for(let ring=0;ring<rings*3;ring++)for(let dot=0;dot<64;dot++) {
      const a=dot/64*Math.PI*2;values.push(Math.cos(a)*2.26,Math.sin(a)*2.96,ring*SPACE.ringSpacing/3,side);
    }
    const g=new THREE.BufferGeometry();const positions=new Float32Array(values.length/4*3), sides=new Float32Array(values.length/4);
    for(let i=0;i<sides.length;i++){positions.set(values.slice(i*4,i*4+3),i*3);sides[i]=values[i*4+3];}
    g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setAttribute('aSide',new THREE.BufferAttribute(sides,1));return g;
  },[rings]);
  const material=useMemo(()=>new THREE.ShaderMaterial({uniforms:{...shared,uProgress:{value:0},uAxisOffset:{value:0},uViewSide:{value:-1},uSpan:{value:ringWindow(rings).span},uNear:{value:ringWindow(rings).near},uIntake:{value:0},uFocal:{value:1}},
    vertexShader:`attribute float aSide;uniform float uProgress,uAxisOffset,uViewSide,uSpan,uNear,uIntake,uFocal;
      void main(){if(aSide!=uViewSide){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=1.0;return;}
        float raw=uIntake+position.z+aSide*uProgress;
        float d=raw+ceil((uNear-raw)/uSpan)*uSpan;
        vec4 v=modelViewMatrix*vec4(position.x+aSide*uAxisOffset,position.y,-d,1.0);
        gl_Position=projectionMatrix*v;gl_PointSize=clamp(uFocal*0.018/max(0.1,-v.z),1.0,3.5);}`,
    fragmentShader:`${lightGLSL} void main(){float d=length(gl_PointCoord-0.5);if(d>0.5)discard;
      vec3 c=mix(vec3(0.25),vec3(0.2+0.15*(1.0-d*2.0)),uDark);
      gl_FragColor=vec4(c,1.0);\n#include <colorspace_fragment>\n}`,
    depthWrite:false,toneMapped:false}),[rings,shared]);
  useFrame(({gl})=>{
    material.uniforms.uProgress.value=motion.current.progress;material.uniforms.uAxisOffset.value=l.axisOffset;
    material.uniforms.uIntake.value=l.intake;material.uniforms.uFocal.value=l.focal*gl.getPixelRatio();
  });
  useEffect(()=>()=>{geometry.dispose();material.dispose();},[geometry,material]);
  return <points geometry={geometry} material={material} frustumCulled={false} raycast={()=>{}}
    onBeforeRender={(_gl,_scene,c)=>{material.uniforms.uViewSide.value=c.userData.viewSide;}}/>;
}

export default function World({archive,motion,pane,views,onOpen}:{archive:Archive;
  motion:MutableRefObject<Motion>;pane:RefObject<HTMLElement|null>;
  views:Views;
  onOpen:(entry:Case,x:number,y:number)=>void;
}) {
  const {size,gl,scene,camera}=useThree();
  const shared=useMemo<Shared>(()=>({uDark:{value:1},uLamp:{value:1},
    uPointer:{value:new THREE.Vector2(.25,.5)},uResolution:{value:new THREE.Vector2(1,1)},uRadius:{value:90}}),[]);
  const reportAt=useRef(0);const frames=useRef<number[]>([]);
  const l=useMemo(()=>layout(size.width,size.height),[size.width,size.height]);
  const plan=useMemo(()=>makeTracks(archive.entries,l),[archive.entries,l]);
  const hoverRay=useMemo(()=>new THREE.Raycaster(),[]);
  useLayoutEffect(()=>{resizeViews(views,l,size.height);},[views,l,size.height]);
  useFrame(({clock},dt)=>{
    const delta=Math.min(dt,0.05), state=motion.current;
    if(!state.paused)state.progress=THREE.MathUtils.damp(state.progress,state.target,SPACE.smoothing,delta);
    if(SPACE.cameraRotationEnabled) {
      camera.rotation.y=THREE.MathUtils.damp(camera.rotation.y,state.yaw,7.2,delta);
      camera.rotation.x=THREE.MathUtils.damp(camera.rotation.x,state.pitch,7.2,delta);
    } else {state.yaw=0;state.pitch=0;camera.rotation.set(0,0,0,'YXZ');}
    views.right.quaternion.copy(views.left.quaternion);
    views.left.updateMatrixWorld();views.right.updateMatrixWorld();
    shared.uDark.value=THREE.MathUtils.damp(shared.uDark.value,state.dark?1:0,10,delta);
    shared.uLamp.value=THREE.MathUtils.damp(shared.uLamp.value,state.dark&&state.lamp?1:0,10,delta);
    const ratio=gl.getPixelRatio();shared.uResolution.value.set(size.width*ratio,size.height*ratio);
    shared.uPointer.value.set(state.pointerX/size.width,1-state.pointerY/size.height);
    shared.uRadius.value=90*ratio;
    frames.current.push(dt*1000);if(frames.current.length>180)frames.current.shift();
    if(clock.elapsedTime-reportAt.current>.25 && pane.current) {
      reportAt.current=clock.elapsedTime;
      const counts={wall:0,fold:0,compressed:0,release:0,return:0};
      const ids:string[]=[];const picks:{id:string;phase:string;slot:number;x:number;y:number}[]=[];
      const widths:number[]=[];
      const p=new THREE.Vector3();
      scene.traverse(o=>{if(o.userData.caseId && o.visible){
        ids.push(o.userData.caseId);counts[o.userData.phase as keyof typeof counts]++;
        if(o.userData.textureSize)widths.push(o.userData.textureSize[0]);
        for(const [view,c] of [[0,views.left],[1,views.right]] as const) {
          if(!c.layers.test(o.layers))continue;
          o.getWorldPosition(p);p.project(c);
          if(Math.abs(p.x)<1 && Math.abs(p.y)<1 && p.z>-1 && p.z<1) picks.push({id:o.userData.caseId,phase:o.userData.phase,slot:o.userData.slot,x:view*l.viewWidth+(p.x+1)*l.viewWidth/2,y:(1-p.y)*size.height/2});
        }
      }});
      pane.current.dataset.spaceState=JSON.stringify({progress:state.progress,
        yaw:camera.rotation.y,pitch:camera.rotation.x,counts,total:plan.tracks.length,
        cycle:{scheme:'v1-extended-square-ring',...ringWindow(plan.rings),rings:plan.rings},
        unique:new Set(ids).size,visible:ids.length,block:{depth:l.blockDepth,height:l.blockHeight,rowY:l.blockRowY,width:l.blockWidth,radius:l.radius},
        cameraRotationEnabled:SPACE.cameraRotationEnabled,
        axes:{left:[-l.axisOffset,0,-1],right:[l.axisOffset,0,-1],parallel:true},
        cameras:{left:views.left.position.toArray(),right:views.right.position.toArray(),
          rotationMatch:views.left.quaternion.equals(views.right.quaternion)},
        frameMs:frames.current.reduce((s,n)=>s+n,0)/frames.current.length,
        hoveredId:state.hoveredId,textureWidth:SPACE.textureWidth,fov:SPACE.fov,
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
    scene.updateMatrixWorld(true);
    const state=motion.current;
    if(state.pointerInside&&!state.dragging&&!state.paused) {
      pointerRay(state.pointerClientX,state.pointerClientY,gl.domElement.getBoundingClientRect(),views,hoverRay);
      const hit=hoverRay.intersectObjects(scene.children,true)[0];
      const owner=hit?.object.parent;
      const id=owner?.userData.caseId??null;
      const instanceId=owner?.userData.instanceId??null;
      if(instanceId!==state.hoveredInstanceId&&owner&&hit)owner.userData.hoverAnchor=owner.worldToLocal(hit.point.clone());
      state.hoveredId=id;state.hoveredInstanceId=instanceId;
    } else {state.hoveredId=null;state.hoveredInstanceId=null;}
    const autoClear=gl.autoClear;gl.autoClear=false;
    gl.setScissorTest(false);gl.setViewport(0,0,size.width,size.height);gl.clear();
    gl.setScissorTest(true);
    for(const [view,c] of [[0,views.left],[1,views.right]] as const) {
      gl.setViewport(view*l.viewWidth,0,l.viewWidth,size.height);
      gl.setScissor(view*l.viewWidth,0,l.viewWidth,size.height);
      gl.render(scene,c);
    }
    gl.setScissorTest(false);gl.setViewport(0,0,size.width,size.height);gl.autoClear=autoClear;
  },1);
  return <>
    <Background shared={shared}/><InnerWallBacks shared={shared} l={l}/><Dots motion={motion} rings={plan.rings} shared={shared}/>
    {plan.tracks.map(track=><CaseMesh key={`${track.transfer?'transport':track.side}:${track.slot}:${track.index}`} track={track} rings={plan.rings}
      motion={motion} shared={shared} onOpen={onOpen}/>)}
  </>;
}
