import {useEffect,useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {Motion} from './WorldTuned';
import {FIFTH_SPACE} from './fifth-layout';
import {TIME_TUNNEL,TRAVEL_DISTANCE,travelAt,ease,type PortalAnchor,type TransitState} from './time-tunnel';

type Props={anchor:PortalAnchor;state:MutableRefObject<TransitState>;motion:MutableRefObject<Motion>;
  root:MutableRefObject<HTMLDivElement|null>;onArrived:()=>void;onCovered:()=>void};

export default function TimeTunnelTransit({anchor,state,motion,root,onArrived,onCovered}:Props){
  const {camera,size}=useThree();
  const mesh=useRef<THREE.InstancedMesh>(null),elapsedClock=useRef(0);
  const covered=useRef(false),diagnosticAt=useRef(0);
  const timing=useRef({frames:0,totalMs:0,maxMs:0,slowFrames:0});
  const done=useRef(false);
  const warmFrames=useRef(0);
  const startZ=FIFTH_SPACE.cameraZ+TRAVEL_DISTANCE;
  const ringZ=useMemo(()=>{
    const list=[startZ-TIME_TUNNEL.gateDistance];
    let z=startZ-TIME_TUNNEL.gateDistance-5;
    for(let i=1;z>=TIME_TUNNEL.lastRingZ;i++){
      list.push(z);z-=TIME_TUNNEL.ringSpacing*(1+.10*Math.sin(i*1.73));
    }
    return list;
  },[startZ]);
  const geometry=useMemo(()=>{
    const s=new THREE.Shape();s.moveTo(-.5,-.5);s.lineTo(.5,-.5);s.lineTo(.5,.5);s.lineTo(-.5,.5);s.closePath();
    const hole=new THREE.Path();hole.moveTo(-.493,-.493);hole.lineTo(-.493,.493);hole.lineTo(.493,.493);hole.lineTo(.493,-.493);hole.closePath();
    s.holes.push(hole);return new THREE.ShapeGeometry(s);
  },[]);
  const material=useMemo(()=>new THREE.MeshBasicMaterial({transparent:true,opacity:.88,side:THREE.DoubleSide,
    depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending}),[]);
  const palette=useMemo(()=>TIME_TUNNEL.colors.map(c=>new THREE.Color(c)),[]);
  const work=useMemo(()=>({dummy:new THREE.Object3D(),color:new THREE.Color(),corner:new THREE.Vector3()}),[]);
  useEffect(()=>()=>{geometry.dispose();material.dispose();},[geometry,material]);

  useFrame((_,dt)=>{
    if(done.current||!mesh.current||!root.current)return;
    // Present the prepared portal before advancing the clock. Shader setup
    // must not consume the visible entry portion of the journey.
    if(warmFrames.current++>=2){
      elapsedClock.current+=Math.min(dt,.05);
      const sample=timing.current;
      sample.frames++;sample.totalMs+=dt*1000;sample.maxMs=Math.max(sample.maxMs,dt*1000);
      if(dt>.05)sample.slowFrames++;
    }
    const elapsed=Math.min(TIME_TUNNEL.duration,elapsedClock.current),p=travelAt(elapsed);
    const z=startZ-p.distance;
    const tan=Math.tan(FIFTH_SPACE.fov*Math.PI/360),focal=size.height/(2*tan);
    const gateX=(anchor.x/anchor.viewportWidth-.5)*size.width/focal*TIME_TUNNEL.gateDistance;
    const gateY=(.5-anchor.y/anchor.viewportHeight)*size.height/focal*TIME_TUNNEL.gateDistance;
    const gateW=Math.max(48,anchor.width)*size.width/anchor.viewportWidth/focal*TIME_TUNNEL.gateDistance;
    const gateH=Math.max(26,anchor.height)*size.height/anchor.viewportHeight/focal*TIME_TUNNEL.gateDistance;
    const gateZ=ringZ[0],toGate=Math.min(1,p.distance/TIME_TUNNEL.gateDistance);
    const axis=ease((z-FIFTH_SPACE.cameraZ)/(gateZ-FIFTH_SPACE.cameraZ));
    const warp=ease((elapsed-.5)/.8)*(1-ease((elapsed-1.95)/.8));
    camera.position.set(p.distance<TIME_TUNNEL.gateDistance?gateX*ease(toGate):gateX*axis,
      p.distance<TIME_TUNNEL.gateDistance?gateY*ease(toGate):gateY*axis,z);
    camera.position.x+=warp*.045*Math.sin(elapsed*1.8);
    camera.position.y+=warp*.028*Math.sin(elapsed*1.3);
    camera.quaternion.identity();camera.updateMatrixWorld();

    // The portal aperture is the projection of the actual first 3D frame.
    // Its expansion reveals the moving scene and gradually covers the main
    // tunnel, without a fullscreen fade or a second arrival scene.
    const remaining=z-gateZ;
    if(remaining>.09){
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const sx of [-.5,.5])for(const sy of [-.5,.5]){
        work.corner.set(gateX+sx*gateW,gateY+sy*gateH,gateZ).project(camera);
        const x=(work.corner.x+1)*size.width/2,y=(1-work.corner.y)*size.height/2;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      root.current.style.clipPath=`inset(${Math.max(0,top)}px ${Math.max(0,size.width-right)}px ${Math.max(0,size.height-bottom)}px ${Math.max(0,left)}px)`;
    }else if(!covered.current){
      root.current.style.clipPath='none';covered.current=true;
      // Once fully occluded, the main scene can stop consuming CPU/GPU time.
      motion.current.entryFlight=undefined;onCovered();
    }
    if(motion.current.entryFlight)motion.current.entryFlight.progress=remaining>.09?ease(toGate):1;

    for(let i=0;i<ringZ.length;i++){
      const rz=ringZ[i],near=(startZ-rz)/TRAVEL_DISTANCE;
      const axisWeight=ease((rz-FIFTH_SPACE.cameraZ)/(gateZ-FIFTH_SPACE.cameraZ));
      const flare=ease((gateZ-rz)/16);
      const width=i===0?gateW:THREE.MathUtils.lerp(gateW,TIME_TUNNEL.width,flare);
      const height=i===0?gateH:THREE.MathUtils.lerp(gateH,TIME_TUNNEL.height,flare);
      const roll=i===0?0:warp*(.032*Math.sin(i*1.79)+.012*Math.cos(i*.43));
      const cx=i===0?gateX:gateX*axisWeight+warp*.16*Math.sin(i*.77);
      const cy=i===0?gateY:gateY*axisWeight+warp*.12*Math.cos(i*.63);
      const colorAt=Math.max(0,Math.min(palette.length-1,near*(palette.length-1)));
      const a=Math.floor(colorAt),b=Math.min(palette.length-1,a+1);
      for(let trail=0;trail<3;trail++){
        const index=i*3+trail;
        work.dummy.position.set(cx,cy,rz-p.speed*TIME_TUNNEL.trailSeconds*trail);
        work.dummy.rotation.set(0,0,roll);
        work.dummy.scale.set(width*(1+warp*.045*Math.sin(i*.91)),height*(1+warp*.035*Math.cos(i*.82)),1);
        work.dummy.updateMatrix();mesh.current.setMatrixAt(index,work.dummy.matrix);
        const strength=trail===0?1:warp*Math.min(1,p.speed/260)*(.20/trail);
        work.color.copy(palette[a]).lerp(palette[b],colorAt-a).multiplyScalar(strength);
        mesh.current.setColorAt(index,work.color);
      }
    }
    mesh.current.instanceMatrix.needsUpdate=true;if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    Object.assign(state.current,{active:elapsed<TIME_TUNNEL.duration,elapsed,...p,cameraZ:z});
    if(elapsed-diagnosticAt.current>.1||elapsed>=TIME_TUNNEL.duration){
    diagnosticAt.current=elapsed;
    root.current.dataset.transit=JSON.stringify({...state.current,frames:ringZ.length,
      passedFrames:ringZ.filter(value=>value>z).length,remainingFrames:ringZ.filter(value=>value<z-camera.near).length,
      warp,camera:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:(camera as THREE.PerspectiveCamera).fov,
      performance:{...timing.current,averageMs:timing.current.totalMs/Math.max(1,timing.current.frames),mainTunnelSuspended:covered.current}});
    }
    if(elapsed>=TIME_TUNNEL.duration){
      done.current=true;mesh.current.visible=false;
      camera.position.set(0,0,FIFTH_SPACE.cameraZ);camera.quaternion.identity();camera.fov=FIFTH_SPACE.fov;
      camera.updateProjectionMatrix();camera.updateMatrixWorld();root.current.style.clipPath='none';
      state.current.active=false;state.current.stage='ready';onArrived();
    }
  },-2);
  return <instancedMesh ref={mesh} args={[geometry,material,ringZ.length*3]} frustumCulled={false} raycast={()=>{}}/>;
}
