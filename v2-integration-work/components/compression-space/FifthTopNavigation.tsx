import type {ReactNode} from 'react';
import {ArrowLeft,SlidersHorizontal} from 'lucide-react';
import './fifth-navigation.css';
import './archive-navigation-label.css';

type Props={mode:'color'|'clue';busy:boolean;arrived:boolean;settingsOpen:boolean;scaleControls?:ReactNode;
  onMode:(mode:'color'|'clue')=>void;
  onSettings:()=>void;onBack:()=>void;onInteract:()=>void};

export default function FifthTopNavigation(p:Props){
  return <header className="fifth-top-navigation" role="navigation" aria-label="五维空间导航"
    onPointerEnter={p.onInteract} onFocus={p.onInteract}
    onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()}
    onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}
    onWheel={e=>e.stopPropagation()}>
    <nav className="fifth-view-tabs" aria-label="检索模式">
      {(['color','clue'] as const).map(mode=><button key={mode} type="button"
        aria-pressed={p.mode===mode} disabled={!p.arrived||p.busy}
        onClick={()=>p.onMode(mode)}>
        <span className="fifth-view-label archive-navigation-label">{mode==='color'?'颜色':'线索'}</span>
      </button>)}
    </nav>
    <div className="fifth-top-actions">
      {p.scaleControls}
      {p.mode==='color'&&<button type="button" className="fifth-settings-action" aria-label="预览设置"
        title="预览设置（F4）" aria-keyshortcuts="F4" aria-expanded={p.settingsOpen}
        aria-controls="fifth-preview-controls" disabled={!p.arrived} onClick={p.onSettings}>
        <SlidersHorizontal aria-hidden="true"/>
      </button>}
      <button type="button" className="fifth-back-action" onClick={p.onBack}>
        <ArrowLeft aria-hidden="true"/><span>返回隧道</span>
      </button>
    </div>
  </header>;
}
