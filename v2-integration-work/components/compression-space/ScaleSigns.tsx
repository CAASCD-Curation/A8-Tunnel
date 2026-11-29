import {useEffect,useMemo,useRef,useState,type MutableRefObject} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {smooth,type Layout} from './model-tuned';
import {SCALE_SIGN_LAYOUT,SCALE_SIGNS,scaleSignPose,scaleSignSize} from './scale-sign-layout';
import {readingDepth} from './single-density';

const ignoreRay:THREE.Mesh['raycast']=()=>{};
type Props={motion:MutableRefObject<{progress:number}>;modeMix:MutableRefObject<number>;origin:number|null;l:Layout};

function glowFromYellow(image:HTMLImageElement){
  const longest=640,scale=longest/Math.max(image.width,image.height);
  const iw=Math.max(1,Math.round(image.width*scale)),ih=Math.max(1,Math.round(image.height*scale));
  const padding=Math.round(longest*.12),width=iw+2*padding,height=ih+2*padding;
  const mask=document.createElement('canvas');mask.width=iw;mask.height=ih;
  const maskContext=mask.getContext('2d')!;
  maskContext.drawImage(image,0,0,iw,ih);
  const pixels=maskContext.getImageData(0,0,iw,ih);
  for(let i=0;i<pixels.data.length;i+=4){
    const yellow=pixels.data[i]>190&&pixels.data[i+1]>170&&pixels.data[i+2]<115;
    pixels.data[i]=255;pixels.data[i+1]=222;pixels.data[i+2]=0;
    pixels.data[i+3]=yellow?255:0;
  }
  maskContext.putImageData(pixels,0,0);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d')!;
  ctx.filter=`blur(${Math.round(longest*.024)}px)`;
  ctx.globalAlpha=.7;ctx.drawImage(mask,padding,padding);
  ctx.filter=`blur(${Math.round(longest*.009)}px)`;
  ctx.globalAlpha=.9;ctx.drawImage(mask,padding,padding);
  ctx.filter='none';ctx.globalAlpha=1;
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.minFilter=THREE.LinearFilter;
  return {texture,widthRatio:width/iw,heightRatio:height/ih};
}

// The printed yellow itself is luminous: a pale hot centre and a short,
// soft spill onto adjacent grey, both derived from the original artwork.
const signVertex=`varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const signFragment=`uniform sampler2D uMap;
uniform float uOpacity;
uniform vec2 uTexel;
varying vec2 vUv;
float ink(vec2 uv){
  vec3 c=texture2D(uMap,clamp(uv,vec2(0.),vec2(1.))).rgb;
  return smoothstep(.48,.83,c.r-c.b)*smoothstep(.4,.72,c.g);
}
void main(){
  vec3 base=texture2D(uMap,vUv).rgb;
  float core=ink(vUv);
  vec2 nearStep=uTexel*3.5;
  vec2 farStep=uTexel*9.;
  float nearGlow=(ink(vUv+vec2(nearStep.x,0.))+ink(vUv-vec2(nearStep.x,0.))+
    ink(vUv+vec2(0.,nearStep.y))+ink(vUv-vec2(0.,nearStep.y)))*.25;
  float farGlow=(ink(vUv+vec2(farStep.x,0.))+ink(vUv-vec2(farStep.x,0.))+
    ink(vUv+vec2(0.,farStep.y))+ink(vUv-vec2(0.,farStep.y)))*.25;
  float spill=(nearGlow*.26+farGlow*.10)*(1.-core);
  vec3 lit=mix(base,vec3(1.,1.,.62),core*.23);
  lit+=vec3(1.,.91,.05)*spill;
  gl_FragColor=vec4(lit,uOpacity);
}`;
function Sign({index,motion,modeMix,origin,l}:Props&{index:number}){
  const group=useRef<THREE.Group>(null);
  const {gl}=useThree();
  const [texture,setTexture]=useState<THREE.Texture|null>(null);
  const [glowSize,setGlowSize]=useState({widthRatio:1.24,heightRatio:1.24});
  const c=SCALE_SIGN_LAYOUT,{width:w,height:h}=scaleSignSize(index);
  const geometry=useMemo(()=>new THREE.BoxGeometry(w,h,c.thickness),[w,h,c.thickness]);
  const front=useMemo(()=>new THREE.ShaderMaterial({vertexShader:signVertex,fragmentShader:signFragment,
    uniforms:{uMap:{value:null},uOpacity:{value:0},uTexel:{value:new THREE.Vector2(1,1)}},
    transparent:true,side:THREE.DoubleSide,toneMapped:false,depthTest:false,depthWrite:false,
    stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp}),[]);
  const body=useMemo(()=>new THREE.MeshBasicMaterial({color:'#99999b',transparent:true,
    toneMapped:false,depthTest:false,depthWrite:false,
    stencilWrite:true,stencilRef:1,stencilFunc:THREE.AlwaysStencilFunc,stencilZPass:THREE.ReplaceStencilOp}),[]);
  const glow=useMemo(()=>new THREE.MeshBasicMaterial({transparent:true,opacity:0,
    blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,
    toneMapped:false,side:THREE.DoubleSide}),[]);
  useEffect(()=>{
    let live=true;let glowTexture:THREE.Texture|null=null;
    const map=new THREE.TextureLoader().load(SCALE_SIGNS[index].asset,loaded=>{
      loaded.colorSpace=THREE.SRGBColorSpace;
      loaded.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
      if(live){
        const generated=glowFromYellow(loaded.image as HTMLImageElement);
        glowTexture=generated.texture;
        glow.map=glowTexture;glow.needsUpdate=true;
        setGlowSize({widthRatio:generated.widthRatio,heightRatio:generated.heightRatio});
        front.uniforms.uMap.value=loaded;
        front.uniforms.uTexel.value.set(1/loaded.image.width,1/loaded.image.height);
        setTexture(loaded);
      }
    });
    return()=>{live=false;map.dispose();glowTexture?.dispose();};
  },[index,gl,front,glow]);
  useEffect(()=>()=>{front.dispose();body.dispose();glow.dispose();geometry.dispose();},[front,body,glow,geometry]);
  useFrame(()=>{
    if(!group.current)return;
    const mix=smooth((modeMix.current-0.02)/0.98);
    group.current.visible=origin!==null&&!!texture&&mix>0.001;
    if(origin===null)return;
    const p=scaleSignPose(index,motion.current.progress,origin,l);
    // Follow the existing camera-axis merge continuously, with a fixed XY
    // orientation and fixed world dimensions (never a billboard or HUD).
    const merge=1-Math.pow(1-modeMix.current,1.5);
    // Use the same longitudinal coordinate mapping as the restored wall
    // images, while keeping the sign anchored to its own structural depth.
    const depth=readingDepth(-p.z,mix,motion.current.progress,origin,l);
    group.current.position.set(p.x-l.axisOffset*(1-merge),p.y,-depth);
    front.uniforms.uOpacity.value=mix;body.opacity=mix;glow.opacity=mix*.82;
    group.current.userData.absoluteDepth=p.absoluteDepth;
  });
  return <group ref={group} visible={false} userData={{scaleId:SCALE_SIGNS[index].scaleId,sectionIndex:index}}
    onUpdate={g=>g.layers.set(1)}>
    <mesh geometry={geometry} material={body} renderOrder={30} raycast={ignoreRay} onUpdate={m=>m.layers.set(1)}/>
    <mesh position-z={c.thickness/2+0.001} material={front} renderOrder={31} raycast={ignoreRay} onUpdate={m=>m.layers.set(1)}>
      <planeGeometry args={[w,h]}/>
    </mesh>
    <mesh position-z={c.thickness/2+0.002} material={glow} renderOrder={32} raycast={ignoreRay} onUpdate={m=>m.layers.set(1)}>
      <planeGeometry args={[w*glowSize.widthRatio,h*glowSize.heightRatio]}/>
    </mesh>
  </group>;
}

export default function ScaleSigns(props:Props){
  return <>{SCALE_SIGNS.map((sign,index)=><Sign key={sign.scaleId} index={index} {...props}/>)}</>;
}
