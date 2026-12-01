import {lazy,Suspense,useState} from 'react';
import OpeningCircles from '../components/compression-space/OpeningCircles';
import {readTunnelReturn} from '../components/compression-space/tunnel-return';

// Do not request or execute the WebGL module while the opening is interactive.
const Home=lazy(()=>import('../components/compression-space/TunnelCompressionHomeTuned'));

export default function OpeningHome({archive}: {archive:Parameters<typeof import('../components/compression-space/TunnelCompressionHomeTuned').default>[0]['archive']}){
 const [entered,setEntered]=useState(()=>!!readTunnelReturn());
 if(!entered)return <OpeningCircles ready={false} onEnter={()=>{}} onComplete={()=>setEntered(true)}/>;
 return <Suspense fallback={<main className="tunnel-entry-loading" role="status" aria-live="polite">
  <p>正在进入隧道…</p><span>正在载入案例画面</span>
 </main>}><Home archive={archive} skipOpening/></Suspense>;
}
