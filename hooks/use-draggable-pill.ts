'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface FloatingPillPosition {
  x: number;
  y: number;
}

const DEFAULT_MARGIN = 12;
const TOP_SAFE_MARGIN = 62;
const BOTTOM_SAFE_MARGIN = 14;

function clampPositionToViewport(
  pos: FloatingPillPosition,
  pillWidth: number,
  pillHeight: number
): FloatingPillPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(DEFAULT_MARGIN, window.innerWidth - pillWidth - DEFAULT_MARGIN);
  const maxY = Math.max(TOP_SAFE_MARGIN, window.innerHeight - pillHeight - BOTTOM_SAFE_MARGIN);
  return {
    x: Math.min(Math.max(DEFAULT_MARGIN, pos.x), maxX),
    y: Math.min(Math.max(TOP_SAFE_MARGIN, pos.y), maxY),
  };
}

/**
 * Provides smooth mouse & touch pointer dragging for fixed floating timer pills
 * with viewport boundary clamping and persisted screen coordinates.
 */
export function useDraggablePill(storageKey: string, defaultBottomOffset = 90) {
  const [pillElement, setPillElement] = useState<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<FloatingPillPosition | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const latestPositionRef = useRef<FloatingPillPosition | null>(null);

  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    pillWidth: number;
    pillHeight: number;
    moved: boolean;
  } | null>(null);

  const didDragRecentlyRef = useRef(false);

  // Restore saved position (clamped to current viewport)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<FloatingPillPosition>;
          if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
            const width = pillElement?.offsetWidth || 180;
            const height = pillElement?.offsetHeight || 50;
            const clamped = clampPositionToViewport({ x: parsed.x, y: parsed.y }, width, height);
            latestPositionRef.current = clamped;
            setPosition(clamped);
            return;
          }
        }
      } catch {
        // Ignore storage read errors
      }
      latestPositionRef.current = null;
      setPosition(null);
    }, 0);
    return () => window.clearTimeout(t);
  }, [storageKey, pillElement]);

  // Keep dragged pill safely inside screen on resize or phone orientation flip
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setPosition((prev) => {
        if (!prev) return prev;
        const width = pillElement?.offsetWidth || 180;
        const height = pillElement?.offsetHeight || 50;
        const clamped = clampPositionToViewport(prev, width, height);
        latestPositionRef.current = clamped;
        return clamped;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [pillElement]);

  const persistPosition = useCallback(
    (pos: FloatingPillPosition | null) => {
      if (typeof window === 'undefined') return;
      try {
        if (!pos) {
          localStorage.removeItem(storageKey);
        } else {
          localStorage.setItem(storageKey, JSON.stringify(pos));
        }
      } catch {
        // Ignore storage write errors
      }
    },
    [storageKey]
  );

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    // Only primary mouse button or touch/pen
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();

    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      pillWidth: rect.width || 180,
      pillHeight: rect.height || 50,
      moved: false,
    };
    didDragRecentlyRef.current = false;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (!drag.moved && Math.hypot(dx, dy) < 6) {
      return;
    }

    drag.moved = true;
    didDragRecentlyRef.current = true;
    setIsDragging(true);

    const nextPos = clampPositionToViewport(
      {
        x: drag.startLeft + dx,
        y: drag.startTop + dy,
      },
      drag.pillWidth,
      drag.pillHeight
    );
    latestPositionRef.current = nextPos;
    setPosition(nextPos);
  }, []);

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      const wasMoved = drag.moved;
      dragStateRef.current = null;
      setIsDragging(false);

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      if (wasMoved) {
        didDragRecentlyRef.current = true;
        if (latestPositionRef.current) {
          persistPosition(latestPositionRef.current);
        }
        window.setTimeout(() => {
          didDragRecentlyRef.current = false;
        }, 120);
      }
    },
    [persistPosition]
  );

  const shouldSuppressClick = useCallback(() => {
    return didDragRecentlyRef.current;
  }, []);

  const resetPosition = useCallback(() => {
    latestPositionRef.current = null;
    setPosition(null);
    persistPosition(null);
  }, [persistPosition]);

  const containerStyle: React.CSSProperties = position
    ? {
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        touchAction: 'none',
      }
    : {
        position: 'fixed',
        right: '14px',
        bottom: `calc(${defaultBottomOffset}px + env(safe-area-inset-bottom))`,
        touchAction: 'none',
      };

  return {
    bindPillElement: setPillElement,
    containerStyle,
    isDragging,
    hasCustomPosition: position !== null,
    resetPosition,
    shouldSuppressClick,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
    },
  };
}
