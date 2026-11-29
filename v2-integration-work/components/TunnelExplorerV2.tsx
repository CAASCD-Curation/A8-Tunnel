'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import ArchiveHeader from './ArchiveHeader';
import TunnelAmbience from './TunnelAmbience';
import V2CompressionChannel, { V2_COMPRESSION } from './V2CompressionChannel';
import type { CompressionProjection } from './V2CompressionChannel';
import { markTunnelSceneReady } from './PageTransition';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnimationEvent as ReactAnimationEvent,
  CSSProperties,
  MutableRefObject,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';

type Entry = {
  id: string;
  index: number;
  row: number;
  category: string;
  categoryLabel: string;
  categoryLabelEn: string;
  title: string;
  source: string;
  year: string;
  tags: string[];
  description: string;
  image: string;
  images: string[];
  catalogueNumber?: string;
  author?: string;
  medium?: string;
  domain?: string;
  collection?: string;
  tunnelFunctions?: string[];
  tunnelType?: string;
  tunnelTypes?: string[];
};

type Archive = {
  meta: {
    title: string;
    concept: string;
    totalEntries: number;
    categories: { id: string; label: string; labelEn: string }[];
  };
  entries: Entry[];
};

type TunnelSide = 'entrance' | 'exit';
type DetailPhase = 'opening' | 'open' | 'closing';

// A uniform cyclic cadence keeps every depth layer continuous. Non-uniform
// far spacing eventually rotates into the foreground in an infinite tunnel
// and creates a visibly empty band between otherwise aligned rows.
const WALL_RING_SPACING = 2.55;
const DOT_RING_SPACING = 4.4;
const CARD_START_DEPTH = 2.7;
// Recycle only after the complete card plane has passed the camera. Keeping
// the wrap point behind the near plane prevents a still-visible near card
// from snapping to the far end of the tunnel.
const WRAP_NEAR = -1.25;
const CAMERA_Z = 3;
const CAMERA_FOV = 56;
// Keep the larger, denser wall-card scale of the previous V2 composition.
const WALL_X = 2.0;
const WALL_ROW_Y = 1.48;
const WALL_ROW_GAP = 0.08;
const HORIZONTAL_ROW_X = 0.9;
const HORIZONTAL_WALL_Y = 2.5;
const WALL_VERTICAL_SHIFT = 0.035;
const CARD_DISTANCE_FACTOR = 5.2;
const HORIZONTAL_CARD_DISTANCE_FACTOR = 3.25;
// These are the V2 tile dimensions in app/v2/v2.css.
const CARD_TILE_WIDTH = 148;
const CARD_TILE_HEIGHT = 172;
const CARD_HALF_HEIGHT = CARD_TILE_HEIGHT * CARD_DISTANCE_FACTOR / 800;
// The visible vertical edge of a wall card is slightly taller than its
// centre-plane projection when it reaches the frame. Extend each compressed
// row toward the centre by the same measured amount, keeping its outer edge
// aligned with the upper/lower frame edges and preserving the gap.
const WALL_EXIT_EDGE_CORRECTION = 0.11;
const COMPRESSION_HALF_HEIGHT = CARD_HALF_HEIGHT + WALL_EXIT_EDGE_CORRECTION;
const COMPRESSION_ROW_Y = WALL_ROW_Y + WALL_ROW_GAP - WALL_EXIT_EDGE_CORRECTION;
// Match the existing compression geometry without resizing or distorting any
// card. Moving the wall plane slightly inward provides the needed projection.
const WALL_CARD_X = WALL_X * CARD_HALF_HEIGHT / COMPRESSION_HALF_HEIGHT;
const WALL_CARD_ROW_Y = COMPRESSION_ROW_Y * WALL_CARD_X / WALL_X;
const WALL_CARD_VERTICAL_SHIFT = WALL_VERTICAL_SHIFT * WALL_CARD_X / WALL_X;
// The centre-facing wall reads too narrow in the shared-camera composition.
// Move this plane outward and scale its cards uniformly to preserve their
// projected height while restoring the reference's near-wall width.
const INNER_WALL_CARD_X = WALL_CARD_X + 0.32;
const INNER_WALL_RATIO = INNER_WALL_CARD_X / WALL_CARD_X;
const INNER_WALL_DISTANCE_FACTOR = CARD_DISTANCE_FACTOR * INNER_WALL_RATIO;
const COMPRESSION_PROJECTION: CompressionProjection = {
  wallX: WALL_X,
  cardWallX: INNER_WALL_CARD_X,
  rowY: WALL_CARD_ROW_Y * INNER_WALL_RATIO,
  verticalShift: WALL_CARD_VERTICAL_SHIFT * INNER_WALL_RATIO,
  cardHalfDepth: CARD_TILE_WIDTH * INNER_WALL_DISTANCE_FACTOR / 800,
  cardHalfHeight: CARD_TILE_HEIGHT * INNER_WALL_DISTANCE_FACTOR / 800,
  cameraFov: CAMERA_FOV,
  firstRingDistance: CAMERA_Z + CARD_START_DEPTH,
  ringSpacing: WALL_RING_SPACING,
};
// At the viewport's inner edge, perspective makes one world unit span
// viewportHalfWidth / wallX pixels. Solve the wall card's x/y coordinates
// against the existing compression block's projected half-height and row
// centre. Whenever the card's inward vertical edge reaches the viewport
// boundary, its upper/lower screen coordinates match the compression block.
// Both tunnels use these same absolute coordinates; the exit camera supplies
// the mirror image. The card itself keeps its original width/height ratio.

const EXIT_CAMERA_PLANE_FLIP = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 1, 0),
  Math.PI,
);
const CARD_SLOTS = [
  { surface: 'left', lane: 1 },
  { surface: 'left', lane: -1 },
  { surface: 'right', lane: 1 },
  { surface: 'right', lane: -1 },
  { surface: 'ceiling', lane: -1 },
  { surface: 'ceiling', lane: 1 },
  { surface: 'floor', lane: -1 },
  { surface: 'floor', lane: 1 },
] as const;
type SceneCard = { entry: Entry; slot: number };
type SceneSegmentPlan = { key: string; depth: number; ringIndex: number; slots: number[] };

function getSceneRingCount(total: number) {
  return Math.max(1, Math.floor(total / CARD_SLOTS.length));
}

function depthAtRing(ring: number, ringCount: number, baseDepthSpan: number) {
  if (ringCount <= 1) return CARD_START_DEPTH;
  return CARD_START_DEPTH + baseDepthSpan * ring / (ringCount - 1);
}

function buildSceneSegments(entries: Entry[]): SceneSegmentPlan[] {
  if (!entries.length) return [];
  const ringCount = getSceneRingCount(entries.length);
  const baseDepthSpan = (ringCount - 1) * WALL_RING_SPACING;
  // Each physical layer is a complete eight-card ring. The two cases beyond
  // the 80 visible slots stay in the same deterministic sequence and rotate
  // into a ring only when that complete ring crosses the camera boundary.
  return Array.from({ length: ringCount }, (_, ringIndex) => ({
    key: `ring-${ringIndex}`,
    depth: depthAtRing(ringIndex, ringCount, baseDepthSpan),
    ringIndex,
    slots: CARD_SLOTS.map((_, slot) => slot),
  }));
}

const INFO_CATEGORY_LABELS: Record<string, string> = {
  art: '艺术档案',
  literature: '文学文本',
  social: '社会素材',
  form: '形式语言',
};

function formatArchiveId(value: string) {
  return value;
}

function normalizeArchiveTags(tags: string[] = []) {
  return [
    ...new Set(
      tags
        .flatMap((tag) => tag.split(/\s+\/\s+|[、，,;；\n]+/))
        .map((tag) => tag.trim())
        .filter((tag) => tag && !/^(?:[-—–]+|无|暂无|n\/a)$/i.test(tag)),
    ),
  ];
}

function getArchiveTags(entry: Entry) {
  const original = normalizeArchiveTags(entry.tags);
  if (original.length) return original;
  return normalizeArchiveTags([
    ...(entry.tunnelTypes || []),
    entry.tunnelType || '',
    entry.domain || '',
    ...(entry.tunnelFunctions || []),
  ]).slice(0, 4);
}

function seededShuffle<T>(values: T[], seed = 0x51f15e) {
  const result = values.slice();
  let state = seed >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function splitEntries(entries: Entry[]) {
  const shuffled = seededShuffle(entries);
  const midpoint = Math.ceil(shuffled.length / 2);
  return {
    entrance: shuffled.slice(0, midpoint),
    exit: shuffled.slice(midpoint),
  };
}

function compressionRows(distribution: ReturnType<typeof splitEntries>) {
  const upper: Entry[] = [];
  const lower: Entry[] = [];
  const upperSlots = [0, 2, 4, 5];
  const lowerSlots = [1, 3, 6, 7];
  const rings = Math.max(
    Math.ceil(distribution.entrance.length / CARD_SLOTS.length),
    Math.ceil(distribution.exit.length / CARD_SLOTS.length),
  );
  for (let ring = 0; ring < rings; ring += 1) {
    for (const slot of upperSlots) {
      for (const side of [distribution.entrance, distribution.exit]) {
        const entry = side[ring * CARD_SLOTS.length + slot];
        if (entry) upper.push(entry);
      }
    }
    for (const slot of lowerSlots) {
      for (const side of [distribution.entrance, distribution.exit]) {
        const entry = side[ring * CARD_SLOTS.length + slot];
        if (entry) lower.push(entry);
      }
    }
  }
  return { upper, lower };
}

function surfaceTransform(slot: (typeof CARD_SLOTS)[number]) {
  if (slot.surface === 'left') {
    return {
      position: [-WALL_CARD_X, slot.lane * WALL_CARD_ROW_Y - WALL_CARD_VERTICAL_SHIFT, 0] as [number, number, number],
      rotation: [0, Math.PI / 2, 0] as [number, number, number],
    };
  }
  if (slot.surface === 'right') {
    return {
      position: [INNER_WALL_CARD_X,
        (slot.lane * WALL_CARD_ROW_Y - WALL_CARD_VERTICAL_SHIFT) * INNER_WALL_RATIO,
        0] as [number, number, number],
      rotation: [0, -Math.PI / 2, 0] as [number, number, number],
    };
  }
  if (slot.surface === 'ceiling') {
    return {
      position: [slot.lane * HORIZONTAL_ROW_X, HORIZONTAL_WALL_Y, 0] as [number, number, number],
      rotation: [Math.PI / 2, 0, 0] as [number, number, number],
    };
  }
  return {
    position: [slot.lane * HORIZONTAL_ROW_X, -HORIZONTAL_WALL_Y, 0] as [number, number, number],
    rotation: [-Math.PI / 2, 0, 0] as [number, number, number],
  };
}

function ArchiveCard3D({
  entry,
  slot,
  side,
  dragGestureRef,
  onOpen,
}: {
  entry: Entry;
  slot: number;
  side: TunnelSide;
  dragGestureRef: MutableRefObject<boolean>;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
}) {
  const transform = surfaceTransform(CARD_SLOTS[slot]);
  const horizontal = CARD_SLOTS[slot].surface === 'ceiling' || CARD_SLOTS[slot].surface === 'floor';
  const distanceFactor = horizontal ? HORIZONTAL_CARD_DISTANCE_FACTOR
    : CARD_SLOTS[slot].surface === 'right' ? INNER_WALL_DISTANCE_FACTOR
      : CARD_DISTANCE_FACTOR;
  // The surfaces share one depth layer. Their visible front edges, not merely
  // their centres, should line up along that layer as a single four-wall ring.
  const nearHalfDepth = horizontal
    ? CARD_TILE_HEIGHT * distanceFactor / 1600
    : CARD_TILE_WIDTH * distanceFactor / 1600;
  const layerNearHalfDepth = CARD_TILE_WIDTH * INNER_WALL_DISTANCE_FACTOR / 1600;
  const projectedHalfWidth = CARD_TILE_WIDTH * distanceFactor / 800;
  const projectedHalfHeight = CARD_TILE_HEIGHT * distanceFactor / 800;
  const facingRef = useRef<THREE.Group>(null);
  const hoverAmount = useRef(0);
  const liftTarget = useRef(new THREE.Vector3());
  const localCameraPosition = useRef(new THREE.Vector3());
  const cameraWorldQuaternion = useRef(new THREE.Quaternion());
  const parentWorldQuaternion = useRef(new THREE.Quaternion());
  const hoverQuaternion = useRef(new THREE.Quaternion());
  const [hovered, setHovered] = useState(false);
  const baseQuaternion = useMemo(() => {
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(...transform.rotation));
    // Express the exit resting pose in its camera coordinate system. Applying
    // the same half-turn to both the resting and hover orientations makes its
    // complete screen-space flip path identical to the entrance animation.
    // Only the side walls need their inward-facing normal reversed in the
    // mirrored tunnel. Flipping the ceiling/floor also inverted those images.
    if (side === 'exit' && !horizontal) quaternion.premultiply(EXIT_CAMERA_PLANE_FLIP);
    return quaternion;
  }, [side, slot, transform.rotation]);
  const basePosition = useMemo(
    () => new THREE.Vector3((side === 'exit' ? -1 : 1) * transform.position[0],
      transform.position[1], layerNearHalfDepth - nearHalfDepth),
    [side, transform.position, layerNearHalfDepth, nearHalfDepth],
  );

  useFrame(({ camera }, delta) => {
    const facing = facingRef.current;
    if (!facing) return;
    if (!hovered && hoverAmount.current < 0.002) {
      if (hoverAmount.current !== 0) {
        hoverAmount.current = 0;
        facing.position.copy(basePosition);
        facing.quaternion.copy(baseQuaternion);
      }
      return;
    }
    hoverAmount.current = THREE.MathUtils.damp(hoverAmount.current, hovered ? 1 : 0, 6.2, delta);
    const eased = THREE.MathUtils.smoothstep(hoverAmount.current, 0, 1);
    // Convert the camera's world orientation into the card parent's local
    // space. At full hover the image plane is therefore parallel to the
    // camera plane on every wall, ceiling and floor, in both tunnels.
    camera.getWorldQuaternion(cameraWorldQuaternion.current);
    facing.parent?.getWorldQuaternion(parentWorldQuaternion.current);
    hoverQuaternion.current
      .copy(parentWorldQuaternion.current)
      .invert()
      .multiply(cameraWorldQuaternion.current);
    // q and -q represent the same orientation. Keep the target in the same
    // quaternion hemisphere as the resting pose so the card takes the short,
    // consistent route instead of twisting through a full turn.
    if (baseQuaternion.dot(hoverQuaternion.current) < 0) {
      hoverQuaternion.current.set(
        -hoverQuaternion.current.x,
        -hoverQuaternion.current.y,
        -hoverQuaternion.current.z,
        -hoverQuaternion.current.w,
      );
    }
    facing.quaternion.slerpQuaternions(baseQuaternion, hoverQuaternion.current, eased);
    localCameraPosition.current.copy(camera.position);
    facing.parent?.worldToLocal(localCameraPosition.current);
    liftTarget.current
      .copy(localCameraPosition.current)
      .sub(basePosition)
      .normalize()
      .multiplyScalar(0.14 * eased)
      .add(basePosition);
    facing.position.lerp(liftTarget.current, 1 - Math.exp(-8 * delta));
  });

  return (
    <group ref={facingRef} position={basePosition} quaternion={baseQuaternion}
      userData={{ lampOccluder: true, halfWidth: projectedHalfWidth,
        halfHeight: projectedHalfHeight }}>
      {/* The archive image is DOM-backed for its existing hover and detail UI.
          This colorless world-space plane writes its matching depth so the
          compression meshes can pass behind a nearer wall image. It is omitted
          from raycasts; Html's occlusion ray instead tests the compression mesh. */}
      <mesh raycast={() => null}>
        <planeGeometry args={[projectedHalfWidth * 2, projectedHalfHeight * 2]} />
        <meshBasicMaterial colorWrite={false} depthWrite side={THREE.DoubleSide} />
      </mesh>
      <Html
        transform
        occlude
        distanceFactor={distanceFactor}
        center
        zIndexRange={hovered ? [38, 38] : slot < 4 ? [34, 31] : [20, 1]}
        style={{ pointerEvents: 'auto' }}
      >
        <button
          type="button"
          className={'archive-image-tile v2-archive-image-tile' + (hovered ? ' is-hovered' : '')}
          data-v2-side={side}
          data-v2-slot={slot}
          data-v2-id={entry.id}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onClick={(event) => {
            event.stopPropagation();
            if (dragGestureRef.current) {
              event.preventDefault();
              dragGestureRef.current = false;
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            onOpen(entry, {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            });
          }}
          aria-label={'查看 ' + entry.title}
        >
          {entry.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="archive-image-media" src={entry.image} alt="" loading="lazy" />
          ) : (
            <span className="archive-image-missing" aria-hidden="true" />
          )}
          <span className="archive-image-number">{formatArchiveId(entry.id)}</span>
        </button>
      </Html>
    </group>
  );
}

function TunnelSegment({
  entries,
  slots,
  ringIndex,
  ringCount,
  depth,
  side,
  loopLength,
  progressRef,
  sideSlope,
  dragGestureRef,
  onOpen,
}: {
  entries: Entry[];
  slots: number[];
  ringIndex: number;
  ringCount: number;
  depth: number;
  side: TunnelSide;
  loopLength: number;
  progressRef: MutableRefObject<number>;
  sideSlope: number;
  dragGestureRef: MutableRefObject<boolean>;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const previousDistanceRef = useRef<number | null>(null);
  const initialOrdinal = ringIndex - Math.floor(
    (CAMERA_Z + depth - WRAP_NEAR) / loopLength,
  ) * ringCount;
  const ordinalRef = useRef(initialOrdinal);
  const [entryOrdinal, setEntryOrdinal] = useState(initialOrdinal);
  const cards = useMemo<SceneCard[]>(() => slots.map((slot, slotIndex) => {
    const rawIndex = entryOrdinal * CARD_SLOTS.length + slotIndex;
    const entryIndex = THREE.MathUtils.euclideanModulo(rawIndex, entries.length);
    return { entry: entries[entryIndex], slot };
  }), [entries, entryOrdinal, slots]);

  useEffect(() => {
    ordinalRef.current = initialOrdinal;
    setEntryOrdinal(initialOrdinal);
    previousDistanceRef.current = null;
  }, [entries, initialOrdinal]);

  useFrame(() => {
    const distance = WRAP_NEAR + THREE.MathUtils.euclideanModulo(
      CAMERA_Z + depth + (side === 'entrance' ? -1 : 1) * progressRef.current - WRAP_NEAR,
      loopLength,
    );
    const previousDistance = previousDistanceRef.current;
    if (previousDistance !== null) {
      const jump = distance - previousDistance;
      if (jump > loopLength / 2 || jump < -loopLength / 2) {
        ordinalRef.current += jump > 0 ? ringCount : -ringCount;
        setEntryOrdinal(ordinalRef.current);
      }
    }
    previousDistanceRef.current = distance;
    if (groupRef.current) groupRef.current.position.set(sideSlope * distance, 0, -distance);
  });
  return (
    <group ref={groupRef}
      position={[sideSlope * (CAMERA_Z + depth), 0, -(CAMERA_Z + depth)]}
      rotation={[0, -Math.atan(sideSlope), 0]}>
      {cards.map(({ entry, slot }) => (
        <ArchiveCard3D
          key={`${entry.id}-${slot}`}
          entry={entry}
          slot={slot}
          side={side}
          dragGestureRef={dragGestureRef}
          onOpen={onOpen}
        />
      ))}
    </group>
  );
}

function V2TunnelDots({
  side,
  sideSlope,
  loopLength,
  lightsOff,
  progressRef,
  glowCanvasRef,
}: {
  side: TunnelSide;
  sideSlope: number;
  loopLength: number;
  lightsOff: boolean;
  progressRef: MutableRefObject<number>;
  glowCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
}) {
  const { camera, scene, size, gl } = useThree();
  const projected = useMemo(() => new THREE.Vector3(), []);
  const geometry = useMemo(() => {
    const dotCount = 64;
    const rings = Math.ceil(loopLength / DOT_RING_SPACING);
    const positions = new Float32Array(rings * dotCount * 3);
    for (let ring = 0; ring < rings; ring += 1) {
      for (let dot = 0; dot < dotCount; dot += 1) {
        const angle = (dot / dotCount) * Math.PI * 2;
        const index = (ring * dotCount + dot) * 3;
        const y = Math.sin(angle) * 3.42;
        positions[index] = Math.cos(angle) * (WALL_X + 0.35);
        positions[index + 1] = y;
        positions[index + 2] = 4.5 + ring * loopLength / rings;
      }
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return result;
  }, [loopLength]);

  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDark: { value: lightsOff ? 1 : 0 },
      uProgress: { value: 0 },
      uSpan: { value: loopLength },
      uHeight: { value: 1 },
      uForward: { value: side === 'entrance' ? -1 : 1 },
      uSlope: { value: sideSlope },
    },
    vertexShader: `
      uniform float uDark, uProgress, uSpan, uHeight, uForward, uSlope;
      varying float vTop, vFade;
      void main() {
        float travel = uForward * uProgress;
        float distance = ${WRAP_NEAR.toFixed(1)} + mod(mod(position.z + travel - ${WRAP_NEAR.toFixed(1)}, uSpan) + uSpan, uSpan);
        vec3 p = vec3(position.x + uSlope * distance, position.y, -distance);
        vec4 view = viewMatrix * vec4(p, 1.0);
        float distanceZ = max(0.1, -view.z);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.032 * uHeight * projectionMatrix[1][1] / distanceZ, 0.7, 4.2);
        vTop = step(-1.1, p.y);
        vFade = smoothstep(2.5, 7.0, distance) * (1.0 - smoothstep(uSpan - 8.0, uSpan, distance));
        vFade *= 1.0 - smoothstep(55.0, 100.0, distanceZ);
      }
    `,
    fragmentShader: `
      uniform float uDark;
      varying float vTop, vFade;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        if (radius > 1.0) discard;
        float core = 1.0 - smoothstep(0.63, 1.0, radius);
        float lamp = uDark * vTop;
        vec3 color = mix(vec3(0.07), vec3(0.94, 0.92, 0.87), lamp);
        float halo = lamp * (1.0 - smoothstep(0.55, 1.0, radius)) * 0.18;
        gl_FragColor = vec4(color, vFade * (core * mix(0.64, 0.84, uDark) + halo));
      }
    `,
  }), [side, loopLength, sideSlope]);

  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((state, delta) => {
    material.uniforms.uDark.value = THREE.MathUtils.damp(material.uniforms.uDark.value, lightsOff ? 1 : 0, 10, delta);
    material.uniforms.uProgress.value = progressRef.current;
    material.uniforms.uHeight.value = state.size.height * state.gl.getPixelRatio();
    const canvas = glowCanvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width;
      canvas.height = size.height;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!lightsOff) return;
    camera.updateMatrixWorld();
    const positions = geometry.attributes.position.array;
    const forward = side === 'entrance' ? -1 : 1;
    for (let index = 0; index < positions.length; index += 3) {
      if (positions[index + 1] < -1.1) continue;
      const distance = WRAP_NEAR + THREE.MathUtils.euclideanModulo(
        positions[index + 2] + forward * progressRef.current - WRAP_NEAR,
        loopLength,
      );
      if (distance < 3 || distance > 62) continue;
      projected.set(positions[index] + sideSlope * distance, positions[index + 1], -distance)
        .applyMatrix4(camera.matrixWorldInverse);
      const viewDistance = -projected.z;
      if (viewDistance < 1) continue;
      projected.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) continue;
      const x = (projected.x + 1) * size.width / 2;
      const y = (1 - projected.y) * size.height / 2;
      const radius = THREE.MathUtils.clamp(0.016 * size.height * camera.projectionMatrix.elements[5] / viewDistance, 0.45, 1.6);
      const alpha = 0.34 * (1 - THREE.MathUtils.smoothstep(distance, loopLength - 8, loopLength));
      context.fillStyle = `rgba(240,235,220,${alpha * 0.13})`;
      context.beginPath(); context.arc(x, y, radius * 3, 0, Math.PI * 2); context.fill();
      context.fillStyle = `rgba(240,235,220,${alpha})`;
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill();
    }
    // The glow is above the dark mask, so subtract each photo's true
    // projected quadrilateral. The dots remain spatially behind the images.
    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    scene.traverse((object) => {
      if (!object.userData.lampOccluder) return;
      object.updateWorldMatrix(true, false);
      const { halfWidth: w, halfHeight: h } = object.userData;
      const corners = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) =>
        new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
      const clipped: THREE.Vector3[] = [];
      const nearZ = -(camera as THREE.PerspectiveCamera).near;
      for (let i = 0; i < corners.length; i += 1) {
        const a = corners[i], b = corners[(i + 1) % corners.length];
        const aInside = a.z <= nearZ, bInside = b.z <= nearZ;
        if (aInside) clipped.push(a);
        if (aInside !== bInside) clipped.push(a.clone().lerp(b, (nearZ - a.z) / (b.z - a.z)));
      }
      if (clipped.length < 3) return;
      context.beginPath();
      clipped.forEach((corner, i) => {
        corner.applyMatrix4(camera.projectionMatrix);
        const x = (corner.x + 1) * size.width / 2;
        const y = (1 - corner.y) * size.height / 2;
        if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.closePath(); context.fill();
    });
    context.globalCompositeOperation = 'source-over';
  });

  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

function V2CameraRig({
  viewRef,
}: {
  viewRef: MutableRefObject<{ yaw: number; pitch: number }>;
}) {
  // The two tunnels and the compression block all read this one camera.
  useFrame(({ camera }, delta) => {
    camera.rotation.order = 'YXZ';
    camera.rotation.y = THREE.MathUtils.damp(
      camera.rotation.y,
      viewRef.current.yaw,
      7.2,
      delta,
    );
    camera.rotation.x = THREE.MathUtils.damp(camera.rotation.x, viewRef.current.pitch, 7.2, delta);
  });
  return null;
}

function V2FlashlightProjection({
  side,
  sideSlope,
  paneRef,
  activeSideRef,
  radiusRef,
  enabled,
}: {
  side: TunnelSide;
  sideSlope: number;
  paneRef: MutableRefObject<HTMLElement | null>;
  activeSideRef: MutableRefObject<TunnelSide>;
  radiusRef: MutableRefObject<number>;
  enabled: boolean;
}) {
  const { camera, gl, size } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);

  useFrame((_, delta) => {
    const pane = paneRef.current;
    if (!pane || !enabled || activeSideRef.current !== side) return;
    const canvasRect = gl.domElement.getBoundingClientRect();
    const paneRect = pane.getBoundingClientRect();
    const globalX = Number.parseFloat(pane.style.getPropertyValue('--flashlight-x'));
    const globalY = Number.parseFloat(pane.style.getPropertyValue('--flashlight-y'));
    const clientX = Number.isFinite(globalX) ? paneRect.left + globalX : canvasRect.left + canvasRect.width / 2;
    const clientY = Number.isFinite(globalY) ? paneRect.top + globalY : canvasRect.top + canvasRect.height / 2;
    pointer.set(
      ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1,
      1 - ((clientY - canvasRect.top) / canvasRect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const { origin, direction } = raycaster.ray;
    const wallDenominator = direction.x + sideSlope * direction.z;
    const wallOrigin = origin.x + sideSlope * origin.z;
    const wallDistances = Math.abs(wallDenominator) > 0.0001
      ? [WALL_X, -WALL_X].map((wall) => (wall - wallOrigin) / wallDenominator)
      : [];
    const tx = Math.min(...wallDistances.filter((value) => value > 0), Infinity);
    const ty = Math.abs(direction.y) > 0.0001
      ? ((direction.y > 0 ? HORIZONTAL_WALL_Y : -HORIZONTAL_WALL_Y) - origin.y) / direction.y
      : Infinity;
    const distance = Math.min(tx > 0 ? tx : Infinity, ty > 0 ? ty : Infinity);
    const target = THREE.MathUtils.clamp(
      size.height * 2.2 / Math.max(4.8, distance),
      64,
      Math.min(330, size.height * 0.43),
    );
    radiusRef.current = THREE.MathUtils.damp(radiusRef.current, target, 12, delta);
    pane.style.setProperty('--flashlight-radius', radiusRef.current.toFixed(2) + 'px');
  });
  return null;
}

function V2WorldContent({
  distribution,
  compressedCases,
  loopLength,
  entranceGlowRef,
  exitGlowRef,
  lightsOff,
  flashlightOn,
  paneRef,
  activeSideRef,
  radiusRef,
  dragGestureRef,
  progressRef,
  progressOffsetRef,
  viewRef,
  onOpen,
}: {
  distribution: ReturnType<typeof splitEntries>;
  compressedCases: ReturnType<typeof compressionRows>;
  loopLength: number;
  entranceGlowRef: MutableRefObject<HTMLCanvasElement | null>;
  exitGlowRef: MutableRefObject<HTMLCanvasElement | null>;
  lightsOff: boolean;
  flashlightOn: boolean;
  paneRef: MutableRefObject<HTMLElement | null>;
  activeSideRef: MutableRefObject<TunnelSide>;
  radiusRef: MutableRefObject<number>;
  dragGestureRef: MutableRefObject<boolean>;
  progressRef: MutableRefObject<number>;
  progressOffsetRef: MutableRefObject<number>;
  viewRef: MutableRefObject<{ yaw: number; pitch: number }>;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
}) {
  const { size } = useThree();
  const gap = THREE.MathUtils.clamp(window.innerWidth * 0.05, 54, 96);
  const focal = size.height / (2 * Math.tan(CAMERA_FOV * Math.PI / 360));
  const centreSlope = (size.width + gap) / (4 * focal);
  const entranceSegments = useMemo(() => buildSceneSegments(distribution.entrance),
    [distribution.entrance]);
  const exitSegments = useMemo(() => buildSceneSegments(distribution.exit),
    [distribution.exit]);
  return (
    <>
      <V2CameraRig viewRef={viewRef} />
      {(['entrance', 'exit'] as const).map((side) => {
        const sideSlope = (side === 'entrance' ? -1 : 1) * centreSlope;
        const entries = distribution[side];
        const segments = side === 'entrance' ? entranceSegments : exitSegments;
        const glowCanvasRef = side === 'entrance' ? entranceGlowRef : exitGlowRef;
        return (
          <group key={side}>
            <V2TunnelDots side={side} sideSlope={sideSlope} loopLength={loopLength}
              lightsOff={lightsOff} progressRef={progressRef} glowCanvasRef={glowCanvasRef} />
            {segments.map((segment) => (
              <TunnelSegment key={side + '-' + segment.key}
                entries={entries} slots={segment.slots}
                ringIndex={segment.ringIndex} ringCount={segments.length}
                depth={segment.depth} side={side} sideSlope={sideSlope}
                loopLength={loopLength} progressRef={progressRef}
                dragGestureRef={dragGestureRef} onOpen={onOpen} />
            ))}
            <V2FlashlightProjection side={side} sideSlope={sideSlope}
              paneRef={paneRef} activeSideRef={activeSideRef}
              radiusRef={radiusRef} enabled={lightsOff && flashlightOn} />
          </group>
        );
      })}
      <V2CompressionChannel upper={compressedCases.upper} lower={compressedCases.lower}
        projection={COMPRESSION_PROJECTION} progressRef={progressRef}
        progressOffsetRef={progressOffsetRef} />
    </>
  );
}

// DEPTH/SIGNAL text updates should not reconcile hundreds of CSS3D cards.
const MemoV2WorldContent = memo(V2WorldContent);

function WallLightSwitch({
  lightsOff,
  onToggle,
}: {
  lightsOff: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={'wall-light-switch' + (lightsOff ? ' is-off' : '')}
      aria-label={lightsOff ? 'LIGHT OFF，点击开灯' : 'LIGHT ON，点击关灯'}
      aria-pressed={lightsOff}
      onClick={onToggle}
    >
      <svg
        className="light-switch-lamp"
        viewBox="0 0 18 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        aria-hidden="true"
      >
        <path d="M9 1V6H5L1.5 12H16.5L13 6H12" />
        <path d="M6.5 12a2.5 2.5 0 0 0 5 0" />
        {!lightsOff && <path d="M9 16.5V19M4.5 15.5L2.5 17.5M13.5 15.5L15.5 17.5" />}
      </svg>
    </button>
  );
}

function WallFlashlightSwitch({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="wall-light-switch wall-flashlight-switch is-off"
      aria-label={enabled ? '手电筒已开启，点击关闭' : '手电筒已关闭，点击开启'}
      aria-pressed={enabled}
      onClick={onToggle}
    >
      <svg
        className="light-switch-lamp flashlight-switch-icon"
        viewBox="0 0 24 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        aria-hidden="true"
      >
        <path d="M2 5H11V9H2Z" />
        <path d="M5 5V3H8V5" />
        <path d="M11 4L17 2V12L11 10Z" />
        {enabled && <path d="M19 3L23 1M19 7H24M19 11L23 13" />}
      </svg>
    </button>
  );
}

function TunnelSignal({ depth }: { depth: number }) {
  const bars = depth < 18 ? 4 : depth < 34 ? 3 : depth < 50 ? 2 : depth < 64 ? 1 : 0;
  return (
    <div className="tunnel-signal" role="img" aria-label={'信号强度 ' + bars + '/4'}>
      <span>SIGNAL</span>
      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
        {[0, 1, 2, 3].map((bar) => (
          <rect
            key={bar}
            x={1 + bar * 7}
            y={15 - bar * 4}
            width="4"
            height={4 + bar * 4}
            fill={bar < bars ? 'currentColor' : 'none'}
            opacity={bar < bars ? 1 : 0.25}
          />
        ))}
      </svg>
      {bars === 0 && <span className="signal-empty">NO SIGNAL</span>}
    </div>
  );
}

function revealStep(step: number) {
  return { '--reveal-step': step } as CSSProperties;
}

function ArchiveDetailCard({
  entry,
  phase,
  origin,
  onClose,
  onAnimationEnd,
}: {
  entry: Entry;
  phase: DetailPhase;
  origin: { x: number; y: number };
  onClose: () => void;
  onAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const facts = [
    { label: '作品', value: entry.title },
    { label: '作者', value: entry.author || entry.source || '—' },
    { label: '年代', value: entry.year || '—' },
    { label: '类型', value: INFO_CATEGORY_LABELS[entry.category] || entry.categoryLabel },
  ];
  const cardStyle = {
    '--archive-origin-x': origin.x + 'px',
    '--archive-origin-y': origin.y + 'px',
  } as CSSProperties;

  return (
    <div className={'archive-detail-layer is-' + phase}>
      <button type="button" className="archive-detail-backdrop" onClick={onClose} aria-label="关闭档案卡" />
      <aside
        className="archive-detail-card"
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-label={entry.title + ' 档案资料'}
        onAnimationEnd={onAnimationEnd}
      >
        <figure className="archive-detail-visual">
          {entry.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={entry.image} alt={entry.title} loading="eager" />
          ) : (
            <span className="archive-image-missing" aria-hidden="true" />
          )}
        </figure>
        <div className="archive-detail-copy">
          <button type="button" className="archive-detail-close" onClick={onClose} aria-label="关闭档案卡">×</button>
          <h2 className="archive-detail-id archive-detail-reveal" style={revealStep(0)}>
            {formatArchiveId(entry.catalogueNumber || entry.id)}
          </h2>
          <dl className="archive-detail-facts">
            {facts.map(({ label, value }, index) => (
              <div className="archive-detail-reveal" style={revealStep(index + 1)} key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <section className="archive-detail-description archive-detail-reveal" style={revealStep(5)}>
            <h3>简介</h3>
            <p>{entry.description || '—'}</p>
          </section>
          <section className="archive-detail-tags archive-detail-reveal" style={revealStep(6)}>
            <div>{getArchiveTags(entry).map((tag) => <span key={tag}>{tag}</span>)}</div>
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function TunnelExplorerV2({ archive }: { archive: Archive }) {
  const entries = useMemo(
    () => archive.entries.map((entry) => ({
      ...entry,
      title: entry.title.replace(/[《》〈〉]/g, '').trim(),
    })),
    [archive.entries],
  );
  const distribution = useMemo(() => splitEntries(entries), [entries]);
  const compressedCases = useMemo(() => compressionRows(distribution), [distribution]);
  const maxSceneRingCount = Math.max(
    getSceneRingCount(distribution.entrance.length),
    getSceneRingCount(distribution.exit.length),
  );
  // Keep the entire initial depth lattice in front of the camera. The old
  // period only covered the difference between first and last ring, so its
  // final two rings wrapped behind the viewer on the opening frame and CSS3D
  // projected them back as giant overlapping sheets.
  const baseDepthSpan = Math.max(
    WALL_RING_SPACING,
    (maxSceneRingCount - 1) * WALL_RING_SPACING,
  );
  const loopLength = baseDepthSpan + (CAMERA_Z + CARD_START_DEPTH - WRAP_NEAR)
    + WALL_RING_SPACING;
  const progressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const progressOffsetRef = useRef(0);
  const viewRef = useRef({ yaw: 0, pitch: 0 });
  const dragGestureRef = useRef(false);
  const activeSideRef = useRef<TunnelSide>('entrance');
  const flashlightRadiusRef = useRef(90);
  const entranceGlowRef = useRef<HTMLCanvasElement | null>(null);
  const exitGlowRef = useRef<HTMLCanvasElement | null>(null);
  const paneRef = useRef<HTMLElement>(null);
  const dragRef = useRef({
    down: false,
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
  });
  const [displayProgress, setDisplayProgress] = useState(0);
  const [lightsOff, setLightsOff] = useState(true);
  const [flashlightOn, setFlashlightOn] = useState(true);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [detailPhase, setDetailPhase] = useState<DetailPhase>('opening');
  const [detailOrigin, setDetailOrigin] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    pane.style.setProperty('--flashlight-x', `${pane.clientWidth / 4}px`);
    pane.style.setProperty('--flashlight-y', `${pane.clientHeight / 2}px`);
  }, []);

  useEffect(() => {
    if (document.documentElement.dataset.pageTransition !== 'active') return;
    let cancelled = false;
    let frame = 0;
    const expected = entries.filter((entry) => entry.image).length;
    const check = () => {
      if (cancelled) return;
      const images = Array.from(document.querySelectorAll<HTMLImageElement>('.v2-archive-image-tile img'));
      if (images.length < expected) {
        frame = requestAnimationFrame(check);
        return;
      }
      images.forEach((image) => { image.loading = 'eager'; });
      if (images.some((image) => !image.complete)) {
        frame = requestAnimationFrame(check);
        return;
      }
      Promise.all([document.fonts.ready, ...images.map((image) => image.decode().catch(() => undefined))])
        .then(() => {
          if (cancelled) return;
          frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(markTunnelSceneReady);
          });
        });
    };
    frame = requestAnimationFrame(check);
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [entries]);

  useEffect(() => {
    let frame = 0;
    let previous = performance.now();
    let reported = 0;
    const update = (now: number) => {
      const delta = Math.min(0.05, Math.max(0.001, (now - previous) / 1000));
      previous = now;
      if (Math.abs(targetProgressRef.current) > loopLength * 100) {
        const shift = Math.trunc(targetProgressRef.current / loopLength) * loopLength;
        targetProgressRef.current -= shift;
        progressRef.current -= shift;
        progressOffsetRef.current += shift;
      }
      const next = THREE.MathUtils.damp(
        progressRef.current,
        targetProgressRef.current,
        V2_COMPRESSION.scrollSmoothing,
        delta,
      );
      progressRef.current = Math.abs(next - targetProgressRef.current) < 0.0005
        ? targetProgressRef.current
        : next;
      const logicalProgress = progressOffsetRef.current + progressRef.current;
      if (Math.abs(logicalProgress - reported) >= 0.8 ||
          (Math.abs(logicalProgress) < 0.05 && reported !== 0)) {
        reported = logicalProgress;
        setDisplayProgress(logicalProgress);
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [loopLength]);

  const openEntry = useCallback((entry: Entry, origin: { x: number; y: number }) => {
    const layoutCenterY = 62 + (window.innerHeight - 62) / 2;
    setDetailOrigin({
      x: origin.x - window.innerWidth / 2,
      y: origin.y - layoutCenterY,
    });
    setSelected(entry);
    setDetailPhase('opening');
  }, []);

  const closeEntry = useCallback(() => {
    setDetailPhase((phase) => phase === 'closing' ? phase : 'closing');
  }, []);

  useEffect(() => {
    if (!selected || detailPhase === 'open') return;
    const fallback = window.setTimeout(() => {
      if (detailPhase === 'opening') setDetailPhase('open');
      else setSelected(null);
    }, 560);
    return () => window.clearTimeout(fallback);
  }, [detailPhase, selected]);

  const finishDetailAnimation = useCallback((event: ReactAnimationEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (detailPhase === 'opening' && event.animationName === 'archive-detail-card-in') {
      setDetailPhase('open');
    }
    if (detailPhase === 'closing' && event.animationName === 'archive-detail-card-out') {
      setSelected(null);
    }
  }, [detailPhase]);

  const handleWheel = useCallback((event: ReactWheelEvent<HTMLElement>) => {
    if (selected) return;
    event.preventDefault();
    // A large wheel event used to skip several complete card rings at once.
    // Preserve small trackpad deltas, but cap each wheel impulse so the cards
    // travel through the frame rather than appearing to jump between rings.
    targetProgressRef.current += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 160) * 0.008;
  }, [selected]);

  const updatePointer = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const pane = paneRef.current;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    pane.style.setProperty('--flashlight-x', x + 'px');
    pane.style.setProperty('--flashlight-y', y + 'px');
    activeSideRef.current = x < rect.width / 2 ? 'entrance' : 'exit';
  }, []);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    updatePointer(event);
    if (selected || event.button !== 0) return;
    dragGestureRef.current = false;
    dragRef.current = {
      down: true,
      active: false,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
    };
  }, [selected, updatePointer]);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    updatePointer(event);
    const drag = dragRef.current;
    if (!drag.down) return;
    const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (!drag.active && distance >= 6) {
      drag.active = true;
      dragGestureRef.current = true;
    }
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (!drag.active) return;
    event.preventDefault();
    viewRef.current.yaw = THREE.MathUtils.clamp(
      viewRef.current.yaw - dx * 0.0047,
      -THREE.MathUtils.degToRad(89),
      THREE.MathUtils.degToRad(89),
    );
    viewRef.current.pitch = THREE.MathUtils.clamp(
      viewRef.current.pitch - dy * 0.0047,
      THREE.MathUtils.degToRad(-89),
      THREE.MathUtils.degToRad(89),
    );
  }, [updatePointer]);

  const handlePointerUp = useCallback(() => {
    const wasDragging = dragRef.current.active;
    dragRef.current.down = false;
    dragRef.current.active = false;
    if (!wasDragging) dragGestureRef.current = false;
    else window.setTimeout(() => { dragGestureRef.current = false; }, 0);
  }, []);

  const entranceDepth = Math.abs(displayProgress);
  const exitDepth = Math.abs(displayProgress);

  return (
    <main className={'tunnel-app v2-tunnel-app' + (lightsOff ? ' lights-off' : '') + (flashlightOn ? ' flashlight-on' : '')}>
      <ArchiveHeader active="首页" />
      <div className="tunnel-layout">
        <section
          ref={paneRef}
          className="tunnel-pane v2-tunnel-stage"
          style={{ '--compression-gap': V2_COMPRESSION.channelWidth } as CSSProperties}
          aria-label="双隧道资料空间"
          onWheel={handleWheel}
          onPointerDownCapture={handlePointerDown}
          onPointerMoveCapture={handlePointerMove}
          onPointerUpCapture={handlePointerUp}
          onPointerCancelCapture={handlePointerUp}
        >
          <div className="v2-tunnel-grid">
            <Canvas
              className="v2-tunnel-world"
              camera={{ position: [0, 0, 0], fov: CAMERA_FOV, near: 0.1, far: 1600 }}
              dpr={[1, 1.25]}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
            >
              <color attach="background" args={['#fafafa']} />
              <fog attach="fog" args={['#fafafa', 72, 220]} />
              <MemoV2WorldContent distribution={distribution}
                compressedCases={compressedCases} loopLength={loopLength}
                entranceGlowRef={entranceGlowRef} exitGlowRef={exitGlowRef}
                lightsOff={lightsOff} flashlightOn={flashlightOn}
                paneRef={paneRef} activeSideRef={activeSideRef}
                radiusRef={flashlightRadiusRef} dragGestureRef={dragGestureRef}
                progressRef={progressRef} progressOffsetRef={progressOffsetRef}
                viewRef={viewRef} onOpen={openEntry} />
            </Canvas>
            <section className="v2-tunnel-viewport" aria-label="入口隧道 ENTRANCE">
              <div className="depth-indicator v2-depth-indicator">
                <span>DEPTH</span>
                <strong>{String(Math.floor(entranceDepth)).padStart(3, '0')}m</strong>
                <TunnelSignal depth={entranceDepth} />
                <i style={{ height: Math.min(100, 14 + entranceDepth) + '%' }} />
              </div>
              <div className="entry-total v2-entry-total">
                <strong>{distribution.entrance.length}</strong> ENTRIES<br />IN THIS TUNNEL
              </div>
            </section>
            <section className="v2-tunnel-viewport" aria-label="出口隧道 EXIT">
              <div className="depth-indicator v2-depth-indicator">
                <span>DEPTH</span>
                <strong>{String(Math.floor(exitDepth)).padStart(3, '0')}m</strong>
                <TunnelSignal depth={exitDepth} />
                <i style={{ height: Math.min(100, 14 + exitDepth) + '%' }} />
              </div>
              <div className="entry-total v2-entry-total">
                <strong>{distribution.exit.length}</strong> ENTRIES<br />IN THIS TUNNEL
              </div>
            </section>
          </div>
          <div className="tunnel-flashlight" aria-hidden="true" />
          <canvas ref={entranceGlowRef} className="v2-ring-glow v2-ring-glow-entrance" aria-hidden="true" />
          <canvas ref={exitGlowRef} className="v2-ring-glow v2-ring-glow-exit" aria-hidden="true" />
          <div className="tunnel-control-stack v2-control-stack">
            <WallLightSwitch
              lightsOff={lightsOff}
              onToggle={() => {
                setLightsOff((value) => !value);
                setFlashlightOn(false);
              }}
            />
            {lightsOff && (
              <WallFlashlightSwitch
                enabled={flashlightOn}
                onToggle={() => setFlashlightOn((value) => !value)}
              />
            )}
          </div>
          <p className="tunnel-interaction-hint">拖动旋转 / 滚轮前进 / 点击档案</p>
          <TunnelAmbience />
        </section>
        {selected && (
          <ArchiveDetailCard
            entry={selected}
            phase={detailPhase}
            origin={detailOrigin}
            onClose={closeEntry}
            onAnimationEnd={finishDetailAnimation}
          />
        )}
      </div>
    </main>
  );
}
