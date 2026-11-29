import {useEffect,useMemo,useRef,useState,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import anomalyImage from './assets/space-anomaly-blue.png';

// Add another anchor here to mark another real photo without changing layouts.
export const ANOMALY_ANCHORS=[{side:1,slot:0,dualIndex:0,singleIndex:1}] as const;
// Replace the complete host image, using its existing face transform.
export const ANOMALY_BADGE={x:0,y:0,z:.008,width:1,height:1} as const;
export const ANOMALY_GLOW={period:3.6,margin:.16,spread:.075,opacity:.48,hoverGain:.45,hoverSpread:1.2} as const;
const vertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const imageFragment=`uniform sampler2D uImage;uniform vec2 uFit;uniform vec3 uBlue;varying vec2 vUv;
void main(){
 vec2 uv=(vUv-.5)*uFit+.5;
 vec3 c=uBlue;
 if(all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThanEqual(uv,vec2(1.0))))c=texture2D(uImage,uv).rgb;
 gl_FragColor=vec4(c,1.0);
 #include <colorspace_fragment>
}`;
const glowFragment=`uniform vec2 uSize,uHalfBadge;uniform float uSpread,uStrength;uniform vec3 uBlue;varying vec2 vUv;
void main(){
 vec2 outside=max(abs((vUv-.5)*uSize)-uHalfBadge,vec2(0.0));
 float falloff=exp(-3.0*dot(outside,outside)/(uSpread*uSpread));
 float edge=1.0-smoothstep(.72,1.0,max(abs(vUv.x-.5),abs(vUv.y-.5))*2.0);
 gl_FragColor=vec4(uBlue,falloff*edge*uStrength);
 #include <colorspace_fragment>
}`;
export function hitsAnomalyBadge(face:THREE.Object3D,point:THREE.Vector3){
  const local=face.worldToLocal(point.clone());
  return Math.abs(local.x-ANOMALY_BADGE.x)<=ANOMALY_BADGE.width*.55&&
    Math.abs(local.y-ANOMALY_BADGE.y)<=ANOMALY_BADGE.height*.58;
}

export default function AnomalyMarker({onEnter,layer,motion}:{onEnter:()=>void;layer:1|2;motion:MutableRefObject<{dark:boolean}>}){
  const mesh=useRef<THREE.Mesh>(null);
  const glow=useRef<THREE.Mesh>(null),hover=useRef(0),night=useRef(motion.current.dark?1:0);
  const {gl}=useThree();
  const [hovered,setHovered]=useState(false);
  const texture=useMemo(()=>{
    const t=new THREE.TextureLoader().load(anomalyImage);t.colorSpace=THREE.SRGBColorSpace;
    t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());return t;
  },[]);
  // The supplied square source fills the original square photo footprint.
  // Keep contain sampling so the complete source is never cropped or stretched.
  // This independent unlit pass never receives the archive grayscale shader.
  const material=useMemo(()=>new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:imageFragment,
    uniforms:{uImage:{value:texture},uFit:{value:new THREE.Vector2(ANOMALY_BADGE.width/ANOMALY_BADGE.height,1)},
      uBlue:{value:new THREE.Color('#132a88')}},transparent:true,blending:THREE.NoBlending,
      side:THREE.DoubleSide,toneMapped:false,depthTest:false,depthWrite:false}),[texture]);
  const glowSize=[ANOMALY_BADGE.width+2*ANOMALY_GLOW.margin,ANOMALY_BADGE.height+2*ANOMALY_GLOW.margin];
  const glowMaterial=useMemo(()=>new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:glowFragment,
    uniforms:{uSize:{value:new THREE.Vector2(...glowSize)},uHalfBadge:{value:new THREE.Vector2(ANOMALY_BADGE.width/2,ANOMALY_BADGE.height/2)},
      uBlue:{value:new THREE.Color('#366aff')},uSpread:{value:ANOMALY_GLOW.spread},uStrength:{value:0}},
    transparent:true,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false}),[]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  useEffect(()=>()=>{material.dispose();glowMaterial.dispose();},[material,glowMaterial]);
  useFrame(({clock},dt)=>{
    if(!mesh.current)return;
    mesh.current.scale.set(1,1,1);
    hover.current=THREE.MathUtils.damp(hover.current,hovered?1:0,10,dt);
    night.current=THREE.MathUtils.damp(night.current,motion.current.dark?1:0,10,dt);
    const breath=.88+.12*Math.sin(clock.elapsedTime*Math.PI*2/ANOMALY_GLOW.period);
    glowMaterial.uniforms.uStrength.value=night.current*ANOMALY_GLOW.opacity*(breath+hover.current*ANOMALY_GLOW.hoverGain);
    glowMaterial.uniforms.uSpread.value=ANOMALY_GLOW.spread*(1+hover.current*(ANOMALY_GLOW.hoverSpread-1));
    if(glow.current){glow.current.visible=night.current>.001;const s=1+.08*hover.current;glow.current.scale.set(s,s,1);}
    mesh.current.userData.anomalyState={dark:motion.current.dark,hovered,glow:glowMaterial.uniforms.uStrength.value,
      image:anomalyImage,fit:'contain',period:ANOMALY_GLOW.period};
  });
  return <mesh ref={mesh} material={material} position={[ANOMALY_BADGE.x,ANOMALY_BADGE.y,ANOMALY_BADGE.z]} renderOrder={21} userData={{anomaly:true}}
    onUpdate={value=>value.layers.set(layer)}
    raycast={(ray,hits)=>{
      const target=mesh.current;if(!target)return;
      for(let parent:THREE.Object3D|null=target;parent;parent=parent.parent)if(!parent.visible)return;
      THREE.Mesh.prototype.raycast.call(target,ray,hits);
    }}
    onPointerDown={event=>event.stopPropagation()}
    onPointerOver={event=>{event.stopPropagation();setHovered(true);gl.domElement.style.cursor='pointer';}}
    onPointerOut={()=>{setHovered(false);gl.domElement.style.cursor='';}}
    onClick={event=>{event.stopPropagation();onEnter();}}>
    <planeGeometry args={[ANOMALY_BADGE.width,ANOMALY_BADGE.height]}/>
    <mesh ref={glow} material={glowMaterial} position={[0,0,-.001]} renderOrder={20}
      onUpdate={value=>value.layers.set(layer)} raycast={()=>{}}>
      <planeGeometry args={[glowSize[0],glowSize[1]]}/>
    </mesh>
  </mesh>;
}
