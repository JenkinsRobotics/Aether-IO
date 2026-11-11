import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AetherIcon, FreeformCanvas, type FreeformItem } from "@aether/ui";
import { DiagramSvg, type Theme } from "./DiagramSvg";
import {
  TAGS, connect, deviceBox, devicesInFrame, endpointOf, nets, quickConnect, sheetBounds, snap, splitKey, type Diagram, type Side,
} from "./model";
import { dragSegment, editableRoute, middleSegment, routeAll, type P } from "./route";

type Drag =
  | { kind: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { kind: "move"; start: P; dx: number; dy: number; devices: Set<string>; frames: Set<string>; notes: Set<string>; moved: boolean }
  | { kind: "wire"; from: string; start: P; to: P }
  | { kind: "mid"; wire: string; horizontal: boolean; value: number }
  | { kind: "seg"; wire: string; index: number; points: P[]; horizontal: boolean; value: number; start: number; moved: boolean }
  | { kind: "resize"; frame: string; start: P; w: number; h: number; dw: number; dh: number };

export interface CanvasProps {
  diagram: Diagram;
  theme: Theme;
  selected: ReadonlySet<string>;
  onSelect: (ids: Set<string>) => void;
  onChange: (next: Diagram) => void;
  onDelete: () => void;
  onDropBoard: (boardId: string, at: P) => void;
  onNotice: (text: string) => void;
  showNumbers: boolean;
  animate: boolean;
  showGrid: boolean;
  arrows: boolean;
  tagFilter: ReadonlySet<string>;
  onTagFilter: (tags: Set<string>) => void;
  findings: number;
  fitSignal: number;
  /** Infinite sheets: the FreeformCanvas annotation tool ("select" hands the canvas to IO). */
  tool?: string;
  onToolChange?: (tool: string) => void;
}

export function WiringCanvas(props: CanvasProps) {
  const { diagram: d, theme: t, selected, onSelect, onChange } = props;
  const host = useRef<HTMLDivElement>(null);
  /** The visible canvas area: the measuring frame for fit and pointer maths in both modes. */
  const outer = useRef<HTMLDivElement>(null);
  const [annotationSelection, setAnnotationSelection] = useState<string[]>([]);
  const [view, setView] = useState({ x: 40, y: 40, zoom: 0.7 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ kind: "device" | "wire" | "pin"; id: string } | null>(null);
  const sheet = sheetBounds(d);
  const infinite = d.sheet.size === "infinite";

  const fit = () => {
    const el = outer.current;
    if (!el) return;
    // Fit inside the area the floating panels leave free.
    const css = getComputedStyle(el);
    const inset = (side: string) => parseFloat(css.getPropertyValue(`--aui-workspace-inset-${side}`)) || 0;
    const l = inset("left"), r = inset("right"), top = Math.max(inset("top"), parseFloat(css.getPropertyValue("--aui-studio-header-height")) || 0) + 30, b = 46;
    const w = Math.max(200, el.clientWidth - l - r), h = Math.max(150, el.clientHeight - top - b);
    const zoom = Math.min(infinite ? 1.4 : 4, Math.min(w / sheet.w, h / sheet.h) * 0.97);
    setView({ zoom, x: l + (w - sheet.w * zoom) / 2 - sheet.x * zoom, y: top + (h - sheet.h * zoom) / 2 - sheet.y * zoom });
  };
  // Fit again once the floating panels have reported their insets.
  useEffect(() => { fit(); const id = requestAnimationFrame(() => requestAnimationFrame(fit)); return () => cancelAnimationFrame(id); }, [props.fitSignal, d.sheet.size]); // eslint-disable-line react-hooks/exhaustive-deps

  const world = (clientX: number, clientY: number): P => {
    const r = outer.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.zoom, y: (clientY - r.top - view.y) / view.zoom };
  };

  useEffect(() => {
    const el = host.current;
    if (!el || infinite) return; // FreeformCanvas owns wheel pan and zoom on infinite sheets
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        if (e.ctrlKey || e.metaKey) {
          const zoom = Math.min(4, Math.max(0.15, v.zoom * Math.exp(-e.deltaY * 0.0022)));
          const px = e.clientX - r.left, py = e.clientY - r.top;
          return { zoom, x: px - ((px - v.x) / v.zoom) * zoom, y: py - ((py - v.y) / v.zoom) * zoom };
        }
        return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [infinite]);

  // The diagram as it would be if the current drag ended now.
  const preview = useMemo<Diagram>(() => {
    if (!drag) return d;
    if (drag.kind === "move" && drag.moved) {
      const dx = snap(drag.dx), dy = snap(drag.dy);
      return {
        ...d,
        devices: d.devices.map((v) => (drag.devices.has(v.id) ? { ...v, x: v.x + dx, y: v.y + dy } : v)),
        frames: d.frames.map((f) => (drag.frames.has(f.id) ? { ...f, x: f.x + dx, y: f.y + dy } : f)),
        notes: d.notes.map((n) => (drag.notes.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
      };
    }
    if (drag.kind === "mid") return { ...d, wires: d.wires.map((w) => (w.id === drag.wire ? { ...w, mid: snap(drag.value) } : w)) };
    if (drag.kind === "seg" && drag.moved)
      return { ...d, wires: d.wires.map((w) => (w.id === drag.wire ? { ...w, mid: undefined, path: dragSegment(drag.points, drag.index, snap(drag.value)) } : w)) };
    if (drag.kind === "resize")
      return { ...d, frames: d.frames.map((f) => (f.id === drag.frame ? { ...f, w: Math.max(80, snap(drag.w + drag.dw)), h: Math.max(60, snap(drag.h + drag.dh)) } : f)) };
    return d;
  }, [d, drag]);

  const focus = useMemo(() => {
    if (!hover || drag) return null;
    const wires = new Set<string>(), devices = new Set<string>();
    if (hover.kind === "device") {
      devices.add(hover.id);
      for (const w of d.wires) {
        const a = splitKey(w.from).device, b = splitKey(w.to).device;
        if (a === hover.id || b === hover.id) { wires.add(w.id); devices.add(a); devices.add(b); }
      }
    } else {
      const net = nets(d);
      const key = hover.kind === "pin" ? hover.id : d.wires.find((w) => w.id === hover.id)?.from;
      const n = key ? net.get(key) : undefined;
      if (n === undefined) return hover.kind === "pin" ? { wires, devices: new Set([splitKey(hover.id).device]) } : null;
      for (const w of d.wires) if (net.get(w.from) === n) { wires.add(w.id); devices.add(splitKey(w.from).device); devices.add(splitKey(w.to).device); }
    }
    return { wires, devices };
  }, [hover, drag, d]);

  const target = (e: { target: EventTarget | null }) => {
    const el = e.target as Element;
    const pin = el.closest?.("[data-pin]")?.getAttribute("data-pin");
    if (pin) return { kind: "pin" as const, id: pin };
    const handle = el.closest?.("[data-handle]")?.getAttribute("data-handle");
    if (handle) return { kind: "handle" as const, id: handle };
    const device = el.closest?.("[data-device]")?.getAttribute("data-device");
    if (device) return { kind: "device" as const, id: device };
    const note = el.closest?.("[data-note]")?.getAttribute("data-note");
    if (note) return { kind: "note" as const, id: note };
    const wire = el.closest?.("[data-wire]")?.getAttribute("data-wire");
    if (wire) return { kind: "wire" as const, id: wire };
    const frame = (el as Element).getAttribute?.("data-frame");
    if (frame && el.tagName === "rect" && (el as SVGRectElement).getAttribute("fill") === "transparent") return { kind: "frame" as const, id: frame };
    return null;
  };

  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    host.current!.focus({ preventScroll: true }); // the layer sits in a scaled world; never scroll it into view
    const hit = e.button === 1 ? null : target(e);
    const p = world(e.clientX, e.clientY);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (!hit) {
      if (!e.shiftKey) onSelect(new Set());
      setDrag({ kind: "pan", sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y });
      return;
    }
    if (hit.kind === "pin") {
      const at = endpointOf(d, hit.id)!;
      setDrag({ kind: "wire", from: hit.id, start: { x: at.x, y: at.y }, to: p });
      return;
    }
    // Press on a run of a wire (or its handle) to drag that run sideways; a plain click selects.
    const grabSegment = (id: string, index?: number) => {
      const pts = editableRoute(d, id);
      let best = index ?? -1, bestD = Infinity;
      if (index === undefined) for (let i = 1; i < pts.length - 2; i++) {
        const a = pts[i], b = pts[i + 1], t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (((b.x - a.x) ** 2 + (b.y - a.y) ** 2) || 1)));
        const dist = Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
        if (dist < bestD) { bestD = dist; best = i; }
      }
      if (best < 1 || best > pts.length - 3) return false;
      const horizontal = pts[best].y === pts[best + 1].y, value = horizontal ? pts[best].y : pts[best].x;
      setDrag({ kind: "seg", wire: id, index: best, points: pts, horizontal, value, start: horizontal ? p.y : p.x, moved: false });
      return true;
    };
    if (hit.kind === "handle") {
      const [type, id, side] = hit.id.split(":");
      if (type === "seg") { onSelect(new Set([id])); grabSegment(id, Number(side)); return; }
      if (type === "quick") {
        const r = quickConnect(d, id, side as Side);
        if (r) { onChange(r.diagram); onSelect(new Set([r.id])); props.onNotice("Added and connected. Use the arrows again to keep building the flow."); }
        return;
      }
      if (type === "mid") {
        const pts = routeAll(d).find((r) => r.id === id)?.points ?? [];
        const seg = middleSegment(pts);
        if (!seg) return;
        const horizontal = pts[seg[0]].x === pts[seg[1]].x; // vertical run moves horizontally
        setDrag({ kind: "mid", wire: id, horizontal, value: horizontal ? pts[seg[0]].x : pts[seg[0]].y });
      } else {
        const f = d.frames.find((x) => x.id === id)!;
        setDrag({ kind: "resize", frame: id, start: p, w: f.w, h: f.h, dw: 0, dh: 0 });
      }
      return;
    }
    if (hit.kind === "wire") {
      onSelect(e.shiftKey ? toggle(selected, hit.id) : new Set([hit.id]));
      if (!e.shiftKey && !(d.wires.find((w) => w.id === hit.id)?.reference && d.sheet.jumps)) grabSegment(hit.id);
      return;
    }
    // device, frame or note: select, then drag the whole selection.
    let sel = new Set(selected);
    if (e.shiftKey) sel = toggle(selected, hit.id);
    else if (!selected.has(hit.id)) sel = new Set([hit.id]);
    onSelect(sel);
    const devices = new Set(d.devices.filter((v) => sel.has(v.id)).map((v) => v.id));
    const frames = new Set(d.frames.filter((f) => sel.has(f.id)).map((f) => f.id));
    for (const f of d.frames) if (frames.has(f.id)) for (const id of devicesInFrame(d, f)) devices.add(id);
    const notes = new Set(d.notes.filter((n) => sel.has(n.id)).map((n) => n.id));
    for (const f of d.frames) if (frames.has(f.id)) for (const n of d.notes) if (n.x >= f.x && n.x <= f.x + f.w && n.y >= f.y && n.y <= f.y + f.h) notes.add(n.id);
    setDrag({ kind: "move", start: p, dx: 0, dy: 0, devices, frames, notes, moved: false });
  };

  const move = (e: ReactPointerEvent) => {
    if (!drag) {
      const hit = target(e);
      const next = hit && (hit.kind === "device" || hit.kind === "wire" || hit.kind === "pin") ? { kind: hit.kind, id: hit.id } : null;
      if (next?.id !== hover?.id) setHover(next);
      return;
    }
    if (drag.kind === "pan") { setView((v) => ({ ...v, x: drag.ox + e.clientX - drag.sx, y: drag.oy + e.clientY - drag.sy })); return; }
    const p = world(e.clientX, e.clientY);
    if (drag.kind === "wire") setDrag({ ...drag, to: p });
    else if (drag.kind === "move") {
      const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      setDrag({ ...drag, dx, dy, moved: drag.moved || Math.hypot(dx, dy) > 3 / view.zoom });
    } else if (drag.kind === "mid") setDrag({ ...drag, value: drag.horizontal ? p.x : p.y });
    else if (drag.kind === "seg") {
      const at = drag.horizontal ? p.y : p.x;
      const base = drag.horizontal ? drag.points[drag.index].y : drag.points[drag.index].x;
      setDrag({ ...drag, value: base + at - drag.start, moved: drag.moved || Math.abs(at - drag.start) > 3 / view.zoom });
    }
    else if (drag.kind === "resize") setDrag({ ...drag, dw: p.x - drag.start.x, dh: p.y - drag.start.y });
  };

  const up = (e: ReactPointerEvent) => {
    const current = drag;
    setDrag(null);
    if (!current || current.kind === "pan") return;
    if (current.kind === "wire") {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const to = el?.closest("[data-pin]")?.getAttribute("data-pin");
      if (to && to !== current.from) {
        const next = connect(d, current.from, to);
        if (next === d) props.onNotice("Those pins are already wired together.");
        else { onChange(next); onSelect(new Set([next.wires.at(-1)!.id])); props.onNotice("Wire added. Drag its middle handle to re-route; it follows its devices."); }
      }
      return;
    }
    if ((current.kind === "move" || current.kind === "seg") && !current.moved) return;
    if (preview !== d) onChange(preview);
  };

  const keyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && selected.size) { e.preventDefault(); props.onDelete(); }
    else if (e.key === "Escape") { setDrag(null); onSelect(new Set()); }
    else if (e.key.startsWith("Arrow") && selected.size) {
      e.preventDefault();
      const step = e.shiftKey ? 20 : 5;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      onChange({
        ...d,
        devices: d.devices.map((v) => (selected.has(v.id) ? { ...v, x: v.x + dx, y: v.y + dy } : v)),
        notes: d.notes.map((n) => (selected.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
        frames: d.frames.map((f) => (selected.has(f.id) ? { ...f, x: f.x + dx, y: f.y + dy } : f)),
      });
    } else if (e.key === "f" && !e.metaKey && !e.ctrlKey) fit();
  };

  // A handle on every run of the one selected wire that can move (not the pin stubs).
  const selWire = selected.size === 1 ? preview.wires.find((w) => selected.has(w.id) && !(w.reference && d.sheet.jumps)) : undefined;
  const handles: { i: number; x: number; y: number; horizontal: boolean }[] = [];
  if (selWire) {
    const pts = editableRoute(preview, selWire.id);
    for (let i = 1; i < pts.length - 2; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) >= 14) handles.push({ i, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, horizontal: a.y === b.y });
    }
  }

  // Quick-connect arrows around the one selected device (Freeform style).
  const selDevice = selected.size === 1 && !drag ? preview.devices.find((v) => selected.has(v.id)) : undefined;
  const selBox = selDevice ? deviceBox(preview, selDevice) : null;
  const quick = selBox ? ([
    ["top", selBox.x + selBox.w / 2, selBox.y - 26],
    ["right", selBox.x + selBox.w + selBox.reach + 26, selBox.y + selBox.h / 2],
    ["bottom", selBox.x + selBox.w / 2, selBox.y + selBox.h + 30],
    ["left", selBox.x - selBox.reach - 26, selBox.y + selBox.h / 2],
  ] as const) : [];
  const rot: Record<Side, number> = { right: 0, bottom: 90, left: 180, top: 270 };

  const draftFrom = drag?.kind === "wire" ? drag.start : null;
  const counts = `${d.devices.length} devices · ${d.wires.length} wires`;
  const drawing = (
    <DiagramSvg diagram={preview} theme={t}
      view={{ selected, focus, tagFilter: props.tagFilter, showNumbers: props.showNumbers, animate: props.animate, grid: props.showGrid, arrows: props.arrows, interactive: true, draft: draftFrom && drag?.kind === "wire" ? { from: draftFrom, to: drag.to } : null }}>
      {quick.map(([side, x, y]) => (
        <g key={side} data-handle={`quick:${selDevice!.id}:${side}`} transform={`translate(${x} ${y}) rotate(${rot[side]})`} style={{ cursor: "pointer" }}>
          <circle r={9} fill={t.card} stroke={t.accent} strokeWidth={1.2} opacity={0.95} />
          <path d="M-4 0H4M1 -3L4 0L1 3" fill="none" stroke={t.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          <title>{`Add a connected ${side === "top" ? "node above" : side === "bottom" ? "node below" : `node to the ${side}`}`}</title>
        </g>
      ))}
      {handles.map((h) => (
        <rect key={h.i} data-handle={`seg:${selWire!.id}:${h.i}`} x={h.x - (h.horizontal ? 7 : 3.5)} y={h.y - (h.horizontal ? 3.5 : 7)} width={h.horizontal ? 14 : 7} height={h.horizontal ? 7 : 14} rx={2}
          fill={t.accent} stroke={t.bg} strokeWidth={1.2} style={{ cursor: h.horizontal ? "ns-resize" : "ew-resize" }}><title>Drag to move this run of the wire</title></rect>
      ))}
    </DiagramSvg>
  );
  const pointer = {
    onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerLeave: () => !drag && setHover(null), onKeyDown: keyDown,
    "data-dragging": drag?.kind ?? undefined,
  };
  const dropping = {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("application/x-aether-board")) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { const id = e.dataTransfer.getData("application/x-aether-board"); if (id) { e.preventDefault(); props.onDropBoard(id, world(e.clientX, e.clientY)); } },
  };
  const legend = (
    <span className="io-wiring-legend" role="group" aria-label="Wire tags: select to show only those wires">
      {TAGS.map((tag) => {
        const on = props.tagFilter.has(tag.id);
        const n = d.wires.filter((w) => w.tags.includes(tag.id)).length;
        return (
          <button key={tag.id} type="button" aria-pressed={on} disabled={!n && !on} onClick={() => props.onTagFilter(toggle(props.tagFilter, tag.id))} title={`Show only ${tag.label.toLowerCase()} wires`}>
            <i style={{ background: tag.color }} />{tag.label}<small>{n}</small>
          </button>
        );
      })}
      <span className="io-wiring-legend-note">┄ dotted: planned</span>
    </span>
  );
  const top = (
    <div className="io-wiring-hud io-wiring-hud-top">
      <span className="io-wiring-badge">{d.sheet.title.title || "Wire diagram"}{d.sheet.title.drawing ? ` · ${d.sheet.title.drawing}` : ""}</span>
      {infinite && legend}
      <span className="io-wiring-badge" data-tone={props.findings ? "warn" : "ok"}>{props.findings ? `${props.findings} to review` : "No issues found"}</span>
    </div>
  );

  // Infinite sheets: the shared Aether UI FreeformCanvas owns the camera, grid, zoom controls and
  // annotations; IO's drawing and interactions are its host layer, in the same world coordinates.
  if (infinite) return (
    <div ref={outer} className="io-wiring io-wiring-freeform" style={{ ["--io-sheet-bg" as string]: t.bg, ["--io-sheet-dot" as string]: t.gridColor }} {...dropping}
      // The canvas never scrolls (the camera moves instead); undo any scroll a focus or drop causes.
      onScrollCapture={(e) => { const el = e.target as HTMLElement; if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } }}>
      <FreeformCanvas aria-label="System diagram canvas. Drag from a pin to another pin to connect; drag devices to move them. Annotation tools are in the ribbon."
        items={(d.annotations ?? []) as FreeformItem[]} onChange={(items) => onChange({ ...d, annotations: items as Diagram["annotations"] })}
        camera={view} onCameraChange={setView}
        selection={annotationSelection} onSelectionChange={(ids) => { setAnnotationSelection(ids); if (ids.length) onSelect(new Set()); }}
        tools={[]} tool={props.tool ?? "select"} onToolChange={props.onToolChange}
        contentBounds={{ x: sheet.x, y: sheet.y, width: sheet.w, height: sheet.h }}
        layer={
          <div ref={host} className="io-wiring-layer" tabIndex={0} {...pointer}>
            <div className="io-wiring-catch" aria-hidden />
            {drawing}
          </div>
        } />
      {top}
    </div>
  );
  return (
    <div ref={outer} className="io-wiring" style={{ background: t.bg }}>
      <div ref={host} className="io-wiring-host" tabIndex={0} aria-label="Wiring diagram canvas. Drag from a pin to another pin to wire them. Drag devices to move them; wires follow."
        {...pointer} {...dropping}>
        <div className="io-wiring-sheet" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>{drawing}</div>
      </div>
      {top}
      <div className="io-wiring-hud io-wiring-hud-bottom">
        <span className="io-wiring-zoom">
          <button type="button" aria-label="Zoom out" onClick={() => setView((v) => zoomAt(v, 1 / 1.2, outer.current!))}><AetherIcon name="minus" /></button>
          <button type="button" aria-label="Fit sheet" onClick={fit}>{Math.round(view.zoom * 100)}%</button>
          <button type="button" aria-label="Zoom in" onClick={() => setView((v) => zoomAt(v, 1.2, outer.current!))}><AetherIcon name="plus" /></button>
        </span>
        {legend}
        <span className="io-wiring-count">{counts}</span>
      </div>
    </div>
  );
}

function toggle(set: ReadonlySet<string>, id: string) {
  const next = new Set(set);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}
function zoomAt(v: { x: number; y: number; zoom: number }, factor: number, el: HTMLElement) {
  const zoom = Math.min(4, Math.max(0.15, v.zoom * factor));
  const px = el.clientWidth / 2, py = el.clientHeight / 2;
  return { zoom, x: px - ((px - v.x) / v.zoom) * zoom, y: py - ((py - v.y) / v.zoom) * zoom };
}
