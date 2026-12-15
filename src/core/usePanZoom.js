import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Smooth Figma/EDA-style canvas pan & zoom hook:
 * - Mouse wheel zooms smoothly toward the cursor position
 * - Click & drag anywhere on empty background pans in 2D (X and Y)
 * - clientToWorld() converts pointer coordinates accurately at any zoom/pan
 */
export function usePanZoom({ initialZoom = 1, minZoom = 0.35, maxZoom = 2.4 } = {}) {
  const containerRef = useRef(null);
  const [view, setView] = useState({ zoom: initialZoom, panX: 0, panY: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef(null);

  // Attach non-passive wheel listener so wheel zooms canvas without scrolling the page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const handleWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      const factor = Math.exp(-e.deltaY * 0.0018);
      setView((prev) => {
        const nextZoom = Math.max(minZoom, Math.min(maxZoom, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          panX: cursorX - (cursorX - prev.panX) * ratio,
          panY: cursorY - (cursorY - prev.panY) * ratio,
        };
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [minZoom, maxZoom]);

  const onBackgroundPointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
    };
  }, []);

  const onBackgroundPointerMove = useCallback((e) => {
    if (!panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.clientX;
    const dy = e.clientY - panStartRef.current.clientY;
    panStartRef.current = { clientX: e.clientX, clientY: e.clientY };
    setView((prev) => ({
      ...prev,
      panX: prev.panX + dx,
      panY: prev.panY + dy,
    }));
  }, []);

  const onBackgroundPointerUp = useCallback(() => {
    if (!panStartRef.current) return;
    panStartRef.current = null;
    setIsPanning(false);
  }, []);

  const zoomBy = useCallback(
    (delta) => {
      setView((prev) => {
        const nextZoom = Math.max(minZoom, Math.min(maxZoom, prev.zoom + delta));
        const el = containerRef.current;
        if (!el) return { ...prev, zoom: nextZoom };
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          panX: cx - (cx - prev.panX) * ratio,
          panY: cy - (cy - prev.panY) * ratio,
        };
      });
    },
    [minZoom, maxZoom],
  );

  const resetView = useCallback(() => {
    setView({ zoom: initialZoom, panX: 0, panY: 0 });
  }, [initialZoom]);

  const clientToWorld = useCallback(
    (clientX, clientY) => {
      const el = containerRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (clientX - rect.left - view.panX) / view.zoom,
        y: (clientY - rect.top - view.panY) / view.zoom,
      };
    },
    [view.panX, view.panY, view.zoom],
  );

  return {
    containerRef,
    view,
    isPanning,
    onBackgroundPointerDown,
    onBackgroundPointerMove,
    onBackgroundPointerUp,
    zoomBy,
    resetView,
    clientToWorld,
  };
}
