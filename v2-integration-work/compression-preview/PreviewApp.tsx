import React, { lazy, Suspense, type ReactNode } from 'react';
import PageTransition, { markTunnelSceneReady } from '../components/PageTransition';
import ArchiveHeader from '../components/ArchiveHeader';
import archive from '../src/data/archive.json';
import '../globals.css';
import '../app/tunnel-loader-frames.css';
import './preview-loading.css';

// A failing homepage module must not prevent the search route from loading.
const Home = lazy(() => import('../components/compression-space/TunnelCompressionHomeTuned'));
const OriginalHome = lazy(() => import('../components/TunnelExplorer'));
const Search = lazy(() => import('../components/ArchiveSearch'));
const pathname = window.location.pathname.replace(/\/+$/, '') || '/A8-Tunnel/';
const params = new URLSearchParams(window.location.search);
const values = (key: string) => params.get(key)?.split(',').filter(Boolean) ?? [];

function RouteLoading() {
  return <div className="preview-route-loading" role="status" aria-label="正在加载档案">
    <div className="page-transition-animation">
      <img src="/A8-Tunnel/tunnel-loader-sprite.png" alt="" decoding="async" />
    </div>
  </div>;
}

class RouteErrorBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    console.error('Preview route failed to load', error);
    // Do not leave a loader covering a recoverable error message forever.
    markTunnelSceneReady();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="preview-route-error">
      <ArchiveHeader active={pathname === '/A8-Tunnel/search' ? '检索' : '首页'} />
      <section role="alert"><p>页面加载失败，请刷新重试。</p>
        <button type="button" onClick={() => window.location.reload()}>重新加载</button>
      </section>
    </main>;
  }
}

export default function PreviewApp() {
  const page = pathname === '/A8-Tunnel/search'
    ? <Search archive={archive} initialQuery={params.get('q') ?? ''}
        initialFilters={{ types: values('type'), functions: values('function'),
          tunnelTypes: values('tunnelType'), tags: values('tags') }} />
    : pathname === '/A8-Tunnel/v1' ? <OriginalHome archive={archive} /> : <Home archive={archive} />;
  return <><PageTransition /><RouteErrorBoundary>
    <Suspense fallback={<RouteLoading />}>{page}</Suspense>
  </RouteErrorBoundary></>;
}
