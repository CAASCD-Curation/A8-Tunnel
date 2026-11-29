// Extended V1-style rolling window for square panels. Original variants stay intact.
import { SPACE, mod, smooth, pose as originalPose, ringDistance,
  type Layout, type Track, type Pose } from './model-tuned';

// Keep safe near recycling and world velocity. Quantity only changes density.
// Like V1, recycle
// a complete depth station only after every face has passed the camera.
export function ringWindow(l: Layout) {
  return { near: l.nearDepth, span: l.span, far: l.farDepth };
}

export function ringDepth(index: number, side: -1|1, progress: number, rings: number, l: Layout) {
  const raw = ringDistance(index + side * (progress / l.spacing + .55), l);
  const window = ringWindow(l);
  return raw + Math.ceil((window.near - raw) / window.span) * window.span;
}

// The inner photos must occupy the SAME visible depth stations as the other
// faces, rather than an independent, longer window. Central timing is unchanged.
export function transportStages(count: number, rings: number, l: Layout) {
  const window = ringWindow(l);
  const wallSpan = Math.max(0, Math.min(rings, (window.far - l.intake) / l.spacing));
  const foldStart = rings, blockStart = rings + l.foldDuration;
  const blockEnd = blockStart + l.compressedSpan, releaseEnd = blockEnd + l.foldDuration;
  const leftStart = foldStart - wallSpan, rightEnd = releaseEnd + wallSpan;
  const returnSpan = count - rightEnd + leftStart;
  return { ...window, leftStart, foldStart, blockStart, blockEnd, releaseEnd, rightEnd, returnSpan };
}

export function poseV1Cycle(track: Track, progress: number, rings: number, l: Layout): Pose {
  if (!track.transfer) {
    const p = originalPose(track, progress, rings, l);
    return { ...p, z: -ringDepth(track.index, track.side, progress, rings, l) };
  }
  // The transport lane must advance by the same station fraction as the
  // ordinary walls. A fixed legacy spacing leaves missing inner-wall photos
  // whenever the independent layer/depth sliders change the station spacing.
  const s = mod(track.index + .55 + progress / l.spacing, track.count);
  const cycle = transportStages(track.count, rings, l);
  if (s >= cycle.leftStart && s < cycle.rightEnd) {
    return originalPose(track, progress, rings, l);
  }
  // Recycle outside the shared far window without rendering the return route.
  // Like the other walls, photos appear/disappear directly at the far boundary;
  // no returning panel can drift into the vanishing-point opening.
  const t = mod(s - cycle.rightEnd, track.count) / Math.max(.001, cycle.returnSpan);
  const sideX = l.axisOffset - l.wallX;
  return {
    x: sideX * (1 - 2 * smooth(t)), y: (track.slot === 2 ? 1 : -1) * l.rowY,
    z: -cycle.far - 180 * Math.sin(t * Math.PI),
    yaw: t < .5 ? l.wallAngle : -l.wallAngle, pitch: 0,
    width: SPACE.wallWidth, height: SPACE.wallHeight,
    bend: 0, squash: 0, phase: 'return', visible: false,
  };
}

// White physical wall backs occlude the return route with normal depth testing.
// They begin behind the intake edge, so neither the arc nor the centre strips
// are covered. No screen mask, fade, z-index or visibility toggle is involved.
export function innerWallBack(l: Layout, side: -1|1) {
  const near = l.intake - SPACE.wallWidth / 2 * Math.sin(l.wallAngle);
  const far = 4096;
  return {
    x: side * (l.axisOffset - l.wallX - 1e-6), y: 0, z: -(near + far) / 2,
    yaw: Math.PI / 2, width: far - near, height: l.horizontalY * 2,
  };
}
