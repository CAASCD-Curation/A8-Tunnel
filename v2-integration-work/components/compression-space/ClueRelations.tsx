import {useEffect,useMemo} from 'react';
import * as THREE from 'three';
import relations from './clue-relations.json';
import type {clueLayout} from './fifth-clue';
export default function ClueRelations({layout,archiveId}:{layout:ReturnType<typeof clueLayout>;focus:string|null;archiveId:string|null}){
 const geometry=useMemo(()=>{
  const vertices:number[]=[];
  // Only curated archive-to-archive relations with explicit evidence are eligible.
  for(const r of relations as {sourceArchiveId:string;targetArchiveId:string;relationType:string;evidence:string}[]){
   if(!archiveId||!r.evidence||r.sourceArchiveId!==archiveId&&r.targetArchiveId!==archiveId)continue;
   const a=[...layout.frames.values()].find(f=>f.destination?.entry.id===r.sourceArchiveId);
   const b=[...layout.frames.values()].find(f=>f.destination?.entry.id===r.targetArchiveId);
   if(a&&b)vertices.push(...a.position.toArray(),...b.position.toArray());
  }
  return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 },[layout,archiveId]);
 useEffect(()=>()=>geometry.dispose(),[geometry]);
 return <lineSegments geometry={geometry} raycast={()=>{}}><lineBasicMaterial color="#777777" transparent opacity={.2} depthWrite={false}/></lineSegments>;
}
