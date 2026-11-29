import type {Layout} from './model-tuned';
import type {AnomalySite} from './anomaly-sites';
import {finiteRows} from './finite-single';
import {readingDepth} from './single-density';

// Match the reference's first loose row, independent of viewport proportions.
export const ENTRANCE_VIEW={firstRowDepth:4.15};
export function entranceProgress(l:Layout){
 return Math.max(0,(finiteRows(0,l)[1]??ENTRANCE_VIEW.firstRowDepth)-ENTRANCE_VIEW.firstRowDepth);
}

// A portal owns a permanent world anchor. Camera travel may change its depth,
// never its cross-section position or size to keep it fixed on the screen.
export function anomalyWorldPose(site:AnomalySite,l:Layout,progress:number,origin:number|null,mix=1){
 const merge=1-Math.pow(1-mix,1.5);
 return {x:l.axisOffset*(1-merge)+site.side*(l.wallX+1.4+(site.gapIndex%3)*.28),
  y:Math.max(-.04,Math.min(.04,site.height*.04)),
  z:-readingDepth(site.absolute-progress,mix,progress,origin,l)};
}
