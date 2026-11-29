'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { markTunnelSceneReady } from './PageTransition';

/** Committing inside Suspense means that entry's texture has resolved. */
export function SceneAssetReady({ id, onReady }: { id: string; onReady: (id: string) => void }) {
  useEffect(() => { onReady(id); }, [id, onReady]);
  return null;
}

/** Reveal after assets, shaders, fonts, HTML images and scene placement are ready. */
export default function SceneReady({ ready = true, imageSelector, imageCount = 0, movingScene = false }: {
  ready?: boolean;
  imageSelector?: string;
  imageCount?: number;
  movingScene?: boolean;
}) {
  const { gl, scene, camera } = useThree();
  const compiled = useRef(false);
  const decoded = useRef(!imageSelector);
  const decoding = useRef(false);
  const finished = useRef(false);
  const stableFrames = useRef(0);
  const previous = useRef<number[]>([]);

  useEffect(() => {
    if (!ready) return;
    if (imageSelector && document.documentElement.dataset.pageTransition !== 'active') {
      // No transition to gate on a normal homepage visit. Keep its existing lazy loading
      // and avoid scanning every image on every animation frame.
      finished.current = true;
      markTunnelSceneReady();
      return;
    }
    let cancelled = false;
    Promise.all([gl.compileAsync(scene, camera), document.fonts.ready]).then(() => {
      if (!cancelled) compiled.current = true;
    }).catch((error) => { console.error('Tunnel scene preparation failed', error); });
    return () => { cancelled = true; };
  }, [ready, gl, scene, camera, imageSelector]);

  useFrame(() => {
    if (finished.current || !ready || !compiled.current) return;
    if (imageSelector && !decoded.current) {
      const images = Array.from(document.querySelectorAll<HTMLImageElement>(imageSelector));
      if (images.length < imageCount) return;
      // Only a real transition preloads the whole tunnel; landing remains immediate.
      if (document.documentElement.dataset.pageTransition === 'active') {
        images.forEach((image) => { image.loading = 'eager'; });
      }
      if (images.some((image) => !image.complete) || decoding.current) return;
      decoding.current = true;
      Promise.all(images.map((image) => image.decode().catch(() => {
        console.warn('Tunnel image could not be decoded:', image.currentSrc);
      }))).then(() => { decoded.current = true; });
      return;
    }
    // The tunnel homepage moves continuously, so its transforms can never
    // settle. Once assets and shaders are ready, allow three rendered frames
    // before revealing it. Static scenes retain the transform-stability check.
    if (movingScene) {
      if (++stableFrames.current >= 3) {
        finished.current = true;
        markTunnelSceneReady();
      }
      return;
    }
    // Late-mounted planes start at scale zero. Inspect actual transforms, not a timer.
    scene.updateMatrixWorld(true);
    const current: number[] = [];
    scene.traverse((object) => { current.push(...object.matrixWorld.elements); });
    const stable = current.length === previous.current.length &&
      current.every((value, index) => Math.abs(value - previous.current[index]) < 0.001);
    previous.current = current;
    stableFrames.current = stable ? stableFrames.current + 1 : 0;
    if (stableFrames.current >= 3) {
      finished.current = true;
      markTunnelSceneReady();
    }
  });
  return null;
}
