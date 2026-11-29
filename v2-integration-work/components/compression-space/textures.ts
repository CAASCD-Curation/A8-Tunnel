import * as THREE from 'three';
import { SPACE, type Case } from './model';
export type Pictures = { color: THREE.Texture; label: THREE.Texture;
  stripColor: THREE.Texture; labelFraction: number };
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
export function pictures(entry: Case, horizontal=false,anisotropy=1): Promise<Pictures> {
  const key=entry.id+':'+entry.image+':'+horizontal; const found=cache.get(key); if(found) return found;
  const pending=new Promise<Pictures>(resolve=>enqueue(()=>{
    const image=new Image();
    const finish=(loaded:boolean)=>{
      const aspect=horizontal?SPACE.wallWidth*Math.sin(SPACE.wallYaw*Math.PI/180)/SPACE.horizontalWidth:SPACE.wallHeight/SPACE.wallWidth;
      const tile=(strip:boolean)=>{
        const c=document.createElement('canvas');
        const sourceLimit=loaded?Math.max(1,Math.floor(Math.min(image.naturalWidth,image.naturalHeight/aspect))):SPACE.textureWidth;
        c.width=strip?8:Math.max(1,Math.floor(Math.min(SPACE.textureWidth,SPACE.textureMaxEdge/aspect,sourceLimit)));
        c.height=strip?512:Math.max(1,Math.round(c.width*aspect));
        const ctx=c.getContext('2d')!; ctx.fillStyle='#fafafa';ctx.fillRect(0,0,c.width,c.height);
        if(loaded) {
          ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
          if(strip) ctx.drawImage(image,0,0,image.naturalWidth,image.naturalHeight,0,0,c.width,c.height);
          else {
            // Match V1's edge-to-edge object-fit: cover. Preserve the source
            // aspect ratio; never introduce a letterbox frame around a photo.
            const scale=Math.max(c.width/image.naturalWidth,c.height/image.naturalHeight);
            const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
            ctx.drawImage(image,(c.width-w)/2,(c.height-h)/2,w,h);
          }
        }
        return canvasTexture(c,anisotropy);
      };
      // Keep a single high-resolution colour texture. Grayscale is done on
      // the GPU, avoiding a second full-size allocation for every archive.
      const label=document.createElement('canvas');label.width=256;label.height=40;
      const ctx=label.getContext('2d')!;ctx.fillStyle='#fff200';ctx.font='22px Arial';
      ctx.fillText(entry.id,10,27);
      resolve({color:tile(false),stripColor:tile(true),label:canvasTexture(label,anisotropy),labelFraction:40/(256*aspect)});
      active--;drain();
    };
    image.onload=()=>finish(image.naturalWidth>0); image.onerror=()=>finish(false);
    if(entry.image) image.src=entry.image; else finish(false);
  }));
  cache.set(key,pending); return pending;
}
