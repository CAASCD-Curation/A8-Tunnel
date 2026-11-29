import {useEffect,useMemo,useRef,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import type {Layout} from './model-tuned';
import type {Motion} from './WorldTuned';
import type {AnomalySite} from './anomaly-sites';
import type {Views} from './views-tuned';
import {anomalyWorldPose} from './world-anchors';

export const WALL_ANOMALY={height:.95,wallRecess:0,planeSize:1.4,wallTilt:0};
const flatVertex=`varying vec2 vUv;varying vec3 vLocal;
void main(){vUv=uv;vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const haloFragment=`uniform float uTime,uHover;varying vec2 vUv;
void main(){
 vec2 p=(vUv-.5)*2.;float r=length(p),a=atan(p.y,p.x);
 float uneven=1.+.004*sin(a*17.+uTime*.25)+.003*sin(a*31.-uTime*.1);
 float ring=exp(-pow((r-.36*uneven)/.019,2.));
 float bloom=exp(-pow((r-.365)/.078,2.));
 float upper=.72+.4*smoothstep(-.3,.3,p.y);
 float alpha=(ring*.95+bloom*.24)*upper*(1.+uHover*.2);
 vec3 colour=mix(vec3(1.,.26,.07),vec3(1.,.91,.73),ring);
 gl_FragColor=vec4(colour,clamp(alpha,0.,1.));
}`;
const diskFragment=`uniform float uTime,uHover;varying vec3 vLocal;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
void main(){
 float radius=length(vLocal.xy),r=clamp((radius-.225)/.475,0.,1.);
 float angle=atan(vLocal.y,vLocal.x),turn=angle-uTime*.16;
 vec2 swirl=vec2(cos(turn),sin(turn));
 float turbulence=noise(swirl*9.+r*35.)*.6+noise(swirl*29.-r*81.)*.4;
 float bands=.58+.21*sin(r*365.+turbulence*7.-uTime*.25)+.13*sin(r*719.+turbulence*11.);
 float hot=pow(1.-r,.8),doppler=.72+.38*(.5+.5*sin(angle+.7));
 float fade=smoothstep(.225,.242,radius)*(1.-smoothstep(.56,.7,radius));
 vec3 colour=mix(vec3(.85,.16,.025),vec3(1.8,1.45,1.05),hot);
 colour*=bands*doppler*(.9+uHover*.15);
 gl_FragColor=vec4(colour,fade*(.6+.35*turbulence));
}`;
const sphereVertex=`varying vec3 vNormal;
void main(){vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const sphereFragment=`varying vec3 vNormal;
void main(){vec3 n=normalize(vNormal);float edge=pow(1.-max(n.z,0.),4.);
float light=max(dot(n,normalize(vec3(-.5,.7,1.))),0.);
gl_FragColor=vec4(vec3(.002,.004,.008)+vec3(.025,.03,.045)*edge+vec3(.004,.006,.01)*light,1.);}`;

type Props={motion:MutableRefObject<Motion>;l:Layout;modeMix:MutableRefObject<number>;views:Views;
 origin:number|null;rightProgress:MutableRefObject<number>;site:AnomalySite;onEnter:(id:string)=>void};

export default function WallAnomaly({motion,l,modeMix,views,origin,site,onEnter}:Props){
 const root=useRef<THREE.Group>(null),hitMesh=useRef<THREE.Mesh>(null),hover=useRef(false),amount=useRef(0),elapsed=useRef(0);
 const {gl}=useThree();
 const materials=useMemo(()=>{
  const uniforms={uTime:{value:0},uHover:{value:0}};
  const halo=new THREE.ShaderMaterial({vertexShader:flatVertex,fragmentShader:haloFragment,uniforms,
   transparent:true,side:THREE.DoubleSide,depthTest:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending});
  const disk=new THREE.ShaderMaterial({vertexShader:flatVertex,fragmentShader:diskFragment,uniforms,
   transparent:true,side:THREE.DoubleSide,depthTest:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending});
  const sphere=new THREE.ShaderMaterial({vertexShader:sphereVertex,fragmentShader:sphereFragment,depthWrite:true,toneMapped:false});
  const hit=new THREE.MeshBasicMaterial({transparent:true,opacity:0,colorWrite:false,depthWrite:false,side:THREE.DoubleSide});
  return {halo,disk,sphere,hit,uniforms};
 },[]);
 useEffect(()=>()=>{materials.halo.dispose();materials.disk.dispose();materials.sphere.dispose();materials.hit.dispose();gl.domElement.style.cursor='';},[materials,gl]);
 useFrame((_,dt)=>{
  if(!root.current)return;
  const mix=modeMix.current,pose=anomalyWorldPose(site,l,motion.current.progress,origin,mix);
  if(!motion.current.paused)elapsed.current+=Math.min(dt,.05);
  root.current.position.set(pose.x,pose.y,pose.z);
  root.current.quaternion.copy(views.left.quaternion);
  root.current.visible=mix>.96&&-pose.z>.4&&-pose.z<l.farDepth;
  amount.current=THREE.MathUtils.damp(amount.current,hover.current&&!motion.current.dragging?1:0,9,dt);
  root.current.scale.setScalar(1+amount.current*.1);
  materials.uniforms.uTime.value=elapsed.current;materials.uniforms.uHover.value=amount.current;
  root.current.userData.anomalyState={kind:'volumetric-black-hole',id:site.id,absoluteDepth:site.absolute,renderDepth:-pose.z,
   facing:'viewer',anchored:true,hover:amount.current,scale:root.current.scale.x,
   worldAnchor:[pose.x,pose.y,site.absolute],position:root.current.position.toArray()};
 },.5);
 const layer=(object:THREE.Object3D)=>object.layers.set(2),ignore=()=>{};
 return <group ref={root} onUpdate={layer}>
  <mesh material={materials.halo} position-z={-.04} onUpdate={layer} raycast={ignore}>
   <planeGeometry args={[1.4,1.4]}/>
  </mesh>
  <mesh material={materials.sphere} onUpdate={layer} raycast={ignore}>
   <sphereGeometry args={[.225,48,32]}/>
  </mesh>
  <group rotation-z={.42} onUpdate={layer}>
   <mesh material={materials.disk} rotation-x={1.25} onUpdate={layer} raycast={ignore}>
    <ringGeometry args={[.225,.7,160,4]}/>
   </mesh>
  </group>
  <mesh ref={hitMesh} material={materials.hit} position-z={.01} onUpdate={layer}
   userData={{anomaly:true,anomalyId:site.id,viewSide:site.side,portalWidth:1.4,portalHeight:.95}}
   raycast={(ray,hits)=>{if(root.current?.visible&&hitMesh.current)THREE.Mesh.prototype.raycast.call(hitMesh.current,ray,hits);}}
   onPointerOver={event=>{event.stopPropagation();hover.current=true;gl.domElement.style.cursor='pointer';}}
   onPointerOut={()=>{hover.current=false;gl.domElement.style.cursor='';}}
   onClick={event=>{event.stopPropagation();if(event.delta>6||motion.current.dragging||motion.current.spaceOpen)return;hover.current=false;gl.domElement.style.cursor='';onEnter(site.id);}}>
   <planeGeometry args={[1.4,.95]}/>
  </mesh>
 </group>;
}
