import React from 'react';
import { createRoot } from 'react-dom/client';
import TunnelExplorer from './components/TunnelExplorer';
import TunnelExplorerV2 from './components/TunnelExplorerV2';
import ArchiveSearch from './components/ArchiveSearch';
import PageTransition from './components/PageTransition';
import archive from './src/data/archive.json';
import './globals.css';
import './app/tunnel-loader-frames.css';
import './app/v2/v2.css';

const params = new URLSearchParams(window.location.search);
const split = (key: string) => params.get(key)?.split(',').filter(Boolean) ?? [];
const page = window.location.pathname === '/A8-Tunnel/search'
  ? <ArchiveSearch archive={archive} initialQuery={params.get('q') ?? ''}
      initialFilters={{ types: split('type'), functions: split('function'),
        tunnelTypes: split('tunnelType'), tags: split('tags') }} />
  : window.location.pathname === '/v2'
    ? <TunnelExplorerV2 archive={archive} />
    : <TunnelExplorer archive={archive} />;

createRoot(document.getElementById('root')!).render(<><PageTransition />{page}</>);
