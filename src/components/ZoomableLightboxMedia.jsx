import React, { useCallback, useEffect, useRef, useState } from 'react';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_CLICK_SCALE = 2.25;

function clampPan(rect, rawX, rawY, scale) {
  if (scale <= MIN_SCALE || !rect) return { x: 0, y: 0 };
  const maxX = Math.max(0, ((scale - 1) * rect.width) / 2);
  const maxY = Math.max(0, ((scale - 1) * rect.height) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, rawX)),
    y: Math.min(maxY, Math.max(-maxY, rawY)),
  };
}

function computeAnchoredZoom(prev, nextScale, clientX, clientY, rect) {
  const clampedScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
  if (clampedScale <= 1.02) {
    return { scale: MIN_SCALE, x: 0, y: 0 };
  }
  if (!rect) {
    return { ...prev, scale: clampedScale };
  }

  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  const ratio = clampedScale / prev.scale;
  const rawX = dx - ratio * (dx - prev.x);
  const rawY = dy - ratio * (dy - prev.y);
  const { x, y } = clampPan(rect, rawX, rawY, clampedScale);
  return { scale: clampedScale, x, y };
}

/**
 * Lightbox görselleri için çift tıklama ile yakınlaştırma/sıfırlama,
 * fare tekerleği ile kademeli zoom ve yakınlaştırılmışken sürükleyerek kaydırma (pan) sağlar.
 */
export default function ZoomableLightboxMedia({ children }) {
  const wrapperRef = useRef(null);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const [transform, setTransform] = useState({ scale: MIN_SCALE, x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const handleDoubleClick = useCallback((e) => {
    e.stopPropagation();
    const rect = wrapperRef.current?.getBoundingClientRect();
    setTransform((prev) =>
      prev.scale > MIN_SCALE
        ? { scale: MIN_SCALE, x: 0, y: 0 }
        : computeAnchoredZoom(prev, DOUBLE_CLICK_SCALE, e.clientX, e.clientY, rect)
    );
  }, []);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return undefined;

    const handleWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const rect = node.getBoundingClientRect();
      setTransform((prev) =>
        computeAnchoredZoom(prev, prev.scale * factor, e.clientX, e.clientY, rect)
      );
    };

    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0 || transform.scale <= MIN_SCALE) return;
    e.preventDefault();
    e.stopPropagation();

    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: transform.x,
      originY: transform.y,
    };
    setIsDragging(true);
  }, [transform.scale, transform.x, transform.y]);

  useEffect(() => {
    if (!isDragging) return undefined;

    const handleMouseMove = (e) => {
      if (!dragRef.current.active) return;
      const deltaX = e.clientX - dragRef.current.startX;
      const deltaY = e.clientY - dragRef.current.startY;
      if (Math.hypot(deltaX, deltaY) > 4) {
        dragRef.current.moved = true;
      }

      const rect = wrapperRef.current?.getBoundingClientRect();
      setTransform((prev) => {
        const { x, y } = clampPan(
          rect,
          dragRef.current.originX + deltaX,
          dragRef.current.originY + deltaY,
          prev.scale
        );
        return { ...prev, x, y };
      });
    };

    const handleMouseUp = () => {
      const hadDragMovement = dragRef.current.moved;
      dragRef.current.active = false;
      dragRef.current.moved = false;
      setIsDragging(false);

      // Sürükleme arka plan üzerinde biterse oluşan click olayının modalı kapatmasını engelle
      if (hadDragMovement) {
        const suppressBackdropClick = (clickEvent) => {
          clickEvent.stopPropagation();
          clickEvent.preventDefault();
        };
        window.addEventListener('click', suppressBackdropClick, true);
        setTimeout(() => {
          window.removeEventListener('click', suppressBackdropClick, true);
        }, 0);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const isZoomed = transform.scale > MIN_SCALE;
  const cursorClass = isZoomed
    ? (isDragging ? 'cursor-grabbing' : 'cursor-grab')
    : 'cursor-zoom-in';

  return (
    <div
      ref={wrapperRef}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={handleDoubleClick}
      onMouseDown={handleMouseDown}
      onDragStart={(e) => e.preventDefault()}
      className={`relative flex items-center justify-center select-none ${cursorClass}`}
      title={isZoomed ? 'Sıfırlamak için çift tıklayın' : 'Yakınlaştırmak için çift tıklayın'}
    >
      <div
        style={{
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
          transformOrigin: 'center center',
          transition: isDragging ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
        className="flex items-center justify-center"
      >
        {children}
      </div>
    </div>
  );
}
