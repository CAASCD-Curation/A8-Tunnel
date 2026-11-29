import type {Case} from './model-tuned';
import profiles from './fifth-image-colors.json';

const urls=import.meta.glob('./fifth-previews/*.webp',{eager:true,query:'?url',import:'default'}) as Record<string,string>;
export type FifthPreview={src:string;image:HTMLImageElement;aspect:number};
const ready=new Map<string,FifthPreview>(),pending=new Map<string,Promise<FifthPreview>>();
const key=(entry:Case)=>entry.id+'|'+entry.image;
export const cachedFifthPreview=(entry:Case)=>ready.get(key(entry));
export function loadFifthPreview(entry:Case):Promise<FifthPreview>{
  const id=key(entry),cached=ready.get(id);if(cached)return Promise.resolve(cached);
  const found=pending.get(id);if(found)return found;
  const promise=new Promise<FifthPreview>((resolve,reject)=>{
    const image=new Image();image.decoding='async';
    image.onload=async()=>{
      try{await image.decode();}catch{/* onload still supplies a usable image */}
      const value={src:image.src,image,aspect:image.naturalWidth/image.naturalHeight};
      ready.set(id,value);resolve(value);
    };
    image.onerror=()=>{pending.delete(id);reject(new Error('Archive preview failed: '+entry.id));};
    const profile=(profiles as Record<string,{image:string}>)[entry.id];
    image.src=(profile?.image===entry.image?urls[`./fifth-previews/${entry.id}.webp`]:null)??entry.image;
  });pending.set(id,promise);return promise;
}
export async function warmFifthPreviews(entries:Case[]){
  const queue=[...new Map(entries.filter(e=>e.image).map(e=>[key(e),e])).values()];
  await Promise.all(Array.from({length:6},async()=>{while(queue.length){const entry=queue.shift()!;try{await loadFifthPreview(entry);}catch{/* leave the last usable preview in place */}}}));
}
