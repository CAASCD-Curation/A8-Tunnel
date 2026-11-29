'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import ArchiveHeader from './ArchiveHeader';
import SceneReady from './SceneReady';
import TunnelAmbience from './TunnelAmbience';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AnimationEvent as ReactAnimationEvent, CSSProperties } from 'react';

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
type ArchiveFilters = {
  query: string;
  category: string;
  year: string;
  tag: string;
  source: string;
  sort: string;
};
const CARD_RING_SPACING = 6.1;
const CARD_START_DEPTH = 6.8;
const CARD_AUTO_ADVANCE_SPEED = CARD_RING_SPACING / 20;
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

function hash(value: string) {
  let result = 0;
  for (let i = 0; i < value.length; i += 1)
    result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
}
function parseYear(value: string) {
  const match = value.match(/-?\d{3,4}/);
  return match ? Number(match[0]) : 99999;
}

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

const FALLBACK_TAG_RULES: Array<[RegExp, string]> = [
  [/后室|backrooms/i, '网络迷因'],
  [/后室|异空间|超现实|现实之外/i, '异空间'],
  [/无限|重复|循环|反复/i, '无限重复'],
  [/阈限|空旷|过渡空间/i, '阈限空间'],
  [/网络|互联网|论坛|TikTok|YouTube|迷因/i, '网络文化'],
  [/游戏|玩家|Roblox|虚拟世界/i, '游戏空间'],
  [/怪谈|灵异|幽灵|鬼|恐怖/i, '都市怪谈'],
  [/地铁|铁路|列车|通勤/i, '轨道交通'],
  [/下水道|排水|涵洞|洪水/i, '排水系统'],
  [/墓穴|墓葬|地下墓/i, '地下墓穴'],
  [/社群|亚文化|共同体/i, '地下社群'],
  [/涂鸦|壁画|街头/i, '地下涂鸦'],
  [/居住|住区|无家者|生活区/i, '地下居住'],
  [/走私|边境|越境/i, '边境通道'],
  [/战争|军事|防空|地道战|冷战/i, '战争隧道'],
  [/抗议|反抗|政治/i, '地下抗争'],
  [/数据|VPN|Tor|路由|缓存|加密/i, '数字通道'],
  [/工程|施工|掘进机|TBM|基础设施/i, '隧道工程'],
  [/秘密|隐藏|未开放|后台/i, '隐秘空间'],
  [/仪式|神话|民俗/i, '仪式空间'],
  [/时间|悖论|时空/i, '时间循环'],
  [/步行|行人/i, '步行通道'],
];

const CATEGORY_FALLBACK_TAGS: Record<string, string[]> = {
  art: ['空间装置', '通道叙事'],
  literature: ['叙事空间', '通道意象'],
  social: ['地下文化', '空间转用'],
  form: ['空间结构', '视觉拓扑'],
};

function fallbackArchiveTags(entry: Entry) {
  const result: string[] = [];
  const add = (value: string) => {
    const tag = value.trim();
    if (
      tag &&
      !['艺术', '设计', '作品'].includes(tag) &&
      !result.includes(tag) &&
      result.length < 4
    )
      result.push(tag);
  };
  const content = `${entry.title} ${entry.description}`;
  FALLBACK_TAG_RULES.forEach(([pattern, tag]) => {
    if (pattern.test(content)) add(tag);
  });
  normalizeArchiveTags([
    ...(entry.tunnelTypes || []),
    entry.tunnelType || '',
    entry.domain || '',
    entry.medium || '',
    ...(entry.tunnelFunctions || []),
  ]).forEach(add);
  (CATEGORY_FALLBACK_TAGS[entry.category] || ['空间档案', '通道研究']).forEach(add);
  return result.slice(0, 4);
}

function getArchiveTags(entry: Entry) {
  const sourceTags = normalizeArchiveTags(entry.tags);
  return sourceTags.length ? sourceTags : fallbackArchiveTags(entry);
}

function filterEntries(entries: Entry[], filters: ArchiveFilters) {
  const { query, category, year, tag, source, sort } = filters;
  const needle = query.trim().toLowerCase();
  const result = entries.filter((entry) => {
    const text = [entry.title, entry.source, entry.description, ...entry.tags]
      .join(' ')
      .toLowerCase();
    return (
      (!needle || text.includes(needle)) &&
      (category === 'all' || entry.category === category) &&
      (year === 'all' || entry.year === year) &&
      (tag === 'all' || entry.tags.includes(tag)) &&
      (source === 'all' || entry.source === source)
    );
  });
  if (sort === 'year-asc')
    result.sort((a, b) => parseYear(a.year) - parseYear(b.year));
  else if (sort === 'year-desc')
    result.sort((a, b) => parseYear(b.year) - parseYear(a.year));
  else if (sort === 'random')
    result.sort((a, b) => hash(a.id + query) - hash(b.id + query));
  else result.sort((a, b) => a.index - b.index);
  return result;
}

function useIdleSignal(paused: boolean) {
  const lastAction = useRef(0);
  const signal = useRef({ idle: false });
  useEffect(() => {
    lastAction.current = performance.now();
    const act = () => {
      lastAction.current = performance.now();
      signal.current.idle = false;
    };
    const events: (keyof WindowEventMap)[] = [
      'pointermove',
      'wheel',
      'pointerdown',
      'keydown',
    ];
    events.forEach((e) => window.addEventListener(e, act, { passive: true }));
    const timer = window.setInterval(() => {
      signal.current.idle =
        !paused && performance.now() - lastAction.current > 2800;
    }, 250);
    return () => {
      events.forEach((e) => window.removeEventListener(e, act));
      window.clearInterval(timer);
    };
  }, [paused]);
  return signal;
}

function CameraRig({
  layoutLocked,
  loopLength,
  dragGestureRef,
  onDepth,
}: {
  layoutLocked: boolean;
  loopLength: number;
  dragGestureRef: React.MutableRefObject<boolean>;
  onDepth: (n: number) => void;
}) {
  const { camera, gl } = useThree();
  const targetDepth = useRef(0);
  const depthOffset = useRef(0);
  const pointer = useRef({ x: 0, y: 0, inside: false });
  const drag = useRef({
    down: false,
    active: false,
    hasView: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    yaw: 0,
    pitch: 0,
  });
  const idle = useIdleSignal(layoutLocked);
  const idleAmount = useRef(0);
  const lastReported = useRef(-1);
  // Three.js and the WebGL canvas are imperative objects by design.
  // eslint-disable-next-line react-hooks/immutability
  useEffect(() => {
    const canvas = gl.domElement,
      surface = canvas.parentElement ?? canvas;
    // eslint-disable-next-line react-hooks/immutability
    canvas.style.cursor = 'default';
    const supportsHover = window.matchMedia(
      '(hover: hover) and (pointer: fine)',
    ).matches;
    const move = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (supportsHover || drag.current.down) {
        pointer.current.x = THREE.MathUtils.clamp(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -1,
          1,
        );
        pointer.current.y = THREE.MathUtils.clamp(
          ((event.clientY - rect.top) / rect.height) * 2 - 1,
          -1,
          1,
        );
        pointer.current.inside = true;
      }
      if (!drag.current.down) return;
      const dx = event.clientX - drag.current.lastX,
        dy = event.clientY - drag.current.lastY;
      drag.current.lastX = event.clientX;
      drag.current.lastY = event.clientY;
      const distance = Math.hypot(
        event.clientX - drag.current.startX,
        event.clientY - drag.current.startY,
      );
      if (!drag.current.active && distance >= 6) {
        drag.current.active = true;
        drag.current.hasView = true;
        dragGestureRef.current = true;
        canvas.style.cursor = 'grabbing';
        try { surface.setPointerCapture?.(event.pointerId); } catch { /* Pointer may have ended. */ }
      }
      if (!drag.current.active) return;
      event.preventDefault();
      drag.current.yaw = THREE.MathUtils.clamp(
        drag.current.yaw - dx * 0.0062,
        -THREE.MathUtils.degToRad(88),
        THREE.MathUtils.degToRad(88),
      );
      drag.current.pitch = THREE.MathUtils.clamp(
        drag.current.pitch - dy * 0.0062,
        THREE.MathUtils.degToRad(-88),
        THREE.MathUtils.degToRad(18),
      );
    };
    const down = (event: PointerEvent) => {
      if (layoutLocked || event.button !== 0) return;
      dragGestureRef.current = false;
      drag.current.down = true;
      drag.current.active = false;
      drag.current.startX = event.clientX;
      drag.current.startY = event.clientY;
      drag.current.lastX = event.clientX;
      drag.current.lastY = event.clientY;
      drag.current.yaw = THREE.MathUtils.clamp(
        camera.rotation.y,
        -THREE.MathUtils.degToRad(88),
        THREE.MathUtils.degToRad(88),
      );
      drag.current.pitch = THREE.MathUtils.clamp(
        camera.rotation.x,
        THREE.MathUtils.degToRad(-88),
        THREE.MathUtils.degToRad(18),
      );
    };
    const up = (event: PointerEvent) => {
      if (event.type === 'pointerup' && event.button !== 0) return;
      const wasDragging = drag.current.active;
      drag.current.down = false;
      drag.current.active = false;
      canvas.style.cursor = 'default';
      if (surface.hasPointerCapture?.(event.pointerId))
        surface.releasePointerCapture(event.pointerId);
      if (wasDragging) {
        event.preventDefault();
        event.stopPropagation();
        window.setTimeout(() => { dragGestureRef.current = false; }, 0);
      } else {
        dragGestureRef.current = false;
      }
    };
    const leave = () => {
      if (!drag.current.down) pointer.current.inside = false;
    };
    const wheel = (event: WheelEvent) => {
      if (layoutLocked) return;
      event.preventDefault();
      const logicalDepth = depthOffset.current + targetDepth.current;
      const nextLogicalDepth = Math.max(0, logicalDepth + event.deltaY * 0.026);
      targetDepth.current = nextLogicalDepth - depthOffset.current;
    };
    surface.addEventListener('pointermove', move, { capture: true });
    surface.addEventListener('pointerdown', down, { capture: true });
    surface.addEventListener('pointerup', up, { capture: true });
    surface.addEventListener('pointercancel', up, { capture: true });
    surface.addEventListener('pointerleave', leave);
    surface.addEventListener('wheel', wheel, { passive: false });
    return () => {
      canvas.style.cursor = '';
      surface.removeEventListener('pointermove', move, { capture: true });
      surface.removeEventListener('pointerdown', down, { capture: true });
      surface.removeEventListener('pointerup', up, { capture: true });
      surface.removeEventListener('pointercancel', up, { capture: true });
      surface.removeEventListener('pointerleave', leave);
      surface.removeEventListener('wheel', wheel);
    };
  }, [camera, dragGestureRef, gl, layoutLocked]);
  // Three.js camera mutation is intentional inside the render loop.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(({ clock }, delta) => {
    if (layoutLocked) return;
    // Advance the same depth target used by the wheel so cards keep flowing
    // through the existing perspective, smoothing and recycling system.
    targetDepth.current += CARD_AUTO_ADVANCE_SPEED * Math.min(delta, 1 / 15);
    // Keep WebGL coordinates close to the origin. The offset retains the
    // unbounded logical depth used by the HUD while the visual tunnel wraps.
    const normalizationLimit = loopLength * 3;
    if (loopLength > 0 && Math.abs(targetDepth.current) > normalizationLimit) {
      const shift = Math.trunc(targetDepth.current / loopLength) * loopLength;
      targetDepth.current -= shift;
      depthOffset.current += shift;
      // eslint-disable-next-line react-hooks/immutability
      camera.position.z += shift;
    }
    idleAmount.current = THREE.MathUtils.damp(
      idleAmount.current,
      idle.current.idle ? 1 : 0,
      0.65,
      delta,
    );
    const logicalTargetDepth = Math.max(0, depthOffset.current + targetDepth.current);
    // Retain the existing subtle idle breathing on top of the shared depth.
    const drift = logicalTargetDepth > 0.001
      ? idleAmount.current * (Math.sin(clock.elapsedTime * 0.24) * 0.65 + 0.7)
      : 0;
    const depth = targetDepth.current + drift;
    camera.position.z = THREE.MathUtils.damp(
      camera.position.z,
      3 - depth,
      5.5,
      delta,
    );
    const hoverLook = !drag.current.active && !drag.current.hasView;
    const px = pointer.current.inside && hoverLook ? pointer.current.x : 0;
    const py = pointer.current.inside && hoverLook ? pointer.current.y : 0;
    camera.position.x = THREE.MathUtils.damp(
      camera.position.x,
      px * 0.13,
      3.2,
      delta,
    );
    camera.position.y = THREE.MathUtils.damp(
      camera.position.y,
      -py * 0.09 +
        Math.sin(clock.elapsedTime * 0.42) * 0.025 * idleAmount.current,
      3.2,
      delta,
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.y = THREE.MathUtils.damp(
      camera.rotation.y,
      drag.current.yaw - px * THREE.MathUtils.degToRad(3.5),
      4.2,
      delta,
    );
    camera.rotation.x = THREE.MathUtils.damp(
      camera.rotation.x,
      drag.current.pitch - py * THREE.MathUtils.degToRad(2.5),
      4.2,
      delta,
    );
    const visualDepth = 3 - camera.position.z;
    const actualDepth = Math.max(0, depthOffset.current + visualDepth);
    const displayDepth = Math.trunc(actualDepth * 4) / 4;
    if (displayDepth !== lastReported.current) {
      lastReported.current = displayDepth;
      onDepth(displayDepth);
    }
  });
  return null;
}

function surfaceTransform(slot: (typeof CARD_SLOTS)[number]) {
  if (slot.surface === 'left')
    return {
      position: [-6.72, slot.lane * 2.08, 0] as [number, number, number],
      rotation: [0, Math.PI / 2, 0] as [number, number, number],
    };
  if (slot.surface === 'right')
    return {
      position: [6.72, slot.lane * 2.08, 0] as [number, number, number],
      rotation: [0, -Math.PI / 2, 0] as [number, number, number],
    };
  if (slot.surface === 'ceiling')
    return {
      position: [slot.lane * 2.18, 4.28, 0] as [number, number, number],
      rotation: [Math.PI / 2, 0, 0] as [number, number, number],
    };
  return {
    position: [slot.lane * 2.18, -4.28, 0] as [number, number, number],
    rotation: [-Math.PI / 2, 0, 0] as [number, number, number],
  };
}

function ArchiveCard3D({
  entry,
  slot,
  dragGestureRef,
  onOpen,
}: {
  entry: Entry;
  slot: number;
  dragGestureRef: React.MutableRefObject<boolean>;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
}) {
  const cardSlot = CARD_SLOTS[slot];
  const t = surfaceTransform(cardSlot);
  const facingRef = useRef<THREE.Group>(null),
    hoverAmount = useRef(0),
    liftTarget = useRef(new THREE.Vector3()),
    localCameraPosition = useRef(new THREE.Vector3()),
    cameraQuaternion = useRef(new THREE.Quaternion());
  const [hovered, setHovered] = useState(false);
  const baseQuaternion = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.rotation)),
    [t.rotation],
  );
  const basePosition = useMemo(
    () => new THREE.Vector3(t.position[0], t.position[1], 0),
    [t.position],
  );
  useFrame(({ camera }, delta) => {
    const facing = facingRef.current;
    if (!facing) return;
    hoverAmount.current = THREE.MathUtils.damp(
      hoverAmount.current,
      hovered ? 1 : 0,
      6.2,
      delta,
    );
    const eased = THREE.MathUtils.smoothstep(hoverAmount.current, 0, 1);
    camera.getWorldQuaternion(cameraQuaternion.current);
    facing.quaternion.slerpQuaternions(
      baseQuaternion,
      cameraQuaternion.current,
      eased,
    );
    localCameraPosition.current.copy(camera.position);
    facing.parent?.worldToLocal(localCameraPosition.current);
    liftTarget.current
      .copy(localCameraPosition.current)
      .sub(basePosition)
      .normalize()
      .multiplyScalar(0.18 * eased)
      .add(basePosition);
    facing.position.lerp(liftTarget.current, 1 - Math.exp(-8 * delta));
    facing.scale.setScalar(1);
  });
  return (
    <group ref={facingRef} position={basePosition} quaternion={baseQuaternion}
      userData={{ lampOccluder: true, halfWidth: 200 * 6.2 / 800, halfHeight: 232 * 6.2 / 800 }}>
      <Html
        transform
        distanceFactor={6.2}
        center
        zIndexRange={hovered ? [38, 38] : [20, 1]}
        style={{ pointerEvents: 'auto' }}
      >
        <button
          type="button"
          className={`archive-image-tile${hovered ? ' is-hovered' : ''}`}
          onPointerEnter={() => {
            setHovered(true);
          }}
          onPointerLeave={() => {
            setHovered(false);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (dragGestureRef.current) {
              e.preventDefault();
              dragGestureRef.current = false;
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            onOpen(entry, {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            });
          }}
          aria-label={`查看 ${entry.title}`}
        >
          {entry.image ? (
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

// One point cloud, recycled in world space with the same period as the photos.
function TunnelDotRings({ lightsOff, loopLength, paneRef }: { lightsOff: boolean; loopLength: number; paneRef: React.RefObject<HTMLElement | null> }) {
  const { gl, size, camera, scene } = useThree();
  const projected = useMemo(() => new THREE.Vector3(), []);
  const geometry = useMemo(() => {
    const ringCount = 72;
    const dotsPerRing = 64;
    const positions = new Float32Array(ringCount * dotsPerRing * 3);
    for (let ring = 0; ring < ringCount; ring += 1) {
      for (let dot = 0; dot < dotsPerRing; dot += 1) {
        const angle = dot / dotsPerRing * Math.PI * 2;
        const index = (ring * dotsPerRing + dot) * 3;
        positions[index] = Math.cos(angle) * 6.5;
        positions[index + 1] = Math.sin(angle) * 4.0;
        positions[index + 2] = -ring * loopLength * 2 / ringCount;
      }
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return result;
  }, [loopLength]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDark: { value: 0 }, uSpan: { value: loopLength * 2 }, uHeight: { value: 1 } },
    vertexShader: `
      uniform float uSpan;
      uniform float uHeight;
      varying float vTop;
      varying float vFade;
      void main() {
        vec3 p = position;
        p.z = cameraPosition.z + 12.0 - mod(cameraPosition.z + 12.0 - p.z, uSpan);
        vec4 view = viewMatrix * vec4(p, 1.0);
        float distanceZ = max(0.1, -view.z);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.032 * uHeight * projectionMatrix[1][1] / distanceZ, 0.7, 4.2);
        vTop = step(-2.0, p.y);
        vFade = (1.0 - smoothstep(65.0, 145.0, distanceZ)) * smoothstep(0.1, 1.0, distanceZ);
      }
    `,
    fragmentShader: `
      uniform float uDark;
      varying float vTop;
      varying float vFade;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        if (radius > 1.0) discard;
        float core = 1.0 - smoothstep(0.65, 1.0, radius);
        vec3 night = mix(vec3(0.16), vec3(0.96, 0.94, 0.88), vTop);
        vec3 color = mix(vec3(0.07), night, uDark);
        gl_FragColor = vec4(color, core * vFade * mix(0.64, 1.0, uDark));
      }
    `,
  }), [loopLength]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((_, delta) => {
    material.uniforms.uDark.value = THREE.MathUtils.damp(material.uniforms.uDark.value, lightsOff ? 1 : 0, 10, delta);
    material.uniforms.uHeight.value = size.height * gl.getPixelRatio();
    const canvas = paneRef.current?.querySelector<HTMLCanvasElement>('.tunnel-ring-lights');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width;
      canvas.height = size.height;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!lightsOff) return;
    const positions = geometry.attributes.position.array;
    const span = loopLength * 2;
    for (let index = 0; index < positions.length; index += 3) {
      // A 240-degree arc centred on the ceiling: upper two thirds of the ring.
      if (positions[index + 1] < -2.0) continue;
      const z = camera.position.z + 12 - THREE.MathUtils.euclideanModulo(camera.position.z + 12 - positions[index + 2], span);
      projected.set(positions[index], positions[index + 1], z).applyMatrix4(camera.matrixWorldInverse);
      const distance = -projected.z;
      if (distance < 1 || distance > 100) continue;
      projected.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) continue;
      const x = (projected.x + 1) * size.width / 2;
      const y = (1 - projected.y) * size.height / 2;
      const radius = THREE.MathUtils.clamp(0.014 * size.height * camera.projectionMatrix.elements[5] / distance, 0.32, 1.35);
      const alpha = 0.3 * (1 - distance / 110);
      context.fillStyle = `rgba(240,235,220,${alpha * 0.16})`;
      context.beginPath(); context.arc(x, y, radius * 2, 0, Math.PI * 2); context.fill();
      context.fillStyle = `rgba(240,235,220,${alpha})`;
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill();
    }
    // Photos are CSS3D Html planes, so the glow canvas cannot use their depth
    // buffer. Cut out their actual projected quadrilaterals (including hover
    // rotation), rather than their screen-aligned bounding rectangles.
    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    scene.traverse((object) => {
      if (!object.userData.lampOccluder) return;
      object.updateWorldMatrix(true, false);
      const { halfWidth: w, halfHeight: h } = object.userData;
      const corners = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) =>
        new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
      // Clip against the camera near plane so passing a photo cannot create
      // a huge inverted polygon or a one-frame flash across the canvas.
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
      clipped.forEach((corner, index) => {
        corner.applyMatrix4(camera.projectionMatrix);
        const x = (corner.x + 1) * size.width / 2;
        const y = (1 - corner.y) * size.height / 2;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.closePath(); context.fill();
    });
    context.globalCompositeOperation = 'source-over';
  });
  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}

function TunnelSignal({ depth }: { depth: number }) {
  const [tick, setTick] = useState(0);
  const unstable = depth >= 180 && depth < 600;
  useEffect(() => {
    if (!unstable) return;
    const timer = window.setInterval(() => setTick((value) => (value + 1) % 12), 1200);
    return () => window.clearInterval(timer);
  }, [unstable]);
  const base = depth < 80 ? 4 : depth < 180 ? 3 : depth < 340 ? 2 : depth < 600 ? 1 : 0;
  const dip = unstable && (tick === 3 || tick === 8 || (depth >= 340 && tick === 9));
  const bars = Math.max(0, base - (dip ? 1 : 0));
  return (
    <div className="tunnel-signal" role="img" aria-label={`信号强度 ${bars}/4`}>
      <span>SIGNAL</span>
      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
        {[0, 1, 2, 3].map((bar) => <rect key={bar} x={1 + bar * 7} y={15 - bar * 4} width="4" height={4 + bar * 4} fill={bar < bars ? 'currentColor' : 'none'} opacity={bar < bars ? 1 : 0.25} />)}
      </svg>
      {bars === 0 && <span className="signal-empty">NO SIGNAL</span>}
    </div>
  );
}

function WallLightSwitch({ lightsOff, onToggle }: { lightsOff: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`wall-light-switch${lightsOff ? ' is-off' : ''}`}
      aria-label={lightsOff ? 'LIGHT OFF，点击开灯' : 'LIGHT ON，点击关灯'} aria-pressed={lightsOff}
      onClick={onToggle}>
      <svg className="light-switch-lamp" viewBox="0 0 18 20" fill="none" stroke="currentColor"
        strokeWidth="1" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false">
        <path d="M9 1V6H5L1.5 12H16.5L13 6H12" />
        <path d="M6.5 12a2.5 2.5 0 0 0 5 0" />
        {!lightsOff && <path className="light-switch-rays" d="M9 16.5V19M4.5 15.5L2.5 17.5M13.5 15.5L15.5 17.5" />}
      </svg>
    </button>
  );
}

function WallFlashlightSwitch({
  enabled,
  lightsOff,
  onToggle,
}: {
  enabled: boolean;
  lightsOff: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className={`wall-light-switch wall-flashlight-switch${lightsOff ? ' is-off' : ''}`}
      aria-label={enabled ? '手电筒已开启，点击关闭' : '手电筒已关闭，点击开启'} aria-pressed={enabled}
      onClick={onToggle}>
      <svg className="light-switch-lamp flashlight-switch-icon" viewBox="0 0 24 14" fill="none" stroke="currentColor"
        strokeWidth="1" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false">
        <path d="M2 5H11V9H2Z" />
        <path d="M5 5V3H8V5" />
        <path d="M11 4L17 2V12L11 10Z" />
        {enabled && <path className="light-switch-rays" d="M19 3L23 1M19 7H24M19 11L23 13" />}
      </svg>
    </button>
  );
}

function TunnelSegment({
  entries,
  ring,
  ringCount,
  dragGestureRef,
  onOpen,
}: {
  entries: Entry[];
  ring: number;
  ringCount: number;
  dragGestureRef: React.MutableRefObject<boolean>;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
}) {
  const segmentRef = useRef<THREE.Group>(null);
  const canonicalDepth = CARD_START_DEPTH + ring * CARD_RING_SPACING;
  const loopLength = ringCount * CARD_RING_SPACING;
  const recycleBehind = CARD_RING_SPACING * 2.25;

  useFrame(({ camera }) => {
    const segment = segmentRef.current;
    if (!segment || loopLength <= 0) return;
    const cameraDepth = 3 - camera.position.z;
    // Select the unique copy of this segment in the rolling window. It only
    // changes cycles after it is safely behind the camera.
    const cycle = Math.ceil(
      (cameraDepth - recycleBehind - canonicalDepth) / loopLength,
    );
    segment.position.z = -(canonicalDepth + cycle * loopLength);
  });

  return (
    <group ref={segmentRef} position={[0, 0, -canonicalDepth]}>
      {entries.map((entry, slot) => (
        <ArchiveCard3D
          key={`${slot}:${entry.category}:${entry.id}`}
          entry={entry}
          slot={slot}
          dragGestureRef={dragGestureRef}
          onOpen={onOpen}
        />
      ))}
    </group>
  );
}

// Intersect the pointer ray with the tunnel walls, ceiling and floor. The
// beam's projected size follows the same camera as the images, including turns.
function FlashlightProjection({ paneRef, enabled }: {
  paneRef: React.RefObject<HTMLElement | null>; enabled: boolean;
}) {
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const pointer = useMemo(() => new THREE.Vector2(), []);
  const radius = useRef(90);
  useFrame(({ camera, size }, delta) => {
    const pane = paneRef.current;
    if (!pane || !enabled) return;
    const x = Number.parseFloat(pane.style.getPropertyValue('--flashlight-x'));
    const y = Number.parseFloat(pane.style.getPropertyValue('--flashlight-y'));
    pointer.set(Number.isFinite(x) ? x / size.width * 2 - 1 : 0,
      Number.isFinite(y) ? 1 - y / size.height * 2 : 0);
    ray.setFromCamera(pointer, camera);
    const { origin, direction } = ray.ray;
    const tx = Math.abs(direction.x) > 0.0001 ? ((direction.x > 0 ? 6.72 : -6.72) - origin.x) / direction.x : Infinity;
    const ty = Math.abs(direction.y) > 0.0001 ? ((direction.y > 0 ? 4.28 : -4.28) - origin.y) / direction.y : Infinity;
    const distance = Math.min(tx > 0 ? tx : Infinity, ty > 0 ? ty : Infinity);
    const target = THREE.MathUtils.clamp(size.height * 2.5 / Math.max(5, distance), 64, Math.min(360, size.height * 0.43));
    radius.current = THREE.MathUtils.damp(radius.current, target, 12, delta);
    pane.style.setProperty('--flashlight-radius', `${radius.current.toFixed(2)}px`);
  });
  return null;
}

function TunnelScene({
  entries,
  lightsOff,
  flashlightOn,
  paneRef,
  dragGestureRef,
  layoutLocked,
  onOpen,
  onDepth,
}: {
  entries: Entry[];
  lightsOff: boolean;
  flashlightOn: boolean;
  paneRef: React.RefObject<HTMLElement | null>;
  dragGestureRef: React.MutableRefObject<boolean>;
  layoutLocked: boolean;
  onOpen: (entry: Entry, origin: { x: number; y: number }) => void;
  onDepth: (n: number) => void;
}) {
  const segments = useMemo(
    () => Array.from(
      { length: Math.ceil(entries.length / CARD_SLOTS.length) },
      (_, ring) => CARD_SLOTS.map((_, slot) => (
        entries[(ring * CARD_SLOTS.length + slot) % entries.length]
      )),
    ),
    [entries],
  );
  const loopLength = Math.max(CARD_RING_SPACING, segments.length * CARD_RING_SPACING);
  return (
    <Canvas
      camera={{ position: [0, 0, 3], fov: 58, near: 0.1, far: 1600 }}
      dpr={[1, 1.6]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#fafafa']} />
      <fog attach="fog" args={['#fafafa', 34, 132]} />
      <SceneReady imageSelector=".archive-image-media" imageCount={entries.filter((entry) => entry.image).length} />
      <FlashlightProjection paneRef={paneRef} enabled={lightsOff && flashlightOn} />
      <TunnelDotRings lightsOff={lightsOff} loopLength={loopLength} paneRef={paneRef} />
      {segments.map((segmentEntries, ring) => (
        <TunnelSegment
          key={`segment-${ring}`}
          entries={segmentEntries}
          ring={ring}
          ringCount={segments.length}
          dragGestureRef={dragGestureRef}
          onOpen={onOpen}
        />
      ))}
      <CameraRig
        layoutLocked={layoutLocked}
        loopLength={loopLength}
        dragGestureRef={dragGestureRef}
        onDepth={onDepth}
      />
    </Canvas>
  );
}

const INFO_CATEGORY_LABELS: Record<string, string> = {
  art: '艺术档案',
  literature: '文学文本',
  social: '社会素材',
  form: '形式语言',
};

type DetailPhase = 'opening' | 'open' | 'closing';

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
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const facts = [
    { label: '作品', value: entry.title },
    { label: '作者', value: entry.author || entry.source || '—' },
    { label: '年代', value: entry.year || '—' },
    { label: '类型', value: INFO_CATEGORY_LABELS[entry.category] || entry.categoryLabel },
  ];
  const displayTags = getArchiveTags(entry);
  const cardStyle = {
    '--archive-origin-x': `${origin.x}px`,
    '--archive-origin-y': `${origin.y}px`,
  } as CSSProperties;
  return (
    <div className={`archive-detail-layer is-${phase}`}>
      <button
        type="button"
        className="archive-detail-backdrop"
        onClick={onClose}
        aria-label="关闭档案卡"
      />
      <aside
        className="archive-detail-card"
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.title} 档案资料`}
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
          <button
            type="button"
            className="archive-detail-close"
            onClick={onClose}
            aria-label="关闭档案卡"
          >
            ×
          </button>
          <h2 className="archive-detail-id archive-detail-reveal" style={revealStep(0)}>
            {formatArchiveId(entry.catalogueNumber || entry.id)}
          </h2>
          <dl className="archive-detail-facts">
            {facts.map(({ label, value }, index) => (
              <div
                className="archive-detail-reveal"
                style={revealStep(index + 1)}
                key={label}
              >
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <section
            className="archive-detail-description archive-detail-reveal"
            style={revealStep(5)}
          >
            <h3>简介</h3>
            <p>{entry.description || '—'}</p>
          </section>
          <section className="archive-detail-tags archive-detail-reveal" style={revealStep(6)}>
            <div>
              {displayTags.map((tag) => <span key={tag}>{tag}</span>)}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function TunnelExplorer({ archive }: { archive: Archive }) {
  const entries = useMemo(
    () =>
      archive.entries.map((entry) => ({
        ...entry,
        title: entry.title.replace(/[《》〈〉]/g, '').trim(),
      })),
    [archive.entries],
  );
  const defaultFilters = useMemo<ArchiveFilters>(
    () => ({
      query: '',
      category: 'all',
      year: 'all',
      tag: 'all',
      source: 'all',
      sort: 'index',
    }),
    [],
  );
  const [depth, setDepth] = useState(0);
  const [lightsOff, setLightsOff] = useState(true);
  const [flashlightOn, setFlashlightOn] = useState(true);
  const tunnelPaneRef = useRef<HTMLElement>(null);
  const dragGestureRef = useRef(false);
  // Update the spotlight without rendering React or changing the 3D camera.
  const trackFlashlight = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const pane = tunnelPaneRef.current;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    pane.style.setProperty('--flashlight-x', `${event.clientX - rect.left}px`);
    pane.style.setProperty('--flashlight-y', `${event.clientY - rect.top}px`);
  }, []);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [detailPhase, setDetailPhase] = useState<DetailPhase>('opening');
  const [detailOrigin, setDetailOrigin] = useState({ x: 0, y: 0 });
  const filtered = useMemo(
    () => filterEntries(entries, defaultFilters),
    [entries, defaultFilters],
  );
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
    setDetailPhase((phase) => (phase === 'closing' ? phase : 'closing'));
  }, []);
  useEffect(() => {
    if (!selected || detailPhase === 'open') return;
    const fallback = window.setTimeout(() => {
      if (detailPhase === 'opening') setDetailPhase('open');
      else {
        setSelected(null);
      }
    }, 560);
    return () => window.clearTimeout(fallback);
  }, [detailPhase, selected]);
  const finishDetailAnimation = useCallback(
    (event: ReactAnimationEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) return;
      if (detailPhase === 'opening' && event.animationName === 'archive-detail-card-in') {
        setDetailPhase('open');
      }
      if (detailPhase === 'closing' && event.animationName === 'archive-detail-card-out') {
        setSelected(null);
      }
    },
    [detailPhase],
  );
  return (
    <main className={`tunnel-app${lightsOff ? ' lights-off' : ''}${flashlightOn ? ' flashlight-on' : ''}`}>
      <ArchiveHeader active="首页" />
      <div className="tunnel-layout">
        <section ref={tunnelPaneRef} className="tunnel-pane" aria-label="隧道资料空间" onPointerMoveCapture={trackFlashlight}>
          <div className="scene-wrap">
            {filtered.length ? (
              <TunnelScene
                lightsOff={lightsOff}
                flashlightOn={flashlightOn}
                paneRef={tunnelPaneRef}
                dragGestureRef={dragGestureRef}
                entries={filtered}
                layoutLocked={selected !== null}
                onOpen={openEntry}
                onDepth={setDepth}
              />
            ) : (
              <div className="empty-state">
                <span>NO MATCHING ENTRY</span>
                <p>没有符合当前条件的资料。</p>
              </div>
            )}
          </div>
          <div className="tunnel-flashlight" aria-hidden="true" />
          <canvas className="tunnel-ring-lights" aria-hidden="true" />
          <div className="tunnel-control-stack">
            <WallLightSwitch lightsOff={lightsOff} onToggle={() => {
              setLightsOff((off) => !off);
              setFlashlightOn(false);
            }} />
            {lightsOff && <WallFlashlightSwitch enabled={flashlightOn} lightsOff={lightsOff}
              onToggle={() => setFlashlightOn((on) => !on)} />}
          </div>
          <div className="depth-indicator">
            <span>DEPTH</span>
            <strong>{String(Math.floor(depth)).padStart(3, '0')}m</strong>
            <TunnelSignal depth={depth} />
            <i style={{ height: `${Math.min(100, 14 + (Math.abs(depth) % 86))}%` }} />
          </div>
          <div className="move-cue">
            <span>
              {(depth / 111.32).toFixed(4)}° N&nbsp;&nbsp;&nbsp;{' '}
              {(depth / 84.71).toFixed(4)}° E
            </span>
            <i />
            MOVE DEEPER
          </div>
          <p className="tunnel-interaction-hint">拖动旋转 / 滚轮前进 / 点击档案</p>
          <TunnelAmbience />
          <div className="entry-total">
            <strong>{filtered.length.toLocaleString()}</strong> ENTRIES
            <br />
            IN THIS TUNNEL
          </div>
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
