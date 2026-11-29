'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import * as THREE from 'three';

export type CompressionImage = { id: string; image: string };
export type CompressionProjection = {
  wallX: number;
  cardWallX: number;
  rowY: number;
  verticalShift: number;
  cardHalfDepth: number;
  cardHalfHeight: number;
  cameraFov: number;
  firstRingDistance: number;
  ringSpacing: number;
};

// CSS width is only the viewport allocated to this 3D scene. All visible
// bars below are world-space meshes; no image is drawn onto this viewport.
export const V2_COMPRESSION = {
  channelWidth: 'clamp(54px, 5vw, 96px)',
  maxWidth: 21,
  imageCount: 5,
  revealFraction: 0.18,
  scrollSmoothing: 8.2,
  pullFraction: 0.4,
  hoverDuration: 0.18,
  sampleHeight: 384,
  worldThickness: 0.13,
} as const;

type Props = {
  upper: CompressionImage[];
  lower: CompressionImage[];
  projection: CompressionProjection;
  progressRef: MutableRefObject<number>;
  progressOffsetRef: MutableRefObject<number>;
};

type StripTextures = {
  upperColor: THREE.CanvasTexture;
  upperGray: THREE.CanvasTexture;
  lowerColor: THREE.CanvasTexture;
  lowerGray: THREE.CanvasTexture;
};

// A source is decoded and horizontally compressed once, never per wheel or
// hover frame. The two row textures contain the upper/lower halves of that
// same full-width squash, as in the original compression block.
const textureCache = new Map<string, Promise<StripTextures | null>>();
const ignoreRaycast: THREE.Mesh['raycast'] = () => {};

function makeTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function loadStripTextures(source: string): Promise<StripTextures | null> {
  const cached = textureCache.get(source);
  if (cached) return cached;
  const pending = new Promise<StripTextures | null>((resolve) => {
    const image = new Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) { resolve(null); return; }
      const squashed = document.createElement('canvas');
      squashed.width = 2;
      squashed.height = V2_COMPRESSION.sampleHeight;
      const sourceContext = squashed.getContext('2d');
      if (!sourceContext) { resolve(null); return; }
      sourceContext.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight,
        0, 0, squashed.width, squashed.height);
      const halfHeight = V2_COMPRESSION.sampleHeight / 2;
      const half = (lower: boolean, gray: boolean) => {
        const canvas = document.createElement('canvas');
        canvas.width = squashed.width;
        canvas.height = halfHeight;
        const context = canvas.getContext('2d');
        if (context) {
          if (gray) context.filter = 'grayscale(1)';
          context.drawImage(squashed, 0, lower ? halfHeight : 0,
            squashed.width, halfHeight, 0, 0, canvas.width, canvas.height);
        }
        return makeTexture(canvas);
      };
      resolve({
        upperColor: half(false, false), upperGray: half(false, true),
        lowerColor: half(true, false), lowerGray: half(true, true),
      });
    };
    image.onerror = () => resolve(null);
    image.src = source;
  });
  textureCache.set(source, pending);
  return pending;
}

function CompressedStrip({
  entry, row, x, y, depth, width, height, visibleFraction,
}: {
  entry: CompressionImage;
  row: 'upper' | 'lower';
  x: number;
  y: number;
  depth: number;
  width: number;
  height: number;
  visibleFraction: number;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const [textures, setTextures] = useState<StripTextures | null>(null);
  const [hovered, setHovered] = useState(false);
  const pull = useRef(0);
  const material = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#777777', toneMapped: false,
  }), []);
  const faceMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    transparent: true, toneMapped: false, side: THREE.DoubleSide,
  }), []);
  const faceMaterials = useMemo(() => [
    material, material, material, material, faceMaterial, faceMaterial,
  ], [material, faceMaterial]);

  useEffect(() => {
    let live = true;
    setTextures(null);
    setHovered(false);
    if (entry.image) loadStripTextures(entry.image).then((loaded) => {
      if (live) setTextures(loaded);
    });
    return () => { live = false; };
  }, [entry.image]);

  useEffect(() => () => { material.dispose(); faceMaterial.dispose(); }, [material, faceMaterial]);

  useFrame((_, delta) => {
    const target = hovered ? 1 : 0;
    pull.current = THREE.MathUtils.damp(pull.current, target,
      1 / V2_COMPRESSION.hoverDuration, delta);
    if (mesh.current) {
      // Local +Y/-Y is the archive's own pull direction. It does not change
      // when the camera looks at the block from the side or above.
      mesh.current.position.y = y + (row === 'upper' ? 1 : -1) *
        width * V2_COMPRESSION.imageCount * V2_COMPRESSION.pullFraction *
        pull.current;
    }
    if (textures) {
      const nextMap = row === 'upper'
        ? (pull.current > 0.02 ? textures.upperColor : textures.upperGray)
        : (pull.current > 0.02 ? textures.lowerColor : textures.lowerGray);
      if (faceMaterial.map !== nextMap) {
        faceMaterial.map = nextMap;
        faceMaterial.needsUpdate = true;
      }
    }
  });

  return (
    <mesh
      ref={mesh}
      position={[x, y, -depth]}
      scale={[Math.max(visibleFraction, 0.001), 1, 1]}
      material={faceMaterials}
      onPointerOver={(event) => { event.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
      // Html's occlusion check raycasts the whole scene every frame. An
      // explicit undefined shadows Mesh.prototype.raycast and aborts R3F's
      // render loop as soon as the first strip becomes visible.
      raycast={visibleFraction > 0.03 ? THREE.Mesh.prototype.raycast : ignoreRaycast}
    >
      <boxGeometry args={[width, height, V2_COMPRESSION.worldThickness]} />
    </mesh>
  );
}

function CompressionScene({
  archive, projection, progressRef, progressOffsetRef,
}: {
  archive: CompressionImage[];
  projection: CompressionProjection;
  progressRef: Props['progressRef'];
  progressOffsetRef: Props['progressOffsetRef'];
}) {
  const { size } = useThree();
  const [snapshot, setSnapshot] = useState({ visibleWidth: 0, firstImageIndex: 0 });
  const lastSnapshot = useRef(snapshot);
  const height = size.height;
  const width = size.width;
  const channelWidth = THREE.MathUtils.clamp(window.innerWidth * 0.05, 54, 96);
  const tunnelWidth = (width - channelWidth) / 2;
  const focalPixels = height / (2 * Math.tan(projection.cameraFov * Math.PI / 360));
  const borderDistance = tunnelWidth > 0
    ? 2 * projection.cardWallX * focalPixels / tunnelWidth
    : Infinity;
  // At this depth the inner wall-card edge is exactly at the half-viewport
  // border. The block's world dimensions follow that edge's projection.
  const unitsPerPixel = borderDistance / focalPixels;
  // Solve the reference wall-card edge exactly at the moment it meets the
  // tunnel viewport border. This is a projection constraint, not a CSS guess.
  const wallPixelsPerUnit = tunnelWidth / (2 * projection.cardWallX);
  const rowPixelHeight = 2 * projection.cardHalfHeight * wallPixelsPerUnit;
  const shiftedCentre = height / 2 + projection.verticalShift * wallPixelsPerUnit;
  const upperTop = shiftedCentre -
    (projection.rowY + projection.cardHalfHeight) * wallPixelsPerUnit;
  const lowerTop = shiftedCentre +
    (projection.rowY - projection.cardHalfHeight) * wallPixelsPerUnit;
  const rowWorldHeight = rowPixelHeight * unitsPerPixel;
  const upperWorldY = (height / 2 - upperTop - rowPixelHeight / 2) * unitsPerPixel;
  const lowerWorldY = (height / 2 - lowerTop - rowPixelHeight / 2) * unitsPerPixel;
  const exitDistance = borderDistance - projection.cardHalfDepth;
  const firstVisibleRing = Math.max(0, Math.ceil(
    (exitDistance - projection.firstRingDistance) / projection.ringSpacing,
  ));
  const firstExitAt = Math.max(0, projection.firstRingDistance +
    firstVisibleRing * projection.ringSpacing - exitDistance);

  useEffect(() => {
    if (!archive.length) return;
    // Decode the current five cases and a few upcoming ones ahead of the
    // replacement boundary. Cached promises prevent duplicate image work.
    for (let slot = 0; slot < V2_COMPRESSION.imageCount + 4; slot += 1) {
      const entry = archive[(snapshot.firstImageIndex + slot) % archive.length];
      if (entry.image) void loadStripTextures(entry.image);
    }
  }, [archive, snapshot.firstImageIndex]);

  useFrame(() => {
    if (!archive.length || !Number.isFinite(firstExitAt)) return;
    const progress = Math.max(0, progressOffsetRef.current + progressRef.current);
    const cap = Math.max(0, Math.min(V2_COMPRESSION.maxWidth, width - 12));
    const slotWidth = cap / V2_COMPRESSION.imageCount;
    const exited = progress > 0 && progress >= firstExitAt
      ? 1 + Math.floor((progress - firstExitAt) / projection.ringSpacing)
      : 0;
    const firstImageIndex = Math.max(0, exited - V2_COMPRESSION.imageCount);
    let visibleWidth = Math.min(cap, exited * slotWidth);
    if (exited > 0 && exited <= V2_COMPRESSION.imageCount) {
      const sinceExit = progress - firstExitAt -
        (exited - 1) * projection.ringSpacing;
      const reveal = THREE.MathUtils.clamp(sinceExit /
        (projection.ringSpacing * V2_COMPRESSION.revealFraction), 0, 1);
      visibleWidth = Math.min(cap,
        ((exited - 1) + reveal * reveal * (3 - 2 * reveal)) * slotWidth);
    }
    const previous = lastSnapshot.current;
    if (Math.abs(previous.visibleWidth - visibleWidth) >= 0.04 ||
        previous.firstImageIndex !== firstImageIndex) {
      const next = { visibleWidth, firstImageIndex };
      lastSnapshot.current = next;
      setSnapshot(next);
    }
  });

  const fullSlotPixels = Math.max(0, Math.min(V2_COMPRESSION.maxWidth, width - 12)) /
    V2_COMPRESSION.imageCount;
  const fullSlotWorld = fullSlotPixels * unitsPerPixel;
  const active = fullSlotPixels > 0
    ? Math.min(V2_COMPRESSION.imageCount, Math.ceil(snapshot.visibleWidth / fullSlotPixels))
    : 0;
  const firstX = -snapshot.visibleWidth * unitsPerPixel / 2 + fullSlotWorld / 2;

  return (
    <>
      {Array.from({ length: active }, (_, slot) => {
        const index = snapshot.firstImageIndex + slot;
        const entry = archive[index % archive.length];
        const remainder = snapshot.visibleWidth / fullSlotPixels - slot;
        const visibleFraction = THREE.MathUtils.clamp(remainder, 0, 1);
        const x = firstX + slot * fullSlotWorld;
        return (['upper', 'lower'] as const).map((row) => (
          <CompressedStrip
            key={`${row}-${index}-${entry.id}`}
            entry={entry} row={row} x={x}
            y={row === 'upper' ? upperWorldY : lowerWorldY}
            depth={borderDistance}
            width={fullSlotWorld} height={rowWorldHeight}
            visibleFraction={visibleFraction}
          />
        ));
      })}
    </>
  );
}

export default function V2CompressionChannel({
  upper, lower, projection, progressRef, progressOffsetRef,
}: Props) {
  const archive = useMemo(() => {
    const entries: CompressionImage[] = [];
    for (let index = 0; index < Math.max(upper.length, lower.length); index += 1) {
      if (upper[index]) entries.push(upper[index]);
      if (lower[index]) entries.push(lower[index]);
    }
    return entries;
  }, [upper, lower]);

  return <CompressionScene archive={archive} projection={projection}
    progressRef={progressRef} progressOffsetRef={progressOffsetRef} />;
}
