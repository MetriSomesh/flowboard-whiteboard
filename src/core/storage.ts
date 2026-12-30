import { cloneElements } from './geometry.ts';
import type { BoardDocument, BoardElement, BoardPreferences, Camera } from './types.ts';
import { TEMPLATES } from '../ui/templates.ts';

const STORAGE_KEY = 'flowboard_doc_v1';

export const DEFAULT_PREFS: BoardPreferences = {
  theme: 'light',
  grid: 'dots',
  snapToGrid: false,
  wheelMode: 'auto',
  showMinimap: true,
};

export function createStarterDocument(): BoardDocument {
  return {
    version: 1,
    elements: TEMPLATES[0].create(0, 0),
    camera: { x: 10, y: 0, zoom: 1 },
    preferences: { ...DEFAULT_PREFS },
  };
}

export function hasSavedBoard(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadBoard(): BoardDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createStarterDocument();
    const parsed = JSON.parse(raw) as Partial<BoardDocument>;
    if (!Array.isArray(parsed.elements)) return createStarterDocument();
    return {
      version: 1,
      elements: parsed.elements,
      camera: {
        x: Number.isFinite(parsed.camera?.x) ? parsed.camera!.x : 0,
        y: Number.isFinite(parsed.camera?.y) ? parsed.camera!.y : 0,
        zoom: Number.isFinite(parsed.camera?.zoom)
          ? Math.max(0.15, Math.min(4, parsed.camera!.zoom))
          : 1,
      },
      preferences: {
        ...DEFAULT_PREFS,
        ...(parsed.preferences ?? {}),
      },
    };
  } catch {
    return createStarterDocument();
  }
}

export function saveBoard(elements: BoardElement[], camera: Camera, preferences: BoardPreferences): void {
  try {
    const doc: BoardDocument = {
      version: 1,
      elements,
      camera,
      preferences,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // Gracefully ignore storage quota or private-browsing failures
  }
}

export function serializeBoardJson(
  elements: BoardElement[],
  camera: Camera,
  preferences: BoardPreferences
): string {
  const doc: BoardDocument = {
    version: 1,
    elements: cloneElements(elements),
    camera: { ...camera },
    preferences: { ...preferences },
  };
  return JSON.stringify(doc, null, 2);
}

export function parseBoardJson(raw: string): BoardDocument | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BoardDocument>;
    if (!parsed || !Array.isArray(parsed.elements)) return null;
    return {
      version: 1,
      elements: parsed.elements,
      camera: {
        x: Number.isFinite(parsed.camera?.x) ? parsed.camera!.x : 0,
        y: Number.isFinite(parsed.camera?.y) ? parsed.camera!.y : 0,
        zoom: Number.isFinite(parsed.camera?.zoom)
          ? Math.max(0.15, Math.min(4, parsed.camera!.zoom))
          : 1,
      },
      preferences: {
        ...DEFAULT_PREFS,
        ...(parsed.preferences ?? {}),
      },
    };
  } catch {
    return null;
  }
}
