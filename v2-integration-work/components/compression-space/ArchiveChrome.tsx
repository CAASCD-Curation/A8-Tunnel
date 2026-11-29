'use client';
import {useEffect} from 'react';
import type {CSSProperties, AnimationEvent as ReactAnimationEvent} from 'react';
import type {Case} from './model';
type Entry = Case;
type DetailPhase = 'opening'|'open'|'closing';
const INFO_CATEGORY_LABELS:Record<string,string>={art:'艺术档案',literature:'文学文本',social:'社会素材',form:'形式语言'};
const formatArchiveId=(s:string)=>s;
const getArchiveTags=(entry:Case)=>entry.tags??[];
export function WallLightSwitch({ lightsOff, onToggle }: { lightsOff: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`wall-light-switch${lightsOff ? ' is-off' : ''}`}
      aria-label={lightsOff ? 'LIGHT OFF，点击开灯' : 'LIGHT ON，点击关灯'} aria-pressed={lightsOff}
      onClick={onToggle}>
      <svg className="light-switch-lamp" viewBox="0 0 18 20" fill="none" stroke="currentColor"
        strokeWidth="1" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false">
        <path d="M9 1V6H5L1.5 12H16.5L13 6H12" />
        <path d="M6.5 12a2.5 2.5 0 0 0 5 0" />
        {!lightsOff && <path className="light-switch-rays" d="M9 16.5V19M4.5 15.5L2.5 17.5M13.5 15.5L15.5 17.5" />}
      </svg>
    </button>
  );
}

export function WallFlashlightSwitch({
  enabled,
  lightsOff,
  onToggle,
}: {
  enabled: boolean;
  lightsOff: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className={`wall-light-switch wall-flashlight-switch${lightsOff ? ' is-off' : ''}`}
      aria-label={enabled ? '手电筒已开启，点击关闭' : '手电筒已关闭，点击开启'} aria-pressed={enabled}
      onClick={onToggle}>
      <svg className="light-switch-lamp flashlight-switch-icon" viewBox="0 0 24 14" fill="none" stroke="currentColor"
        strokeWidth="1" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false">
        <path d="M2 5H11V9H2Z" />
        <path d="M5 5V3H8V5" />
        <path d="M11 4L17 2V12L11 10Z" />
        {enabled && <path className="light-switch-rays" d="M19 3L23 1M19 7H24M19 11L23 13" />}
      </svg>
    </button>
  );
}


function revealStep(step: number) {
  return { '--reveal-step': step } as CSSProperties;
}

export function ArchiveDetailCard({
  entry,
  phase,
  origin,
  onClose,
  onAnimationEnd,
  theme,
}: {
  entry: Entry;
  phase: DetailPhase;
  origin: { x: number; y: number };
  onClose: () => void;
  onAnimationEnd: (event: ReactAnimationEvent<HTMLElement>) => void;
  theme?: 'day'|'night';
}) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const facts = [
    { label: '作品', value: entry.title },
    { label: '作者', value: entry.author || entry.source || '—' },
    { label: '年代', value: entry.year || '—' },
    { label: '类型', value: INFO_CATEGORY_LABELS[entry.category] || entry.categoryLabel },
  ];
  const displayTags = getArchiveTags(entry);
  const cardStyle = {
    '--archive-origin-x': `${origin.x}px`,
    '--archive-origin-y': `${origin.y}px`,
  } as CSSProperties;
  return (
    <div className={`archive-detail-layer is-${phase}`} data-detail-theme={theme}>
      <button
        type="button"
        className="archive-detail-backdrop"
        onClick={onClose}
        aria-label="关闭档案卡"
      />
      <aside
        className="archive-detail-card"
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.title} 档案资料`}
        onAnimationEnd={onAnimationEnd}
      >
        <figure className="archive-detail-visual">
          {entry.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={entry.image} alt={entry.title} loading="eager" />
          ) : (
            <span className="archive-image-missing" aria-hidden="true" />
          )}
        </figure>
        <div className="archive-detail-copy">
          <button
            type="button"
            className="archive-detail-close"
            onClick={onClose}
            aria-label="关闭档案卡"
          >
            ×
          </button>
          <h2 className="archive-detail-id archive-detail-reveal" style={revealStep(0)}>
            {formatArchiveId(entry.catalogueNumber || entry.id)}
          </h2>
          <dl className="archive-detail-facts">
            {facts.map(({ label, value }, index) => (
              <div
                className="archive-detail-reveal"
                style={revealStep(index + 1)}
                key={label}
              >
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <section
            className="archive-detail-description archive-detail-reveal"
            style={revealStep(5)}
          >
            <h3>简介</h3>
            <p>{entry.description || '—'}</p>
          </section>
          <section className="archive-detail-tags archive-detail-reveal" style={revealStep(6)}>
            <div>
              {displayTags.map((tag) => <span key={tag}>{tag}</span>)}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}



