import {
  buildSmoothSvgPath,
  getElementBounds,
  isConnector,
  isDraw,
  mergeBounds,
  resolveConnectorPoints,
  wrapTextLines,
} from '../core/geometry.ts';
import type { BoardElement, ExportOptions, ThemeMode } from '../core/types.ts';
import { GRID_SIZE } from '../core/types.ts';
import { drawElementToCtx, THEME_COLORS } from './canvasRenderer.ts';

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function resolveBackground(opts: ExportOptions, theme: ThemeMode): string | null {
  if (opts.background === 'transparent') return null;
  if (opts.background === 'white') return '#ffffff';
  if (opts.background === 'dark') return '#0f141e';
  return THEME_COLORS[theme].bg;
}

function dashArrayOf(style: BoardElement['strokeStyle'], width: number): string {
  if (style === 'dashed') return ` stroke-dasharray="${Math.max(6, width * 3.5)} ${Math.max(4, width * 2.4)}"`;
  if (style === 'dotted') return ` stroke-dasharray="${Math.max(1.5, width * 0.8)} ${Math.max(4, width * 2.2)}"`;
  return '';
}

/**
 * Generates crisp, editable SVG XML matching the canvas layout, text wrapping, shadows, and arrows.
 */
export function buildSvgString(
  allElements: BoardElement[],
  selectedIds: Set<string>,
  opts: ExportOptions,
  theme: ThemeMode
): string {
  const targets =
    opts.scope === 'selection' && selectedIds.size > 0
      ? allElements.filter((el) => selectedIds.has(el.id))
      : allElements;

  const rawBounds = mergeBounds(targets) ?? { minX: 0, minY: 0, maxX: 800, maxY: 500, w: 800, h: 500 };
  const pad = Math.max(16, opts.padding);
  const vx = rawBounds.minX - pad;
  const vy = rawBounds.minY - pad;
  const vw = Math.max(120, rawBounds.w + pad * 2);
  const vh = Math.max(120, rawBounds.h + pad * 2);

  const bg = resolveBackground(opts, theme);
  const exportTheme: ThemeMode = bg === '#0f141e' || (bg === null && theme === 'dark') ? 'dark' : 'light';
  const palette = THEME_COLORS[exportTheme];

  const byId = new Map<string, BoardElement>();
  for (const el of allElements) byId.set(el.id, el);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(vw)}" height="${Math.round(vh)}" viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}">`
  );

  // Reusable dot-grid pattern + subtle elevation shadow
  parts.push('<defs>');
  parts.push(
    `<filter id="fb-shadow" x="-15%" y="-15%" width="140%" height="140%">` +
      `<feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="${exportTheme === 'dark' ? '#000000' : '#0f172a'}" flood-opacity="${exportTheme === 'dark' ? '0.35' : '0.12'}"/>` +
    `</filter>`
  );
  if (opts.includeGrid) {
    parts.push(
      `<pattern id="fb-grid" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse">` +
        `<circle cx="1.5" cy="1.5" r="1.1" fill="${palette.gridDot}"/>` +
      `</pattern>`
    );
  }
  parts.push('</defs>');

  if (bg) {
    parts.push(`<rect x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" width="${vw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${bg}"/>`);
  }
  if (opts.includeGrid) {
    parts.push(`<rect x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" width="${vw.toFixed(1)}" height="${vh.toFixed(1)}" fill="url(#fb-grid)"/>`);
  }

  const ordered = [
    ...targets.filter((e) => e.type === 'frame'),
    ...targets.filter((e) => e.type !== 'frame'),
  ];

  const fontStack = 'Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif';
  const noteFontStack = 'Patrick Hand, Bradley Hand, Segoe Print, cursive';

  for (const el of ordered) {
    const op = el.opacity < 0.99 ? ` opacity="${el.opacity.toFixed(2)}"` : '';
    const dash = dashArrayOf(el.strokeStyle, el.strokeWidth);

    if (isDraw(el)) {
      const d = buildSmoothSvgPath(el.points);
      const isHi = el.type === 'highlighter';
      const sw = isHi ? el.strokeWidth * 3.2 : el.strokeWidth;
      const hiOp = isHi ? (el.opacity * 0.36).toFixed(2) : el.opacity.toFixed(2);
      const strokeCol =
        exportTheme === 'dark' && el.stroke.toLowerCase() === '#1e293b' ? '#e2e8f0' : el.stroke;
      parts.push(
        `<path d="${d}" fill="none" stroke="${strokeCol}" stroke-width="${sw}" stroke-linecap="${isHi ? 'butt' : 'round'}" stroke-linejoin="round" opacity="${hiOp}"${dash}/>`
      );
      continue;
    }

    if (isConnector(el)) {
      const { x1, y1, x2, y2, cx, cy } = resolveConnectorPoints(el, byId);
      const strokeCol =
        exportTheme === 'dark' && el.stroke.toLowerCase() === '#1e293b' ? '#cbd5e1' : el.stroke;
      const d =
        el.route === 'curved'
          ? `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
          : `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      parts.push(`<g${op}>`);
      parts.push(`<path d="${d}" fill="none" stroke="${strokeCol}" stroke-width="${el.strokeWidth}" stroke-linecap="round"${dash}/>`);
      if (el.type === 'arrow') {
        const dx = el.route === 'curved' ? x2 - cx : x2 - x1;
        const dy = el.route === 'curved' ? y2 - cy : y2 - y1;
        const ang = Math.atan2(dy, dx);
        const hl = Math.max(10, el.strokeWidth * 4.2);
        const p1x = x2 - hl * Math.cos(ang - 0.42);
        const p1y = y2 - hl * Math.sin(ang - 0.42);
        const p2x = x2 - hl * Math.cos(ang + 0.42);
        const p2y = y2 - hl * Math.sin(ang + 0.42);
        parts.push(
          `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}" fill="${strokeCol}"/>`
        );
      }
      if (el.text) {
        const lx = el.route === 'curved' ? 0.25 * x1 + 0.5 * cx + 0.25 * x2 : (x1 + x2) * 0.5;
        const ly = el.route === 'curved' ? 0.25 * y1 + 0.5 * cy + 0.25 * y2 : (y1 + y2) * 0.5;
        parts.push(
          `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-family="${fontStack}" font-size="${el.fontSize}" font-weight="600" fill="${strokeCol}" text-anchor="middle" dominant-baseline="central">${escapeXml(el.text)}</text>`
        );
      }
      parts.push('</g>');
      continue;
    }

    const b = getElementBounds(el);
    const { minX: x, minY: y, w, h } = b;

    if (el.type === 'frame') {
      const fFill = el.fill === 'transparent' ? 'rgba(100,116,139,0.04)' : el.fill;
      parts.push(`<g${op}>`);
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${fFill}" stroke="${el.stroke}" stroke-width="${Math.max(1.5, el.strokeWidth)}"${dash}/>`);
      if (el.text) {
        parts.push(`<text x="${x + 8}" y="${y - 6}" font-family="${fontStack}" font-size="${Math.max(12, el.fontSize)}" font-weight="700" fill="${el.stroke}">${escapeXml(el.text)}</text>`);
      }
      parts.push('</g>');
      continue;
    }

    if (el.type === 'text') {
      const color = exportTheme === 'dark' && el.stroke === '#1e293b' ? '#f1f5f9' : el.stroke;
      const lines = wrapTextLines(el.text, Math.max(60, w), el.fontSize);
      const lh = el.fontSize * 1.3;
      parts.push(`<g${op}>`);
      lines.forEach((line, i) => {
        parts.push(
          `<text x="${x + 2}" y="${(y + i * lh + el.fontSize * 0.85).toFixed(1)}" font-family="${fontStack}" font-size="${el.fontSize}" font-weight="600" fill="${color}">${escapeXml(line)}</text>`
        );
      });
      parts.push('</g>');
      continue;
    }

    if (el.type === 'sticky') {
      const fold = Math.min(20, Math.min(w, h) * 0.22);
      const fill = el.fill && el.fill !== 'transparent' ? el.fill : '#fef08a';
      parts.push(`<g${op}>`);
      parts.push(
        `<polygon points="${x},${y} ${x + w},${y} ${x + w},${y + h - fold} ${x + w - fold},${y + h} ${x},${y + h}" fill="${fill}" filter="url(#fb-shadow)"/>`
      );
      parts.push(`<polygon points="${x + w - fold},${y + h} ${x + w - fold},${y + h - fold} ${x + w},${y + h - fold}" fill="rgba(15,23,42,0.12)"/>`);
      const padT = 16;
      const noteSize = Math.round(el.fontSize + 2.5);
      const lines = wrapTextLines(el.text, Math.max(40, w - padT * 2), noteSize * 0.88);
      const lh = noteSize * 1.24;
      lines.forEach((line, i) => {
        parts.push(
          `<text x="${x + padT}" y="${(y + padT - 2 + i * lh + noteSize * 0.82).toFixed(1)}" font-family="${noteFontStack}" font-size="${noteSize}" font-weight="400" fill="#1e293b">${escapeXml(line)}</text>`
        );
      });
      parts.push('</g>');
      continue;
    }

    const fillAttr = el.fill && el.fill !== 'transparent' ? el.fill : 'none';
    const filterAttr = el.fill && el.fill !== 'transparent' ? ' filter="url(#fb-shadow)"' : '';
    parts.push(`<g${op}>`);
    if (el.type === 'rect') {
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fillAttr}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${dash}${filterAttr}/>`);
    } else if (el.type === 'ellipse') {
      parts.push(`<ellipse cx="${x + w * 0.5}" cy="${y + h * 0.5}" rx="${Math.max(1, w * 0.5)}" ry="${Math.max(1, h * 0.5)}" fill="${fillAttr}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${dash}${filterAttr}/>`);
    } else if (el.type === 'diamond') {
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      parts.push(`<polygon points="${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}" fill="${fillAttr}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${dash}${filterAttr}/>`);
    }

    if (el.text) {
      const isLightFill = el.fill && el.fill !== 'transparent' && el.fill !== '#1e293b';
      const txtColor = isLightFill ? '#0f172a' : exportTheme === 'dark' ? '#f8fafc' : '#0f172a';
      const maxW = el.type === 'diamond' ? w * 0.62 : w - 20;
      const lines = wrapTextLines(el.text, Math.max(30, maxW), el.fontSize);
      const lh = el.fontSize * 1.28;
      const startY = y + h * 0.5 - ((lines.length - 1) * lh) * 0.5;
      lines.forEach((line, i) => {
        parts.push(
          `<text x="${(x + w * 0.5).toFixed(1)}" y="${(startY + i * lh).toFixed(1)}" font-family="${fontStack}" font-size="${el.fontSize}" font-weight="600" fill="${txtColor}" text-anchor="middle" dominant-baseline="central">${escapeXml(line)}</text>`
        );
      });
    }
    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export async function renderPngBlob(
  allElements: BoardElement[],
  selectedIds: Set<string>,
  opts: ExportOptions,
  theme: ThemeMode
): Promise<Blob | null> {
  const targets =
    opts.scope === 'selection' && selectedIds.size > 0
      ? allElements.filter((el) => selectedIds.has(el.id))
      : allElements;

  const rawBounds = mergeBounds(targets) ?? { minX: 0, minY: 0, maxX: 800, maxY: 500, w: 800, h: 500 };
  const pad = Math.max(16, opts.padding);
  const w = Math.max(120, Math.round(rawBounds.w + pad * 2));
  const h = Math.max(120, Math.round(rawBounds.h + pad * 2));
  const scale = opts.scale;

  const canvas = document.createElement('canvas');
  canvas.width = Math.min(8192, w * scale);
  canvas.height = Math.min(8192, h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const actualScale = canvas.width / w;
  ctx.setTransform(actualScale, 0, 0, actualScale, 0, 0);

  const bg = resolveBackground(opts, theme);
  const exportTheme: ThemeMode = bg === '#0f141e' || (bg === null && theme === 'dark') ? 'dark' : 'light';
  const palette = THEME_COLORS[exportTheme];

  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  if (opts.includeGrid) {
    ctx.fillStyle = palette.gridDot;
    const startX = Math.floor((rawBounds.minX - pad) / GRID_SIZE) * GRID_SIZE;
    const startY = Math.floor((rawBounds.minY - pad) / GRID_SIZE) * GRID_SIZE;
    for (let wx = startX; wx <= rawBounds.maxX + pad; wx += GRID_SIZE) {
      for (let wy = startY; wy <= rawBounds.maxY + pad; wy += GRID_SIZE) {
        ctx.fillRect(wx - (rawBounds.minX - pad) - 0.8, wy - (rawBounds.minY - pad) - 0.8, 1.6, 1.6);
      }
    }
  }

  ctx.translate(-(rawBounds.minX - pad), -(rawBounds.minY - pad));
  const byId = new Map<string, BoardElement>();
  for (const el of allElements) byId.set(el.id, el);

  for (const el of targets) {
    if (el.type === 'frame') drawElementToCtx(ctx, el, byId, exportTheme, null);
  }
  for (const el of targets) {
    if (el.type !== 'frame') drawElementToCtx(ctx, el, byId, exportTheme, null);
  }

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
