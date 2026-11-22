import { useRef } from 'react';

export function WorkspaceResizer({ side, value, min, max, onChange }: {
  side: 'left' | 'right'; value: number; min: number; max: number; onChange: (width: number) => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const change = (width: number) => onChange(Math.round(Math.max(min, Math.min(max, width))));
  return <div
    className={`workspace-resizer resize-${side}`}
    role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={side === 'left' ? 'Độ rộng cột lịch sử' : 'Độ rộng cột nguồn'}
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} pixel`}
    title="Kéo để chỉnh độ rộng. Dùng phím mũi tên khi thanh được chọn."
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus();
      drag.current = { x: event.clientX, width: value };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (drag.current) change(drag.current.width + (event.clientX - drag.current.x) * (side === 'left' ? 1 : -1));
    }}
    onPointerUp={event => {
      drag.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }}
    onPointerCancel={() => { drag.current = null; }}
    onLostPointerCapture={() => { drag.current = null; }}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 40 : 10;
      change(event.key === 'Home' ? min : event.key === 'End' ? max : value + (event.key === 'ArrowRight' ? step : -step) * (side === 'left' ? 1 : -1));
    }}
  />;
}
