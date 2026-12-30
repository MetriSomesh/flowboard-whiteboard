import { uid } from '../core/geometry.ts';
import type { BoardElement } from '../core/types.ts';

export type TemplateId = 'starter' | 'architecture' | 'flowchart' | 'kanban' | 'mindmap';

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
  create: (offsetX?: number, offsetY?: number) => BoardElement[];
}

function shape(
  type: 'rect' | 'ellipse' | 'diamond' | 'sticky' | 'text' | 'frame',
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  opts: Partial<BoardElement> = {}
): BoardElement {
  return {
    id: opts.id ?? uid(type),
    type,
    x,
    y,
    w,
    h,
    stroke: opts.stroke ?? '#1e293b',
    fill: opts.fill ?? (type === 'sticky' ? '#fef08a' : '#dbeafe'),
    strokeWidth: opts.strokeWidth ?? 2,
    strokeStyle: opts.strokeStyle ?? 'solid',
    opacity: opts.opacity ?? 1,
    fontSize: opts.fontSize ?? (type === 'frame' ? 14 : type === 'text' ? 22 : 15),
    text,
  };
}

function arrow(
  fromId: string,
  fromSide: 'top' | 'right' | 'bottom' | 'left',
  toId: string,
  toSide: 'top' | 'right' | 'bottom' | 'left',
  opts: { stroke?: string; route?: 'straight' | 'curved'; text?: string; dashed?: boolean } = {}
): BoardElement {
  return {
    id: uid('arr'),
    type: 'arrow',
    x: 0,
    y: 0,
    x2: 100,
    y2: 0,
    w: 100,
    h: 0,
    stroke: opts.stroke ?? '#475569',
    fill: 'transparent',
    strokeWidth: 2,
    strokeStyle: opts.dashed ? 'dashed' : 'solid',
    opacity: 1,
    fontSize: 12,
    text: opts.text ?? '',
    route: opts.route ?? 'curved',
    startBinding: { elementId: fromId, side: fromSide },
    endBinding: { elementId: toId, side: toSide },
  };
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'starter',
    name: 'Starter Canvas',
    description: 'Welcome diagram, sticky notes, smart connectors & sketch sample.',
    create: (ox = 0, oy = 0) => {
      const fId = uid('frm');
      const a = uid('el');
      const b = uid('el');
      const c = uid('el');
      const d = uid('el');
      const s1 = uid('st');
      return [
        shape('frame', ox - 360, oy - 210, 740, 400, 'FlowBoard Quick Tour', {
          id: fId,
          stroke: '#6366f1',
          fill: 'rgba(99,102,241,0.04)',
          strokeStyle: 'dashed',
        }),
        shape('text', ox - 330, oy - 160, 420, 40, 'Infinite Canvas Whiteboard', {
          stroke: '#1e293b',
          fill: 'transparent',
          fontSize: 28,
        }),
        shape('rect', ox - 310, oy - 65, 165, 76, '1. Sketch Ideas\nFreehand or Shapes', {
          id: a,
          fill: '#dbeafe',
          stroke: '#0ea5e9',
        }),
        shape('diamond', ox - 85, oy - 85, 160, 116, '2. Connect\nFlows?', {
          id: b,
          fill: '#e0e7ff',
          stroke: '#6366f1',
        }),
        shape('rect', ox + 135, oy - 65, 175, 76, '3. Export Crisp\nPNG & Vector SVG', {
          id: c,
          fill: '#dcfce7',
          stroke: '#10b981',
        }),
        shape('ellipse', ox - 80, oy + 78, 150, 74, 'Auto-Saved\nLocally', {
          id: d,
          fill: '#fef3c7',
          stroke: '#f59e0b',
        }),
        arrow(a, 'right', b, 'left', { stroke: '#0ea5e9', route: 'straight' }),
        arrow(b, 'right', c, 'left', { stroke: '#6366f1', route: 'straight', text: 'Yes' }),
        arrow(b, 'bottom', d, 'top', { stroke: '#f59e0b', route: 'straight' }),
        shape('sticky', ox + 135, oy + 52, 180, 118, 'Try double-clicking any shape or sticky note to edit text inline!', {
          id: s1,
          fill: '#fef08a',
          stroke: '#ca8a04',
          fontSize: 14,
        }),
        shape('sticky', ox - 315, oy + 58, 180, 110, 'Mac: 2-finger pan, pinch zoom\nWin: Wheel/Space+drag pan', {
          fill: '#bae6fd',
          stroke: '#0284c7',
          fontSize: 13,
        }),
      ];
    },
  },
  {
    id: 'architecture',
    name: 'System Architecture',
    description: 'Client, API gateway, services, cache & database flow.',
    create: (ox = 0, oy = 0) => {
      const client = uid('n');
      const cdn = uid('n');
      const api = uid('n');
      const auth = uid('n');
      const worker = uid('n');
      const cache = uid('n');
      const db = uid('n');
      return [
        shape('frame', ox - 420, oy - 210, 840, 420, 'Cloud Architecture Diagram', {
          stroke: '#0ea5e9',
          fill: 'rgba(14,165,233,0.04)',
          strokeStyle: 'dashed',
        }),
        shape('rect', ox - 380, oy - 40, 140, 74, 'Web / Mobile\nClient', { id: client, fill: '#dbeafe', stroke: '#0ea5e9' }),
        shape('rect', ox - 190, oy - 40, 130, 74, 'Edge CDN &\nAPI Gateway', { id: cdn, fill: '#e0e7ff', stroke: '#6366f1' }),
        shape('rect', ox - 10, oy - 135, 145, 68, 'Auth Service\n(OAuth / JWT)', { id: auth, fill: '#fce7f3', stroke: '#d946ef' }),
        shape('rect', ox - 10, oy - 40, 145, 74, 'Core API\nCluster', { id: api, fill: '#dcfce7', stroke: '#10b981' }),
        shape('rect', ox - 10, oy + 65, 145, 68, 'Async Queue\n& Workers', { id: worker, fill: '#fef3c7', stroke: '#f59e0b' }),
        shape('ellipse', ox + 205, oy - 105, 150, 72, 'Redis Cache', { id: cache, fill: '#fed7aa', stroke: '#f97316' }),
        shape('rect', ox + 205, oy + 12, 150, 82, 'Primary DB\n(PostgreSQL)', { id: db, fill: '#bae6fd', stroke: '#0284c7' }),
        arrow(client, 'right', cdn, 'left', { route: 'straight', stroke: '#0ea5e9' }),
        arrow(cdn, 'right', api, 'left', { route: 'straight', stroke: '#6366f1' }),
        arrow(cdn, 'top', auth, 'left', { route: 'curved', stroke: '#d946ef', dashed: true }),
        arrow(api, 'right', cache, 'left', { route: 'curved', stroke: '#f97316' }),
        arrow(api, 'right', db, 'left', { route: 'straight', stroke: '#0284c7' }),
        arrow(api, 'bottom', worker, 'top', { route: 'straight', stroke: '#f59e0b' }),
        arrow(worker, 'right', db, 'bottom', { route: 'curved', stroke: '#10b981', dashed: true }),
      ];
    },
  },
  {
    id: 'flowchart',
    name: 'Decision Flowchart',
    description: 'Start, process steps, branching diamond & outcome nodes.',
    create: (ox = 0, oy = 0) => {
      const s = uid('n');
      const p1 = uid('n');
      const d = uid('n');
      const yes = uid('n');
      const no = uid('n');
      const end = uid('n');
      return [
        shape('ellipse', ox - 85, oy - 210, 170, 62, 'Start Process', { id: s, fill: '#dcfce7', stroke: '#10b981' }),
        shape('rect', ox - 100, oy - 105, 200, 68, 'Validate Input\n& Schema', { id: p1, fill: '#dbeafe', stroke: '#0ea5e9' }),
        shape('diamond', ox - 95, oy + 5, 190, 114, 'All Checks\nPass?', { id: d, fill: '#fef3c7', stroke: '#f59e0b' }),
        shape('rect', ox + 150, oy + 26, 175, 72, 'Deploy & Notify\nTeam', { id: yes, fill: '#dcfce7', stroke: '#10b981' }),
        shape('sticky', ox - 320, oy + 12, 175, 98, 'Log diagnostics &\nretry after fix', { id: no, fill: '#fbcfe8', stroke: '#db2777' }),
        shape('ellipse', ox + 155, oy + 145, 165, 62, 'Done', { id: end, fill: '#e0e7ff', stroke: '#6366f1' }),
        arrow(s, 'bottom', p1, 'top', { route: 'straight' }),
        arrow(p1, 'bottom', d, 'top', { route: 'straight' }),
        arrow(d, 'right', yes, 'left', { route: 'straight', text: 'Yes', stroke: '#10b981' }),
        arrow(d, 'left', no, 'right', { route: 'straight', text: 'No', stroke: '#ef4444' }),
        arrow(no, 'top', p1, 'left', { route: 'curved', dashed: true }),
        arrow(yes, 'bottom', end, 'top', { route: 'straight', stroke: '#6366f1' }),
      ];
    },
  },
  {
    id: 'kanban',
    name: 'Sprint Kanban Board',
    description: 'To Do, In Progress & Done columns with colorful sticky notes.',
    create: (ox = 0, oy = 0) => [
      shape('frame', ox - 380, oy - 190, 235, 390, 'To Do', { stroke: '#64748b', fill: 'rgba(148,163,184,0.06)' }),
      shape('frame', ox - 115, oy - 190, 235, 390, 'In Progress', { stroke: '#0ea5e9', fill: 'rgba(14,165,233,0.06)' }),
      shape('frame', ox + 150, oy - 190, 235, 390, 'Done', { stroke: '#10b981', fill: 'rgba(16,185,129,0.06)' }),
      shape('sticky', ox - 355, oy - 155, 185, 95, 'Polish mobile\ntouch gestures', { fill: '#fef08a', stroke: '#ca8a04' }),
      shape('sticky', ox - 355, oy - 35, 185, 95, 'Add dark mode\nexport preset', { fill: '#bae6fd', stroke: '#0284c7' }),
      shape('sticky', ox - 90, oy - 155, 185, 95, 'Build smart arrow\nanchor snapping', { fill: '#ddd6fe', stroke: '#7c3aed' }),
      shape('sticky', ox - 90, oy - 35, 185, 95, 'QA on MacBook\nSafari & Windows', { fill: '#fed7aa', stroke: '#ea580c' }),
      shape('sticky', ox + 175, oy - 155, 185, 95, 'Ship SVG & PNG\nhigh-DPI export', { fill: '#bbf7d0', stroke: '#16a34a' }),
    ],
  },
  {
    id: 'mindmap',
    name: 'Product Mind Map',
    description: 'Central idea radiating into four color-coded branches.',
    create: (ox = 0, oy = 0) => {
      const center = uid('mm');
      const b1 = uid('mm');
      const b2 = uid('mm');
      const b3 = uid('mm');
      const b4 = uid('mm');
      return [
        shape('ellipse', ox - 95, oy - 48, 190, 96, 'Product\nLaunch Plan', { id: center, fill: '#e0e7ff', stroke: '#6366f1', fontSize: 17 }),
        shape('rect', ox - 335, oy - 140, 175, 64, 'User Research\n& Interviews', { id: b1, fill: '#fef08a', stroke: '#ca8a04' }),
        shape('rect', ox + 165, oy - 140, 175, 64, 'Design System\n& Prototypes', { id: b2, fill: '#fbcfe8', stroke: '#db2777' }),
        shape('rect', ox - 335, oy + 78, 175, 64, 'Engineering\n& QA Suite', { id: b3, fill: '#bae6fd', stroke: '#0284c7' }),
        shape('rect', ox + 165, oy + 78, 175, 64, 'Launch Docs\n& Demo Video', { id: b4, fill: '#bbf7d0', stroke: '#16a34a' }),
        arrow(center, 'left', b1, 'right', { stroke: '#ca8a04', route: 'curved' }),
        arrow(center, 'right', b2, 'left', { stroke: '#db2777', route: 'curved' }),
        arrow(center, 'left', b3, 'right', { stroke: '#0284c7', route: 'curved' }),
        arrow(center, 'right', b4, 'left', { stroke: '#16a34a', route: 'curved' }),
      ];
    },
  },
];
