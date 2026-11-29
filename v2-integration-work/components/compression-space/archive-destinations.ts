import type {Case,Layout,Track} from './model-tuned';
import {screenEdgeDepth,type DenseTrack} from './single-density';
import {finiteSingleRange,finiteRowDepth,type FiniteTrack} from './finite-single';
import {ringDepth} from './v1-cycle-tuned';

export type ArchiveDestination={entry:Case;instanceId:string;progress:number;lane:number;logicalDepth:number};
export function archiveDestinations(tracks:(Track|DenseTrack|FiniteTrack)[],l:Layout,origin:number|null,
  mode:'single'|'dual',progress:number,rightProgress:number):ArchiveDestination[]{
  const range=origin===null?null:finiteSingleRange(origin,l);
  const readDistance=screenEdgeDepth(l)+l.spacing*.5;
  return tracks.filter(track=>!track.transfer&&(mode==='dual'||track.side===-1||track.slot<2))
    .flatMap(track=>{
      const dense='denseDepth' in track,finite='finiteOnly' in track;
      const depth=mode==='single'&&origin!==null
        ?dense?track.normalDepth:finite?track.finiteDepth:finiteRowDepth(track.index,origin,l)
        :progress+ringDepth(track.index,track.side,track.side===1?rightProgress:progress,l.layers,l);
      if(mode==='single'&&range&&(depth<range.start||depth>range.end))return [];
      let target=mode==='single'?depth-readDistance:progress+track.side*(readDistance-(depth-progress));
      if(mode==='single'&&range)target=Math.max(range.start,Math.min(range.cameraEnd,target));
      const instanceId=dense?`dense:${track.side}:${track.slot}:${track.index}`
        :finite?`finite:${track.side}:${track.slot}:${track.index}`:`${track.side}:${track.slot}:${track.index}`;
      const lane=track.side===1?6+track.slot:track.slot<2?track.slot:track.slot-2;
      return [{entry:track.entry,instanceId,progress:target,lane:lane%8,logicalDepth:depth}];
    }).sort((a,b)=>a.logicalDepth-b.logicalDepth||a.lane-b.lane);
}
