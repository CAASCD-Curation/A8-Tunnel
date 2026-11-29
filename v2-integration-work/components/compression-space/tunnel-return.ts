import type {Tuning} from './tuning';
import type {SingleTuning} from './single-tuning';
import type {DotTuning} from './dot-tuning';

const RETURN_KEY='tunnel-search-return-v1';
export type TunnelReturn={
  version:1;progress:number;singleOrigin:number|null;mode:'dual'|'single';
  tuning:Tuning;singleTuning:SingleTuning;dotTuning:DotTuning;dark:boolean;lamp:boolean;
};

export function readTunnelReturn():TunnelReturn|null{
  try{
    const referrer=document.referrer?new URL(document.referrer):null;
    const fromSearch=referrer?.origin===location.origin&&referrer.pathname.replace(/\/+$/,'')==='/A8-Tunnel/search';
    const back=(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined)?.type==='back_forward';
    if(!fromSearch&&!back)return null;
    const saved=JSON.parse(sessionStorage.getItem(RETURN_KEY)||'null');
    if(saved?.version!==1||!Number.isFinite(saved.progress)||
      (saved.mode!=='single'&&saved.mode!=='dual')||
      (saved.singleOrigin!==null&&!Number.isFinite(saved.singleOrigin)))return null;
    for(const key of ['tuning','singleTuning','dotTuning'])
      if(!saved[key]||!Object.values(saved[key]).every(Number.isFinite))return null;
    return saved;
  }catch{return null;}
}
export function clearTunnelReturn(){try{sessionStorage.removeItem(RETURN_KEY);}catch{}}
export function saveTunnelReturn(value:TunnelReturn){try{sessionStorage.setItem(RETURN_KEY,JSON.stringify(value));}catch{}}
