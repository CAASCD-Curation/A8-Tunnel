import TunnelCompressionHome from '../../components/compression-space/TunnelCompressionHomeTuned';
import archive from '../../src/data/archive.json';

export default function Page() {
  return <TunnelCompressionHome archive={archive}/>;
}
