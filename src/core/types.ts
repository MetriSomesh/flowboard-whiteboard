export type ToolType =
  | 'select'
  | 'pan'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'sticky'
  | 'arrow'
  | 'line'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'frame'
  | 'eraser';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type GridStyle = 'dots' | 'lines' | 'none';
export type ThemeMode = 'light' | 'dark';
export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type ConnectorRoute = 'straight' | 'curved';

export interface Point {
  x: number;
  y: number;
  p?: number; // Optional stylus pressure 0..1
}

export interface ConnectorBinding {
  elementId: string;
  side: AnchorSide;
}

export interface ElementStyle {
  stroke: string;
  fill: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  opacity: number; // 0.1..1
  fontSize: number;
  route: ConnectorRoute;
}

interface BaseElement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  opacity: number;
  fontSize: number;
  text: string;
}

export interface ShapeElement extends BaseElement {
  type: 'rect' | 'ellipse' | 'diamond' | 'sticky' | 'text' | 'frame';
}

export interface ConnectorElement extends BaseElement {
  type: 'arrow' | 'line';
  x2: number;
  y2: number;
  route: ConnectorRoute;
  startBinding?: ConnectorBinding;
  endBinding?: ConnectorBinding;
}

export interface DrawElement extends BaseElement {
  type: 'pen' | 'highlighter';
  points: Point[]; // World-space polyline points
}

export type BoardElement = ShapeElement | ConnectorElement | DrawElement;

export interface Camera {
  x: number; // World X at viewport center
  y: number; // World Y at viewport center
  zoom: number; // 0.15..4
}

export interface BoardPreferences {
  theme: ThemeMode;
  grid: GridStyle;
  snapToGrid: boolean;
  wheelMode: 'auto' | 'zoom'; // 'auto': pinch zooms, scroll pans (Mac trackpad); 'zoom': wheel always zooms (mouse)
  showMinimap: boolean;
}

export interface BoardDocument {
  version: number;
  elements: BoardElement[];
  camera: Camera;
  preferences: BoardPreferences;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}

export interface ExportOptions {
  format: 'png' | 'svg';
  scale: 1 | 2 | 3;
  scope: 'all' | 'selection';
  background: 'theme' | 'transparent' | 'white' | 'dark';
  includeGrid: boolean;
  padding: number;
}

export const GRID_SIZE = 24;

export const STROKE_PALETTE_LIGHT = [
  '#1e293b',
  '#475569',
  '#ef4444',
  '#f97316',
  '#10b981',
  '#0ea5e9',
  '#6366f1',
  '#d946ef',
];

export const STROKE_PALETTE_DARK = [
  '#f1f5f9',
  '#94a3b8',
  '#f87171',
  '#fb923c',
  '#34d399',
  '#38bdf8',
  '#818cf8',
  '#e879f9',
];

export const FILL_PALETTE = [
  'transparent',
  '#fef3c7',
  '#fde68a',
  '#dcfce7',
  '#dbeafe',
  '#e0e7ff',
  '#fce7f3',
  '#f1f5f9',
];

export const STICKY_COLORS = [
  '#fef08a', // Butter yellow
  '#fed7aa', // Peach coral
  '#bbf7d0', // Mint sage
  '#bae6fd', // Sky blue
  '#ddd6fe', // Lavender
  '#fbcfe8', // Soft rose
];
