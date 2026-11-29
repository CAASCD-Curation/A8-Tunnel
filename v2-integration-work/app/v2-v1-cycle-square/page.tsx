import TunnelCompressionHomeV1Cycle from '../../components/compression-space/TunnelCompressionHomeV1CycleSquare';
import archive from '../../src/data/archive.json';

// Independent opt-in route. Original V1 and V2 routes are not replaced.
export default function V1CyclePreview() {
  return <TunnelCompressionHomeV1Cycle archive={archive}/>;
}
