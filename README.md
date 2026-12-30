# FlowBoard — Infinite-Canvas Whiteboard

<p align="center">
  <img src="docs/screenshots/light-canvas.png" alt="FlowBoard Light Theme with Plus Jakarta Sans UI, Patrick Hand sticky notes, smart connectors, and minimap" width="90%" />
</p>

<p align="center">
  <strong>TypeScript</strong> · <strong>Vite</strong> · <strong>HTML5 Canvas2D</strong> · <strong>Offline Bundled Typography</strong> · <strong>Zero Runtime Dependencies</strong> · <strong>macOS &amp; Windows</strong>
</p>

**FlowBoard** is a fast, local-first infinite-canvas whiteboard built from scratch for **diagrams, sticky notes, smart magnetic connectors, freehand drawing, undo/redo, and crisp PNG/SVG export**. Every font, icon, grid, renderer, and exporter runs completely offline with zero external CDN requests—crafted to feel native on both **MacBook (Apple Silicon &amp; Intel)** and **Windows**.

---

## Screenshots

| **Light Theme — Diagrams, Handwritten Sticky Notes &amp; Freehand Ink** | **Dark Theme — Auto-Adapted Contrast &amp; Live Minimap** |
| :---: | :---: |
| <img src="docs/screenshots/light-canvas.png" alt="FlowBoard Light Theme canvas with Starter Quick Tour diagram, sticky notes, freehand stroke, and style inspector" width="100%" /> | <img src="docs/screenshots/dark-canvas.png" alt="FlowBoard Dark Theme canvas with crisp white ink strokes and matching dark inspector panels" width="100%" /> |

| **Multi-Diagram Workspace — Side-by-Side Architecture Template** | **Live Export Modal — Crisp SVG Vector &amp; High-DPI PNG** |
| :---: | :---: |
| <img src="docs/screenshots/architecture-diagram.png" alt="Two diagrams arranged side-by-side on the infinite canvas at 46% zoom" width="100%" /> | <img src="docs/screenshots/export-modal.png" alt="Export Board dialog showing live SVG vector preview, Copy SVG, and Download SVG" width="100%" /> |

---

## Features

### Infinite Canvas &amp; Typography
- **Smooth Pan &amp; Zoom**: HiDPI Retina-sharp HTML5 Canvas2D with dirty-flag idle rendering (zero CPU/battery drain when idle), adaptive **Dots / Lines / Blank** grids, **Snap-to-Grid (`G`)**, and an interactive bottom-right **minimap** you can click or drag to jump anywhere.
- **Bundled Offline Typography (`@fontsource`)**:
  - **Plus Jakarta Sans** — crisp geometric UI, toolbars, headings, and diagram labels.
  - **Patrick Hand** — warm, natural handwritten feel for sticky notes.
  - **JetBrains Mono** — crisp tabular numerals for zoom %, opacity %, and shortcut keycaps.
  - Shipped as lean Latin WOFF2 subsets so FlowBoard renders **identically offline** on both macOS and Windows.

### Diagrams, Sticky Notes &amp; Drawing
- **Core Shapes &amp; Containers**: Rounded Rectangles (`R`), Ellipses/Circles (`O`), Decision Diamonds (`D`), Titled Frames/Sections (`F`), Floating Text Labels (`T`), and folded-corner **Sticky Notes (`N`)** in 6 pastel colors.
- **Smart Magnetic Connectors**: Curved or straight **Arrows (`A`)** and **Lines (`L`)** that magnetically snap to shape anchor ports (`top`, `right`, `bottom`, `left`) and automatically follow connected shapes when moved.
- **Freehand Ink &amp; Tools**: Smooth quadratic-curve **Pen (`P`)**, translucent **Highlighter (`M`)**, and click-or-drag **Eraser (`E`)**.
- **Inline Editing**: Double-click any shape, sticky note, frame, connector, or text label (or press `Enter` when selected) to edit text directly on canvas.
- **5 Built-In Diagram Templates**: *Starter Canvas*, *System Architecture*, *Decision Flowchart*, *Sprint Kanban Board*, and *Product Mind Map*—automatically placed neatly beside existing content so multi-diagram boards never overlap.

### Editing, History &amp; Persistence
- **120-Step Undo / Redo (`src/core/history.ts`)**: Immutable snapshot history (`⌘Z`/`⇧⌘Z` on Mac, `Ctrl+Z`/`Ctrl+Y` on Windows).
- **Precision Selection**: Single-click, `Shift`-click multi-select, marquee drag box, 8-handle resize (`Shift` aspect lock), copy/paste/duplicate (`⌘/Ctrl + C / V / D`), arrow-key nudging (`1px` or `10px` with `Shift`), and front/back layer ordering.
- **Auto-Save + Portable JSON**: Automatically persists your board, camera, and preferences to `localStorage`; save and reopen lossless `.flowboard.json` files anytime.
- **Light &amp; Dark Themes**: Instant toggle with automatic dark-mode contrast adaptation for `#1e293b` ink strokes, connectors, and text.

### Crisp PNG &amp; SVG Export
- **SVG Vector Export (`src/render/exporter.ts`)**: Editable vector XML with arrowheads, drop shadows, word-wrapped text, and optional dot-grid `<pattern>` — plus one-click **`Copy SVG`**.
- **PNG Raster Export**: Export at `1×`, `2× Retina`, or `3× Print` resolution with *All Content* or *Selection* scope, *Theme / White / Dark / Transparent* background, and one-click **`Copy PNG`** to clipboard.

---

## Architecture

```mermaid
flowchart LR
    UI["Floating Glass Toolbars & Modals (index.html / style.css)"] --> App["FlowBoardApp Controller (src/main.ts)"]
    Input["Pointer / Trackpad / Wheel / Keyboard"] --> App
    App --> Geo["Geometry & Anchor Math (core/geometry.ts)"]
    App --> History["120-Step Undo/Redo Stack (core/history.ts)"]
    App --> Storage["localStorage & .flowboard.json (core/storage.ts)"]
    App --> Templates["Diagram Templates (ui/templates.ts)"]
    App --> Renderer["HiDPI Canvas2D Renderer + Minimap (render/canvasRenderer.ts)"]
    App --> Exporter["SVG XML & PNG Raster Exporter (render/exporter.ts)"]
```

```text
src/
├── main.ts                 # App controller, pointer/wheel/keyboard handlers, dialogs, font-ready redraw
├── style.css               # Light & Dark themes, glass toolbars, responsive safe-area layout, bundled fonts
├── core/
│   ├── types.ts            # Element union types, camera, styles, preferences, color palettes
│   ├── geometry.ts         # Hit-testing, bounding boxes, anchor snapping, Bezier smoothing, wrapping
│   ├── history.ts          # Immutable snapshot Undo/Redo stack (120 states)
│   └── storage.ts          # Auto-save/restore in localStorage + .flowboard.json import/export
├── render/
│   ├── canvasRenderer.ts   # HiDPI Canvas2D renderer, adaptive grid, shadows, handles, live minimap
│   └── exporter.ts         # Clean SVG serializer + 1x/2x/3x PNG rasterizer & download helper
├── ui/
│   ├── icons.ts            # Zero-dependency inline SVG icon set
│   └── templates.ts        # Starter Canvas, Architecture, Flowchart, Kanban & Mind Map templates
└── tests/
    └── sanity.ts           # Deterministic Node tests (camera, hit-testing, anchors, undo/redo, SVG)
```

---

## Install &amp; Run

### Prerequisites
- **Node.js 18+** (includes `npm`) — [nodejs.org](https://nodejs.org/)
- **Git** — preinstalled on most Macs (via Xcode Command Line Tools) or from [git-scm.com](https://git-scm.com/)
- Any modern browser: **Safari**, **Chrome**, **Edge**, or **Firefox**

---

### macOS (MacBook Air / MacBook Pro — Apple Silicon &amp; Intel)

1. Open **Terminal** (`⌘ + Space`, type `Terminal`, press Return).
2. Clone the repository and enter the folder:
   ```bash
   git clone https://github.com/MetriSomesh/flowboard-whiteboard.git
   cd flowboard-whiteboard
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start the local dev server:
   ```bash
   npm run dev
   ```
5. Open **`http://localhost:5174`** in **Safari** or **Chrome** and start sketching!

> **MacBook Notes:**
> - Two-finger trackpad scroll **pans** naturally; **pinch-to-zoom** zooms smoothly around the cursor.
> - Keyboard shortcuts automatically adapt to **`⌘`** (`⌘Z`, `⇧⌘Z`, `⌘C`, `⌘V`, `⌘D`, `⌘A`, `⌘0`).
> - Safari-safe fallbacks are built in for `<dialog closedby="any">` light-dismiss and toolbar arrow-key navigation.

---

### Windows (Windows 10 / 11)

1. Open **PowerShell** or **Windows Terminal**.
2. Clone the repository and enter the folder:
   ```powershell
   git clone https://github.com/MetriSomesh/flowboard-whiteboard.git
   cd flowboard-whiteboard
   ```
3. Install dependencies:
   ```powershell
   npm install
   ```
4. Start the local dev server:
   ```powershell
   npm run dev
   ```
5. Open **`http://localhost:5174`** in **Chrome**, **Edge**, or **Firefox** and start sketching!

> **Windows Mouse Tip:** Click **`Wheel: Pan`** in the bottom-left bar to toggle to **`Wheel: Zoom`** for notched desktop mice (or hold `Ctrl` while scrolling anytime).

---

### Production Build, Preview &amp; Tests

```bash
# Typecheck + deterministic geometry/history/SVG sanity tests
npm run typecheck
npm test

# Build optimized static bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Controls &amp; Shortcuts

| Action | macOS | Windows |
| --- | --- | --- |
| Select / Pan | `V` / `H` (or `Space + Drag`) | `V` / `H` (or `Space + Drag`, Middle/Right-Drag) |
| Rectangle / Ellipse / Diamond | `R` / `O` / `D` | `R` / `O` / `D` |
| Sticky Note / Frame / Text | `N` / `F` / `T` | `N` / `F` / `T` |
| Arrow / Line | `A` / `L` | `A` / `L` |
| Pen / Highlighter / Eraser | `P` / `M` / `E` | `P` / `M` / `E` |
| Pan Canvas | Two-finger scroll / `Space + Drag` | `Space + Drag` or toggle `Wheel: Pan` |
| Zoom at Cursor | Pinch or `⌘ + Scroll` | `Ctrl + Scroll` or toggle `Wheel: Zoom` |
| Undo / Redo | `⌘Z` / `⇧⌘Z` | `Ctrl+Z` / `Ctrl+Y` (or `Ctrl+Shift+Z`) |
| Copy / Paste / Duplicate | `⌘C` / `⌘V` / `⌘D` | `Ctrl+C` / `Ctrl+V` / `Ctrl+D` |
| Select All / Delete | `⌘A` / `Delete` | `Ctrl+A` / `Delete` |
| Fit Content / Reset 100% | `Shift+1` / `⌘0` | `Shift+1` / `Ctrl+0` |
| Snap to Grid | `G` | `G` |
| Edit Text Inline | Double-Click / `Enter` | Double-Click / `Enter` |
| Lock Aspect / Square | Hold `Shift` | Hold `Shift` |
| Nudge Selection | Arrow keys (`Shift` = `10px`) | Arrow keys (`Shift` = `10px`) |

---

## Troubleshooting
- **`npm` not found:** Install Node.js 18+ LTS from [nodejs.org](https://nodejs.org/) and reopen your terminal.
- **Clipboard image copy blocked:** Some browsers restrict clipboard writes outside HTTPS/localhost; use **Download PNG** / **Download SVG** as a guaranteed fallback.
- **Want to back up or share a board:** Click the **Save** icon in the top-left toolbar to export a lossless `.flowboard.json` file, and **Open** to restore it on another computer.

---

## License

Built by [@MetriSomesh](https://github.com/MetriSomesh). Open for personal use, exploration, and remixing.
