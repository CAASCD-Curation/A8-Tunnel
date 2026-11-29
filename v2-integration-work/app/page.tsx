import TunnelExplorer from "@/components/TunnelExplorer";
import archive from "@/src/data/archive.json";

export default function Home() {
  return <TunnelExplorer archive={archive} />;
}
