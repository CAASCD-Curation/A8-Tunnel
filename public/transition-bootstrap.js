// Same one-use navigation handshake as the original app layout.
// Restore the loader before React starts, but never on a direct visit/reload.
(() => {
  try {
    const key = 'tunnel-page-transition';
    const pending = JSON.parse(sessionStorage.getItem(key) || 'null');
    sessionStorage.removeItem(key);
    const navigation = performance.getEntriesByType('navigation')[0];
    const from = document.referrer ? new URL(document.referrer) : null;
    if (pending && navigation?.type === 'navigate' && from?.origin === location.origin &&
        from.pathname === pending.source && pending.source !== pending.target &&
        ['/A8-Tunnel/', '/A8-Tunnel/search'].includes(pending.source) && ['/A8-Tunnel/', '/A8-Tunnel/search'].includes(pending.target) &&
        pending.target === location.pathname && Date.now() - pending.started < 60000) {
      document.documentElement.dataset.pageTransition = 'active';
    }
  } catch (_) { /* Storage-disabled visits still render normally. */ }
})();
