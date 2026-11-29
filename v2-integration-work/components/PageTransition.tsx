'use client';

import { useEffect } from 'react';

const STORAGE_KEY = 'tunnel-page-transition';
const READY_EVENT = 'tunnel-scene-ready';

export function markTunnelSceneReady() {
  document.documentElement.dataset.tunnelSceneReady = 'true';
  window.dispatchEvent(new Event(READY_EVENT));
}

export default function PageTransition() {
  useEffect(() => {
    const root = document.documentElement;
    let navigating = false;
    let navigationFrame = 0;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      delete root.dataset.pageTransition;
      navigating = false;
      try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage may be disabled. */ }
    };
    const ready = () => {
      if (navigating || root.dataset.pageTransition !== 'active') return;
      clear();
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
      const url = new URL(anchor.href);
      const pair = new Set(['/A8-Tunnel/', '/A8-Tunnel/search']);
      if (url.origin !== location.origin || !pair.has(location.pathname) || !pair.has(url.pathname) || url.pathname === location.pathname) return;
      event.preventDefault();
      if (navigating) return;
      navigating = true;
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ source: location.pathname, target: url.pathname, started: Date.now() })); } catch { /* Navigation still works without storage. */ }
      root.dataset.pageTransition = 'active';
      // Paint the loader, then navigate immediately; no fixed artificial delay.
      navigationFrame = requestAnimationFrame(() => {
        navigationFrame = requestAnimationFrame(() => window.location.assign(url.href));
      });
      recoveryTimer = setTimeout(clear, 15000);
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) {
        cancelAnimationFrame(navigationFrame);
        clearTimeout(recoveryTimer);
        clear();
      }
    };
    document.addEventListener('click', click);
    window.addEventListener(READY_EVENT, ready);
    window.addEventListener('pageshow', restored);
    if (root.dataset.tunnelSceneReady === 'true') ready();
    return () => {
      document.removeEventListener('click', click);
      window.removeEventListener(READY_EVENT, ready);
      window.removeEventListener('pageshow', restored);
      cancelAnimationFrame(navigationFrame);
      clearTimeout(recoveryTimer);
    };
  }, []);

  return (
    <div className="page-transition" aria-hidden="true">
      <div className="page-transition-animation">
        {/* Same GIF frames and timing, decoded once and moved by the compositor. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/A8-Tunnel/tunnel-loader-sprite.png" alt="" loading="eager" decoding="async" />
      </div>
    </div>
  );
}
