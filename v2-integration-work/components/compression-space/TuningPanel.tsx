'use client';
import { TUNING_LIMITS, type Tuning } from './tuning';

export default function TuningPanel({ value, onChange }: {
  value: Tuning; onChange: (key: keyof Tuning, value: number) => void;
}) {
  return <aside className="compression-tuning-panel" aria-label="隧道测试面板"
    onPointerDown={event=>event.stopPropagation()}
    onWheel={event=>event.stopPropagation()}>
    <header><span>隧道测试面板</span><kbd>F2 / Alt+2 开关</kbd></header>
    <label htmlFor="tunnel-layer-count">
      <span>深度图片数量（层数）</span><output>{value.layers} 层</output>
    </label>
    <input id="tunnel-layer-count" type="range"
      min={TUNING_LIMITS.layers.min} max={TUNING_LIMITS.layers.max}
      step={TUNING_LIMITS.layers.step} value={value.layers}
      onChange={event=>onChange('layers',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-far-depth">
      <span>消失点深度 / 远景范围</span><output>{value.farDepth}</output>
    </label>
    <input id="tunnel-far-depth" type="range"
      min={TUNING_LIMITS.depth.min} max={TUNING_LIMITS.depth.max}
      step={TUNING_LIMITS.depth.step} value={value.farDepth}
      onChange={event=>onChange('farDepth',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-fov">
      <span>相机 FOV</span><output>{value.fov}°</output>
    </label>
    <input id="tunnel-fov" type="range"
      min={TUNING_LIMITS.fov.min} max={TUNING_LIMITS.fov.max}
      step={TUNING_LIMITS.fov.step} value={value.fov}
      onChange={event=>onChange('fov',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-wall-row-gap">
      <span>左右墙两排上下间隔</span><output>{value.wallRowGap.toFixed(2)}</output>
    </label>
    <input id="tunnel-wall-row-gap" type="range"
      min={TUNING_LIMITS.wallRowGap.min} max={TUNING_LIMITS.wallRowGap.max}
      step={TUNING_LIMITS.wallRowGap.step} value={value.wallRowGap}
      onChange={event=>onChange('wallRowGap',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-horizontal-column-gap">
      <span>上下墙两列左右间隔</span><output>{value.horizontalColumnGap.toFixed(2)}</output>
    </label>
    <input id="tunnel-horizontal-column-gap" type="range"
      min={TUNING_LIMITS.horizontalColumnGap.min} max={TUNING_LIMITS.horizontalColumnGap.max}
      step={TUNING_LIMITS.horizontalColumnGap.step} value={value.horizontalColumnGap}
      onChange={event=>onChange('horizontalColumnGap',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-space-aspect">
      <span>空间宽高比（横向 / 纵向）</span><output>{value.spaceAspect.toFixed(2)} : 1</output>
    </label>
    <input id="tunnel-space-aspect" type="range"
      min={TUNING_LIMITS.spaceAspect.min} max={TUNING_LIMITS.spaceAspect.max}
      step={TUNING_LIMITS.spaceAspect.step} value={value.spaceAspect}
      onChange={event=>onChange('spaceAspect',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-vertical-wall-spacing">
      <span>上下墙间隔</span><output>{(value.verticalWallSpacing??1).toFixed(2)} ×</output>
    </label>
    <input id="tunnel-vertical-wall-spacing" type="range"
      min={TUNING_LIMITS.verticalWallSpacing.min} max={TUNING_LIMITS.verticalWallSpacing.max}
      step={TUNING_LIMITS.verticalWallSpacing.step} value={value.verticalWallSpacing??1}
      onChange={event=>onChange('verticalWallSpacing',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-horizontal-wall-spacing">
      <span>左右墙间隔</span><output>{(value.horizontalWallSpacing??1).toFixed(2)} ×</output>
    </label>
    <input id="tunnel-horizontal-wall-spacing" type="range"
      min={TUNING_LIMITS.horizontalWallSpacing.min} max={TUNING_LIMITS.horizontalWallSpacing.max}
      step={TUNING_LIMITS.horizontalWallSpacing.step} value={value.horizontalWallSpacing??1}
      onChange={event=>onChange('horizontalWallSpacing',event.currentTarget.valueAsNumber)}/>
    <label htmlFor="tunnel-auto-speed">
      <span>默认隧道滚动速度</span><output>{value.autoSpeed.toFixed(2)}</output>
    </label>
    <input id="tunnel-auto-speed" type="range"
      min={TUNING_LIMITS.autoSpeed.min} max={TUNING_LIMITS.autoSpeed.max}
      step={TUNING_LIMITS.autoSpeed.step} value={value.autoSpeed}
      onChange={event=>onChange('autoSpeed',event.currentTarget.valueAsNumber)}/>
    <p>层数只调整图片密度，消失点深度只调整远景范围；四面墙保持整圈对齐。</p>
  </aside>;
}
