import * as THREE from 'three';
import { SPACE, type Case } from './model-square';
export type Pictures = { color: THREE.Texture; label: THREE.Texture;
  stripColor: THREE.Texture; labelFraction: number; aspect:number };
const cache = new Map<string, Promise<Pictures>>();
const waiting: (()=>void)[] = []; let active = 0;
function enqueue(run: ()=>void) { waiting.push(run); drain(); }
function drain() { while(active<4 && waiting.length) { active++; waiting.shift()!(); } }
function canvasTexture(c:HTMLCanvasElement,anisotropy:number) {
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
  t.anisotropy=Math.min(16,anisotropy);
  return t;
}
// Trim only paired, solid white margins. A white artwork background with
// irregular marks near its edges is left intact; original assets stay untouched.
function whiteFrame(image:HTMLImageElement){
  const w=160,h=Math.max(48,Math.min(200,Math.round(w*image.naturalHeight/image.naturalWidth)));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(!ctx)return {x:0,y:0,width:image.naturalWidth,height:image.naturalHeight};
  let data:Uint8ClampedArray;
  try{ctx.drawImage(image,0,0,w,h);data=ctx.getImageData(0,0,w,h).data;}
  catch{return {x:0,y:0,width:image.naturalWidth,height:image.naturalHeight};}
  const white=(vertical:boolean,n:number)=>{
    const count=vertical?h:w;let hits=0;
    for(let i=0;i<count;i++){
      const p=4*(vertical?i*w+n:n*w+i);
      if(data[p]>245&&data[p+1]>245&&data[p+2]>245)hits++;
    }
    return hits/count;
  };
  const bounds=(vertical:boolean)=>{
    const size=vertical?w:h;let a=0,b=0;
    while(a<size*.3&&white(vertical,a)>.985)a++;
    while(b<size*.3&&white(vertical,size-1-b)>.985)b++;
    // Require meaningful margins on both sides and a definite content edge.
    return a>=size*.025&&b>=size*.025&&white(vertical,a)<.80&&white(vertical,size-1-b)<.80?[a,b]:[0,0];
  };
  const [left,right]=bounds(true),[top,bottom]=bounds(false);
  const sx=image.naturalWidth/w,sy=image.naturalHeight/h;
  return {x:left*sx,y:top*sy,width:(w-left-right)*sx,height:(h-top-bottom)*sy};
}
export function pictures(entry: Case, _horizontal=false,anisotropy=1,natural=false): Promise<Pictures> {
  const key=entry.id+':'+entry.image+(natural?':natural':':square'); const found=cache.get(key); if(found) return found;
  const pending=new Promise<Pictures>(resolve=>enqueue(()=>{
    const image=new Image();image.decoding='async';
    const original=entry.image;
    const preview=original?.includes('/images/catalogue/')?original.replace('/images/catalogue/','/images/tunnel-preview/').replace(/\.[^/.]+$/,'.webp'):original;
    let completed=false;
    const timeout=setTimeout(()=>finish(false),20000);
    const finish=(loaded:boolean)=>{
      if(completed)return;completed=true;clearTimeout(timeout);
      // A square cover crop for wall panels; compressed strips still use the ENTIRE source.
      const crop=loaded?whiteFrame(image):{x:0,y:0,width:1,height:1};
      const sourceAspect=loaded?crop.width/crop.height:1;
      const aspect=natural?1/sourceAspect:1;
      const tile=(strip:boolean)=>{
        const c=document.createElement('canvas');
        const sourceLimit=loaded?Math.max(1,Math.floor(Math.min(crop.width,crop.height/aspect))):SPACE.textureWidth;
        c.width=strip?8:Math.max(1,Math.floor(Math.min(SPACE.textureWidth,SPACE.textureMaxEdge/aspect,sourceLimit)));
        c.height=strip?512:Math.max(1,Math.round(c.width*aspect));
        const ctx=c.getContext('2d')!; ctx.fillStyle='#fafafa';ctx.fillRect(0,0,c.width,c.height);
        if(loaded) {
          ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
          if(strip) ctx.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,c.width,c.height);
          else {
            // Match V1's edge-to-edge object-fit: cover. Preserve the source
            // aspect ratio; never introduce a letterbox frame around a photo.
            const scale=Math.max(c.width/crop.width,c.height/crop.height);
            const w=crop.width*scale,h=crop.height*scale;
            ctx.drawImage(image,crop.x,crop.y,crop.width,crop.height,(c.width-w)/2,(c.height-h)/2,w,h);
          }
        }
        return canvasTexture(c,anisotropy);
      };
      // Keep a single high-resolution colour texture. Grayscale is done on
      // the GPU, avoiding a second full-size allocation for every archive.
      const label=document.createElement('canvas');label.width=256;label.height=40;
      const ctx=label.getContext('2d')!;ctx.fillStyle='#fff200';ctx.font='22px Arial';
      ctx.fillText(entry.id,10,27);
      resolve({color:tile(false),stripColor:tile(true),label:canvasTexture(label,anisotropy),labelFraction:natural?.08:40/(256*aspect),aspect:sourceAspect});
      active--;drain();
    };
    // Yield between image decodes/texture allocations so input and paint can run.
    image.onload=()=>setTimeout(()=>finish(image.naturalWidth>0),0);
    image.onerror=()=>{if(!completed&&image.getAttribute('src')!==original&&original)image.src=original;else finish(false);};
    if(preview)image.src=preview;else finish(false);
  }));
  cache.set(key,pending); return pending;
}
