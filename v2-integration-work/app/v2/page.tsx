import TunnelExplorerV2 from '@/components/TunnelExplorerV2';
import archive from '@/src/data/archive.json';
import './v2.css';

export default function V2HomePage() {
  return <TunnelExplorerV2 archive={archive} />;
}
