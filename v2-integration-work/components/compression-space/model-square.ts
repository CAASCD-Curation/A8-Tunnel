// Opt-in square-panel V1-cycle variant. Original V1 and experiment files stay intact.
export const SPACE = {
  fov: 48, wallYaw: 90, wallX: 2, wallWidth: 1.92, wallHeight: 1.92,
  rowY: 1.30, horizontalWidth: 1.25, horizontalY: 2.72,
  horizontalColumnX: 0.84, ringSpacing: 3.75,
  depthLoops: 4,
  capacity: 5, stripWidth: 0.028, thickness: 0.13,
  whiteGap: 0.25, foldDuration: 1, smoothing: 8.2,
  wheelScale: 0.008, dragScale: 0.0047, pull: 0.4,
  turnRadius: 0.065,
  cameraRotationEnabled: false,
  textureWidth: 768, textureMaxEdge: 1024, seed: 0x51f15e,
} as const;
export type Case = {
  id: string; image: string; title: string; category: string; categoryLabel: string;
  description: string; tags: string[]; year: string; source: string;
  author?: string; catalogueNumber?: string; [key: string]: unknown;
};
export type Archive = { entries: Case[]; meta: { totalEntries: number } };
export type Layout = ReturnType<typeof layout>;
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
  const minimumRings = l
    ? Math.ceil((l.intake + base.rings * SPACE.ringSpacing + 3) / SPACE.ringSpacing)
    : base.rings;
  const rings = Math.max(base.rings * SPACE.depthLoops, minimumRings);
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

export function layout(width: number, height: number) {
  const focal = height / (2*Math.tan(SPACE.fov*Math.PI/360));
  const blockWidth = SPACE.capacity * SPACE.stripWidth;
  const borderX = blockWidth/2 + SPACE.whiteGap;
  // Two parallel axes, not two outward-facing axes. Each synchronized camera
  // is centred on its own axis. The block stays at x=0 in the shared world.
  const axisOffset = SPACE.wallX + borderX;
  const viewWidth = width/2;
  // Centre-plane projections coincide. Photos lie flush on the side walls;
  // the rail starts at their actual leading edge in the same world space.
  const blockDepth = axisOffset*focal/Math.max(1,viewWidth/2);
  const wallAngle = SPACE.wallYaw*Math.PI/180, beta=Math.PI/2-wallAngle;
  const radius = Math.min(SPACE.turnRadius,SPACE.whiteGap);
  const arcRise=radius*(1-Math.sin(beta));
  const intake = blockDepth + arcRise + SPACE.wallWidth/2*Math.cos(beta);
  const scale = blockDepth/(blockDepth+arcRise);
  const blockHeight = SPACE.wallHeight*scale, blockRowY = SPACE.rowY*scale;
  const arcLength = radius*wallAngle;
  const turnEnd = arcLength + SPACE.whiteGap-SPACE.wallWidth/2*Math.sin(beta)-radius*Math.cos(beta);
  return { focal, axisOffset, viewWidth, intake, blockDepth, blockWidth, borderX,
    radius, arcLength, turnEnd, arcRise, beta, wallAngle, blockHeight, blockRowY, blockScale:scale };
}

// World depth is linear: one unit of shared progress moves every wall image
// one unit. Perspective alone makes the projected spacing denser farther away.
export function depthDistance(distance: number, _l: Layout) {
  return distance;
}

// Restore the original fixed station spacing, including the nearest station.
// Never stretch the last interval to put an image behind the camera.
export function ringDistance(station: number, l: Layout) {
  return l.intake+station*SPACE.ringSpacing;
}

function wallPose(side: -1|1, slot: number, distance: number, l: Layout): Pose {
  const vertical = slot < 4, row = slot%2 === 0 ? 1 : -1;
  const localX = vertical ? (slot<2 ? side : -side)*SPACE.wallX
    : (slot%2 === 0 ? -1 : 1)*SPACE.horizontalColumnX;
  const localY = vertical ? row*SPACE.rowY : (slot<6 ? 1 : -1)*SPACE.horizontalY;
  // Centres remain on the same depth stations. Both axes of every wall panel
  // have equal world lengths; perspective alone changes its screen outline.
  return {
    x: side*l.axisOffset + localX,
    y: localY, z: -depthDistance(distance,l),
    yaw: vertical ? (localX<0 ? l.wallAngle : -l.wallAngle) : 0,
    pitch: vertical ? 0 : (slot<6 ? Math.PI/2 : -Math.PI/2),
    width: vertical ? SPACE.wallWidth : SPACE.horizontalWidth,
    height: vertical ? SPACE.wallHeight : SPACE.horizontalWidth,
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
  const scale=1+(l.blockScale-1)*smooth(q/l.arcLength);
  return { x:-side*x,z,yaw:side*Math.atan2(dz,dx),scale };
}

function turnPose(side: -1|1, row: number, t: number, l: Layout, phase: 'fold'|'release'): Pose {
  const e=smooth(t);
  const centre=-SPACE.wallWidth/2+(l.turnEnd+SPACE.wallWidth/2)*e;
  const length=SPACE.wallWidth*(1-e)+SPACE.stripWidth*e;
  const point=turnPoint(side,centre,l);
  return {
    x:point.x,y:(row===0?1:-1)*SPACE.rowY*point.scale,z:point.z,
    yaw:point.yaw,pitch:0,width:length,height:SPACE.wallHeight*point.scale,
    bend:0,squash:e,phase,visible:true,curve:{side,row,centre,length},
  };
}

// Every curved-sheet vertex is sampled from the rail in world space, rather
// than independently rotating a plane and adding an unrelated cosine bulge.
export function sheetVertex(p: Pose, u: number, v: number, l: Layout) {
  if(!p.curve) throw new Error('Expected a transport sheet');
  const {side,row,centre,length}=p.curve;
  const q=centre-side*(u-.5)*length;
  const point=turnPoint(side,q,l);
  return {x:point.x,y:((row===0?1:-1)*SPACE.rowY+(v-.5)*SPACE.wallHeight)*point.scale,z:point.z};
}

export function pose(track: Track, progress: number, rings: number, l: Layout): Pose {
  const p = progress/SPACE.ringSpacing;
  const start = 0.55;
  if (!track.transfer) {
    const station=track.index+track.side*p+track.side*start;
    const raw=ringDistance(station,l),span=track.count*SPACE.ringSpacing;
    // Original equally spaced loop. Wrap only after the complete plane has
    // travelled behind the camera; do not accelerate its final approach.
    const distance=raw+Math.ceil((-3-raw)/span)*span;
    return wallPose(track.side, track.slot, distance, l);
  }
  const initial = track.index+start;
  const absolute = initial+p;
  const s = mod(absolute, track.count);
  const b0=rings+SPACE.foldDuration, b1=b0+SPACE.capacity;
  const r0=b1+SPACE.foldDuration, r1=r0+rings;
  const row = track.slot-2;
  if (s<rings) return wallPose(-1, track.slot, l.intake+(rings-s)*SPACE.ringSpacing, l);
  if (s<b0) return turnPose(-1, row, (s-rings)/SPACE.foldDuration, l, 'fold');
  if (s<b1) {
    const cycle = Math.floor(absolute/track.count);
    const entered = p>=0 ? b0+cycle*track.count-initial>0 : b1+cycle*track.count-initial<0;
    return {
      x: -l.blockWidth/2+(s-b0)*SPACE.stripWidth,
      y: (row===0 ? 1:-1)*l.blockRowY, z: -l.blockDepth,
      yaw: 0, pitch: 0, width: SPACE.stripWidth, height: l.blockHeight,
      bend: 0, squash: 1, phase: 'compressed', visible: entered,
    };
  }
  if (s<r0) return turnPose(1,row,1-(s-b1)/SPACE.foldDuration,l,'release');
  if (s<r1) return wallPose(1,track.slot,l.intake+(s-r0)*SPACE.ringSpacing,l);
  // Close the physical route beyond the last visible layer, not by deleting
  // an image still at the near border. Both position and orientation are C0.
  const t=(s-r1)/Math.max(0.001,track.count-r1), e=smooth(t);
  const far=depthDistance(l.intake+rings*SPACE.ringSpacing,l);
  const sideX=l.axisOffset-SPACE.wallX;
  return { x:sideX*(1-2*e), y:(row===0?1:-1)*SPACE.rowY,
    z:-far-180*Math.sin(t*Math.PI), yaw:l.wallAngle*(1-2*e),pitch:0,
    width:SPACE.wallWidth,height:SPACE.wallHeight,bend:0,squash:0,phase:'return',visible:true };
}
