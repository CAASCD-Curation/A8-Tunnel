'use client';

/* eslint-disable react-hooks/immutability -- R3F animation intentionally mutates Three.js objects and refs inside effects/useFrame. */

import { Canvas, ThreeEvent, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import {ArrowLeft,SlidersHorizontal,X} from 'lucide-react';
import SceneReady, { SceneAssetReady } from './SceneReady';

type Entry = {
  id: string;
  index: number;
  category: string;
  categoryLabel: string;
  title: string;
  source: string;
  year: string;
  tags: string[];
  description: string;
  image: string;
  catalogueNumber?: string;
  medium?: string;
  collection?: string;
  domain?: string;
  tunnelFunctions?: string[];
  tunnelTypes?: string[];
  tunnelType?: string;
  reference?: string;
};

type Archive = { entries: Entry[] };
type FilterState = { types: string[]; functions: string[]; tunnelTypes: string[]; tags: string[] };
type InteractionState =
  | 'initial'
  | 'introImage'
  | 'expanding'
  | 'sphereBrowsing'
  | 'reforming'
  | 'focusing'
  | 'revealing'
  | 'detail'
  | 'closing'
  | 'settled';
type LayoutMode = 'sphere' | 'flat';
type LayoutTarget = {
  entry: Entry;
  position: [number, number, number];
  order: number;
  size: number;
  halfDiagonal: number;
};
type SearchLayout = {
  items: LayoutTarget[];
  byId: Map<string, LayoutTarget>;
  mode: LayoutMode;
  radius: number;
};
type PointerTracker = {
  down: boolean;
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTime: number;
  distance: number;
};
type SphereControlState = {
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  velocityYaw: number;
  velocityPitch: number;
  radiusScale: number;
  targetRadiusScale: number;
  dragging: boolean;
};
type SelectedEntry = {
  entry: Entry;
  worldPosition: THREE.Vector3;
  worldQuaternion: THREE.Quaternion;
  worldWidth: number;
  worldHeight: number;
};
type CameraSnapshot = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  zoom: number;
};

const categories = [
  { id: 'E1', label: '入口' },
  { id: 'MM', label: '隧道-毫米' },
  { id: 'M', label: '隧道-米' },
  { id: 'KM', label: '隧道-千米' },
  { id: 'LY', label: '隧道-光年' },
  { id: 'E2', label: '出口' },
] as const;
const PLANE_GEOMETRY = new THREE.PlaneGeometry(1, 1);
const NO_RAYCAST: THREE.Mesh['raycast'] = () => undefined;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const CLOSE_DURATION_SECONDS = 0.42;
const SPHERE_THRESHOLD = 10;
const CAMERA_FOV = 52;
const PANEL_LONGEST = 2.2;
const BROWSING_IMAGE_SCALE = 1.2;
const DISPLAY_LONGEST = PANEL_LONGEST * BROWSING_IMAGE_SCALE;
const MOBILE_LAYOUT_BREAKPOINT = 900;
const ZOOM_MIN_SCALE = 0.72;
const ZOOM_MAX_SCALE = 1.45;
const FLAT_DISTANCE = 8.6;
const UP = new THREE.Vector3(0, 1, 0);
const MESH_RAYCAST = THREE.Mesh.prototype.raycast;

const imageVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const imageFragmentShader = `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uSaturation;
  varying vec2 vUv;
  void main() {
    vec4 pixel = texture2D(uMap, vUv);
    if (pixel.a < 0.01) discard;
    float luminance = dot(pixel.rgb, vec3(0.299, 0.587, 0.114));
    vec3 muted = mix(vec3(0.72,0.72,0.70),vec3(0.98,0.97,0.28),smoothstep(0.06,0.88,luminance));
    vec3 displayColor = mix(muted, pixel.rgb, uSaturation);
    gl_FragColor = vec4(displayColor, pixel.a * uOpacity);
  }
`;

function hash(id: string) {
  let value = 2166136261;
  for (const char of id) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

function fraction(seed: number) {
  let value = (seed + 0x9e3779b9) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function easeOutCubic(value: number) {
  return 1 - Math.pow(1 - value, 3);
}

function easeInOutCubic(value: number) {
  return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function stableSize(entry: Entry) {
  void entry;
  return 1;
}

function buildLayout(entries: Entry[], viewportAspect: number): SearchLayout {
  const ordered = [...entries].sort((a, b) => hash(a.id) - hash(b.id));
  const count = ordered.length;
  if (count === 0) return { items: [], byId: new Map(), mode: 'flat', radius: FLAT_DISTANCE };

  if (count < SPHERE_THRESHOLD) {
    const columns = count === 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / columns);
    const gapX = DISPLAY_LONGEST * 1.42;
    const gapY = DISPLAY_LONGEST * 1.08;
    const items = ordered.map((entry, order) => {
      const row = Math.floor(order / columns);
      const itemsInRow = Math.min(columns, count - row * columns);
      const column = order % columns;
      const x = (column - (itemsInRow - 1) / 2) * gapX;
      const y = ((rows - 1) / 2 - row) * gapY;
      const size = stableSize(entry);
      const longest = DISPLAY_LONGEST * size;
      return {
        entry,
        position: [x, y, (order % 2) * -0.2] as [number, number, number],
        order,
        size,
        halfDiagonal: Math.SQRT2 * longest * 0.5,
      };
    });
    return { items, byId: new Map(items.map((item) => [item.entry.id, item])), mode: 'flat', radius: FLAT_DISTANCE };
  }

  const directions = ordered.map((_, index) => {
    const y = 1 - (2 * (index + 0.5)) / count;
    const horizontalRadius = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = index * GOLDEN_ANGLE;
    return new THREE.Vector3(Math.cos(angle) * horizontalRadius, y, Math.sin(angle) * horizontalRadius);
  });
  const sizes = ordered.map(stableSize);
  const halfDiagonals = sizes.map((size) => Math.SQRT2 * DISPLAY_LONGEST * size * 0.5);
  const maxDiagonal = Math.max(...halfDiagonals) * 2;
  const safeSpacing = maxDiagonal * 1.34;
  const aspectFactor = viewportAspect < 0.9 ? 1 + (0.9 - viewportAspect) * 0.28 : 1;
  const fovFactor = 58 / CAMERA_FOV;
  let radius = Math.max(10.6, safeSpacing * Math.sqrt(count / (4 * Math.PI)) * 1.13 * aspectFactor * fovFactor);

  // Bounded collision check using conservative image diagonals. Increasing the radius
  // preserves each Fibonacci direction while guaranteeing a safe center distance.
  for (let iteration = 0; iteration < 3; iteration += 1) {
    let requiredScale = 1;
    for (let left = 0; left < count; left += 1) {
      for (let right = left + 1; right < count; right += 1) {
        const chord = directions[left].distanceTo(directions[right]) * radius;
        const required = halfDiagonals[left] + halfDiagonals[right] + 0.56;
        if (chord < required) requiredScale = Math.max(requiredScale, required / Math.max(chord, 0.001));
      }
    }
    if (requiredScale <= 1.001) break;
    radius *= requiredScale * 1.025;
  }

  const items = ordered.map((entry, order) => {
    const position = directions[order].clone().multiplyScalar(radius);
    return {
      entry,
      position: [position.x, position.y, position.z] as [number, number, number],
      order,
      size: sizes[order],
      halfDiagonal: halfDiagonals[order],
    };
  });
  return { items, byId: new Map(items.map((item) => [item.entry.id, item])), mode: 'sphere', radius };
}

function imageDimensions(_texture: THREE.Texture, size: number): [number, number] {
  const longest = DISPLAY_LONGEST * size;
  return [longest, longest * 0.75];
}

function createImageTexture(sourceTexture: THREE.Texture, width = 512) {
  const source = sourceTexture.image as (CanvasImageSource & {
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
  }) | undefined;
  const sourceWidth = source?.naturalWidth || source?.width || 1;
  const sourceHeight = source?.naturalHeight || source?.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width * 0.75;
  const context = canvas.getContext('2d');
  if (!context || !source) return new THREE.CanvasTexture(canvas);
  const coverScale = Math.max(canvas.width / sourceWidth, canvas.height / sourceHeight);
  const drawWidth = sourceWidth * coverScale;
  const drawHeight = sourceHeight * coverScale;
  context.drawImage(
    source,
    (canvas.width - drawWidth) / 2,
    (canvas.height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createMissingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  context.fillStyle = '#d9d7d0';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function usePlaneMotion({
  meshRef,
  entry,
  target,
  dimensions,
  state,
  introId,
  stateStartedAt,
  layoutMode,
  controlRef,
  selected,
  hovered,
}: {
  meshRef: MutableRefObject<THREE.Mesh | null>;
  entry: Entry;
  target: LayoutTarget | null;
  dimensions: [number, number];
  state: InteractionState;
  introId: string | null;
  stateStartedAt: MutableRefObject<number>;
  layoutMode: LayoutMode;
  controlRef: MutableRefObject<SphereControlState>;
  selected: boolean;
  hovered: boolean;
}) {
  const { camera } = useThree();
  const seed = hash(entry.id);
  const origin = useMemo(() => new THREE.Vector3(
    (fraction(seed ^ 13) - 0.5) * 0.42,
    (fraction(seed ^ 29) - 0.5) * 0.42,
    (fraction(seed ^ 47) - 0.5) * 0.25,
  ), [seed]);
  const desiredPosition = useMemo(() => new THREE.Vector3(), []);
  const parentQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const cameraQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const localQuaternion = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const elapsed = Math.max(0, (performance.now() - stateStartedAt.current) / 1000);
    let visibleScale = target ? 1 : 0;
    let snapPosition = false;

    if (state === 'initial') {
      visibleScale = 0;
      desiredPosition.copy(origin);
      snapPosition = true;
    } else if (state === 'introImage') {
      visibleScale = entry.id === introId ? 1 : 0;
      desiredPosition.set(0, 0, 0);
      snapPosition = true;
    } else if (state === 'expanding' && target) {
      const delay = target.order * 0.0024;
      const progress = easeOutCubic(THREE.MathUtils.clamp((elapsed - delay) / 1.08, 0, 1));
      const radialScale = layoutMode === 'sphere' ? controlRef.current.radiusScale : 1;
      desiredPosition.set(...target.position).multiplyScalar(radialScale).lerp(origin, 1 - progress);
      visibleScale = entry.id === introId ? 1 : progress;
      snapPosition = true;
    } else if (target) {
      const radialScale = layoutMode === 'sphere' ? controlRef.current.radiusScale : 1;
      desiredPosition.set(...target.position).multiplyScalar(radialScale);
    }

    if (target || state === 'initial' || state === 'introImage') {
      if (snapPosition) mesh.position.copy(desiredPosition);
      else {
        mesh.position.x = THREE.MathUtils.damp(mesh.position.x, desiredPosition.x, state === 'reforming' ? 7 : 10, delta);
        mesh.position.y = THREE.MathUtils.damp(mesh.position.y, desiredPosition.y, state === 'reforming' ? 7 : 10, delta);
        mesh.position.z = THREE.MathUtils.damp(mesh.position.z, desiredPosition.z, state === 'reforming' ? 7 : 10, delta);
      }
    }

    mesh.scale.x = THREE.MathUtils.damp(mesh.scale.x, dimensions[0] * visibleScale, 10, delta);
    mesh.scale.y = THREE.MathUtils.damp(mesh.scale.y, dimensions[1] * visibleScale, 10, delta);
    mesh.scale.z = 1;

    if (mesh.parent) mesh.parent.getWorldQuaternion(parentQuaternion);
    camera.getWorldQuaternion(cameraQuaternion);
    localQuaternion.copy(parentQuaternion).invert().multiply(cameraQuaternion);
    mesh.quaternion.copy(localQuaternion);
    const closingProgress = state === 'closing'
      ? THREE.MathUtils.clamp((performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS, 0, 1)
      : 0;
    const keepSelectedOnTop = selected
      && state !== 'sphereBrowsing'
      && state !== 'reforming'
      && !(state === 'closing' && closingProgress >= 1);
    mesh.renderOrder = keepSelectedOnTop ? 1000 : 0;
  });
}

function ImageArchivePlane({
  entry,
  target,
  state,
  introId,
  stateStartedAt,
  layoutMode,
  controlRef,
  selected,
  browseReady,
  canActivate,
  onOpen,
}: {
  entry: Entry;
  target: LayoutTarget | null;
  state: InteractionState;
  introId: string | null;
  stateStartedAt: MutableRefObject<number>;
  layoutMode: LayoutMode;
  controlRef: MutableRefObject<SphereControlState>;
  selected: boolean;
  browseReady: boolean;
  canActivate: () => boolean;
  onOpen: (entry: Entry, mesh: THREE.Mesh) => void;
}) {
  const sourceTexture = useLoader(THREE.TextureLoader, entry.image);
  const gl = useThree((renderer) => renderer.gl);
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const size = target?.size ?? stableSize(entry);
  const texture = useMemo(() => createImageTexture(sourceTexture, 512), [sourceTexture]);
  const dimensions = useMemo(() => imageDimensions(texture, size), [texture, size]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uMap: { value: texture }, uOpacity: { value: 1 }, uSaturation: { value: 0 } },
    vertexShader: imageVertexShader,
    fragmentShader: imageFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  }), [texture]);
  const interactive = !!target && browseReady;
  const closeStart = useRef<{ opacity: number; saturation: number } | null>(null);

  // Upload offscreen textures now, not on their first visible frame.
  useEffect(() => { gl.initTexture(texture); }, [gl, texture]);
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => { document.body.style.cursor = ''; }, []);

  usePlaneMotion({ meshRef, entry, target, dimensions, state, introId, stateStartedAt, layoutMode, controlRef, selected, hovered });
  useFrame((_, delta) => {
    const detailActive = state === 'focusing' || state === 'revealing' || state === 'detail';
    if (state === 'closing') {
      closeStart.current ??= {
        opacity: material.uniforms.uOpacity.value,
        saturation: material.uniforms.uSaturation.value,
      };
      const progress = easeOutCubic(THREE.MathUtils.clamp(
        (performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS,
        0,
        1,
      ));
      material.uniforms.uOpacity.value = THREE.MathUtils.lerp(closeStart.current.opacity, 1, progress);
      material.uniforms.uSaturation.value = THREE.MathUtils.lerp(closeStart.current.saturation, 0, progress);
    } else {
      closeStart.current = null;
      material.uniforms.uOpacity.value = THREE.MathUtils.damp(material.uniforms.uOpacity.value, detailActive && !selected ? 0.16 : 1, 8, delta);
      material.uniforms.uSaturation.value = THREE.MathUtils.damp(material.uniforms.uSaturation.value, selected || hovered ? 1 : 0, 9, delta);
    }
    const closingProgress = state === 'closing'
      ? THREE.MathUtils.clamp((performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS, 0, 1)
      : 0;
    const keepSelectedOnTop = selected
      && (detailActive || (state === 'closing' && closingProgress < 1));
    material.depthTest = !keepSelectedOnTop;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={PLANE_GEOMETRY}
      material={material}
      position={[0, 0, 0]}
      scale={[0, 0, 1]}
      frustumCulled
      raycast={interactive ? MESH_RAYCAST : NO_RAYCAST}
      onPointerOver={(event) => {
        event.stopPropagation();
        if (!interactive) return;
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = '';
      }}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        if (interactive && meshRef.current && canActivate()) {
          setHovered(false);
          document.body.style.cursor = '';
          onOpen(entry, meshRef.current);
        }
      }}
    />
  );
}

function TextArchivePlane({
  entry,
  target,
  state,
  introId,
  stateStartedAt,
  layoutMode,
  controlRef,
  selected,
  browseReady,
  canActivate,
  onOpen,
}: {
  entry: Entry;
  target: LayoutTarget | null;
  state: InteractionState;
  introId: string | null;
  stateStartedAt: MutableRefObject<number>;
  layoutMode: LayoutMode;
  controlRef: MutableRefObject<SphereControlState>;
  selected: boolean;
  browseReady: boolean;
  canActivate: () => boolean;
  onOpen: (entry: Entry, mesh: THREE.Mesh) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const [hovered, setHovered] = useState(false);
  const texture = useMemo(
    () => createMissingTexture(),
    [],
  );
  const targetColor = useMemo(() => new THREE.Color(), []);
  const size = target?.size ?? stableSize(entry);
  const dimensions = useMemo<[number, number]>(() => [DISPLAY_LONGEST * size, DISPLAY_LONGEST * size * 0.625], [size]);
  const interactive = !!target && browseReady;
  const closeStartOpacity = useRef<number | null>(null);

  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => { document.body.style.cursor = ''; }, []);
  usePlaneMotion({ meshRef, entry, target, dimensions, state, introId, stateStartedAt, layoutMode, controlRef, selected, hovered });
  useFrame((_, delta) => {
    const material = materialRef.current;
    if (!material) return;
    const detailActive = state === 'focusing' || state === 'revealing' || state === 'detail';
    if (state === 'closing') {
      closeStartOpacity.current ??= material.opacity;
      const progress = easeOutCubic(THREE.MathUtils.clamp(
        (performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS,
        0,
        1,
      ));
      material.opacity = THREE.MathUtils.lerp(closeStartOpacity.current, 1, progress);
    } else {
      closeStartOpacity.current = null;
      material.opacity = THREE.MathUtils.damp(material.opacity, detailActive && !selected ? 0.16 : 1, 8, delta);
    }
    targetColor.set(hovered && interactive ? '#9b372f' : '#242421');
    material.color.lerp(targetColor, 1 - Math.exp(-8 * delta));
    const closingProgress = state === 'closing'
      ? THREE.MathUtils.clamp((performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS, 0, 1)
      : 0;
    const keepSelectedOnTop = selected
      && (detailActive || (state === 'closing' && closingProgress < 1));
    material.depthTest = !keepSelectedOnTop;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={PLANE_GEOMETRY}
      position={[0, 0, 0]}
      scale={[0, 0, 1]}
      frustumCulled
      raycast={interactive ? MESH_RAYCAST : NO_RAYCAST}
      onPointerOver={(event) => {
        event.stopPropagation();
        if (!interactive) return;
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = '';
      }}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        if (interactive && meshRef.current && canActivate()) {
          setHovered(false);
          document.body.style.cursor = '';
          onOpen(entry, meshRef.current);
        }
      }}
    >
      <meshBasicMaterial
        ref={materialRef}
        map={texture}
        transparent
        opacity={1}
        depthWrite={false}
        depthTest
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}

function ArchivePlane(props: {
  entry: Entry;
  target: LayoutTarget | null;
  state: InteractionState;
  introId: string | null;
  stateStartedAt: MutableRefObject<number>;
  layoutMode: LayoutMode;
  controlRef: MutableRefObject<SphereControlState>;
  selected: boolean;
  browseReady: boolean;
  canActivate: () => boolean;
  onOpen: (entry: Entry, mesh: THREE.Mesh) => void;
}) {
  return props.entry.image ? <ImageArchivePlane {...props} /> : <TextArchivePlane {...props} />;
}

function SphereGroup({
  archive,
  layout,
  state,
  introId,
  stateStartedAt,
  controlRef,
  selectedId,
  browseReady,
  canActivate,
  onOpen,
}: {
  archive: Archive;
  layout: SearchLayout;
  state: InteractionState;
  introId: string | null;
  stateStartedAt: MutableRefObject<number>;
  controlRef: MutableRefObject<SphereControlState>;
  selectedId: string | null;
  browseReady: boolean;
  canActivate: () => boolean;
  onOpen: (entry: Entry, mesh: THREE.Mesh) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const [loadedCount, setLoadedCount] = useState(1);
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(() => new Set());
  const assetReady = useCallback((id: string) => {
    setResolvedIds((previous) => previous.has(id) ? previous : new Set(previous).add(id));
  }, []);
  useEffect(() => {
    document.documentElement.dataset.loadedAssets = String(resolvedIds.size);
    document.documentElement.dataset.totalAssets = String(archive.entries.length);
  }, [resolvedIds, archive.entries.length]);
  const loadOrder = useMemo(() => {
    const first = archive.entries.find((entry) => entry.id === introId);
    return first ? [first, ...archive.entries.filter((entry) => entry !== first)] : archive.entries;
  }, [archive.entries, introId]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let idle: number | undefined;
    const enqueue = () => {
      timer = setTimeout(() => {
        const append = () => {
          if (!cancelled) setLoadedCount((count) => Math.min(loadOrder.length, count + 6));
        };
        if ('requestIdleCallback' in window) idle = window.requestIdleCallback(append, { timeout: 150 });
        else append();
      }, 32);
    };
    if (loadedCount < loadOrder.length) enqueue();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [loadedCount, loadOrder.length]);
  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const control = controlRef.current;
    if (browseReady && !control.dragging) {
      control.targetYaw += control.velocityYaw * delta;
      control.targetPitch = THREE.MathUtils.clamp(control.targetPitch + control.velocityPitch * delta, -0.82, 0.82);
      const decay = Math.exp(-5.2 * delta);
      control.velocityYaw *= decay;
      control.velocityPitch *= decay;
    }
    control.yaw = THREE.MathUtils.damp(control.yaw, control.targetYaw, 9, delta);
    control.pitch = THREE.MathUtils.damp(control.pitch, control.targetPitch, 9, delta);
    control.radiusScale = THREE.MathUtils.damp(control.radiusScale, control.targetRadiusScale, 6.5, delta);
    group.rotation.set(control.pitch, control.yaw, 0, 'YXZ');

    const intro = state === 'initial' || state === 'introImage';
    const desiredZ = intro ? -FLAT_DISTANCE : layout.mode === 'flat' ? -FLAT_DISTANCE * control.radiusScale : 0;
    group.position.z = THREE.MathUtils.damp(group.position.z, desiredZ, state === 'expanding' ? 3.8 : 8, delta);
  });

  return (
    <group ref={groupRef} position={[0, 0, -FLAT_DISTANCE]}>
      {loadOrder.slice(0, loadedCount).map((entry) => (
        <Suspense key={entry.id} fallback={null}>
          <SceneAssetReady id={entry.id} onReady={assetReady} />
          <ArchivePlane
            entry={entry}
            target={layout.byId.get(entry.id) ?? null}
            state={state}
            introId={introId}
            stateStartedAt={stateStartedAt}
            layoutMode={layout.mode}
            controlRef={controlRef}
            selected={entry.id === selectedId}
            browseReady={browseReady}
            canActivate={canActivate}
            onOpen={onOpen}
          />
        </Suspense>
      ))}
      <SceneReady ready={resolvedIds.size === archive.entries.length} />
    </group>
  );
}

function cameraQuaternion(position: THREE.Vector3, target: THREE.Vector3) {
  const matrix = new THREE.Matrix4().lookAt(position, target, UP);
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

type FocusCameraPose = {
  cameraPosition: THREE.Vector3;
  cameraQuaternion: THREE.Quaternion;
  controlsTarget: THREE.Vector3;
  focusDistance: number;
};

// Computes the focus pose from the image's real world size, the camera FOV and
// the viewport, so the image lands near viewport (30%, 50%) on desktop or in
// the upper area on mobile, fully visible and clear of the detail panel.
function calculateFocusCameraPose({
  imageWorldPosition,
  imageWidth,
  imageHeight,
  camera,
  viewport,
  targetScreenX = 0.3,
  targetScreenY = 0.5,
}: {
  imageWorldPosition: THREE.Vector3;
  imageWidth: number;
  imageHeight: number;
  camera: THREE.PerspectiveCamera;
  viewport: { width: number; height: number };
  targetScreenX?: number;
  targetScreenY?: number;
}): FocusCameraPose {
  const aspect = viewport.width / Math.max(1, viewport.height);
  const mobile = viewport.width < MOBILE_LAYOUT_BREAKPOINT;
  const targetNdcX = mobile ? 0 : targetScreenX * 2 - 1;
  const targetNdcY = mobile ? 0.4 : 1 - targetScreenY * 2;
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  // Allowed image half-extents in NDC. Desktop keeps the right edge clear of
  // the detail panel (which starts near viewport 52%) with a 4-6vw gap;
  // vertical limits keep the image below the header and above the page edge.
  const allowedHalfW = mobile ? 0.82 : 0.34;
  const allowedHalfH = mobile ? 0.44 : 0.72;
  const FILL = 0.76; // long edge occupies ~65-82% of the available region

  const distanceForWidth = imageWidth / 2 / (tanHalfFov * aspect * allowedHalfW * FILL);
  const distanceForHeight = imageHeight / 2 / (tanHalfFov * allowedHalfH * FILL);
  const focusDistance = THREE.MathUtils.clamp(Math.max(distanceForWidth, distanceForHeight), 2.6, 36);

  // Images billboard toward the camera, so the image-to-camera direction
  // doubles as the plane normal at click time.
  const viewDirection = camera.position.clone().sub(imageWorldPosition);
  if (viewDirection.lengthSq() < 1e-6) viewDirection.set(0, 0, 1);
  viewDirection.normalize();

  const basePosition = imageWorldPosition.clone().addScaledVector(viewDirection, focusDistance);
  const baseQuaternion = cameraQuaternion(basePosition, imageWorldPosition);
  const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(baseQuaternion);
  const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(baseQuaternion);

  const halfW = tanHalfFov * focusDistance * aspect;
  const halfH = tanHalfFov * focusDistance;
  const cameraPosition = basePosition.clone()
    .addScaledVector(cameraRight, -targetNdcX * halfW)
    .addScaledVector(cameraUp, -targetNdcY * halfH);
  const controlsTarget = imageWorldPosition.clone()
    .addScaledVector(cameraRight, -targetNdcX * halfW)
    .addScaledVector(cameraUp, -targetNdcY * halfH);

  // Projection-based correction: nudge camera and target together until the
  // image center projects onto the requested NDC coordinate.
  const scratch = new THREE.PerspectiveCamera(camera.fov, aspect, camera.near, camera.far);
  for (let iteration = 0; iteration < 2; iteration += 1) {
    scratch.position.copy(cameraPosition);
    scratch.quaternion.copy(cameraQuaternion(cameraPosition, controlsTarget));
    scratch.updateMatrixWorld();
    scratch.updateProjectionMatrix();
    const projected = imageWorldPosition.clone().project(scratch);
    const errorX = projected.x - targetNdcX;
    const errorY = projected.y - targetNdcY;
    if (Math.abs(errorX) <= 0.02 && Math.abs(errorY) <= 0.02) break;
    cameraPosition.addScaledVector(cameraRight, errorX * halfW).addScaledVector(cameraUp, errorY * halfH);
    controlsTarget.addScaledVector(cameraRight, errorX * halfW).addScaledVector(cameraUp, errorY * halfH);
  }

  return {
    cameraPosition,
    cameraQuaternion: cameraQuaternion(cameraPosition, controlsTarget),
    controlsTarget,
    focusDistance,
  };
}

function SearchCameraController({
  selected,
  state,
  stateStartedAt,
  savedViewRef,
  reducedMotion,
  onReveal,
  onFocused,
  onClosed,
}: {
  selected: SelectedEntry | null;
  state: InteractionState;
  stateStartedAt: MutableRefObject<number>;
  savedViewRef: MutableRefObject<CameraSnapshot | null>;
  reducedMotion: boolean;
  onReveal: () => void;
  onFocused: () => void;
  onClosed: () => void;
}) {
  const { camera, size } = useThree();
  const focusRef = useRef<{
    elapsed: number;
    startPosition: THREE.Vector3;
    startQuaternion: THREE.Quaternion;
    targetPosition: THREE.Vector3;
    targetQuaternion: THREE.Quaternion;
    revealSent: boolean;
    completeSent: boolean;
  } | null>(null);
  const returnRef = useRef<{
    startPosition: THREE.Vector3;
    startQuaternion: THREE.Quaternion;
    settledFrames: number;
    completeSent: boolean;
  } | null>(null);

  const perspectiveCamera = camera as THREE.PerspectiveCamera;
  useEffect(() => {
    if (state !== 'focusing' || !selected) return;
    savedViewRef.current = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      zoom: camera.zoom,
    };
    const pose = calculateFocusCameraPose({
      imageWorldPosition: selected.worldPosition,
      imageWidth: selected.worldWidth,
      imageHeight: selected.worldHeight,
      camera: perspectiveCamera,
      viewport: { width: size.width, height: size.height },
    });
    focusRef.current = {
      elapsed: 0,
      startPosition: camera.position.clone(),
      startQuaternion: camera.quaternion.clone(),
      targetPosition: pose.cameraPosition,
      targetQuaternion: pose.cameraQuaternion,
      revealSent: false,
      completeSent: false,
    };
    // size is read inside the pose calculation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, savedViewRef, selected, state]);

  // Re-focus on viewport resize so the left-image / right-detail composition
  // survives window geometry changes without reopening the entry.
  useEffect(() => {
    if (!selected || !focusRef.current) return;
    if (state !== 'revealing' && state !== 'detail') return;
    const pose = calculateFocusCameraPose({
      imageWorldPosition: selected.worldPosition,
      imageWidth: selected.worldWidth,
      imageHeight: selected.worldHeight,
      camera: perspectiveCamera,
      viewport: { width: size.width, height: size.height },
    });
    focusRef.current.targetPosition = pose.cameraPosition;
    focusRef.current.targetQuaternion = pose.cameraQuaternion;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, selected, size.width, size.height, state]);

  useEffect(() => {
    if (state !== 'closing' || !savedViewRef.current) return;
    returnRef.current = {
      startPosition: camera.position.clone(),
      startQuaternion: camera.quaternion.clone(),
      settledFrames: 0,
      completeSent: false,
    };
  }, [camera, savedViewRef, state]);

  useFrame((_, delta) => {
    const frameDelta = Math.min(delta, 0.05);
    if ((state === 'focusing' || state === 'revealing') && focusRef.current) {
      const transition = focusRef.current;
      transition.elapsed += frameDelta;
      const progress = reducedMotion ? 1 : Math.min(1, transition.elapsed / 1.02);
      const eased = easeInOutCubic(progress);
      camera.position.lerpVectors(transition.startPosition, transition.targetPosition, eased);
      camera.quaternion.slerpQuaternions(transition.startQuaternion, transition.targetQuaternion, eased);
      if (progress >= 0.78 && !transition.revealSent) {
        transition.revealSent = true;
        onReveal();
      }
      if (progress >= 1 && !transition.completeSent) {
        transition.completeSent = true;
        onFocused();
      }
    } else if (state === 'detail' && focusRef.current) {
      const target = focusRef.current;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, target.targetPosition.x, 14, frameDelta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, target.targetPosition.y, 14, frameDelta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, target.targetPosition.z, 14, frameDelta);
      camera.quaternion.slerp(target.targetQuaternion, 1 - Math.exp(-14 * frameDelta));
    } else if (state === 'closing' && returnRef.current && savedViewRef.current) {
      const transition = returnRef.current;
      const progress = reducedMotion ? 1 : THREE.MathUtils.clamp(
        (performance.now() - stateStartedAt.current) / 1000 / CLOSE_DURATION_SECONDS,
        0,
        1,
      );
      const eased = easeOutCubic(progress);
      camera.position.lerpVectors(transition.startPosition, savedViewRef.current.position, eased);
      camera.quaternion.slerpQuaternions(transition.startQuaternion, savedViewRef.current.quaternion, eased);
      camera.zoom = THREE.MathUtils.lerp(camera.zoom, savedViewRef.current.zoom, eased);
      camera.updateProjectionMatrix();
      if (progress >= 1 && !transition.completeSent) {
        // Render two complete frames in the normal camera/depth state before
        // releasing the selected React state. This keeps the hand-off visually
        // identical instead of changing render order and UI DOM in one frame.
        transition.settledFrames += 1;
        if (transition.settledFrames >= 2) {
          transition.completeSent = true;
          onClosed();
        }
      }
    }
  });
  return null;
}

function FilterGroup({
  title,
  options,
  selected,
  onToggle,
  onClear,
}: {
  title: string;
  options: Array<{ id: string; label: string }>;
  selected: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
}) {
  if (!options.length) return null;
  return (
    <section className="search-filter-group">
      <header><span>{title}</span>{selected.length > 0 && <button type="button" onClick={onClear}>清空</button>}</header>
      {options.length > 0 ? (
        <div className="search-filter-chips">
          {options.map((option) => (
            <button
              type="button"
              key={option.id}
              className={selected.includes(option.id) ? 'is-active' : ''}
              aria-pressed={selected.includes(option.id)}
              onClick={() => onToggle(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : <span className="search-filter-empty">暂无字段</span>}
    </section>
  );
}

function SearchDetailPanel({ entry, state, onClose }: { entry: Entry; state: InteractionState; onClose: () => void }) {
  const reference = entry.reference && /^https?:\/\//i.test(entry.reference) ? entry.reference : null;
  const category = categories.find((item) => item.id === entry.category)?.label || entry.categoryLabel;
  const facts = [
    ['编号', entry.catalogueNumber || entry.id],
    ['年代', entry.year],
    ['类型', category],
    ['出处 / 作者', entry.source],
    ['媒介', entry.medium],
    ['馆藏', entry.collection],
    ['案例领域', entry.domain && entry.domain !== entry.medium ? entry.domain : ''],
    ['标签', entry.tags?.join(' · ')],
    ['隧道功能', entry.tunnelFunctions?.join(' · ')],
    ['隧道类型', (entry.tunnelTypes?.length ? entry.tunnelTypes : entry.tunnelType ? [entry.tunnelType] : []).join(' · ')],
  ].filter(([, value]) => value);
  return (
    <div className={`search-focus-layer is-${state}`}>
      <aside className="search-focus-detail" role="dialog" aria-modal="true" aria-label={entry.title}>
        <button className="search-detail-close" type="button" aria-label="关闭详情" onClick={onClose}>×</button>
        <div className="search-detail-copy">
          <span className="search-detail-eyebrow">TUNNEL ARCHIVE / ENTRY</span>
          <h2>{entry.title}</h2>
          <dl>
            {facts.map(([label, value], index) => (
              <div className="search-detail-reveal" style={{ '--step': index } as React.CSSProperties} key={label}>
                <dt>{label}</dt><dd>{value}</dd>
              </div>
            ))}
          </dl>
          {entry.description && (
            <section className="search-detail-reveal" style={{ '--step': facts.length } as React.CSSProperties}>
              <h3>介绍</h3><p>{entry.description}</p>
            </section>
          )}
          {reference && (
            <a className="search-detail-reveal search-reference" style={{ '--step': facts.length + 1 } as React.CSSProperties} href={reference} target="_blank" rel="noopener noreferrer">
              查看资料来源 ↗
            </a>
          )}
        </div>
      </aside>
    </div>
  );
}

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function matchesAny(selected: string[], values: string[]) {
  return selected.length === 0 || selected.some((value) => values.includes(value));
}

export default function ArchiveSearch({
  archive,
  initialQuery,
  initialFilters,
}: {
  archive: Archive;
  initialQuery: string;
  initialFilters: FilterState;
}) {
  const optionSets = useMemo(() => ({
    types: categories.map((item) => ({ id: item.id, label: item.label })),
    functions: [...new Set(archive.entries.flatMap((entry) => entry.tunnelFunctions || []))].map((value) => ({ id: value, label: value })),
    tunnelTypes: [...new Set(archive.entries.flatMap((entry) => entry.tunnelTypes || []))].map((value) => ({ id: value, label: value })),
    tags: [...new Set(archive.entries.flatMap((entry) => entry.tags || []))].map((value) => ({ id: value, label: value })),
  }), [archive.entries]);
  const allowed = useMemo(() => ({
    types: new Set<string>(optionSets.types.map((item) => item.id)),
    functions: new Set(optionSets.functions.map((item) => item.id)),
    tunnelTypes: new Set(optionSets.tunnelTypes.map((item) => item.id)),
    tags: new Set(optionSets.tags.map((item) => item.id)),
  }), [optionSets]);
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [filters, setFilters] = useState<FilterState>(() => ({
    types: initialFilters.types.filter((value) => allowed.types.has(value)),
    functions: initialFilters.functions.filter((value) => allowed.functions.has(value)),
    tunnelTypes: initialFilters.tunnelTypes.filter((value) => allowed.tunnelTypes.has(value)),
    tags: initialFilters.tags.filter((value) => allowed.tags.has(value)),
  }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filtersHovered,setFiltersHovered]=useState(false);
  const [state, setState] = useState<InteractionState>('initial');
  const [selected, setSelected] = useState<SelectedEntry | null>(null);
  const [viewportAspect, setViewportAspect] = useState(() => typeof window === 'undefined' ? 16 / 9 : window.innerWidth / Math.max(1, window.innerHeight));
  const [zoomReadout, setZoomReadout] = useState(100);
  const stateStartedAt = useRef(0);
  const pointerRef = useRef<PointerTracker>({ down: false, x: 0, y: 0, startX: 0, startY: 0, startTime: 0, distance: 0 });
  const controlRef = useRef<SphereControlState>({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    velocityYaw: 0,
    velocityPitch: 0,
    radiusScale: 1,
    targetRadiusScale: 1,
    dragging: false,
  });
  const savedViewRef = useRef<CameraSnapshot | null>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const transitionTo = useCallback((next: InteractionState) => {
    stateStartedAt.current = performance.now();
    setState(next);
  }, []);
  const browseReady = state === 'sphereBrowsing' || state === 'settled';
  // After a detail closes, keep the WebGL planes on the already-rendered
  // closing endpoint. The HTML controls can be browsable again without making
  // every image material switch branches in the same frame.
  const sceneState: InteractionState = state === 'settled' ? 'closing' : state;
  const controlsLocked = !browseReady;
  const filtersMounted = state !== 'initial' && state !== 'introImage' && state !== 'expanding';
  const activeFilterCount = filters.types.length + filters.functions.length + filters.tunnelTypes.length + filters.tags.length;
  const searchTerm = debouncedQuery.toLocaleLowerCase();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const url = new URL(window.location.href);
    const values: Array<[string, string[]]> = [
      ['type', filters.types],
      ['function', filters.functions],
      ['tunnelType', filters.tunnelTypes],
      ['tags', filters.tags],
    ];
    if (debouncedQuery) url.searchParams.set('q', debouncedQuery); else url.searchParams.delete('q');
    values.forEach(([key, selectedValues]) => {
      if (selectedValues.length) url.searchParams.set(key, selectedValues.join(',')); else url.searchParams.delete(key);
    });
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  }, [debouncedQuery, filters]);
  useEffect(() => {
    const onResize = () => setViewportAspect(window.innerWidth / Math.max(1, window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const matchingEntries = useMemo(() => archive.entries.filter((entry) => {
    if (!matchesAny(filters.types, [entry.category])) return false;
    if (!matchesAny(filters.functions, entry.tunnelFunctions || [])) return false;
    if (!matchesAny(filters.tunnelTypes, entry.tunnelTypes || [])) return false;
    if (!matchesAny(filters.tags, entry.tags || [])) return false;
    if (!searchTerm) return true;
    const haystack = [
      entry.id,
      entry.catalogueNumber,
      entry.categoryLabel,
      entry.title,
      entry.source,
      entry.year,
      entry.description,
      entry.medium,
      entry.collection,
      entry.domain,
      ...(entry.tags || []),
      ...(entry.tunnelFunctions || []),
      ...(entry.tunnelTypes || []),
    ].join(' ').toLocaleLowerCase();
    return haystack.includes(searchTerm);
  }), [archive.entries, filters, searchTerm]);
  const matchingSignature = useMemo(() => matchingEntries.map((entry) => entry.id).sort().join('|'), [matchingEntries]);
  const layout = useMemo(() => buildLayout(matchingEntries, viewportAspect), [matchingEntries, viewportAspect]);
  const introId = useMemo(() => matchingEntries.find((entry) => entry.image)?.id ?? matchingEntries[0]?.id ?? null, [matchingEntries]);
  const previousSignatureRef = useRef(matchingSignature);

  useEffect(() => {
    const introDelay = reducedMotion ? 80 : 390;
    const expansionDelay = reducedMotion ? 500 : 1880;
    const introTimer = setTimeout(() => transitionTo('introImage'), 0);
    const expandTimer = setTimeout(() => transitionTo('expanding'), introDelay);
    const browseTimer = setTimeout(() => transitionTo('sphereBrowsing'), expansionDelay);
    timersRef.current.push(introTimer, expandTimer, browseTimer);
    return () => {
      clearTimeout(introTimer);
      clearTimeout(expandTimer);
      clearTimeout(browseTimer);
    };
  }, [reducedMotion, transitionTo]);

  useEffect(() => {
    if (previousSignatureRef.current === matchingSignature) return;
    previousSignatureRef.current = matchingSignature;
    if (!browseReady) return;
    const reformTimer = setTimeout(() => transitionTo('reforming'), 0);
    const browseTimer = setTimeout(() => transitionTo('sphereBrowsing'), reducedMotion ? 120 : 540);
    timersRef.current.push(reformTimer, browseTimer);
  }, [browseReady, matchingSignature, reducedMotion, transitionTo]);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    document.body.style.cursor = '';
  }, []);

  const canActivate = useCallback(() => {
    const elapsed = performance.now() - pointerRef.current.startTime;
    return browseReady && pointerRef.current.distance < 8 && elapsed < 800;
  }, [browseReady]);

  const openEntry = useCallback((entry: Entry, mesh: THREE.Mesh) => {
    if (!browseReady) return;
    const control = controlRef.current;
    control.targetYaw = control.yaw;
    control.targetPitch = control.pitch;
    control.targetRadiusScale = control.radiusScale;
    control.velocityYaw = 0;
    control.velocityPitch = 0;
    control.dragging = false;
    setFiltersOpen(false);
    const worldScale = mesh.getWorldScale(new THREE.Vector3());
    setSelected({
      entry,
      worldPosition: mesh.getWorldPosition(new THREE.Vector3()),
      worldQuaternion: mesh.getWorldQuaternion(new THREE.Quaternion()),
      worldWidth: Math.abs(worldScale.x),
      worldHeight: Math.abs(worldScale.y),
    });
    transitionTo('focusing');
  }, [browseReady, transitionTo]);

  const closeEntry = useCallback(() => {
    if (state === 'initial' || state === 'introImage' || state === 'expanding' || state === 'sphereBrowsing' || state === 'reforming' || state === 'closing' || state === 'settled') return;
    transitionTo('closing');
  }, [state, transitionTo]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeEntry(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeEntry, selected]);

  const updateFilter = (key: keyof FilterState, value: string) => {
    if (controlsLocked) return;
    setFilters((current) => ({ ...current, [key]: toggle(current[key], value) }));
  };
  const clearGroup = (key: keyof FilterState) => {
    if (controlsLocked) return;
    setFilters((current) => ({ ...current, [key]: [] }));
  };
  const clearAll = () => {
    if (controlsLocked) return;
    setQuery('');
    setFilters({ types: [], functions: [], tunnelTypes: [], tags: [] });
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (controlsLocked || event.button !== 0) return;
    pointerRef.current = {
      down: true,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      distance: 0,
    };
    controlRef.current.dragging = true;
    controlRef.current.velocityYaw = 0;
    controlRef.current.velocityPitch = 0;
  };

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!pointerRef.current.down || controlsLocked) return;
      const dx = event.clientX - pointerRef.current.x;
      const dy = event.clientY - pointerRef.current.y;
      pointerRef.current.distance = Math.hypot(event.clientX - pointerRef.current.startX, event.clientY - pointerRef.current.startY);
      if (pointerRef.current.distance >= 7) {
        const control = controlRef.current;
        control.targetYaw += dx * 0.005;
        control.targetPitch = THREE.MathUtils.clamp(control.targetPitch + dy * 0.004, -0.82, 0.82);
        control.velocityYaw = dx * 0.045;
        control.velocityPitch = dy * 0.032;
      }
      pointerRef.current.x = event.clientX;
      pointerRef.current.y = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (!pointerRef.current.down) return;
      pointerRef.current.distance = Math.hypot(event.clientX - pointerRef.current.startX, event.clientY - pointerRef.current.startY);
      pointerRef.current.down = false;
      controlRef.current.dragging = false;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [controlsLocked]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (controlsLocked) return;
    event.preventDefault();
    const control = controlRef.current;
    control.targetRadiusScale = THREE.MathUtils.clamp(control.targetRadiusScale + event.deltaY * 0.00052, ZOOM_MIN_SCALE, ZOOM_MAX_SCALE);
    setZoomReadout(Math.round(100 / control.targetRadiusScale));
  };

  return (
    <main className={`search-app state-${browseReady ? 'sphereBrowsing' : state}`}>
      <a className="search-return" href="/A8-Tunnel/" aria-label="返回隧道"><ArrowLeft aria-hidden="true"/><span>返回隧道</span></a>
      <div className="search-stage" onPointerDown={handlePointerDown} onWheel={handleWheel}>
        <Canvas camera={{ position: [0, 0, 0], fov: CAMERA_FOV, near: 0.05, far: 260 }} dpr={[1, 1.45]} gl={{ alpha: true, antialias: true }}>
          <SearchCameraController
            selected={selected}
            state={state}
            stateStartedAt={stateStartedAt}
            savedViewRef={savedViewRef}
            reducedMotion={reducedMotion}
            onReveal={() => setState((current) => current === 'focusing' ? 'revealing' : current)}
            onFocused={() => setState((current) => current === 'revealing' || current === 'focusing' ? 'detail' : current)}
            onClosed={() => {
              setSelected(null);
              savedViewRef.current = null;
              setState('settled');
            }}
          />
          <SphereGroup
            archive={archive}
            layout={layout}
            state={sceneState}
            introId={introId}
            stateStartedAt={stateStartedAt}
            controlRef={controlRef}
            selectedId={selected?.entry.id ?? null}
            browseReady={browseReady}
            canActivate={canActivate}
            onOpen={openEntry}
          />
        </Canvas>
      </div>

      <div className={`search-tools${controlsLocked ? ' is-locked' : ''}`}>
        <label htmlFor="archive-query">检索档案</label>
        <div className="search-input-wrap">
          <input
            id="archive-query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="标题、作者、年代、标签…"
            autoComplete="off"
            disabled={controlsLocked}
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="清空搜索" disabled={controlsLocked}>×</button>}
        </div>
        <span aria-live="polite">{matchingEntries.length} 条结果</span>
      </div>

      {filtersMounted && (
        <div className="search-filter-drawer"
          onPointerEnter={event=>{if(event.pointerType==='mouse')setFiltersHovered(true);}}
          onPointerLeave={()=>setFiltersHovered(false)}
          onFocusCapture={()=>setFiltersHovered(true)}
          onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setFiltersHovered(false);}}
          onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setFiltersOpen(false);setFiltersHovered(false);}}}>
          <button
            className="search-filter-toggle"
            type="button"
            onClick={() => setFiltersOpen(!filtersOpen)}
            aria-expanded={filtersOpen||filtersHovered}
            aria-controls="search-filter-panel"
            disabled={controlsLocked}
          >
            <SlidersHorizontal aria-hidden="true"/><span>筛选{activeFilterCount ? ` · ${activeFilterCount}` : ''}</span>
          </button>
          <aside id="search-filter-panel" className={`search-filters${filtersOpen||filtersHovered ? ' is-open' : ''}${controlsLocked ? ' is-locked' : ''}`} aria-label="档案筛选" aria-hidden={!filtersOpen&&!filtersHovered}
            ref={node=>{if(node)node.inert=!filtersOpen&&!filtersHovered;}}>
            <div className="search-filter-drawer-heading"><span>筛选案例</span><button type="button" aria-label="收起筛选" onClick={()=>{setFiltersOpen(false);setFiltersHovered(false);}}><X aria-hidden="true"/></button></div>
            <FilterGroup title="类型" options={optionSets.types} selected={filters.types} onToggle={(value) => updateFilter('types', value)} onClear={() => clearGroup('types')} />
            <FilterGroup title="隧道功能" options={optionSets.functions} selected={filters.functions} onToggle={(value) => updateFilter('functions', value)} onClear={() => clearGroup('functions')} />
            <FilterGroup title="隧道类型" options={optionSets.tunnelTypes} selected={filters.tunnelTypes} onToggle={(value) => updateFilter('tunnelTypes', value)} onClear={() => clearGroup('tunnelTypes')} />
            <FilterGroup title="标签" options={optionSets.tags} selected={filters.tags} onToggle={(value) => updateFilter('tags', value)} onClear={() => clearGroup('tags')} />
            <button className="search-filter-clear" type="button" onClick={clearAll} disabled={controlsLocked}>清除全部筛选</button>
          </aside>
        </div>
      )}

      {matchingEntries.length === 0 && (browseReady || state === 'reforming') && (
        <div className="search-no-results"><strong>没有符合条件的案例</strong><button type="button" onClick={clearAll}>清空搜索与筛选</button></div>
      )}
      <div className="search-hud">
        <span>{layout.mode === 'sphere' ? `SPHERE ${zoomReadout}%` : `FLOAT ${zoomReadout}%`}</span>
        <span>拖动旋转 / 滚轮缩放 / 点击案例</span>
      </div>
      {selected && (state === 'revealing' || state === 'detail' || state === 'closing') && (
        <SearchDetailPanel entry={selected.entry} state={state} onClose={closeEntry} />
      )}
    </main>
  );
}
