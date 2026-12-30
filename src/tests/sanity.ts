import {
  buildSmoothSvgPath,
  findNearestAnchor,
  getElementBounds,
  hitTestElement,
  resolveConnectorPoints,
  screenToWorld,
  worldToScreen,
} from '../core/geometry.ts';
import { HistoryStack } from '../core/history.ts';
import type { BoardElement, ConnectorElement, DrawElement, ShapeElement } from '../core/types.ts';
import { buildSvgString } from '../render/exporter.ts';
import { TEMPLATES } from '../ui/templates.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

// 1. Camera screen <-> world roundtrip
const cam = { x: 240, y: -120, zoom: 1.75 };
const wPt = screenToWorld(640, 360, cam, 1280, 720);
const sPt = worldToScreen(wPt.x, wPt.y, cam, 1280, 720);
assert(Math.abs(sPt.x - 640) < 0.001 && Math.abs(sPt.y - 360) < 0.001, 'Camera projection must round-trip');

// 2. Hit testing & smart connector anchor binding
const boxA: ShapeElement = {
  id: 'a',
  type: 'rect',
  x: 0,
  y: 0,
  w: 160,
  h: 80,
  stroke: '#0ea5e9',
  fill: '#dbeafe',
  strokeWidth: 2,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 15,
  text: 'Start',
};
const boxB: ShapeElement = {
  ...boxA,
  id: 'b',
  x: 260,
  y: 120,
  text: 'End',
};
const conn: ConnectorElement = {
  id: 'c',
  type: 'arrow',
  x: 0,
  y: 0,
  x2: 10,
  y2: 10,
  w: 10,
  h: 10,
  stroke: '#4f46e5',
  fill: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 12,
  text: 'flows',
  route: 'straight',
  startBinding: { elementId: 'a', side: 'right' },
  endBinding: { elementId: 'b', side: 'left' },
};
const byId = new Map<string, BoardElement>([
  ['a', boxA],
  ['b', boxB],
  ['c', conn],
]);

assert(hitTestElement(boxA, 40, 40, byId), 'Should hit inside rect');
assert(!hitTestElement(boxA, 220, 40, byId), 'Should miss outside rect');

const anchor = findNearestAnchor(162, 41, [boxA, boxB], 16);
assert(anchor?.elementId === 'a' && anchor.side === 'right', 'Should snap to right anchor of boxA');

const resolved = resolveConnectorPoints(conn, byId);
assert(resolved.x1 === 160 && resolved.y1 === 40 && resolved.x2 === 260 && resolved.y2 === 160, 'Bound arrow should follow anchors');

// 3. Freehand smoothing & SVG path
const stroke: DrawElement = {
  id: 'd',
  type: 'pen',
  x: 0,
  y: 0,
  w: 50,
  h: 20,
  stroke: '#1e293b',
  fill: 'transparent',
  strokeWidth: 3,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 14,
  text: '',
  points: [
    { x: 0, y: 0 },
    { x: 20, y: 12 },
    { x: 50, y: 4 },
  ],
};
const pathD = buildSmoothSvgPath(stroke.points);
assert(pathD.startsWith('M 0.0 0.0') && pathD.includes('Q '), 'Smooth path should use quadratic curves');
assert(getElementBounds(stroke).w >= 50, 'Draw bounds must enclose points');

// 4. Undo / Redo history stack
const hist = new HistoryStack([boxA]);
hist.push([boxA, boxB]);
hist.push([boxA, boxB, conn]);
assert(hist.undoDepth === 2 && hist.canUndo && !hist.canRedo, 'History depth after pushes');
const back1 = hist.undo();
assert(back1?.length === 2, 'First undo should restore 2 elements');
const back2 = hist.undo();
assert(back2?.length === 1 && !hist.canUndo && hist.canRedo, 'Second undo should restore 1 element');
const fwd = hist.redo();
assert(fwd?.length === 2 && hist.canRedo, 'Redo should step forward');

// 5. Crisp SVG export check (starter template + escaping)
const starter = TEMPLATES[0].create(0, 0);
const svg = buildSvgString(
  [...starter, stroke],
  new Set(),
  {
    format: 'svg',
    scale: 2,
    scope: 'all',
    background: 'theme',
    includeGrid: true,
    padding: 32,
  },
  'light'
);
assert(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.endsWith('</svg>'), 'SVG wrapper valid');
assert(svg.includes('url(#fb-grid)') && svg.includes('<polygon') && svg.includes('<path'), 'SVG should include grid, shapes, arrows & strokes');

console.log(
  `PASS — camera roundtrip ok, anchors(${resolved.x1},${resolved.y1}→${resolved.x2},${resolved.y2}), ` +
  `history(undo=${hist.undoDepth},redo=${hist.redoDepth}), svg=${svg.length} bytes`
);
