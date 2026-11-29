import TunnelCompressionHome from '../../components/compression-space/TunnelCompressionHome';
import archive from '../../src/data/archive.json';

// An opt-in preview. app/page.tsx and app/v2/page.tsx are deliberately untouched.
export default function CompressionSpacePreview() {
  return <TunnelCompressionHome archive={archive}/>;
}
