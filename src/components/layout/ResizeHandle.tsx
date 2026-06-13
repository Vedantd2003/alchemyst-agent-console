'use client';

import { useCallback, useEffect, useRef } from 'react';

interface ResizeHandleProps {
  onResize: (deltaX: number) => void;
}

/** A draggable vertical divider between two panels. */
export function ResizeHandle({ onResize }: ResizeHandleProps) {
  const lastX = useRef(0);
  const dragging = useRef(false);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!dragging.current) return;
      const delta = e.clientX - lastX.current;
      lastX.current = e.clientX;
      onResize(delta);
    },
    [onResize]
  );

  const handleMouseUp = useCallback(() => {
    dragging.current = false;
    document.body.style.cursor = '';
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      onMouseDown={(e) => {
        dragging.current = true;
        lastX.current = e.clientX;
        document.body.style.cursor = 'col-resize';
      }}
      className="w-1 shrink-0 cursor-col-resize bg-slate-800 transition-colors hover:bg-sky-600"
    />
  );
}
