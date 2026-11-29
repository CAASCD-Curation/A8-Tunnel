// Extended V1-style rolling window for square panels. Original variants stay intact.
import { SPACE, mod, smooth, pose as originalPose, ringDistance,
  type Layout, type Track, type Pose } from './model-square';

// Keep the existing safe near margin, spacing and velocity. Like V1, recycle
// a complete depth station only after every face has passed the camera.
export function ringWindow(rings: number) {
  const near = -3, span = rings * SPACE.ringSpacing;
  return { near, span, far: near + span };
}

export function ringDepth(index: number, side: -1|1, progress: number, rings: number, l: Layout) {
  const raw = ringDistance(index + side * (progress / SPACE.ringSpacing + .55), l);
  const window = ringWindow(rings);
  return raw + Math.ceil((window.near - raw) / window.span) * window.span;
}

// The inner photos must occupy the SAME visible depth stations as the other
// faces, rather than an independent, longer window. Central timing is unchanged.
export function transportStages(count: number, rings: number, l: Layout) {
  const window = ringWindow(rings);
  const wallSpan = Math.max(0, Math.min(rings, (window.far - l.intake) / SPACE.ringSpacing));
  const foldStart = rings, blockStart = rings + SPACE.foldDuration;
  const blockEnd = blockStart + SPACE.capacity, releaseEnd = blockEnd + SPACE.foldDuration;
  const leftStart = foldStart - wallSpan, rightEnd = releaseEnd + wallSpan;
  const returnSpan = count - rightEnd + leftStart;
  return { ...window, leftStart, foldStart, blockStart, blockEnd, releaseEnd, rightEnd, returnSpan };
}

export function poseV1Cycle(track: Track, progress: number, rings: number, l: Layout): Pose {
  if (!track.transfer) {
    const p = originalPose(track, progress, rings, l);
    return { ...p, z: -ringDepth(track.index, track.side, progress, rings, l) };
  }
  const s = mod(track.index + .55 + progress / SPACE.ringSpacing, track.count);
  const cycle = transportStages(track.count, rings, l);
  if (s >= cycle.leftStart && s < cycle.rightEnd) {
    return originalPose(track, progress, rings, l);
  }
  // A genuine concealed return behind the inner photo walls. Reset the plane
  // facing only in this hidden buffer (V1 also recycles off-screen), not by
  // rotating a full-width image through the visible vanishing-point opening.
  const t = mod(s - cycle.rightEnd, track.count) / Math.max(.001, cycle.returnSpan);
  const sideX = l.axisOffset - SPACE.wallX;
  return {
    x: sideX * (1 - 2 * smooth(t)), y: (track.slot === 2 ? 1 : -1) * SPACE.rowY,
    z: -cycle.far - 180 * Math.sin(t * Math.PI),
    yaw: t < .5 ? l.wallAngle : -l.wallAngle, pitch: 0,
    width: SPACE.wallWidth, height: SPACE.wallHeight,
    bend: 0, squash: 0, phase: 'return', visible: true,
  };
}

// White physical wall backs occlude the return route with normal depth testing.
// They begin behind the intake edge, so neither the arc nor the centre strips
// are covered. No screen mask, fade, z-index or visibility toggle is involved.
export function innerWallBack(l: Layout, side: -1|1) {
  const near = l.intake - SPACE.wallWidth / 2 * Math.sin(l.wallAngle);
  const far = 4096;
  return {
    x: side * (l.axisOffset - SPACE.wallX - 1e-6), y: 0, z: -(near + far) / 2,
    yaw: Math.PI / 2, width: far - near, height: SPACE.horizontalY * 2,
  };
}
