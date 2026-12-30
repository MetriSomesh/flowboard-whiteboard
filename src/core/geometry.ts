import type {
  AnchorSide,
  BoardElement,
  Bounds,
  Camera,
  ConnectorElement,
  DrawElement,
  Point,
  ShapeElement,
} from './types.ts';
import { GRID_SIZE } from './types.ts';

export function screenToWorld(
  sx: number,
  sy: number,
  cam: Camera,
  viewportW: number,
  viewportH: number
): Point {
  return {
    x: (sx - viewportW * 0.5) / cam.zoom + cam.x,
    y: (sy - viewportH * 0.5) / cam.zoom + cam.y,
  };
}

export function worldToScreen(
  wx: number,
  wy: number,
  cam: Camera,
  viewportW: number,
  viewportH: number
): Point {
  return {
    x: (wx - cam.x) * cam.zoom + viewportW * 0.5,
    y: (wy - cam.y) * cam.zoom + viewportH * 0.5,
  };
}

export function snapValue(val: number, enabled: boolean, grid = GRID_SIZE): number {
  return enabled ? Math.round(val / grid) * grid : val;
}

export function isShape(el: BoardElement): el is ShapeElement {
  return (
    el.type === 'rect' ||
    el.type === 'ellipse' ||
    el.type === 'diamond' ||
    el.type === 'sticky' ||
    el.type === 'text' ||
    el.type === 'frame'
  );
}

export function isConnector(el: BoardElement): el is ConnectorElement {
  return el.type === 'arrow' || el.type === 'line';
}

export function isDraw(el: BoardElement): el is DrawElement {
  return el.type === 'pen' || el.type === 'highlighter';
}

export function getElementBounds(el: BoardElement): Bounds {
  if (isConnector(el)) {
    const minX = Math.min(el.x, el.x2);
    const minY = Math.min(el.y, el.y2);
    const maxX = Math.max(el.x, el.x2);
    const maxY = Math.max(el.y, el.y2);
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }
  if (isDraw(el)) {
    if (el.points.length === 0) {
      return { minX: el.x, minY: el.y, maxX: el.x, maxY: el.y, w: 0, h: 0 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = el.strokeWidth * 0.5;
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }
  const minX = Math.min(el.x, el.x + el.w);
  const minY = Math.min(el.y, el.y + el.h);
  const maxX = Math.max(el.x, el.x + el.w);
  const maxY = Math.max(el.y, el.y + el.h);
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function mergeBounds(list: BoardElement[]): Bounds | null {
  if (list.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of list) {
    const b = getElementBounds(el);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function getShapeAnchor(el: ShapeElement, side: AnchorSide): Point {
  const b = getElementBounds(el);
  const cx = (b.minX + b.maxX) * 0.5;
  const cy = (b.minY + b.maxY) * 0.5;
  switch (side) {
    case 'top':
      return { x: cx, y: b.minY };
    case 'right':
      return { x: b.maxX, y: cy };
    case 'bottom':
      return { x: cx, y: b.maxY };
    case 'left':
      return { x: b.minX, y: cy };
  }
}

export function findNearestAnchor(
  wx: number,
  wy: number,
  elements: BoardElement[],
  maxDist = 20,
  excludeId?: string
): { elementId: string; side: AnchorSide; point: Point } | null {
  const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
  let best: { elementId: string; side: AnchorSide; point: Point; dist: number } | null = null;

  for (const el of elements) {
    if (!isShape(el) || el.type === 'text' || el.type === 'frame' || el.id === excludeId) continue;
    for (const side of sides) {
      const pt = getShapeAnchor(el, side);
      const d = Math.hypot(wx - pt.x, wy - pt.y);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = { elementId: el.id, side, point: pt, dist: d };
      }
    }
  }
  return best ? { elementId: best.elementId, side: best.side, point: best.point } : null;
}

export function resolveConnectorPoints(
  el: ConnectorElement,
  elementsById: Map<string, BoardElement>
): { x1: number; y1: number; x2: number; y2: number; cx: number; cy: number } {
  let x1 = el.x;
  let y1 = el.y;
  let x2 = el.x2;
  let y2 = el.y2;

  if (el.startBinding) {
    const target = elementsById.get(el.startBinding.elementId);
    if (target && isShape(target)) {
      const p = getShapeAnchor(target, el.startBinding.side);
      x1 = p.x;
      y1 = p.y;
    }
  }
  if (el.endBinding) {
    const target = elementsById.get(el.endBinding.elementId);
    if (target && isShape(target)) {
      const p = getShapeAnchor(target, el.endBinding.side);
      x2 = p.x;
      y2 = p.y;
    }
  }

  // Smooth perpendicular quadratic control point for curved connectors
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  let cx = mx;
  let cy = my;
  if (el.route === 'curved') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      const curveOffset = Math.min(80, len * 0.22);
      cx = mx - (dy / len) * curveOffset;
      cy = my + (dx / len) * curveOffset;
    }
  }
  return { x1, y1, x2, y2, cx, cy };
}

export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestElement(
  el: BoardElement,
  wx: number,
  wy: number,
  elementsById: Map<string, BoardElement>,
  zoom = 1
): boolean {
  const tol = Math.max(6, 8 / zoom);

  if (isConnector(el)) {
    const { x1, y1, x2, y2, cx, cy } = resolveConnectorPoints(el, elementsById);
    if (el.route === 'curved') {
      // Sample quadratic curve segments for crisp hit testing
      const steps = 16;
      let prevX = x1;
      let prevY = y1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const it = 1 - t;
        const qx = it * it * x1 + 2 * it * t * cx + t * t * x2;
        const qy = it * it * y1 + 2 * it * t * cy + t * t * y2;
        if (distanceToSegment(wx, wy, prevX, prevY, qx, qy) <= tol + el.strokeWidth) return true;
        prevX = qx;
        prevY = qy;
      }
      return false;
    }
    return distanceToSegment(wx, wy, x1, y1, x2, y2) <= tol + el.strokeWidth;
  }

  if (isDraw(el)) {
    const b = getElementBounds(el);
    if (wx < b.minX - tol || wx > b.maxX + tol || wy < b.minY - tol || wy > b.maxY + tol) return false;
    const pts = el.points;
    if (pts.length === 1) return Math.hypot(wx - pts[0].x, wy - pts[0].y) <= tol + el.strokeWidth;
    for (let i = 1; i < pts.length; i++) {
      if (distanceToSegment(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= tol + el.strokeWidth * 0.6) {
        return true;
      }
    }
    return false;
  }

  const b = getElementBounds(el);
  if (el.type === 'ellipse') {
    const rx = Math.max(1, b.w * 0.5);
    const ry = Math.max(1, b.h * 0.5);
    const cx = (b.minX + b.maxX) * 0.5;
    const cy = (b.minY + b.maxY) * 0.5;
    const nx = (wx - cx) / rx;
    const ny = (wy - cy) / ry;
    const d = Math.hypot(nx, ny);
    if (el.fill && el.fill !== 'transparent') return d <= 1.05;
    return Math.abs(d - 1) <= Math.max(0.14, tol / Math.min(rx, ry));
  }

  if (el.type === 'diamond') {
    const rx = Math.max(1, b.w * 0.5);
    const ry = Math.max(1, b.h * 0.5);
    const cx = (b.minX + b.maxX) * 0.5;
    const cy = (b.minY + b.maxY) * 0.5;
    const manhattan = Math.abs(wx - cx) / rx + Math.abs(wy - cy) / ry;
    if (el.fill && el.fill !== 'transparent') return manhattan <= 1.06;
    return Math.abs(manhattan - 1) <= Math.max(0.14, tol / Math.min(rx, ry));
  }

  if (el.type === 'frame') {
    // Allow clicking frame border or its top header tab cleanly (leaves inside open for selecting children!)
    const onHeader = wx >= b.minX && wx <= b.maxX && wy >= b.minY - 28 && wy <= b.minY + 12;
    const nearLeft = Math.abs(wx - b.minX) <= tol && wy >= b.minY && wy <= b.maxY;
    const nearRight = Math.abs(wx - b.maxX) <= tol && wy >= b.minY && wy <= b.maxY;
    const nearBottom = Math.abs(wy - b.maxY) <= tol && wx >= b.minX && wx <= b.maxX;
    return onHeader || nearLeft || nearRight || nearBottom;
  }

  return wx >= b.minX - 2 && wx <= b.maxX + 2 && wy >= b.minY - 2 && wy <= b.maxY + 2;
}

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'start' | 'end';

export function getResizeHandles(el: BoardElement, elementsById: Map<string, BoardElement>): Array<{ id: HandleId; x: number; y: number }> {
  if (isConnector(el)) {
    const { x1, y1, x2, y2 } = resolveConnectorPoints(el, elementsById);
    return [
      { id: 'start', x: x1, y: y1 },
      { id: 'end', x: x2, y: y2 },
    ];
  }
  const b = getElementBounds(el);
  const mx = (b.minX + b.maxX) * 0.5;
  const my = (b.minY + b.maxY) * 0.5;
  return [
    { id: 'nw', x: b.minX, y: b.minY },
    { id: 'n', x: mx, y: b.minY },
    { id: 'ne', x: b.maxX, y: b.minY },
    { id: 'e', x: b.maxX, y: my },
    { id: 'se', x: b.maxX, y: b.maxY },
    { id: 's', x: mx, y: b.maxY },
    { id: 'sw', x: b.minX, y: b.maxY },
    { id: 'w', x: b.minX, y: my },
  ];
}

export function normalizeElementRect(el: ShapeElement): void {
  if (el.w < 0) {
    el.x += el.w;
    el.w = -el.w;
  }
  if (el.h < 0) {
    el.y += el.h;
    el.h = -el.h;
  }
}

export function translateElement(el: BoardElement, dx: number, dy: number): void {
  if (isConnector(el)) {
    if (!el.startBinding) {
      el.x += dx;
      el.y += dy;
    }
    if (!el.endBinding) {
      el.x2 += dx;
      el.y2 += dy;
    }
    return;
  }
  el.x += dx;
  el.y += dy;
  if (isDraw(el)) {
    for (const p of el.points) {
      p.x += dx;
      p.y += dy;
    }
  }
}

/** Smooth polyline point simplification using distance threshold to keep SVG & JSON tiny */
export function simplifyPoints(points: Point[], minDist = 1.6): Point[] {
  if (points.length <= 2) return points.slice();
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minDist) {
      out.push(curr);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function buildSmoothSvgPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `${d} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) * 0.5;
    const my = (points[i].y + points[i + 1].y) * 0.5;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function cloneElements(elements: BoardElement[]): BoardElement[] {
  return JSON.parse(JSON.stringify(elements)) as BoardElement[];
}

export function uid(prefix = 'el'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function isMacPlatform(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const p = nav.userAgentData?.platform || navigator.platform || navigator.userAgent;
  return /mac|iphone|ipad/i.test(p);
}

/** Word-wraps text cleanly by character width estimate (shared between Canvas & SVG exporter) */
export function wrapTextLines(text: string, maxWidth: number, fontSize: number): string[] {
  if (!text) return [];
  const avgCharW = fontSize * 0.56;
  const maxChars = Math.max(4, Math.floor(maxWidth / avgCharW));
  const result: string[] = [];

  for (const rawLine of text.split('\n')) {
    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        result.push(current);
        current = words[i];
      }
    }
    result.push(current);
  }
  return result;
}
