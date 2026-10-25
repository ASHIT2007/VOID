export type PopupViewport = { left: number; top: number; width: number; height: number; layoutHeight?: number };
export type PopupAnchor = { left: number; right: number; top: number; bottom: number; width: number };

/** Fixed portal coordinates, clamped to the visible viewport (including a mobile keyboard). */
export function popupPosition(anchor: PopupAnchor, viewport: PopupViewport, desiredHeight = 300, minimumWidth = 200, align: 'start' | 'end' = 'start') {
  const margin = Math.min(12, viewport.width / 4, viewport.height / 4), gap = 6;
  const leftEdge = viewport.left + margin, rightEdge = viewport.left + viewport.width - margin;
  const topEdge = viewport.top + margin, bottomEdge = viewport.top + viewport.height - margin;
  const anchorTop = Math.max(topEdge + gap, Math.min(anchor.top, bottomEdge + gap));
  const anchorBottom = Math.max(topEdge - gap, Math.min(anchor.bottom, bottomEdge - gap));
  const below = Math.max(0, bottomEdge - anchorBottom - gap), above = Math.max(0, anchorTop - topEdge - gap);
  const upwards = below < desiredHeight && above > below;
  const width = Math.max(0, Math.min(Math.max(anchor.width, minimumWidth), rightEdge - leftEdge));
  const left = Math.max(leftEdge, Math.min(align === 'end' ? anchor.right - width : anchor.left, rightEdge - width));
  const maxHeight = Math.min(desiredHeight, upwards ? above : below);
  return { left, width, maxHeight, ...(upwards ? { bottom: (viewport.layoutHeight ?? viewport.top + viewport.height) - anchorTop + gap } : { top: anchorBottom + gap }) };
}

export function popupViewport(): PopupViewport {
  const viewport = window.visualViewport;
  return { left: viewport?.offsetLeft || 0, top: viewport?.offsetTop || 0, width: viewport?.width || window.innerWidth, height: viewport?.height || window.innerHeight, layoutHeight: window.innerHeight };
}
