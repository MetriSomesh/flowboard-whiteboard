import {
  getElementBounds,
  getResizeHandles,
  getShapeAnchor,
  isConnector,
  isDraw,
  isShape,
  mergeBounds,
  resolveConnectorPoints,
  wrapTextLines,
} from '../core/geometry.ts';
import type {
  AnchorSide,
  BoardElement,
  BoardPreferences,
  Bounds,
  Camera,
  ConnectorElement,
  DrawElement,
  ShapeElement,
} from '../core/types.ts';
import { GRID_SIZE } from '../core/types.ts';

export interface RenderOverlayState {
  selectedIds: Set<string>;
  hoveredAnchor: { elementId: string; side: AnchorSide; x: number; y: number } | null;
  marquee: Bounds | null;
  editingId: string | null;
  draftElement: BoardElement | null;
  showAnchorsForHoverId: string | null;
}

export interface MinimapRect {
  x: number;
  y: number;
  w: number;
  h: number;
  bounds: Bounds;
}

export const THEME_COLORS = {
  light: {
    bg: '#f7f8fb',
    gridDot: 'rgba(100, 116, 139, 0.30)',
    gridLine: 'rgba(148, 163, 184, 0.22)',
    gridLineMajor: 'rgba(100, 116, 139, 0.28)',
    text: '#0f172a',
    frameLabel: '#475569',
    selection: '#4f46e5',
    selectionFill: 'rgba(79, 70, 229, 0.08)',
    shadow: 'rgba(15, 23, 42, 0.10)',
    stickyShadow: 'rgba(15, 23, 42, 0.15)',
    minimapBg: 'rgba(255, 255, 255, 0.85)',
    minimapBorder: 'rgba(148, 163, 184, 0.38)',
  },
  dark: {
    bg: '#0f141e',
    gridDot: 'rgba(148, 163, 184, 0.24)',
    gridLine: 'rgba(100, 116, 139, 0.16)',
    gridLineMajor: 'rgba(148, 163, 184, 0.24)',
    text: '#f1f5f9',
    frameLabel: '#94a3b8',
    selection: '#818cf8',
    selectionFill: 'rgba(129, 140, 248, 0.14)',
    shadow: 'rgba(0, 0, 0, 0.32)',
    stickyShadow: 'rgba(0, 0, 0, 0.38)',
    minimapBg: 'rgba(17, 24, 39, 0.84)',
    minimapBorder: 'rgba(148, 163, 184, 0.28)',
  },
};

export function renderGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cam: Camera,
  prefs: BoardPreferences,
  bgTheme = THEME_COLORS[prefs.theme]
): void {
  if (prefs.grid === 'none') return;

  // Adapt spacing smoothly when zoomed far out so grid stays airy
  let step = GRID_SIZE;
  while (step * cam.zoom < 14) step *= 2;
  while (step * cam.zoom > 64) step *= 0.5;

  const leftWorld = cam.x - (w * 0.5) / cam.zoom;
  const rightWorld = cam.x + (w * 0.5) / cam.zoom;
  const topWorld = cam.y - (h * 0.5) / cam.zoom;
  const bottomWorld = cam.y + (h * 0.5) / cam.zoom;

  const startX = Math.floor(leftWorld / step) * step;
  const startY = Math.floor(topWorld / step) * step;

  ctx.save();
  if (prefs.grid === 'dots') {
    ctx.fillStyle = bgTheme.gridDot;
    const dotR = Math.max(0.85, Math.min(2.0, 1.35 * Math.sqrt(cam.zoom)));
    for (let wx = startX; wx <= rightWorld; wx += step) {
      const sx = (wx - cam.x) * cam.zoom + w * 0.5;
      for (let wy = startY; wy <= bottomWorld; wy += step) {
        const sy = (wy - cam.y) * cam.zoom + h * 0.5;
        ctx.fillRect(sx - dotR * 0.5, sy - dotR * 0.5, dotR, dotR);
      }
    }
  } else {
    ctx.lineWidth = 1;
    const major = step * 4;
    for (let wx = startX; wx <= rightWorld; wx += step) {
      const sx = Math.round((wx - cam.x) * cam.zoom + w * 0.5) + 0.5;
      ctx.strokeStyle = Math.abs(wx % major) < 0.01 ? bgTheme.gridLineMajor : bgTheme.gridLine;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let wy = startY; wy <= bottomWorld; wy += step) {
      const sy = Math.round((wy - cam.y) * cam.zoom + h * 0.5) + 0.5;
      ctx.strokeStyle = Math.abs(wy % major) < 0.01 ? bgTheme.gridLineMajor : bgTheme.gridLine;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function applyDash(ctx: CanvasRenderingContext2D, style: BoardElement['strokeStyle'], width: number): void {
  if (style === 'dashed') ctx.setLineDash([Math.max(6, width * 3.5), Math.max(4, width * 2.4)]);
  else if (style === 'dotted') ctx.setLineDash([Math.max(1.5, width * 0.8), Math.max(4, width * 2.2)]);
  else ctx.setLineDash([]);
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawElementToCtx(
  ctx: CanvasRenderingContext2D,
  el: BoardElement,
  elementsById: Map<string, BoardElement>,
  themeMode: 'light' | 'dark',
  editingId: string | null = null
): void {
  const palette = THEME_COLORS[themeMode];
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, el.opacity));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isDraw(el)) {
    drawFreehand(ctx, el, themeMode);
    ctx.restore();
    return;
  }

  if (isConnector(el)) {
    drawConnector(ctx, el, elementsById, themeMode);
    ctx.restore();
    return;
  }

  drawShape(ctx, el, palette, themeMode, editingId === el.id);
  ctx.restore();
}

function drawFreehand(ctx: CanvasRenderingContext2D, el: DrawElement, themeMode: 'light' | 'dark'): void {
  const pts = el.points;
  if (pts.length === 0) return;

  const inkColor =
    themeMode === 'dark' && el.stroke.toLowerCase() === '#1e293b' ? '#e2e8f0' : el.stroke;
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = el.type === 'highlighter' ? el.strokeWidth * 3.2 : el.strokeWidth;
  if (el.type === 'highlighter') {
    ctx.globalAlpha *= 0.36;
    ctx.lineCap = 'butt';
  }
  applyDash(ctx, el.strokeStyle, el.strokeWidth);

  if (pts.length === 1) {
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function drawConnector(
  ctx: CanvasRenderingContext2D,
  el: ConnectorElement,
  elementsById: Map<string, BoardElement>,
  themeMode: 'light' | 'dark'
): void {
  const { x1, y1, x2, y2, cx, cy } = resolveConnectorPoints(el, elementsById);
  const strokeCol =
    themeMode === 'dark' && el.stroke.toLowerCase() === '#1e293b' ? '#cbd5e1' : el.stroke;

  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = el.strokeWidth;
  applyDash(ctx, el.strokeStyle, el.strokeWidth);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (el.route === 'curved') {
    ctx.quadraticCurveTo(cx, cy, x2, y2);
  } else {
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();

  // Crisp arrowhead along arrival tangent
  if (el.type === 'arrow') {
    ctx.setLineDash([]);
    const dx = el.route === 'curved' ? x2 - cx : x2 - x1;
    const dy = el.route === 'curved' ? y2 - cy : y2 - y1;
    const angle = Math.atan2(dy, dx);
    const headLen = Math.max(10, el.strokeWidth * 4.2);

    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - 0.42), y2 - headLen * Math.sin(angle - 0.42));
    ctx.lineTo(x2 - headLen * Math.cos(angle + 0.42), y2 - headLen * Math.sin(angle + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  // Optional label centered on midpoint
  if (el.text) {
    const lx = el.route === 'curved' ? 0.25 * x1 + 0.5 * cx + 0.25 * x2 : (x1 + x2) * 0.5;
    const ly = el.route === 'curved' ? 0.25 * y1 + 0.5 * cy + 0.25 * y2 : (y1 + y2) * 0.5;
    ctx.font = `600 ${el.fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
    const metrics = ctx.measureText(el.text);
    const padX = 6;
    const padY = 3;
    ctx.fillStyle = themeMode === 'dark' ? '#0f141e' : '#f7f8fb';
    ctx.fillRect(lx - metrics.width * 0.5 - padX, ly - el.fontSize * 0.5 - padY, metrics.width + padX * 2, el.fontSize + padY * 2);
    ctx.fillStyle = strokeCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(el.text, lx, ly);
  }
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  palette: (typeof THEME_COLORS)['light'],
  themeMode: 'light' | 'dark',
  hideText: boolean
): void {
  const b = getElementBounds(el);
  const { minX: x, minY: y, w, h } = b;

  if (el.type === 'frame') {
    // Titled container section
    ctx.fillStyle = el.fill === 'transparent' ? 'rgba(100,116,139,0.04)' : el.fill;
    drawRoundedRectPath(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = el.stroke;
    ctx.lineWidth = Math.max(1.5, el.strokeWidth);
    applyDash(ctx, el.strokeStyle, el.strokeWidth);
    ctx.stroke();

    if (!hideText && el.text) {
      ctx.setLineDash([]);
      ctx.font = `700 ${Math.max(12, el.fontSize)}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = el.stroke || palette.frameLabel;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(el.text, x + 8, y - 6);
    }
    return;
  }

  if (el.type === 'text') {
    if (hideText) return;
    ctx.font = `600 ${el.fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
    // Auto-adapt dark default text in dark theme so starter boards stay crisp
    ctx.fillStyle = themeMode === 'dark' && el.stroke === '#1e293b' ? '#f1f5f9' : el.stroke;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapTextLines(el.text, Math.max(60, w), el.fontSize);
    const lh = el.fontSize * 1.3;
    lines.forEach((line, i) => ctx.fillText(line, x + 2, y + i * lh));
    return;
  }

  if (el.type === 'sticky') {
    // Realistic floating sticky note with soft shadow & folded corner accent
    ctx.save();
    ctx.shadowColor = palette.stickyShadow;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;

    const fold = Math.min(20, Math.min(w, h) * 0.22);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - fold);
    ctx.lineTo(x + w - fold, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = el.fill && el.fill !== 'transparent' ? el.fill : '#fef08a';
    ctx.fill();
    ctx.restore();

    // Subtle folded corner triangle
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.beginPath();
    ctx.moveTo(x + w - fold, y + h);
    ctx.lineTo(x + w - fold, y + h - fold);
    ctx.lineTo(x + w, y + h - fold);
    ctx.closePath();
    ctx.fill();

    // Top thin tape accent
    ctx.fillStyle = 'rgba(15, 23, 42, 0.05)';
    ctx.fillRect(x, y, w, 6);

    if (!hideText && el.text) {
      const noteSize = Math.round(el.fontSize + 2.5);
      ctx.font = `400 ${noteSize}px "Patrick Hand", "Bradley Hand", "Segoe Print", cursive`;
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const pad = 16;
      const lines = wrapTextLines(el.text, Math.max(40, w - pad * 2), noteSize * 0.88);
      const lh = noteSize * 1.24;
      lines.forEach((line, i) => ctx.fillText(line, x + pad, y + pad - 2 + i * lh));
    }
    return;
  }

  // Standard diagram shapes (rect, ellipse, diamond) with subtle elevation shadow
  ctx.save();
  if (el.fill && el.fill !== 'transparent') {
    ctx.shadowColor = palette.shadow;
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
  }

  if (el.type === 'rect') {
    drawRoundedRectPath(ctx, x, y, w, h, 10);
  } else if (el.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + h * 0.5, Math.max(1, w * 0.5), Math.max(1, h * 0.5), 0, 0, Math.PI * 2);
  } else if (el.type === 'diamond') {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(cx, y + h);
    ctx.lineTo(x, cy);
    ctx.closePath();
  }

  if (el.fill && el.fill !== 'transparent') {
    ctx.fillStyle = el.fill;
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle =
    themeMode === 'dark' && el.stroke.toLowerCase() === '#1e293b' && (!el.fill || el.fill === 'transparent')
      ? '#e2e8f0'
      : el.stroke;
  ctx.lineWidth = el.strokeWidth;
  applyDash(ctx, el.strokeStyle, el.strokeWidth);
  ctx.stroke();

  if (!hideText && el.text) {
    ctx.setLineDash([]);
    ctx.font = `600 ${el.fontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
    const isLightFill = el.fill && el.fill !== 'transparent' && el.fill !== '#1e293b';
    ctx.fillStyle = isLightFill ? '#0f172a' : themeMode === 'dark' ? '#f8fafc' : '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = el.type === 'diamond' ? w * 0.62 : w - 20;
    const lines = wrapTextLines(el.text, Math.max(30, maxW), el.fontSize);
    const lh = el.fontSize * 1.28;
    const startY = y + h * 0.5 - ((lines.length - 1) * lh) * 0.5;
    lines.forEach((line, i) => ctx.fillText(line, x + w * 0.5, startY + i * lh));
  }
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  elements: BoardElement[],
  cam: Camera,
  prefs: BoardPreferences,
  overlay: RenderOverlayState
): MinimapRect | null {
  const palette = THEME_COLORS[prefs.theme];
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Canvas background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  // Infinite adaptive grid
  renderGrid(ctx, w, h, cam, prefs, palette);

  // Build quick lookup map for bound connectors
  const byId = new Map<string, BoardElement>();
  for (const el of elements) byId.set(el.id, el);
  if (overlay.draftElement) byId.set(overlay.draftElement.id, overlay.draftElement);

  // World-space transform
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // Render frames first so shapes sit neatly on top, then rest in z-order
  for (const el of elements) {
    if (el.type === 'frame') drawElementToCtx(ctx, el, byId, prefs.theme, overlay.editingId);
  }
  for (const el of elements) {
    if (el.type !== 'frame') drawElementToCtx(ctx, el, byId, prefs.theme, overlay.editingId);
  }
  if (overlay.draftElement) {
    drawElementToCtx(ctx, overlay.draftElement, byId, prefs.theme, null);
  }

  // Subtle magnetic connector anchor dots on hovered shape
  if (overlay.showAnchorsForHoverId) {
    const target = byId.get(overlay.showAnchorsForHoverId);
    if (target && isShape(target) && target.type !== 'frame' && target.type !== 'text') {
      const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
      for (const side of sides) {
        const pt = getShapeAnchor(target, side);
        const active = overlay.hoveredAnchor?.elementId === target.id && overlay.hoveredAnchor.side === side;
        ctx.fillStyle = active ? palette.selection : '#ffffff';
        ctx.strokeStyle = palette.selection;
        ctx.lineWidth = 2 / cam.zoom;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (active ? 7 : 4.5) / cam.zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // Selection outlines & resize handles
  if (overlay.selectedIds.size > 0) {
    const selected = elements.filter((el) => overlay.selectedIds.has(el.id));
    if (selected.length === 1) {
      const el = selected[0];
      if (!isConnector(el)) {
        const b = getElementBounds(el);
        const pad = 4 / cam.zoom;
        ctx.strokeStyle = palette.selection;
        ctx.lineWidth = 1.5 / cam.zoom;
        ctx.setLineDash([]);
        ctx.strokeRect(b.minX - pad, b.minY - pad, b.w + pad * 2, b.h + pad * 2);
      }
      const handles = getResizeHandles(el, byId);
      const r = 4.6 / cam.zoom;
      for (const hd of handles) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = palette.selection;
        ctx.lineWidth = 1.8 / cam.zoom;
        ctx.beginPath();
        if (isConnector(el)) {
          ctx.arc(hd.x, hd.y, r * 1.15, 0, Math.PI * 2);
        } else {
          ctx.rect(hd.x - r, hd.y - r, r * 2, r * 2);
        }
        ctx.fill();
        ctx.stroke();
      }
    } else if (selected.length > 1) {
      const mb = mergeBounds(selected);
      if (mb) {
        const pad = 6 / cam.zoom;
        ctx.strokeStyle = palette.selection;
        ctx.lineWidth = 1.4 / cam.zoom;
        ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
        ctx.strokeRect(mb.minX - pad, mb.minY - pad, mb.w + pad * 2, mb.h + pad * 2);
        ctx.setLineDash([]);
      }
    }
  }

  // Marquee drag box
  if (overlay.marquee) {
    ctx.fillStyle = palette.selectionFill;
    ctx.strokeStyle = palette.selection;
    ctx.lineWidth = 1.2 / cam.zoom;
    ctx.fillRect(overlay.marquee.minX, overlay.marquee.minY, overlay.marquee.w, overlay.marquee.h);
    ctx.strokeRect(overlay.marquee.minX, overlay.marquee.minY, overlay.marquee.w, overlay.marquee.h);
  }

  ctx.restore(); // exit world space

  // Optional bottom-right interactive minimap
  let minimapRect: MinimapRect | null = null;
  if (prefs.showMinimap && w > 520) {
    minimapRect = drawMinimap(ctx, w, h, elements, cam, palette, byId);
  }

  ctx.restore();
  return minimapRect;
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  elements: BoardElement[],
  cam: Camera,
  palette: (typeof THEME_COLORS)['light'],
  byId: Map<string, BoardElement>
): MinimapRect {
  const mw = 158;
  const mh = 104;
  const mx = w - mw - 16;
  const my = h - mh - 66;

  const contentBounds = mergeBounds(elements);
  const viewW = w / cam.zoom;
  const viewH = h / cam.zoom;
  const viewMinX = cam.x - viewW * 0.5;
  const viewMinY = cam.y - viewH * 0.5;

  const minX = Math.min(contentBounds?.minX ?? -400, viewMinX) - 180;
  const minY = Math.min(contentBounds?.minY ?? -260, viewMinY) - 140;
  const maxX = Math.max(contentBounds?.maxX ?? 400, viewMinX + viewW) + 180;
  const maxY = Math.max(contentBounds?.maxY ?? 260, viewMinY + viewH) + 140;
  const worldBounds: Bounds = { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };

  const scale = Math.min((mw - 12) / worldBounds.w, (mh - 12) / worldBounds.h);
  const mapX = (wx: number) => mx + (mw - worldBounds.w * scale) * 0.5 + (wx - minX) * scale;
  const mapY = (wy: number) => my + (mh - worldBounds.h * scale) * 0.5 + (wy - minY) * scale;

  ctx.save();
  drawRoundedRectPath(ctx, mx, my, mw, mh, 12);
  ctx.fillStyle = palette.minimapBg;
  ctx.fill();
  ctx.strokeStyle = palette.minimapBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.clip();

  for (const el of elements) {
    if (isConnector(el)) {
      const { x1, y1, x2, y2 } = resolveConnectorPoints(el, byId);
      ctx.strokeStyle = el.stroke;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(mapX(x1), mapY(y1));
      ctx.lineTo(mapX(x2), mapY(y2));
      ctx.stroke();
    } else {
      const b = getElementBounds(el);
      ctx.fillStyle =
        el.type === 'frame'
          ? 'rgba(99,102,241,0.16)'
          : el.fill && el.fill !== 'transparent'
            ? el.fill
            : el.stroke;
      ctx.fillRect(
        mapX(b.minX),
        mapY(b.minY),
        Math.max(2, b.w * scale),
        Math.max(2, b.h * scale)
      );
    }
  }

  // Live viewport box
  ctx.strokeStyle = palette.selection;
  ctx.fillStyle = palette.selectionFill;
  ctx.lineWidth = 1.4;
  ctx.fillRect(mapX(viewMinX), mapY(viewMinY), viewW * scale, viewH * scale);
  ctx.strokeRect(mapX(viewMinX), mapY(viewMinY), viewW * scale, viewH * scale);
  ctx.restore();

  return { x: mx, y: my, w: mw, h: mh, bounds: worldBounds };
}
