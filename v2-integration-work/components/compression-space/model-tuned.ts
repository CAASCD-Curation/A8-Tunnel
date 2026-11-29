// Adjustable local V2 variant. Original V1 and previous V2 files stay intact.
import { DEFAULT_TUNING, TUNING_LIMITS, type Tuning } from './tuning';
import type {SingleTuning} from './single-tuning';
export const SPACE = {
  fov: 48, wallYaw: 90, wallX: 2, wallWidth: 1.92, wallHeight: 1.92,
  rowY: 1.30, horizontalWidth: 1.25, horizontalY: 2.72,
  horizontalColumnX: 0.84, ringSpacing: 3.75,
  depthLoops: 4,
  capacity: 5, stripWidth: 0.028, thickness: 0.0005,
  whiteGap: 0.25 * 2 / 3, foldDuration: 1, smoothing: 8.2,
  wheelScale: 0.008, dragScale: 0.0047, pull: 0.4,
  autoSpeed: 0.12,
  turnRadius: 0.10,
  cameraRotationEnabled: false,
  textureWidth: 768, textureMaxEdge: 1024, seed: 0x51f15e,
} as const;
export type Case = {
  id: string; image: string; title: string; category: string; categoryLabel: string;
  description: string; tags: string[]; year: string; source: string;
  author?: string; catalogueNumber?: string; [key: string]: unknown;
};
export type Archive = { entries: Case[]; meta: { totalEntries: number } };
export type Layout = ReturnType<typeof layout>&{single?:SingleTuning};
export type Pose = {
  x: number; y: number; z: number; yaw: number; pitch: number;
  width: number; height: number; bend: number; squash: number;
  phase: 'wall' | 'fold' | 'compressed' | 'release' | 'return'; visible: boolean;
  curve?: { side: -1|1; row: number; centre: number; length: number };
};
export type Track = { entry: Case; index: number; count: number;
  side: -1 | 1; slot: number; transfer: boolean };
export const mod = (value: number, period: number) => ((value % period) + period) % period;
export const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t*t*(3-2*t); };

export function shuffle<T>(values: T[]): T[] {
  const out = [...values]; let seed = SPACE.seed;
  for (let i = out.length - 1; i > 0; i--) {
    seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0;
    const j = (seed >>> 0) % (i + 1); [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function makeBaseTracks(entries: Case[]) {
  const cases = shuffle(entries);
  // Reserve two true transport lanes (upper/lower), including their buffer.
  // Remaining cases form complete rings on the other six faces/lanes per side.
  const rings = Math.max(1, Math.floor((cases.length - 2*(SPACE.capacity+2))/16));
  const tracks: Track[] = []; let next = 0;
  for (const side of [-1, 1] as const) {
    for (const slot of [0, 1, 4, 5, 6, 7]) {
      for (let index=0; index<rings; index++) tracks.push({
        entry: cases[next++], index, count: rings, side, slot, transfer: false,
      });
    }
  }
  const remaining = cases.length - next;
  for (const row of [0, 1]) {
    const count = row === 0 ? Math.ceil(remaining/2) : Math.floor(remaining/2);
    for (let index=0; index<count; index++) tracks.push({
      entry: cases[next++], index, count, side: -1, slot: 2+row, transfer: true,
    });
  }
  return { tracks, rings };
}

// V1 fills complete stations by cycling the existing case pool. The user has
// explicitly allowed that reuse for farther depth. Keep each original lane's
// case order, world spacing and speed; only extend the number of stations.
export function makeTracks(entries: Case[], l?: Layout) {
  const base = makeBaseTracks(entries);
  const rings = l?.layers ?? DEFAULT_TUNING.layers;
  const tracks: Track[] = [];
  for (const side of [-1, 1] as const) {
    for (const slot of [0, 1, 4, 5, 6, 7]) {
      const pool = base.tracks.filter(t => !t.transfer && t.side === side && t.slot === slot);
      for (let index = 0; index < rings; index++) {
        tracks.push({ ...pool[index % pool.length], index, count: rings });
      }
    }
  }
  for (const slot of [2, 3]) {
    const pool = base.tracks.filter(t => t.transfer && t.slot === slot);
    const count = pool.length + 2 * (rings - base.rings);
    for (let index = 0; index < count; index++) {
      tracks.push({ ...pool[index % pool.length], index, count });
    }
  }
  return { tracks, rings, baseRings: base.rings };
}

export function layout(width: number, height: number, tuning: Tuning = DEFAULT_TUNING) {
  const fov = Math.max(TUNING_LIMITS.fov.min, Math.min(TUNING_LIMITS.fov.max, tuning.fov));
  const requestedDepth = Math.max(TUNING_LIMITS.depth.min, Math.min(TUNING_LIMITS.depth.max, tuning.farDepth));
  const layers = Math.max(TUNING_LIMITS.layers.min, Math.min(TUNING_LIMITS.layers.max, Math.round(tuning.layers)));
  const wallRowGap = Math.max(TUNING_LIMITS.wallRowGap.min, Math.min(TUNING_LIMITS.wallRowGap.max, tuning.wallRowGap));
  const horizontalColumnGap = Math.max(TUNING_LIMITS.horizontalColumnGap.min, Math.min(TUNING_LIMITS.horizontalColumnGap.max, tuning.horizontalColumnGap));
  const spaceAspect = Math.max(TUNING_LIMITS.spaceAspect.min, Math.min(TUNING_LIMITS.spaceAspect.max, tuning.spaceAspect));
  const verticalWallSpacing = Math.max(TUNING_LIMITS.verticalWallSpacing.min, Math.min(TUNING_LIMITS.verticalWallSpacing.max, tuning.verticalWallSpacing ?? DEFAULT_TUNING.verticalWallSpacing));
  const horizontalWallSpacing = Math.max(TUNING_LIMITS.horizontalWallSpacing.min, Math.min(TUNING_LIMITS.horizontalWallSpacing.max, tuning.horizontalWallSpacing ?? DEFAULT_TUNING.horizontalWallSpacing));
  const baseRowY = (SPACE.wallHeight + wallRowGap) / 2;
  const baseHalfSpan = baseRowY + SPACE.wallHeight/2;
  // These controls intentionally operate on separate wall pairs. Moving the
  // ceiling/floor does not move or resize either side wall; moving the two
  // side walls does not move or resize the ceiling/floor image columns.
  const rowY = baseRowY;
  const horizontalY = baseHalfSpan * verticalWallSpacing;
  const baseWallX = baseHalfSpan * spaceAspect;
  const wallX = baseWallX * horizontalWallSpacing;
  const horizontalWidth = baseWallX - horizontalColumnGap/2;
  const horizontalColumnX = (horizontalWidth + horizontalColumnGap) / 2;
  const focal = height / (2*Math.tan(fov*Math.PI/360));
  const blockWidth = SPACE.capacity * SPACE.stripWidth;
  const borderX = blockWidth/2 + SPACE.whiteGap;
  // Two parallel axes, not two outward-facing axes. Each synchronized camera
  // is centred on its own axis. The block stays at x=0 in the shared world.
  const axisOffset = wallX + borderX;
  const viewWidth = width/2;
  // Centre-plane projections coincide. Photos lie flush on the side walls;
  // the rail starts at their actual leading edge in the same world space.
  const blockDepth = axisOffset*focal/Math.max(1,viewWidth/2);
  const wallAngle = SPACE.wallYaw*Math.PI/180, beta=Math.PI/2-wallAngle;
  const radius = Math.min(SPACE.turnRadius,SPACE.whiteGap);
  const arcRise=radius*(1-Math.sin(beta));
  const intake = blockDepth + arcRise + SPACE.wallWidth/2*Math.cos(beta);
  // Continue the same world-space upper/lower edges through the quarter-circle.
  // Extend the strips to that height instead of shrinking the bend vertically.
  const scale = 1;
  const blockHeight = SPACE.wallHeight*scale, blockRowY = rowY*scale;
  const arcLength = radius*wallAngle;
  const turnEnd = arcLength + SPACE.whiteGap-SPACE.wallWidth/2*Math.sin(beta)-radius*Math.cos(beta);
  // Layer count controls station density; far depth controls the drawing range.
  // Keep only the camera/intake clearance independent of the layer count.
  const nearDepth = TUNING_LIMITS.nearDepth;
  const farDepth = Math.max(requestedDepth, intake + SPACE.wallWidth * 2);
  const span = farDepth - nearDepth;
  const spacing = span / layers;
  // One edge follows the bend to the block; the other then follows it in.
  // The whole sheet therefore travels a full width plus the bend, instead
  // of collapsing its entire width during the edge's short trip to the block.
  // Preserve the existing wall-to-wall cycle by keeping its total duration.
  // The centre strips are no longer drawn. Finish each fold at zero visible
  // width, and keep the total left-to-right cycle duration unchanged.
  const foldDuration = Math.min(SPACE.foldDuration,
    (turnEnd + blockWidth/2 + SPACE.wallWidth) / spacing);
  const compressedSpan = SPACE.capacity + 2*(SPACE.foldDuration - foldDuration);
  const compressedStripWidth = blockWidth / compressedSpan;
  return { focal, axisOffset, viewWidth, intake, blockDepth, blockWidth, borderX,
    radius, arcLength, turnEnd, arcRise, beta, wallAngle, blockHeight, blockRowY,
    blockScale:scale, rowY, wallX, horizontalY, horizontalWidth, horizontalColumnX,
    spaceAspect, verticalWallSpacing, horizontalWallSpacing,
    fov, layers, nearDepth, farDepth, span, spacing,
    foldDuration, compressedSpan, compressedStripWidth };
}

// World depth is linear: one unit of shared progress moves every wall image
// one unit. Perspective alone makes the projected spacing denser farther away.
export function depthDistance(distance: number, _l: Layout) {
  return distance;
}

// All four faces share a station lattice spanning the independently set depth.
// Progress is added in world units, so changing density never changes velocity.
export function ringDistance(station: number, l: Layout) {
  return l.intake+station*l.spacing;
}

export function wallPose(side: -1|1, slot: number, distance: number, l: Layout): Pose {
  const vertical = slot < 4, row = slot%2 === 0 ? 1 : -1;
  const localX = vertical ? (slot<2 ? side : -side)*l.wallX
    : (slot%2 === 0 ? -1 : 1)*l.horizontalColumnX;
  const localY = vertical ? row*l.rowY : (slot<6 ? 1 : -1)*l.horizontalY;
  // Centres remain on the same depth stations. Both axes of every wall panel
  // have equal world lengths; perspective alone changes its screen outline.
  return {
    x: side*l.axisOffset + localX,
    y: localY, z: -depthDistance(distance,l),
    yaw: vertical ? (localX<0 ? l.wallAngle : -l.wallAngle) : 0,
    pitch: vertical ? 0 : (slot<6 ? Math.PI/2 : -Math.PI/2),
    width: vertical ? SPACE.wallWidth : l.horizontalWidth,
    height: vertical ? SPACE.wallHeight : l.horizontalWidth,
    bend: 0, squash: 0, phase: 'wall', visible: true,
  };
}

// A fixed world-space rail: straight wall -> quarter-circle -> straight block.
// The circle and BOTH adjoining straight segments share exact endpoint
// tangents. Release traverses this very same rail in reverse, mirrored in X.
export function turnPoint(side: -1|1, q: number, l: Layout) {
  let x=-l.borderX+SPACE.wallWidth/2*Math.sin(l.beta),z=-l.blockDepth-l.arcRise;
  let dx=Math.sin(l.beta),dz=Math.cos(l.beta);
  if(q<=0) {x+=dx*q;z+=dz*q;}
  else if(q<l.arcLength) {
    const angle=l.beta+q/l.radius;
    x+=l.radius*(Math.cos(l.beta)-Math.cos(angle));z+=l.radius*(Math.sin(angle)-Math.sin(l.beta));
    dx=Math.sin(angle);dz=Math.cos(angle);
  } else {
    x+=l.radius*Math.cos(l.beta)+q-l.arcLength;z=-l.blockDepth;dx=1;dz=0;
  }
  // A constant-height sheet follows the tangent-continuous quarter-circle.
  // Perspective alone rounds its silhouette; no vertical easing creates a hump.
  const scale=1;
  return { x:-side*x,z,yaw:side*Math.atan2(dz,dx),scale };
}

function turnPose(side: -1|1, row: number, t: number, l: Layout, phase: 'fold'|'release'): Pose {
  // The strip itself is hidden. Carry each visible edge to the shared centre
  // rather than stopping at the former left/right edges of that strip.
  const totalTravel=l.turnEnd+l.blockWidth/2+SPACE.wallWidth;
  const travel=Math.max(0,Math.min(1,t))*totalTravel;
  const mouth=l.turnEnd+l.blockWidth/2;
  const start=turnPoint(-1,0,l),end=turnPoint(-1,mouth,l);
  const cameraX=l.axisOffset+start.x;
  const startDepth=-start.z;
  // The straight wall's near edge projects to cameraX/(startDepth-travel).
  // Invert the actual curved rail's projection so that entering the bend
  // preserves that screen velocity instead of visibly accelerating.
  const dockAt=startDepth-cameraX*(-end.z)/(l.axisOffset+end.x);
  const shoulder=Math.min(l.radius/2,dockAt/2);
  const past=travel-dockAt;
  const docked=past<=-shoulder?0:past>=shoulder?past
    :(past+shoulder)*(past+shoulder)/(4*shoulder);
  const visualTravel=travel-docked;
  let near=0;
  if(visualTravel>=dockAt) near=mouth;
  else if(visualTravel>0) {
    const projected=cameraX/(startDepth-visualTravel);
    let low=0,high=mouth;
    for(let i=0;i<16;i++) {
      const mid=(low+high)/2,point=turnPoint(-1,mid,l);
      if((l.axisOffset+point.x)/(-point.z)<projected)low=mid;
      else high=mid;
    }
    near=(low+high)/2;
  }
  const far=-SPACE.wallWidth+travel;
  // Extend only the visible fold edge across the hidden strip mouth. Keep the
  // wall planes and their backing coplanar in both tunnel modes.
  const joinedNear=near+0.20*smooth(travel/SPACE.wallWidth)
    *smooth((totalTravel-travel)/0.45);
  const length=joinedNear-far;
  const centre=(joinedNear+far)/2;
  const point=turnPoint(side,centre,l);
  return {
    x:point.x,y:(row===0?1:-1)*l.rowY*point.scale,z:point.z,
    yaw:point.yaw,pitch:0,width:length,height:SPACE.wallHeight*point.scale,
    bend:0,squash:(SPACE.wallWidth-length)/(SPACE.wallWidth-l.compressedStripWidth),phase,visible:true,
    curve:{side,row,centre,length},
  };
}

// Every curved-sheet vertex is sampled from the rail in world space, rather
// than independently rotating a plane and adding an unrelated cosine bulge.
export function sheetVertex(p: Pose, u: number, v: number, l: Layout) {
  if(!p.curve) throw new Error('Expected a transport sheet');
  const {side,row,centre,length}=p.curve;
  const q=centre-side*(u-.5)*length;
  const point=turnPoint(side,q,l);
  return {x:point.x,y:((row===0?1:-1)*l.rowY+(v-.5)*SPACE.wallHeight)*point.scale,z:point.z};
}

export function pose(track: Track, progress: number, rings: number, l: Layout): Pose {
  const p = progress/l.spacing;
  const start = 0.55;
  if (!track.transfer) {
    const station=track.index+track.side*p+track.side*start;
    const raw=ringDistance(station,l),span=track.count*l.spacing;
    // Original equally spaced loop. Wrap only after the complete plane has
    // travelled behind the camera; do not accelerate its final approach.
    const distance=raw+Math.ceil((-3-raw)/span)*span;
    return wallPose(track.side, track.slot, distance, l);
  }
  const initial = track.index+start;
  const absolute = initial+p;
  const s = mod(absolute, track.count);
  const b0=rings+l.foldDuration, b1=b0+l.compressedSpan;
  const r0=b1+l.foldDuration, r1=r0+rings;
  const row = track.slot-2;
  if (s<rings) return wallPose(-1, track.slot, l.intake+(rings-s)*l.spacing, l);
  if (s<b0) return turnPose(-1, row, (s-rings)/l.foldDuration, l, 'fold');
  if (s<b1) {
    const cycle = Math.floor(absolute/track.count);
    const entered = p>=0 ? b0+cycle*track.count-initial>0 : b1+cycle*track.count-initial<0;
    // Both rows share fixed block edges while the compressed content flows.
    // Fill the first/last slot to those edges instead of letting moving strips
    // protrude beyond the block or leave a fractional-width end gap.
    const slot=s-b0, centreX=-l.blockWidth/2+slot*l.compressedStripWidth;
    const left=slot<1?-l.blockWidth/2:Math.max(-l.blockWidth/2,centreX-l.compressedStripWidth/2);
    const right=slot>=l.compressedSpan-1?l.blockWidth/2:Math.min(l.blockWidth/2,centreX+l.compressedStripWidth/2);
    return {
      x: (left+right)/2,
      y: (row===0 ? 1:-1)*l.blockRowY, z: -l.blockDepth,
      yaw: 0, pitch: 0, width: right-left, height: l.blockHeight,
      bend: 0, squash: 1, phase: 'compressed', visible: entered,
    };
  }
  if (s<r0) return turnPose(1,row,1-(s-b1)/l.foldDuration,l,'release');
  if (s<r1) return wallPose(1,track.slot,l.intake+(s-r0)*l.spacing,l);
  // Close the physical route beyond the last visible layer, not by deleting
  // an image still at the near border. Both position and orientation are C0.
  const t=(s-r1)/Math.max(0.001,track.count-r1), e=smooth(t);
  const far=depthDistance(l.intake+rings*l.spacing,l);
  const sideX=l.axisOffset-l.wallX;
  return { x:sideX*(1-2*e), y:(row===0?1:-1)*l.rowY,
    z:-far-180*Math.sin(t*Math.PI), yaw:l.wallAngle*(1-2*e),pitch:0,
    width:SPACE.wallWidth,height:SPACE.wallHeight,bend:0,squash:0,phase:'return',visible:true };
}
