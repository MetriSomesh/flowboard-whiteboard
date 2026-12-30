import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/patrick-hand/latin-400.css';
import './style.css';
import {
  boundsIntersect,
  cloneElements,
  findNearestAnchor,
  getElementBounds,
  getResizeHandles,
  type HandleId,
  hitTestElement,
  isConnector,
  isDraw,
  isMacPlatform,
  isShape,
  mergeBounds,
  normalizeElementRect,
  screenToWorld,
  simplifyPoints,
  snapValue,
  translateElement,
  uid,
  worldToScreen,
} from './core/geometry.ts';
import { HistoryStack } from './core/history.ts';
import { hasSavedBoard, loadBoard, parseBoardJson, saveBoard, serializeBoardJson } from './core/storage.ts';
import type {
  AnchorSide,
  BoardElement,
  BoardPreferences,
  Bounds,
  Camera,
  ConnectorElement,
  DrawElement,
  ElementStyle,
  ExportOptions,
  GridStyle,
  ShapeElement,
  StrokeStyle,
  ToolType,
} from './core/types.ts';
import {
  FILL_PALETTE,
  STICKY_COLORS,
  STROKE_PALETTE_DARK,
  STROKE_PALETTE_LIGHT,
} from './core/types.ts';
import { type MinimapRect, renderScene } from './render/canvasRenderer.ts';
import { buildSvgString, renderPngBlob, triggerDownload } from './render/exporter.ts';
import { ICONS } from './ui/icons.ts';
import { TEMPLATES } from './ui/templates.ts';

type InteractionMode =
  | { kind: 'idle' }
  | { kind: 'pan'; startX: number; startY: number; camX: number; camY: number }
  | { kind: 'minimap' }
  | { kind: 'marquee'; startX: number; startY: number }
  | { kind: 'move'; startX: number; startY: number; snapshots: Map<string, BoardElement> }
  | { kind: 'resize'; id: string; handle: HandleId; startX: number; startY: number; snapshot: BoardElement }
  | { kind: 'create'; el: BoardElement; startX: number; startY: number }
  | { kind: 'erase'; removedAny: boolean };

class FlowBoardApp {
  private readonly canvas = document.getElementById('board-canvas') as HTMLCanvasElement;
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly inlineEditor = document.getElementById('inline-editor') as HTMLTextAreaElement;
  private readonly liveStatus = document.getElementById('status-live')!;
  private readonly toastEl = document.getElementById('toast')!;

  private elements: BoardElement[];
  private camera: Camera;
  private prefs: BoardPreferences;
  private readonly history: HistoryStack;

  private tool: ToolType = 'select';
  private style: ElementStyle = {
    stroke: '#1e293b',
    fill: '#dbeafe',
    strokeWidth: 2.5,
    strokeStyle: 'solid',
    opacity: 1,
    fontSize: 15,
    route: 'curved',
  };

  private selectedIds = new Set<string>();
  private clipboard: BoardElement[] = [];
  private interaction: InteractionMode = { kind: 'idle' };
  private spaceHeld = false;
  private hoveredShapeId: string | null = null;
  private hoveredAnchor: { elementId: string; side: AnchorSide; x: number; y: number } | null = null;
  private marquee: Bounds | null = null;
  private editingId: string | null = null;
  private minimapRect: MinimapRect | null = null;

  private viewportW = window.innerWidth;
  private viewportH = window.innerHeight;
  private dpr = 1;
  private needsRender = true;
  private rafScheduled = false;
  private saveTimer = 0;
  private toastTimer = 0;
  private readonly isMac = isMacPlatform();

  private exportOpts: ExportOptions = {
    format: 'png',
    scale: 2,
    scope: 'all',
    background: 'theme',
    includeGrid: false,
    padding: 36,
  };

  // Dialog refs
  private readonly exportDialog = document.getElementById('export-dialog') as HTMLDialogElement;
  private readonly templatesDialog = document.getElementById('templates-dialog') as HTMLDialogElement;
  private readonly helpDialog = document.getElementById('help-dialog') as HTMLDialogElement;

  constructor() {
    const isFresh = !hasSavedBoard();
    const doc = loadBoard();
    this.elements = doc.elements;
    this.camera = doc.camera;
    this.prefs = doc.preferences;
    this.history = new HistoryStack(this.elements);

    if (this.prefs.theme === 'dark') {
      this.style.stroke = '#f1f5f9';
    }

    this.injectIcons();
    this.applyTheme();
    this.buildSwatches();
    this.buildTemplateCards();
    this.buildShortcutSheet();
    this.setupDialogFallbacks();
    this.setupToolbarFocusFallback();
    this.bindUI();
    this.bindCanvasEvents();
    this.bindKeyboard();
    this.resize();
    if (isFresh) {
      this.fitToElements(this.elements);
    }
    this.syncUI();
    this.requestRender();

    // Redraw canvas cleanly once bundled local webfonts finish decoding
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this.requestRender()).catch(() => undefined);
    }
  }

  private injectIcons(): void {
    const setIcon = (id: string, svg: string, label?: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = label ? `${svg}<span>${label}</span>` : svg;
    };
    setIcon('btn-undo', ICONS.undo);
    setIcon('btn-redo', ICONS.redo);
    setIcon('btn-templates', ICONS.template);
    setIcon('btn-open-json', ICONS.folder);
    setIcon('btn-save-json', ICONS.save);
    setIcon('btn-theme', this.prefs.theme === 'dark' ? ICONS.sun : ICONS.moon);
    setIcon('btn-help', ICONS.help);
    setIcon('btn-fit', ICONS.fit);

    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      const t = btn.dataset.tool as ToolType;
      btn.innerHTML = ICONS[t] ?? '';
    });
  }

  private applyTheme(): void {
    document.documentElement.dataset.theme = this.prefs.theme;
    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) {
      themeBtn.innerHTML = this.prefs.theme === 'dark' ? ICONS.sun : ICONS.moon;
      themeBtn.setAttribute('aria-pressed', String(this.prefs.theme === 'dark'));
    }
    this.buildSwatches();
    this.requestRender();
  }

  private toast(msg: string): void {
    this.liveStatus.textContent = msg;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }

  private scheduleSave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      saveBoard(this.elements, this.camera, this.prefs);
    }, 260);
  }

  private commitHistory(): void {
    this.history.push(this.elements);
    this.syncHistoryButtons();
    this.scheduleSave();
  }

  private syncHistoryButtons(): void {
    const undoBtn = document.getElementById('btn-undo')!;
    const redoBtn = document.getElementById('btn-redo')!;
    undoBtn.setAttribute('aria-disabled', String(!this.history.canUndo));
    redoBtn.setAttribute('aria-disabled', String(!this.history.canRedo));
  }

  private requestRender(): void {
    this.needsRender = true;
    if (!this.rafScheduled) {
      this.rafScheduled = true;
      requestAnimationFrame(this.renderFrame);
    }
  }

  private renderFrame = (): void => {
    this.rafScheduled = false;
    if (!this.needsRender) return;
    this.needsRender = false;

    const draft = this.interaction.kind === 'create' ? this.interaction.el : null;
    this.minimapRect = renderScene(
      this.ctx,
      this.viewportW,
      this.viewportH,
      this.dpr,
      this.elements,
      this.camera,
      this.prefs,
      {
        selectedIds: this.selectedIds,
        hoveredAnchor: this.hoveredAnchor,
        marquee: this.marquee,
        editingId: this.editingId,
        draftElement: draft,
        showAnchorsForHoverId: this.hoveredShapeId,
      }
    );

    const zoomEl = document.getElementById('btn-zoom-reset');
    if (zoomEl) zoomEl.textContent = `${Math.round(this.camera.zoom * 100)}%`;
  };

  private resize = (): void => {
    this.viewportW = window.innerWidth;
    this.viewportH = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewportW * this.dpr);
    this.canvas.height = Math.round(this.viewportH * this.dpr);
    this.canvas.style.width = `${this.viewportW}px`;
    this.canvas.style.height = `${this.viewportH}px`;
    if (this.editingId) this.positionInlineEditor();
    this.requestRender();
  };

  private setTool(next: ToolType): void {
    this.finishInlineEdit();
    this.tool = next;
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === next));
    });
    this.updateCursor();
    this.syncInspector();
  }

  private updateCursor(): void {
    if (this.interaction.kind === 'pan' || this.spaceHeld || this.tool === 'pan') {
      this.canvas.style.cursor = this.interaction.kind === 'pan' ? 'grabbing' : 'grab';
    } else if (this.tool === 'select') {
      this.canvas.style.cursor = 'default';
    } else if (this.tool === 'text') {
      this.canvas.style.cursor = 'text';
    } else if (this.tool === 'eraser') {
      this.canvas.style.cursor = 'cell';
    } else {
      this.canvas.style.cursor = 'crosshair';
    }
  }

  private buildSwatches(): void {
    const strokeWrap = document.getElementById('stroke-swatches')!;
    const fillWrap = document.getElementById('fill-swatches')!;
    const strokes = this.prefs.theme === 'dark' ? STROKE_PALETTE_DARK : STROKE_PALETTE_LIGHT;
    const isStickyContext =
      this.tool === 'sticky' ||
      (this.selectedIds.size > 0 &&
        this.elements.some((e) => this.selectedIds.has(e.id) && e.type === 'sticky'));
    const fills = isStickyContext ? STICKY_COLORS : FILL_PALETTE;

    document.getElementById('fill-label')!.textContent = isStickyContext ? 'Note Color' : 'Fill';

    strokeWrap.innerHTML = '';
    for (const col of strokes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.style.background = col;
      b.title = col;
      b.setAttribute('aria-label', `Stroke color ${col}`);
      b.classList.toggle('active', this.getActiveStyle().stroke.toLowerCase() === col.toLowerCase());
      b.addEventListener('click', () => this.applyStylePatch({ stroke: col }));
      strokeWrap.appendChild(b);
    }

    fillWrap.innerHTML = '';
    for (const col of fills) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = col === 'transparent' ? 'swatch transparent' : 'swatch';
      if (col !== 'transparent') b.style.background = col;
      b.title = col;
      b.setAttribute('aria-label', `Fill color ${col}`);
      b.classList.toggle('active', this.getActiveStyle().fill.toLowerCase() === col.toLowerCase());
      b.addEventListener('click', () => this.applyStylePatch({ fill: col }));
      fillWrap.appendChild(b);
    }
  }

  private getActiveStyle(): ElementStyle {
    if (this.selectedIds.size > 0) {
      const first = this.elements.find((e) => this.selectedIds.has(e.id));
      if (first) {
        return {
          stroke: first.stroke,
          fill: first.fill,
          strokeWidth: first.strokeWidth,
          strokeStyle: first.strokeStyle,
          opacity: first.opacity,
          fontSize: first.fontSize,
          route: isConnector(first) ? first.route : this.style.route,
        };
      }
    }
    return this.style;
  }

  private applyStylePatch(patch: Partial<ElementStyle>): void {
    this.style = { ...this.style, ...patch };
    if (this.selectedIds.size > 0) {
      for (const el of this.elements) {
        if (!this.selectedIds.has(el.id)) continue;
        if (patch.stroke !== undefined) el.stroke = patch.stroke;
        if (patch.fill !== undefined && !isDraw(el) && !isConnector(el)) el.fill = patch.fill;
        if (patch.strokeWidth !== undefined) el.strokeWidth = patch.strokeWidth;
        if (patch.strokeStyle !== undefined) el.strokeStyle = patch.strokeStyle;
        if (patch.opacity !== undefined) el.opacity = patch.opacity;
        if (patch.fontSize !== undefined) el.fontSize = patch.fontSize;
        if (patch.route !== undefined && isConnector(el)) el.route = patch.route;
      }
      this.commitHistory();
    }
    this.syncInspector();
    this.requestRender();
  }

  private syncInspector(): void {
    const active = this.getActiveStyle();
    this.buildSwatches();

    document.querySelectorAll<HTMLButtonElement>('#width-seg button').forEach((b) => {
      b.classList.toggle('active', Math.abs(parseFloat(b.dataset.width!) - active.strokeWidth) < 0.3);
    });
    document.querySelectorAll<HTMLButtonElement>('#style-seg button').forEach((b) => {
      b.classList.toggle('active', b.dataset.style === active.strokeStyle);
    });
    document.querySelectorAll<HTMLButtonElement>('#font-seg button').forEach((b) => {
      b.classList.toggle('active', Math.abs(parseInt(b.dataset.font!, 10) - active.fontSize) <= 1);
    });
    document.querySelectorAll<HTMLButtonElement>('#route-seg button').forEach((b) => {
      b.classList.toggle('active', b.dataset.route === active.route);
    });

    const opSlider = document.getElementById('opt-opacity') as HTMLInputElement;
    const opPct = Math.round(active.opacity * 100);
    opSlider.value = `${opPct}`;
    opSlider.style.setProperty('--control-value', `${opPct}`);
    document.getElementById('val-opacity')!.textContent = `${opPct}%`;

    const hasConnector =
      this.tool === 'arrow' ||
      this.tool === 'line' ||
      this.elements.some((e) => this.selectedIds.has(e.id) && isConnector(e));
    document.getElementById('route-section')!.hidden = !hasConnector;
    document.getElementById('actions-section')!.hidden = this.selectedIds.size === 0;
  }

  private syncUI(): void {
    this.syncHistoryButtons();
    this.syncInspector();

    const gridLabel = this.prefs.grid === 'dots' ? 'Dots' : this.prefs.grid === 'lines' ? 'Lines' : 'Blank';
    document.getElementById('btn-grid')!.textContent = gridLabel;
    document.getElementById('btn-snap')!.setAttribute('aria-pressed', String(this.prefs.snapToGrid));
    const wheelBtn = document.getElementById('btn-wheel')!;
    wheelBtn.textContent = this.prefs.wheelMode === 'zoom' ? 'Wheel: Zoom' : 'Wheel: Pan';
    wheelBtn.setAttribute('aria-pressed', String(this.prefs.wheelMode === 'zoom'));
    document.getElementById('btn-minimap')!.setAttribute('aria-pressed', String(this.prefs.showMinimap));
  }

  private buildTemplateCards(): void {
    const wrap = document.getElementById('template-list')!;
    wrap.innerHTML = '';
    for (const tpl of TEMPLATES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'template-card';
      btn.innerHTML = `<strong>${tpl.name}</strong><span>${tpl.description}</span>`;
      btn.addEventListener('click', () => {
        // Place new template cleanly beside existing content so diagrams never collide
        const existingBounds = mergeBounds(this.elements);
        const offsetX = existingBounds ? Math.round(existingBounds.maxX + 490) : Math.round(this.camera.x);
        const offsetY = existingBounds ? Math.round((existingBounds.minY + existingBounds.maxY) * 0.5) : Math.round(this.camera.y);
        const items = tpl.create(offsetX, offsetY);
        this.elements.push(...items);
        this.selectedIds = new Set(items.map((i) => i.id));
        this.commitHistory();
        this.templatesDialog.close();
        this.fitToElements(items);
        this.toast(`Inserted ${tpl.name}`);
      });
      wrap.appendChild(btn);
    }
  }

  private buildShortcutSheet(): void {
    const mod = this.isMac ? '⌘' : 'Ctrl';
    const alt = this.isMac ? '⌥' : 'Alt';
    const rows: Array<[string, string]> = [
      ['Select / Pan', 'V / H'],
      ['Rectangle / Ellipse / Diamond', 'R / O / D'],
      ['Sticky Note / Frame', 'N / F'],
      ['Arrow / Line', 'A / L'],
      ['Pen / Highlighter / Eraser', 'P / M / E'],
      ['Text Label', 'T'],
      ['Undo / Redo', `${mod}+Z / ${mod}+Shift+Z`],
      ['Copy / Paste / Duplicate', `${mod}+C / V / D`],
      ['Select All / Delete', `${mod}+A / Delete`],
      ['Pan Canvas', this.isMac ? '2-finger scroll or Space+Drag' : 'Space+Drag or Middle-Drag'],
      ['Zoom at Cursor', this.isMac ? 'Pinch or Cmd+Scroll' : 'Wheel (toggle) or Ctrl+Scroll'],
      ['Fit to Content / 100%', `Shift+1 / ${mod}+0`],
      ['Snap to Grid', 'G'],
      ['Edit Text Inline', 'Double-Click / Enter'],
      ['Lock Aspect / Square', `Hold Shift (${alt} free)`],
    ];
    const container = document.getElementById('shortcut-list')!;
    container.innerHTML = rows
      .map(([name, key]) => `<div class="shortcut-item"><span>${name}</span><kbd>${key}</kbd></div>`)
      .join('');
  }

  private setupDialogFallbacks(): void {
    // Modern Web Guidance Safari fallback for <dialog closedby="any">
    const dialogs = [this.exportDialog, this.templatesDialog, this.helpDialog];
    for (const dlg of dialogs) {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        let downOut = false;
        const isOutside = (e: PointerEvent) => {
          const r = dlg.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        dlg.addEventListener('pointerdown', (e) => {
          downOut = isOutside(e);
        });
        dlg.addEventListener('pointerup', (e) => {
          if (downOut && isOutside(e)) dlg.close();
        });
      }
    }
  }

  private setupToolbarFocusFallback(): void {
    // Modern Web Guidance roving-tabindex fallback when native focusgroup is unavailable (Safari / Firefox)
    if ('focusGroup' in HTMLElement.prototype) return;
    document.querySelectorAll<HTMLElement>('[role="toolbar"]').forEach((bar) => {
      const items = Array.from(bar.querySelectorAll<HTMLButtonElement>('button'));
      if (items.length === 0) return;
      items.forEach((b, i) => (b.tabIndex = i === 0 ? 0 : -1));
      bar.addEventListener('focusin', (e) => {
        const t = e.target as HTMLButtonElement;
        if (items.includes(t)) items.forEach((b) => (b.tabIndex = b === t ? 0 : -1));
      });
      bar.addEventListener('keydown', (e) => {
        const idx = items.indexOf(document.activeElement as HTMLButtonElement);
        if (idx === -1) return;
        let next = -1;
        if (e.key === 'ArrowRight') next = (idx + 1) % items.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + items.length) % items.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = items.length - 1;
        if (next >= 0) {
          e.preventDefault();
          items[next].focus();
        }
      });
    });
  }

  private bindUI(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => this.setTool(btn.dataset.tool as ToolType));
    });

    document.getElementById('btn-undo')!.addEventListener('click', () => this.undo());
    document.getElementById('btn-redo')!.addEventListener('click', () => this.redo());
    document.getElementById('btn-templates')!.addEventListener('click', () => this.templatesDialog.showModal());
    document.getElementById('btn-help')!.addEventListener('click', () => this.helpDialog.showModal());
    document.getElementById('btn-theme')!.addEventListener('click', () => {
      this.prefs.theme = this.prefs.theme === 'light' ? 'dark' : 'light';
      this.applyTheme();
      this.scheduleSave();
    });

    // Save / Open JSON
    document.getElementById('btn-save-json')!.addEventListener('click', () => {
      const json = serializeBoardJson(this.elements, this.camera, this.prefs);
      triggerDownload(new Blob([json], { type: 'application/json' }), 'board.flowboard.json');
      this.toast('Saved board.flowboard.json');
    });
    const fileInput = document.getElementById('file-open-input') as HTMLInputElement;
    document.getElementById('btn-open-json')!.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      const doc = parseBoardJson(text);
      if (doc) {
        this.elements = doc.elements;
        this.camera = doc.camera;
        this.prefs = doc.preferences;
        this.selectedIds.clear();
        this.history.reset(this.elements);
        this.applyTheme();
        this.syncUI();
        this.scheduleSave();
        this.requestRender();
        this.toast(`Opened ${file.name}`);
      } else {
        this.toast('Invalid board JSON file');
      }
      fileInput.value = '';
    });

    // Inspector segmented controls
    document.querySelectorAll<HTMLButtonElement>('#width-seg button').forEach((b) => {
      b.addEventListener('click', () => this.applyStylePatch({ strokeWidth: parseFloat(b.dataset.width!) }));
    });
    document.querySelectorAll<HTMLButtonElement>('#style-seg button').forEach((b) => {
      b.addEventListener('click', () => this.applyStylePatch({ strokeStyle: b.dataset.style as StrokeStyle }));
    });
    document.querySelectorAll<HTMLButtonElement>('#font-seg button').forEach((b) => {
      b.addEventListener('click', () => this.applyStylePatch({ fontSize: parseInt(b.dataset.font!, 10) }));
    });
    document.querySelectorAll<HTMLButtonElement>('#route-seg button').forEach((b) => {
      b.addEventListener('click', () =>
        this.applyStylePatch({ route: b.dataset.route as 'straight' | 'curved' })
      );
    });

    const opSlider = document.getElementById('opt-opacity') as HTMLInputElement;
    opSlider.addEventListener('input', () => {
      const pct = parseInt(opSlider.value, 10);
      opSlider.style.setProperty('--control-value', `${pct}`);
      document.getElementById('val-opacity')!.textContent = `${pct}%`;
      this.applyStylePatch({ opacity: pct / 100 });
    });

    document.getElementById('btn-front')!.addEventListener('click', () => this.reorderSelected('front'));
    document.getElementById('btn-back')!.addEventListener('click', () => this.reorderSelected('back'));
    document.getElementById('btn-duplicate')!.addEventListener('click', () => this.duplicateSelected());
    document.getElementById('btn-delete')!.addEventListener('click', () => this.deleteSelected());

    // Bottom bars
    document.getElementById('btn-grid')!.addEventListener('click', () => {
      const order: GridStyle[] = ['dots', 'lines', 'none'];
      this.prefs.grid = order[(order.indexOf(this.prefs.grid) + 1) % order.length];
      this.syncUI();
      this.scheduleSave();
      this.requestRender();
    });
    document.getElementById('btn-snap')!.addEventListener('click', () => {
      this.prefs.snapToGrid = !this.prefs.snapToGrid;
      this.syncUI();
      this.scheduleSave();
      this.toast(this.prefs.snapToGrid ? 'Snap to grid enabled' : 'Snap to grid off');
    });
    document.getElementById('btn-wheel')!.addEventListener('click', () => {
      this.prefs.wheelMode = this.prefs.wheelMode === 'auto' ? 'zoom' : 'auto';
      this.syncUI();
      this.scheduleSave();
      this.toast(this.prefs.wheelMode === 'zoom' ? 'Mouse wheel now zooms' : 'Trackpad mode: scroll pans, pinch zooms');
    });
    document.getElementById('btn-minimap')!.addEventListener('click', () => {
      this.prefs.showMinimap = !this.prefs.showMinimap;
      this.syncUI();
      this.scheduleSave();
      this.requestRender();
    });
    document.getElementById('btn-clear')!.addEventListener('click', () => {
      if (this.elements.length === 0) return;
      if (!confirm('Clear all items on the whiteboard? (You can Undo afterward.)')) return;
      this.elements = [];
      this.selectedIds.clear();
      this.commitHistory();
      this.syncInspector();
      this.requestRender();
      this.toast('Board cleared (Undo available)');
    });

    document.getElementById('btn-zoom-in')!.addEventListener('click', () => this.zoomBy(1.2));
    document.getElementById('btn-zoom-out')!.addEventListener('click', () => this.zoomBy(1 / 1.2));
    document.getElementById('btn-zoom-reset')!.addEventListener('click', () => {
      this.camera.zoom = 1;
      this.scheduleSave();
      this.requestRender();
    });
    document.getElementById('btn-fit')!.addEventListener('click', () => this.fitToElements(this.elements));

    // Export modal
    document.getElementById('btn-export')!.addEventListener('click', () => this.openExportDialog());
    this.bindExportControls();
  }

  private bindExportControls(): void {
    const syncGroup = (id: string, onPick: (val: string) => void) => {
      const group = document.getElementById(id)!;
      group.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
        b.addEventListener('click', () => {
          group.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          onPick(b.dataset.val ?? '');
          this.refreshExportPreview();
        });
      });
    };

    syncGroup('exp-format', (v) => {
      this.exportOpts.format = v === 'svg' ? 'svg' : 'png';
      const isSvg = this.exportOpts.format === 'svg';
      document.getElementById('exp-scale-row')!.hidden = isSvg;
      document.getElementById('btn-do-export')!.textContent = isSvg ? 'Download SVG' : 'Download PNG';
      document.getElementById('btn-copy-png')!.textContent = isSvg ? 'Copy SVG' : 'Copy PNG';
    });
    syncGroup('exp-scale', (v) => {
      this.exportOpts.scale = (parseInt(v, 10) as 1 | 2 | 3) || 2;
    });
    syncGroup('exp-scope', (v) => {
      this.exportOpts.scope = v === 'selection' ? 'selection' : 'all';
    });
    syncGroup('exp-bg', (v) => {
      this.exportOpts.background = v as ExportOptions['background'];
    });
    const gridCheck = document.getElementById('exp-grid') as HTMLInputElement;
    gridCheck.addEventListener('change', () => {
      this.exportOpts.includeGrid = gridCheck.checked;
      this.refreshExportPreview();
    });

    document.getElementById('btn-do-export')!.addEventListener('click', async () => {
      if (this.exportOpts.format === 'svg') {
        const svg = buildSvgString(this.elements, this.selectedIds, this.exportOpts, this.prefs.theme);
        triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'flowboard.svg');
        this.toast('Exported flowboard.svg');
      } else {
        const blob = await renderPngBlob(this.elements, this.selectedIds, this.exportOpts, this.prefs.theme);
        if (blob) {
          triggerDownload(blob, `flowboard-${this.exportOpts.scale}x.png`);
          this.toast(`Exported flowboard-${this.exportOpts.scale}x.png`);
        }
      }
      this.exportDialog.close();
    });

    document.getElementById('btn-copy-png')!.addEventListener('click', async () => {
      if (this.exportOpts.format === 'svg') {
        const svg = buildSvgString(this.elements, this.selectedIds, this.exportOpts, this.prefs.theme);
        try {
          await navigator.clipboard.writeText(svg);
          this.toast('SVG markup copied to clipboard');
        } catch {
          this.toast('Clipboard copy unavailable — use Download SVG');
        }
        return;
      }
      const blob = await renderPngBlob(
        this.elements,
        this.selectedIds,
        { ...this.exportOpts, format: 'png' },
        this.prefs.theme
      );
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        this.toast('PNG copied to clipboard');
      } catch {
        this.toast('Clipboard copy unavailable — use Download PNG');
      }
    });
  }

  private openExportDialog(): void {
    const hasSel = this.selectedIds.size > 0;
    const selBtn = document.getElementById('exp-scope-sel') as HTMLButtonElement;
    selBtn.disabled = !hasSel;
    selBtn.style.opacity = hasSel ? '1' : '0.4';
    if (!hasSel) {
      this.exportOpts.scope = 'all';
      document.querySelectorAll('#exp-scope button').forEach((b, i) => b.classList.toggle('active', i === 0));
    }
    this.refreshExportPreview();
    this.exportDialog.showModal();
  }

  private refreshExportPreview(): void {
    const preview = document.getElementById('export-preview')!;
    const svg = buildSvgString(this.elements, this.selectedIds, this.exportOpts, this.prefs.theme);
    preview.innerHTML = svg;
  }

  private bindCanvasEvents(): void {
    window.addEventListener('resize', this.resize);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.editingId) this.finishInlineEdit();
      this.canvas.setPointerCapture(e.pointerId);

      // Minimap jump
      if (this.minimapRect && this.pointInMinimap(e.clientX, e.clientY)) {
        this.interaction = { kind: 'minimap' };
        this.jumpCameraToMinimap(e.clientX, e.clientY);
        return;
      }

      // Middle/Right drag or Space+drag or Pan tool
      if (e.button === 1 || e.button === 2 || this.spaceHeld || this.tool === 'pan') {
        this.interaction = {
          kind: 'pan',
          startX: e.clientX,
          startY: e.clientY,
          camX: this.camera.x,
          camY: this.camera.y,
        };
        this.updateCursor();
        return;
      }

      const wPt = screenToWorld(e.clientX, e.clientY, this.camera, this.viewportW, this.viewportH);
      const sx = snapValue(wPt.x, this.prefs.snapToGrid);
      const sy = snapValue(wPt.y, this.prefs.snapToGrid);
      const byId = this.elementMap();

      if (this.tool === 'eraser') {
        this.interaction = { kind: 'erase', removedAny: false };
        this.eraseAt(wPt.x, wPt.y, byId);
        return;
      }

      if (this.tool === 'select') {
        // 1. Check resize/connector handles on single selected element
        if (this.selectedIds.size === 1) {
          const selEl = this.elements.find((el) => this.selectedIds.has(el.id));
          if (selEl) {
            const handles = getResizeHandles(selEl, byId);
            const hitR = 9 / this.camera.zoom;
            for (const hd of handles) {
              if (Math.hypot(wPt.x - hd.x, wPt.y - hd.y) <= hitR) {
                this.interaction = {
                  kind: 'resize',
                  id: selEl.id,
                  handle: hd.id,
                  startX: wPt.x,
                  startY: wPt.y,
                  snapshot: JSON.parse(JSON.stringify(selEl)) as BoardElement,
                };
                return;
              }
            }
          }
        }

        // 2. Hit test topmost element (non-frames first so children remain clickable)
        const hit = this.pickTopElement(wPt.x, wPt.y, byId);
        if (hit) {
          if (e.shiftKey) {
            if (this.selectedIds.has(hit.id)) this.selectedIds.delete(hit.id);
            else this.selectedIds.add(hit.id);
          } else if (!this.selectedIds.has(hit.id)) {
            this.selectedIds = new Set([hit.id]);
          }
          const snaps = new Map<string, BoardElement>();
          for (const el of this.elements) {
            if (this.selectedIds.has(el.id)) snaps.set(el.id, JSON.parse(JSON.stringify(el)) as BoardElement);
          }
          this.interaction = { kind: 'move', startX: wPt.x, startY: wPt.y, snapshots: snaps };
          this.syncInspector();
          this.requestRender();
        } else {
          if (!e.shiftKey) this.selectedIds.clear();
          this.interaction = { kind: 'marquee', startX: wPt.x, startY: wPt.y };
          this.marquee = { minX: wPt.x, minY: wPt.y, maxX: wPt.x, maxY: wPt.y, w: 0, h: 0 };
          this.syncInspector();
          this.requestRender();
        }
        return;
      }

      // Creation tools
      if (this.tool === 'text') {
        const txt: ShapeElement = {
          id: uid('txt'),
          type: 'text',
          x: sx,
          y: sy,
          w: 220,
          h: 40,
          stroke: this.style.stroke,
          fill: 'transparent',
          strokeWidth: 2,
          strokeStyle: 'solid',
          opacity: this.style.opacity,
          fontSize: Math.max(16, this.style.fontSize),
          text: '',
        };
        this.elements.push(txt);
        this.selectedIds = new Set([txt.id]);
        this.setTool('select');
        this.openInlineEditor(txt);
        return;
      }

      if (this.tool === 'sticky') {
        const fill = STICKY_COLORS.includes(this.style.fill) ? this.style.fill : '#fef08a';
        const note: ShapeElement = {
          id: uid('st'),
          type: 'sticky',
          x: sx - 90,
          y: sy - 60,
          w: 180,
          h: 120,
          stroke: this.style.stroke,
          fill,
          strokeWidth: 2,
          strokeStyle: 'solid',
          opacity: this.style.opacity,
          fontSize: this.style.fontSize,
          text: '',
        };
        this.elements.push(note);
        this.selectedIds = new Set([note.id]);
        this.commitHistory();
        this.setTool('select');
        this.openInlineEditor(note);
        return;
      }

      if (this.tool === 'pen' || this.tool === 'highlighter') {
        const drw: DrawElement = {
          id: uid(this.tool === 'pen' ? 'pen' : 'hi'),
          type: this.tool,
          x: wPt.x,
          y: wPt.y,
          w: 0,
          h: 0,
          stroke: this.tool === 'highlighter' && this.style.stroke === '#1e293b' ? '#facc15' : this.style.stroke,
          fill: 'transparent',
          strokeWidth: this.style.strokeWidth,
          strokeStyle: this.style.strokeStyle,
          opacity: this.style.opacity,
          fontSize: this.style.fontSize,
          text: '',
          points: [{ x: wPt.x, y: wPt.y, p: e.pressure || 0.5 }],
        };
        this.interaction = { kind: 'create', el: drw, startX: wPt.x, startY: wPt.y };
        this.requestRender();
        return;
      }

      if (this.tool === 'arrow' || this.tool === 'line') {
        const anchor = findNearestAnchor(wPt.x, wPt.y, this.elements, 22 / this.camera.zoom);
        const startX = anchor ? anchor.point.x : sx;
        const startY = anchor ? anchor.point.y : sy;
        const conn: ConnectorElement = {
          id: uid(this.tool),
          type: this.tool,
          x: startX,
          y: startY,
          x2: startX,
          y2: startY,
          w: 0,
          h: 0,
          stroke: this.style.stroke,
          fill: 'transparent',
          strokeWidth: this.style.strokeWidth,
          strokeStyle: this.style.strokeStyle,
          opacity: this.style.opacity,
          fontSize: 12,
          text: '',
          route: this.style.route,
          startBinding: anchor ? { elementId: anchor.elementId, side: anchor.side } : undefined,
        };
        this.interaction = { kind: 'create', el: conn, startX, startY };
        this.requestRender();
        return;
      }

      // Shape creation (rect, ellipse, diamond, frame)
      const shapeEl: ShapeElement = {
        id: uid(this.tool),
        type: this.tool,
        x: sx,
        y: sy,
        w: 0,
        h: 0,
        stroke: this.style.stroke,
        fill: this.tool === 'frame' ? 'rgba(99,102,241,0.04)' : this.style.fill,
        strokeWidth: this.tool === 'frame' ? 1.8 : this.style.strokeWidth,
        strokeStyle: this.tool === 'frame' ? 'dashed' : this.style.strokeStyle,
        opacity: this.style.opacity,
        fontSize: this.tool === 'frame' ? 14 : this.style.fontSize,
        text: this.tool === 'frame' ? 'Section' : '',
      };
      this.interaction = { kind: 'create', el: shapeEl, startX: sx, startY: sy };
      this.requestRender();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const wPt = screenToWorld(e.clientX, e.clientY, this.camera, this.viewportW, this.viewportH);

      // Update magnetic anchor hover previews for connector tools & resizing endpoints
      if (
        this.tool === 'arrow' ||
        this.tool === 'line' ||
        (this.interaction.kind === 'resize' && (this.interaction.handle === 'start' || this.interaction.handle === 'end'))
      ) {
        const snap = findNearestAnchor(wPt.x, wPt.y, this.elements, 26 / this.camera.zoom);
        this.hoveredAnchor = snap
          ? { elementId: snap.elementId, side: snap.side, x: snap.point.x, y: snap.point.y }
          : null;
        this.hoveredShapeId = snap?.elementId ?? this.pickTopElement(wPt.x, wPt.y, this.elementMap())?.id ?? null;
        this.requestRender();
      } else if (this.hoveredAnchor || this.hoveredShapeId) {
        this.hoveredAnchor = null;
        this.hoveredShapeId = null;
        this.requestRender();
      }

      if (this.interaction.kind === 'idle') return;

      if (this.interaction.kind === 'pan') {
        this.camera.x = this.interaction.camX - (e.clientX - this.interaction.startX) / this.camera.zoom;
        this.camera.y = this.interaction.camY - (e.clientY - this.interaction.startY) / this.camera.zoom;
        this.scheduleSave();
        this.requestRender();
        return;
      }

      if (this.interaction.kind === 'minimap') {
        this.jumpCameraToMinimap(e.clientX, e.clientY);
        return;
      }

      if (this.interaction.kind === 'erase') {
        this.eraseAt(wPt.x, wPt.y, this.elementMap());
        return;
      }

      if (this.interaction.kind === 'marquee') {
        this.marquee = {
          minX: Math.min(this.interaction.startX, wPt.x),
          minY: Math.min(this.interaction.startY, wPt.y),
          maxX: Math.max(this.interaction.startX, wPt.x),
          maxY: Math.max(this.interaction.startY, wPt.y),
          w: Math.abs(wPt.x - this.interaction.startX),
          h: Math.abs(wPt.y - this.interaction.startY),
        };
        this.requestRender();
        return;
      }

      if (this.interaction.kind === 'move') {
        const dx = wPt.x - this.interaction.startX;
        const dy = wPt.y - this.interaction.startY;
        const sDx = snapValue(dx, this.prefs.snapToGrid);
        const sDy = snapValue(dy, this.prefs.snapToGrid);
        for (const el of this.elements) {
          const snap = this.interaction.snapshots.get(el.id);
          if (!snap) continue;
          const copy = JSON.parse(JSON.stringify(snap)) as BoardElement;
          translateElement(copy, sDx, sDy);
          Object.assign(el, copy);
        }
        this.requestRender();
        return;
      }

      if (this.interaction.kind === 'resize') {
        this.applyResize(wPt.x, wPt.y, e.shiftKey);
        this.requestRender();
        return;
      }

      if (this.interaction.kind === 'create') {
        const el = this.interaction.el;
        if (isDraw(el)) {
          const prev = el.points[el.points.length - 1];
          if (Math.hypot(wPt.x - prev.x, wPt.y - prev.y) >= 1.5 / this.camera.zoom) {
            el.points.push({ x: wPt.x, y: wPt.y, p: e.pressure || 0.5 });
          }
        } else if (isConnector(el)) {
          if (this.hoveredAnchor) {
            el.x2 = this.hoveredAnchor.x;
            el.y2 = this.hoveredAnchor.y;
            el.endBinding = { elementId: this.hoveredAnchor.elementId, side: this.hoveredAnchor.side };
          } else {
            el.x2 = snapValue(wPt.x, this.prefs.snapToGrid);
            el.y2 = snapValue(wPt.y, this.prefs.snapToGrid);
            el.endBinding = undefined;
          }
        } else {
          let w = snapValue(wPt.x, this.prefs.snapToGrid) - this.interaction.startX;
          let h = snapValue(wPt.y, this.prefs.snapToGrid) - this.interaction.startY;
          if (e.shiftKey) {
            const side = Math.max(Math.abs(w), Math.abs(h));
            w = Math.sign(w || 1) * side;
            h = Math.sign(h || 1) * side;
          }
          el.w = w;
          el.h = h;
        }
        this.requestRender();
      }
    });

    const endPointer = () => {
      const inter = this.interaction;
      this.interaction = { kind: 'idle' };
      this.hoveredAnchor = null;
      this.updateCursor();

      if (inter.kind === 'marquee' && this.marquee) {
        for (const el of this.elements) {
          if (boundsIntersect(getElementBounds(el), this.marquee)) {
            this.selectedIds.add(el.id);
          }
        }
        this.marquee = null;
        this.syncInspector();
        this.requestRender();
        return;
      }

      if (inter.kind === 'move' || inter.kind === 'resize') {
        this.commitHistory();
        this.requestRender();
        return;
      }

      if (inter.kind === 'erase' && inter.removedAny) {
        this.commitHistory();
        this.syncInspector();
        this.requestRender();
        return;
      }

      if (inter.kind === 'create') {
        const el = inter.el;
        if (isDraw(el)) {
          el.points = simplifyPoints(el.points, 1.4 / this.camera.zoom);
          this.elements.push(el);
          this.commitHistory();
          this.requestRender();
          return;
        }
        if (isConnector(el)) {
          if (Math.hypot(el.x2 - el.x, el.y2 - el.y) > 8) {
            this.elements.push(el);
            this.selectedIds = new Set([el.id]);
            this.commitHistory();
            this.setTool('select');
          }
          this.requestRender();
          return;
        }
        if (isShape(el)) {
          if (Math.abs(el.w) < 12 && Math.abs(el.h) < 12) {
            el.w = el.type === 'frame' ? 320 : 156;
            el.h = el.type === 'frame' ? 220 : el.type === 'diamond' ? 104 : 76;
          }
          normalizeElementRect(el);
          this.elements.push(el);
          this.selectedIds = new Set([el.id]);
          this.commitHistory();
          this.setTool('select');
          this.requestRender();
        }
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    // Double-click any shape/sticky/text/connector to edit its text inline
    this.canvas.addEventListener('dblclick', (e) => {
      const wPt = screenToWorld(e.clientX, e.clientY, this.camera, this.viewportW, this.viewportH);
      const hit = this.pickTopElement(wPt.x, wPt.y, this.elementMap());
      if (hit && (isShape(hit) || isConnector(hit))) {
        this.selectedIds = new Set([hit.id]);
        this.openInlineEditor(hit);
      }
    });

    // Cross-platform wheel & trackpad gesture handler (MacBook pinch-to-zoom + 2-finger pan vs Windows wheel zoom)
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const shouldZoom = e.ctrlKey || e.metaKey || this.prefs.wheelMode === 'zoom';
        if (shouldZoom) {
          const factor = Math.exp(-e.deltaY * 0.0085);
          this.zoomAt(e.clientX, e.clientY, factor);
        } else {
          this.camera.x += e.deltaX / this.camera.zoom;
          this.camera.y += e.deltaY / this.camera.zoom;
          this.scheduleSave();
          this.requestRender();
        }
      },
      { passive: false }
    );
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (this.exportDialog.open || this.templatesDialog.open || this.helpDialog.open) return;

      const isTyping = document.activeElement === this.inlineEditor;
      if (isTyping) {
        if (e.key === 'Escape') {
          this.finishInlineEdit();
        }
        return;
      }

      const mod = this.isMac ? e.metaKey : e.ctrlKey || e.metaKey;

      if (e.code === 'Space' && !mod) {
        e.preventDefault();
        this.spaceHeld = true;
        this.updateCursor();
        return;
      }

      if (mod) {
        const k = e.key.toLowerCase();
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
        } else if (k === 'y') {
          e.preventDefault();
          this.redo();
        } else if (k === 'd') {
          e.preventDefault();
          this.duplicateSelected();
        } else if (k === 'a') {
          e.preventDefault();
          this.selectedIds = new Set(this.elements.map((el) => el.id));
          this.syncInspector();
          this.requestRender();
        } else if (k === 'c' && this.selectedIds.size > 0) {
          e.preventDefault();
          this.clipboard = cloneElements(this.elements.filter((el) => this.selectedIds.has(el.id)));
          this.toast(`Copied ${this.clipboard.length} item(s)`);
        } else if (k === 'v' && this.clipboard.length > 0) {
          e.preventDefault();
          this.pasteClipboard();
        } else if (k === '0') {
          e.preventDefault();
          this.camera.zoom = 1;
          this.scheduleSave();
          this.requestRender();
        } else if (k === '=' || k === '+') {
          e.preventDefault();
          this.zoomBy(1.2);
        } else if (k === '-') {
          e.preventDefault();
          this.zoomBy(1 / 1.2);
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selectedIds.size > 0) {
          e.preventDefault();
          this.deleteSelected();
        }
        return;
      }

      if (e.key === 'Enter' && this.selectedIds.size === 1) {
        const el = this.elements.find((item) => this.selectedIds.has(item.id));
        if (el && (isShape(el) || isConnector(el))) {
          e.preventDefault();
          this.openInlineEditor(el);
        }
        return;
      }

      // Arrow key nudging
      if (this.selectedIds.size > 0 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        for (const el of this.elements) {
          if (this.selectedIds.has(el.id)) translateElement(el, dx, dy);
        }
        this.commitHistory();
        this.requestRender();
        return;
      }

      // Fit content shortcut (Shift+1)
      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        this.fitToElements(this.elements);
        return;
      }

      // Single-key tool switches
      const keyMap: Record<string, ToolType> = {
        v: 'select',
        '1': 'select',
        h: 'pan',
        '2': 'pan',
        r: 'rect',
        '3': 'rect',
        o: 'ellipse',
        '4': 'ellipse',
        d: 'diamond',
        '5': 'diamond',
        n: 'sticky',
        '6': 'sticky',
        a: 'arrow',
        '7': 'arrow',
        l: 'line',
        '8': 'line',
        p: 'pen',
        '9': 'pen',
        m: 'highlighter',
        '0': 'highlighter',
        t: 'text',
        f: 'frame',
        e: 'eraser',
      };
      const lower = e.key.toLowerCase();
      if (lower === 'g') {
        this.prefs.snapToGrid = !this.prefs.snapToGrid;
        this.syncUI();
        this.scheduleSave();
        this.toast(this.prefs.snapToGrid ? 'Snap to grid enabled' : 'Snap to grid off');
      } else if (keyMap[lower]) {
        this.setTool(keyMap[lower]);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spaceHeld = false;
        this.updateCursor();
      }
    });
  }

  private openInlineEditor(el: ShapeElement | ConnectorElement): void {
    this.editingId = el.id;
    this.inlineEditor.value = el.text;
    this.inlineEditor.hidden = false;
    this.positionInlineEditor();
    this.inlineEditor.focus();
    this.inlineEditor.select();
    this.requestRender();

    const commit = () => {
      this.finishInlineEdit();
      this.inlineEditor.removeEventListener('blur', commit);
    };
    this.inlineEditor.addEventListener('blur', commit);
  }

  private positionInlineEditor(): void {
    const el = this.elements.find((item) => item.id === this.editingId);
    if (!el) return;
    const b = getElementBounds(el);
    const tl = worldToScreen(b.minX, b.minY, this.camera, this.viewportW, this.viewportH);
    const w = Math.max(120, b.w * this.camera.zoom);
    const h = Math.max(42, b.h * this.camera.zoom);
    this.inlineEditor.style.left = `${Math.max(8, Math.min(this.viewportW - w - 8, tl.x))}px`;
    this.inlineEditor.style.top = `${Math.max(8, Math.min(this.viewportH - h - 8, tl.y))}px`;
    this.inlineEditor.style.width = `${w}px`;
    this.inlineEditor.style.height = `${h}px`;
    this.inlineEditor.style.fontSize = `${Math.max(12, el.fontSize * this.camera.zoom)}px`;
  }

  private finishInlineEdit(): void {
    if (!this.editingId) return;
    const el = this.elements.find((item) => item.id === this.editingId);
    const nextText = this.inlineEditor.value;
    this.inlineEditor.hidden = true;
    this.editingId = null;

    if (el) {
      if (el.type === 'text' && nextText.trim() === '') {
        this.elements = this.elements.filter((item) => item.id !== el.id);
        this.selectedIds.delete(el.id);
      } else {
        el.text = nextText;
      }
      this.commitHistory();
    }
    this.syncInspector();
    this.requestRender();
  }

  private applyResize(wx: number, wy: number, keepSquare: boolean): void {
    const inter = this.interaction;
    if (inter.kind !== 'resize') return;
    const target = this.elements.find((e) => e.id === inter.id);
    if (!target) return;
    const snap = inter.snapshot;
    const hd = inter.handle;

    if (isConnector(target) && isConnector(snap)) {
      if (hd === 'start') {
        if (this.hoveredAnchor) {
          target.x = this.hoveredAnchor.x;
          target.y = this.hoveredAnchor.y;
          target.startBinding = { elementId: this.hoveredAnchor.elementId, side: this.hoveredAnchor.side };
        } else {
          target.x = snapValue(wx, this.prefs.snapToGrid);
          target.y = snapValue(wy, this.prefs.snapToGrid);
          target.startBinding = undefined;
        }
      } else if (hd === 'end') {
        if (this.hoveredAnchor) {
          target.x2 = this.hoveredAnchor.x;
          target.y2 = this.hoveredAnchor.y;
          target.endBinding = { elementId: this.hoveredAnchor.elementId, side: this.hoveredAnchor.side };
        } else {
          target.x2 = snapValue(wx, this.prefs.snapToGrid);
          target.y2 = snapValue(wy, this.prefs.snapToGrid);
          target.endBinding = undefined;
        }
      }
      return;
    }

    if (isDraw(target) && isDraw(snap)) {
      const sb = getElementBounds(snap);
      const scaleX = hd.includes('e')
        ? Math.max(0.15, (wx - sb.minX) / Math.max(1, sb.w))
        : hd.includes('w')
          ? Math.max(0.15, (sb.maxX - wx) / Math.max(1, sb.w))
          : 1;
      const scaleY = hd.includes('s')
        ? Math.max(0.15, (wy - sb.minY) / Math.max(1, sb.h))
        : hd.includes('n')
          ? Math.max(0.15, (sb.maxY - wy) / Math.max(1, sb.h))
          : 1;
      const ox = hd.includes('w') ? sb.maxX : sb.minX;
      const oy = hd.includes('n') ? sb.maxY : sb.minY;
      target.points = snap.points.map((p) => ({
        x: ox + (p.x - ox) * scaleX,
        y: oy + (p.y - oy) * scaleY,
        p: p.p,
      }));
      return;
    }

    if (isShape(target) && isShape(snap)) {
      const sb = getElementBounds(snap);
      let left = sb.minX;
      let right = sb.maxX;
      let top = sb.minY;
      let bottom = sb.maxY;

      const sx = snapValue(wx, this.prefs.snapToGrid);
      const sy = snapValue(wy, this.prefs.snapToGrid);

      if (hd.includes('w')) left = Math.min(right - 24, sx);
      if (hd.includes('e')) right = Math.max(left + 24, sx);
      if (hd.includes('n')) top = Math.min(bottom - 24, sy);
      if (hd.includes('s')) bottom = Math.max(top + 24, sy);

      let w = right - left;
      let h = bottom - top;
      if (keepSquare) {
        const s = Math.max(w, h);
        w = s;
        h = s;
      }
      target.x = left;
      target.y = top;
      target.w = w;
      target.h = h;
    }
  }

  private eraseAt(wx: number, wy: number, byId: Map<string, BoardElement>): void {
    const hit = this.pickTopElement(wx, wy, byId);
    if (!hit) return;
    this.elements = this.elements.filter((el) => el.id !== hit.id);
    this.selectedIds.delete(hit.id);
    if (this.interaction.kind === 'erase') this.interaction.removedAny = true;
    this.requestRender();
  }

  private pickTopElement(wx: number, wy: number, byId: Map<string, BoardElement>): BoardElement | null {
    // Check non-frames top-to-bottom first, then frames
    for (let i = this.elements.length - 1; i >= 0; i--) {
      const el = this.elements[i];
      if (el.type === 'frame') continue;
      if (hitTestElement(el, wx, wy, byId, this.camera.zoom)) return el;
    }
    for (let i = this.elements.length - 1; i >= 0; i--) {
      const el = this.elements[i];
      if (el.type !== 'frame') continue;
      if (hitTestElement(el, wx, wy, byId, this.camera.zoom)) return el;
    }
    return null;
  }

  private elementMap(): Map<string, BoardElement> {
    const m = new Map<string, BoardElement>();
    for (const el of this.elements) m.set(el.id, el);
    return m;
  }

  private pointInMinimap(sx: number, sy: number): boolean {
    const r = this.minimapRect;
    if (!r) return false;
    return sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
  }

  private jumpCameraToMinimap(sx: number, sy: number): void {
    const r = this.minimapRect;
    if (!r) return;
    const scale = Math.min((r.w - 12) / r.bounds.w, (r.h - 12) / r.bounds.h);
    const ox = r.x + (r.w - r.bounds.w * scale) * 0.5;
    const oy = r.y + (r.h - r.bounds.h * scale) * 0.5;
    this.camera.x = r.bounds.minX + (sx - ox) / scale;
    this.camera.y = r.bounds.minY + (sy - oy) / scale;
    this.scheduleSave();
    this.requestRender();
  }

  private zoomAt(sx: number, sy: number, factor: number): void {
    const before = screenToWorld(sx, sy, this.camera, this.viewportW, this.viewportH);
    this.camera.zoom = Math.max(0.15, Math.min(4, this.camera.zoom * factor));
    const after = screenToWorld(sx, sy, this.camera, this.viewportW, this.viewportH);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.scheduleSave();
    this.requestRender();
  }

  private zoomBy(factor: number): void {
    this.zoomAt(this.viewportW * 0.5, this.viewportH * 0.5, factor);
  }

  private fitToElements(list: BoardElement[]): void {
    const b = mergeBounds(list);
    if (!b) {
      this.camera = { x: 0, y: 0, zoom: 1 };
      this.requestRender();
      return;
    }
    const leftGutter = this.viewportW > 640 ? 228 : 24;
    const rightGutter = 36;
    const topGutter = this.viewportW > 1120 ? 78 : 124;
    const bottomGutter = 84;
    const availW = Math.max(120, this.viewportW - leftGutter - rightGutter);
    const availH = Math.max(120, this.viewportH - topGutter - bottomGutter);
    const zoom = Math.min(1.35, Math.max(0.2, Math.min(availW / Math.max(80, b.w), availH / Math.max(80, b.h))));
    // Offset camera left so the diagram centers inside the unobstructed area to the right of the inspector
    const centerShiftX = (leftGutter - rightGutter) * 0.5 / zoom;
    const centerShiftY = (topGutter - bottomGutter) * 0.5 / zoom;
    this.camera = {
      x: (b.minX + b.maxX) * 0.5 - centerShiftX,
      y: (b.minY + b.maxY) * 0.5 - centerShiftY,
      zoom,
    };
    this.scheduleSave();
    this.requestRender();
  }

  private undo(): void {
    if (!this.history.canUndo) return;
    const prev = this.history.undo();
    if (!prev) return;
    this.elements = prev;
    this.selectedIds.clear();
    this.syncUI();
    this.scheduleSave();
    this.requestRender();
    this.toast('Undid last action');
  }

  private redo(): void {
    if (!this.history.canRedo) return;
    const next = this.history.redo();
    if (!next) return;
    this.elements = next;
    this.selectedIds.clear();
    this.syncUI();
    this.scheduleSave();
    this.requestRender();
    this.toast('Redid action');
  }

  private deleteSelected(): void {
    if (this.selectedIds.size === 0) return;
    const count = this.selectedIds.size;
    this.elements = this.elements.filter((el) => !this.selectedIds.has(el.id));
    this.selectedIds.clear();
    this.commitHistory();
    this.syncInspector();
    this.requestRender();
    this.toast(`Deleted ${count} item(s)`);
  }

  private duplicateSelected(): void {
    if (this.selectedIds.size === 0) return;
    const selected = this.elements.filter((el) => this.selectedIds.has(el.id));
    const clones = cloneElements(selected);
    const idMap = new Map<string, string>();
    for (const c of clones) {
      const nextId = uid(c.type);
      idMap.set(c.id, nextId);
      c.id = nextId;
    }
    for (const c of clones) {
      if (isConnector(c)) {
        if (c.startBinding && idMap.has(c.startBinding.elementId)) {
          c.startBinding = { ...c.startBinding, elementId: idMap.get(c.startBinding.elementId)! };
        } else {
          c.startBinding = undefined;
          c.x += 24;
          c.y += 24;
        }
        if (c.endBinding && idMap.has(c.endBinding.elementId)) {
          c.endBinding = { ...c.endBinding, elementId: idMap.get(c.endBinding.elementId)! };
        } else {
          c.endBinding = undefined;
          c.x2 += 24;
          c.y2 += 24;
        }
      } else {
        translateElement(c, 24, 24);
      }
    }
    this.elements.push(...clones);
    this.selectedIds = new Set(clones.map((c) => c.id));
    this.commitHistory();
    this.syncInspector();
    this.requestRender();
    this.toast(`Duplicated ${clones.length} item(s)`);
  }

  private pasteClipboard(): void {
    const clones = cloneElements(this.clipboard);
    for (const c of clones) {
      c.id = uid(c.type);
      if (isConnector(c)) {
        c.startBinding = undefined;
        c.endBinding = undefined;
      }
      translateElement(c, 28, 28);
    }
    this.elements.push(...clones);
    this.selectedIds = new Set(clones.map((c) => c.id));
    this.commitHistory();
    this.syncInspector();
    this.requestRender();
    this.toast(`Pasted ${clones.length} item(s)`);
  }

  private reorderSelected(dir: 'front' | 'back'): void {
    if (this.selectedIds.size === 0) return;
    const picked = this.elements.filter((e) => this.selectedIds.has(e.id));
    const rest = this.elements.filter((e) => !this.selectedIds.has(e.id));
    this.elements = dir === 'front' ? [...rest, ...picked] : [...picked, ...rest];
    this.commitHistory();
    this.requestRender();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new FlowBoardApp();
});
