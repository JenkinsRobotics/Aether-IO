// Pure vector drawing of a wiring diagram. The live canvas and every export use it,
// so what prints is exactly what is on screen (in the chosen theme).
import { Fragment, type ReactNode } from "react";
import {
  SHEETS, STUB, TAGS, WIRE_COLORS, describePin, deviceShape, endpointOf, labelNet, nets, pinPoint, sheetBounds, splitKey, viewOf, wireNumber,
  type BoardDef, type Device, type Diagram, type LineKind, type PinType, type Shape, type SymbolKind, type Glyph, type Wire,
} from "./model";
import { hops, labelPoint, routeAll, wirePath, type P } from "./route";

export interface Theme {
  id: string; label: string;
  bg: string; grid: "dots" | "lines" | "none"; gridColor: string;
  sheet: string | null; sheetStroke: string;
  card: string; cardHead: string; cardStroke: string;
  ink: string; text: string; subtext: string;
  /** Colour wires by tag (node-graph look) instead of by physical wire colour. */
  tagColors: boolean; radius: number; accent: string;
}
export const THEMES: Theme[] = [
  { id: "grid", label: "Node grid", bg: "#0e131a", grid: "dots", gridColor: "#2b3542", sheet: null, sheetStroke: "#2a3644",
    card: "#161d26", cardHead: "#1b2430", cardStroke: "#2d3a49", ink: "#c3cedb", text: "#e7eef6", subtext: "#8797a9", tagColors: true, radius: 10, accent: "#4ea1ff" },
  { id: "grid-light", label: "Node grid light", bg: "#f3f5f8", grid: "dots", gridColor: "#ccd4de", sheet: null, sheetStroke: "#cfd7e1",
    card: "#ffffff", cardHead: "#f4f6f9", cardStroke: "#c8d1dc", ink: "#3b4654", text: "#141a22", subtext: "#5d6b7c", tagColors: true, radius: 10, accent: "#1f6feb" },
  { id: "paper", label: "Paper", bg: "#d9d6cf", grid: "none", gridColor: "#e6e3dc", sheet: "#ffffff", sheetStroke: "#111111",
    card: "#ffffff", cardHead: "#ffffff", cardStroke: "#111111", ink: "#111111", text: "#111111", subtext: "#444444", tagColors: false, radius: 0, accent: "#1f6feb" },
  { id: "blueprint", label: "Blueprint", bg: "#0f2f57", grid: "lines", gridColor: "#1d4675", sheet: null, sheetStroke: "#cfe3ff",
    card: "#123866", cardHead: "#123866", cardStroke: "#dbe9ff", ink: "#e8f1ff", text: "#f2f7ff", subtext: "#a9c4e8", tagColors: false, radius: 0, accent: "#ffd166" },
];
export const theme = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

export const tagColor = (tag?: string) => TAGS.find((t) => t.id === tag)?.color;
export function wireStroke(t: Theme, tags: string[], color?: string) {
  if (t.tagColors) return tagColor(TAGS.map((x) => x.id).find((id) => tags.includes(id))) ?? t.ink;
  return WIRE_COLORS.find((c) => c.id === color)?.hex ?? t.ink;
}
const PIN_COLORS: Record<PinType, string> = Object.fromEntries(TAGS.map((t) => [t.id, t.color])) as Record<PinType, string>;

export interface DiagramView {
  selected?: ReadonlySet<string>;
  /** When set, everything outside it is dimmed (hover isolation, like the Jaeger flow view). */
  focus?: { wires: ReadonlySet<string>; devices: ReadonlySet<string> } | null;
  /** When set, wires without one of these tags are dimmed. */
  tagFilter?: ReadonlySet<string> | null;
  showNumbers?: boolean;
  animate?: boolean;
  /** Background grid (dots or lines, per theme). Default on. */
  grid?: boolean;
  /** Flow arrows on every line, not just the ones marked with an arrow. */
  arrows?: boolean;
  interactive?: boolean;
  draft?: { from: P; to: P } | null;
}

/** Reference (break) wires grouped per pin, so a shared rail gets one labelled stub. */
function referenceStubs(d: Diagram) {
  const by = new Map<string, { key: string; wires: string[]; others: string[] }>();
  if (!d.sheet.jumps) return [];
  for (const w of d.wires) if (w.reference) for (const [here, there] of [[w.from, w.to], [w.to, w.from]]) {
    const e = by.get(here) ?? { key: here, wires: [], others: [] };
    e.wires.push(w.id); e.others.push(there);
    by.set(here, e);
  }
  return [...by.values()];
}

const FONT = "Inter, 'Helvetica Neue', Arial, sans-serif";

export function DiagramSvg({ diagram: d, theme: t, view = {}, width, height, children, bare, viewBox }: {
  diagram: Diagram; theme: Theme; view?: DiagramView; width?: number | string; height?: number | string; children?: ReactNode;
  /** No paper, grid or title block: for thumbnails and previews. */
  bare?: boolean; viewBox?: string;
}) {
  const sheet = sheetBounds(d);
  const infinite = d.sheet.size === "infinite";
  const routes = routeAll(d);
  const hopMap = hops(routes, t.radius);
  const netOf = nets(d);
  const wireById = new Map(d.wires.map((w) => [w.id, w]));
  const dimWire = (id: string) => {
    const w = wireById.get(id)!;
    if (view.focus && !view.focus.wires.has(id)) return true;
    if (view.tagFilter?.size && !w.tags.some((x) => view.tagFilter!.has(x))) return true;
    return false;
  };
  const dimDevice = (id: string) => !!view.focus && !view.focus.devices.has(id);
  const connected = new Set(netOf.keys());
  // Junction dots: where two or more wires leave one pin they split at the stub end.
  const fan = new Map<string, number>();
  for (const w of d.wires) for (const k of [w.from, w.to]) fan.set(k, (fan.get(k) ?? 0) + 1);

  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={width ?? sheet.w} height={height ?? sheet.h}
      viewBox={viewBox ?? `${sheet.x} ${sheet.y} ${sheet.w} ${sheet.h}`} fontFamily={FONT}
      // An infinite canvas starts wherever the drawing does; shift the box so sheet coordinates stay put.
      style={{ display: "block", overflow: "visible", ...(infinite && !width ? { transform: `translate(${sheet.x}px, ${sheet.y}px)` } : {}) }}>
      <defs>
        <pattern id="io-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill={t.gridColor} /></pattern>
        <pattern id="io-lines" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke={t.gridColor} strokeWidth="0.6" /></pattern>
        <marker id="io-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={t.ink} /></marker>
      </defs>
      {!bare && !infinite && <>
        <rect x={0} y={0} width={sheet.w} height={sheet.h} fill={t.sheet ?? t.bg} />
        {t.grid !== "none" && view.grid !== false && <rect x={0} y={0} width={sheet.w} height={sheet.h} fill={`url(#io-${t.grid})`} />}
        <SheetFrame d={d} t={t} />
      </>}
      {/* An exported infinite canvas still gets a background (the live canvas paints its own grid). */}
      {!bare && infinite && !view.interactive && <rect x={sheet.x} y={sheet.y} width={sheet.w} height={sheet.h} fill={t.sheet ?? t.bg} />}

      {d.frames.map((f) => (
        <g key={f.id} data-frame={f.id}>
          <rect x={f.x} y={f.y} width={f.w} height={f.h} fill="none" stroke={view.selected?.has(f.id) ? t.accent : t.ink}
            strokeWidth={1.4} strokeDasharray="6 5" rx={t.radius ? 8 : 0} />
          <text x={f.x + 10} y={f.y + 20} fontSize={13} letterSpacing={1} fill={t.text}>{f.label}</text>
          {view.interactive && <rect data-frame={f.id} x={f.x} y={f.y} width={f.w} height={28} fill="transparent" style={{ cursor: "move" }} />}
          {view.interactive && view.selected?.has(f.id) &&
            <rect data-handle={`frame:${f.id}`} x={f.x + f.w - 6} y={f.y + f.h - 6} width={12} height={12} fill={t.accent} style={{ cursor: "nwse-resize" }} />}
        </g>
      ))}

      {routes.map((r) => {
        const w = wireById.get(r.id)!;
        const color = wireStroke(t, w.tags, w.color);
        const path = wirePath(r.points, hopMap.get(r.id), t.radius);
        const selected = view.selected?.has(r.id);
        const label = labelPoint(r.points);
        return (
          <g key={r.id} opacity={dimWire(r.id) ? 0.14 : 1} data-wire={r.id}>
            {selected && <path d={path} fill="none" stroke={t.accent} strokeWidth={6} strokeOpacity={0.35} strokeLinecap="round" strokeLinejoin="round" />}
            <path d={path} fill="none" stroke={color} strokeWidth={lineWidth(t, w)}
              strokeDasharray={w.planned ? "2 4" : LINE_DASH[w.line ?? ""]} strokeLinecap="round" strokeLinejoin="round" />
            <LineMarks points={r.points} kind={w.line} color={color} bg={t.sheet ?? t.bg} />
            {(w.arrow || view.arrows) && <FlowArrow points={r.points} color={color} size={w.line === "process" ? 7 : 5.5} />}
            {view.animate && !w.planned && <path className="io-wire-signal" d={path} fill="none" stroke={color} strokeWidth={t.tagColors ? 2.6 : 2} strokeDasharray="5 13" strokeLinecap="round" />}
            {t.tagColors && <>
              <circle cx={r.points[0].x} cy={r.points[0].y} r={3.2} fill={color} />
              <circle cx={r.points.at(-1)!.x} cy={r.points.at(-1)!.y} r={3.2} fill={color} />
            </>}
            {view.showNumbers && (
              <g transform={`translate(${label.x} ${label.y})${label.vertical ? " rotate(-90)" : ""}`}>
                <rect x={-12} y={-15} width={24} height={11} fill={t.sheet ?? t.bg} opacity={0.9} />
                <text y={-6.5} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{wireNumber(d, r.id)}</text>
              </g>
            )}
            {view.interactive && <path d={path} fill="none" stroke="transparent" strokeWidth={10} data-wire={r.id} style={{ cursor: "pointer" }} />}
          </g>
        );
      })}

      {referenceStubs(d).map(({ key, wires: ids, others }) => {
        const p = endpointOf(d, key);
        if (!p) return null;
        const first = wireById.get(ids[0])!;
        const dir = p.side === "left" ? -1 : p.side === "right" ? 1 : 0;
        const vert = p.side === "top" ? -1 : p.side === "bottom" ? 1 : 0;
        const len = STUB + 34;
        const end = { x: p.x + dir * len, y: p.y + vert * len };
        const color = wireStroke(t, first.tags, first.color);
        const text = others.length === 1 ? describePin(d, others[0]) : [...new Set(others.map((k) => d.devices.find((v) => v.id === splitKey(k).device)?.tag ?? "?"))].join(", ");
        const dim = ids.every(dimWire);
        return (
          <g key={key} opacity={dim ? 0.14 : 1} data-wire={ids[0]}>
            {ids.some((id) => view.selected?.has(id)) && <path d={`M${p.x} ${p.y}L${end.x} ${end.y}`} stroke={t.accent} strokeWidth={6} strokeOpacity={0.35} />}
            <path d={`M${p.x} ${p.y}L${end.x} ${end.y}`} stroke={color} strokeWidth={t.tagColors ? 2 : 1.4} markerEnd="url(#io-arrow)" fill="none" strokeDasharray={first.planned ? "2 4" : undefined} />
            {/* Break mark: the wire continues elsewhere. */}
            <path d={dir ? `M${p.x + dir * (STUB + 8)} ${p.y - 5}l${dir * 4} 10l${dir * 4} -10` : `M${p.x - 5} ${p.y + vert * (STUB + 8)}l10 ${vert * 4}l-10 ${vert * 4}`} stroke={color} strokeWidth={1.2} fill="none" />
            <text x={end.x + dir * 4} y={end.y + (vert ? vert * 12 : 3.5)} fontSize={9.5} fill={t.text}
              textAnchor={dir < 0 ? "end" : dir > 0 ? "start" : "middle"}>{text}</text>
            {view.interactive && <path d={`M${p.x} ${p.y}L${end.x} ${end.y}`} stroke="transparent" strokeWidth={10} data-wire={ids[0]} style={{ cursor: "pointer" }} />}
          </g>
        );
      })}

      {[...fan].filter(([, n]) => n > 1).map(([k]) => {
        const p = endpointOf(d, k);
        if (!p) return null;
        const o = { left: [-STUB, 0], right: [STUB, 0], top: [0, -STUB], bottom: [0, STUB] }[p.side];
        return <circle key={k} cx={p.x + o[0]} cy={p.y + o[1]} r={3} fill={t.ink} />;
      })}

      {d.devices.map((v) => {
        const b = d.boards[v.board];
        if (!b) return null;
        return (
          <g key={v.id} opacity={dimDevice(v.id) ? 0.35 : 1}>
            {b.style === "symbol"
              ? <SymbolDevice v={v} b={b} t={t} selected={!!view.selected?.has(v.id)} interactive={view.interactive} connected={connected} />
              : <BlockDevice v={v} b={b} t={t} shape={deviceShape(b, viewOf(d, v))} selected={!!view.selected?.has(v.id)} interactive={view.interactive} connected={connected} />}
          </g>
        );
      })}

      {d.notes.map((n) => (
        <text key={n.id} data-note={n.id} x={n.x} y={n.y} fontSize={n.size} fill={view.selected?.has(n.id) ? t.accent : t.text}
          style={view.interactive ? { cursor: "move" } : undefined}>
          {n.text.split("\n").map((line, i) => <tspan key={i} x={n.x} dy={i ? n.size * 1.2 : 0}>{line}</tspan>)}
        </text>
      ))}

      {/* Freeform annotations: the live canvas draws its own; prints and thumbnails draw them here. */}
      {!view.interactive && d.annotations?.length ? <Annotations items={d.annotations} t={t} /> : null}
      {view.draft && <path d={`M${view.draft.from.x} ${view.draft.from.y}L${view.draft.to.x} ${view.draft.from.y}L${view.draft.to.x} ${view.draft.to.y}`}
        fill="none" stroke={t.accent} strokeWidth={1.6} strokeDasharray="4 4" />}
      {children}
    </svg>
  );
}

function SheetFrame({ d, t }: { d: Diagram; t: Theme }) {
  const s = SHEETS[d.sheet.size], m = 16, h = 64, y = s.h - m - h, w = s.w - 2 * m;
  const tb = d.sheet.title;
  const stroke = t.sheet ? t.sheetStroke : t.sheetStroke;
  // Columns, as on the RBC and Jenkins Robotics prints.
  const cols: [number, string, string][] = [
    [0.34, "Title", tb.title], [0.12, "Drawing no.", tb.drawing], [0.07, "Rev", tb.revision],
    [0.12, "Designed by", tb.designedBy], [0.12, "Approved by", tb.approvedBy], [0.1, "Date", tb.date], [0.08, "Sheet", tb.sheet],
  ];
  let x = m + w * 0.15;
  return (
    <g>
      <rect x={m} y={m} width={w} height={s.h - 2 * m} fill="none" stroke={stroke} strokeWidth={1.6} rx={t.radius ? 12 : 0} />
      <line x1={m} x2={m + w} y1={y} y2={y} stroke={stroke} strokeWidth={1.2} />
      <text x={m + w * 0.075} y={y + h / 2 + 7} fontSize={Math.min(22, (w * 0.14) / (0.62 * Math.max(4, (tb.company || "COMPANY").length)))} fontWeight={700} textAnchor="middle" fill={t.text}>{tb.company || "COMPANY"}</text>
      {cols.map(([frac, label, value]) => {
        const cx = x, cw = w * frac;
        x += cw;
        return (
          <Fragment key={label}>
            <line x1={cx} x2={cx} y1={y} y2={y + h} stroke={stroke} strokeWidth={1} />
            <text x={cx + 6} y={y + 13} fontSize={8} fill={t.subtext} letterSpacing={0.6}>{label.toUpperCase()}</text>
            <text x={cx + 6} y={y + 40} fontSize={label === "Title" ? 16 : 11.5} fontWeight={label === "Title" ? 600 : 400} fill={t.text}>{value}</text>
          </Fragment>
        );
      })}
    </g>
  );
}

function BlockDevice({ v, b, t, shape: s, selected, interactive, connected }: { v: Device; b: BoardDef; t: Theme; shape: Shape; selected: boolean; interactive?: boolean; connected: Set<string> }) {
  const node = t.tagColors;
  const title = v.title || b.name;
  const r = t.radius ? (s.view === "compact" ? 6 : 8) : 0;
  const pins = b.pins.map((p) => ({ p, at: pinPoint(v, b, p.id, s.view)!, key: `${v.id}:${p.id}` }));
  const hit = (key: string, at: { x: number; y: number }, label: string) =>
    interactive && <circle data-pin={key} cx={at.x} cy={at.y} r={8} fill="transparent" style={{ cursor: "crosshair" }}><title>{`${v.tag} ${label} — drag to wire`}</title></circle>;

  if (s.view === "pinout") {
    // Board drawing: PCB, module and USB, header holes on the edges, function chips outside.
    const pcb = node ? "#1d232b" : t.sheet ? "#24292f" : "#0b2545";
    const silk = "#e9eef3";
    return (
      <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
        <rect x={v.x} y={v.y} width={s.w} height={s.h} rx={10} fill={pcb} stroke={selected ? t.accent : "#0d1014"} strokeWidth={selected ? 2.4 : 1.2} />
        <rect x={v.x + s.w * 0.16} y={v.y + 10} width={s.w * 0.68} height={50} rx={3} fill="#c5ccd4" stroke="#8b949e" />
        <rect x={v.x + s.w * 0.22} y={v.y + 16} width={s.w * 0.56} height={20} rx={2} fill="#9aa3ad" />
        <text x={v.x + s.w / 2} y={v.y + 50} fontSize={8} textAnchor="middle" fill="#2b3137" fontWeight={700}>{b.partNumber ?? "MODULE"}</text>
        <rect x={v.x + s.w / 2 - 16} y={v.y + s.h - 26} width={32} height={26} rx={2} fill="#b8c0c8" stroke="#8b949e" />
        <text x={v.x + s.w / 2} y={v.y + s.h - 40} fontSize={9.5} textAnchor="middle" fill={silk} fontWeight={700}>{clip(title, s.w / 6.2)}</text>
        <text x={v.x + s.w / 2} y={v.y + s.h - 30} fontSize={8} textAnchor="middle" fill="#9aa5b1">{v.tag}</text>
        {pins.map(({ p, at, key }) => {
          const color = p.type ? PIN_COLORS[p.type] : "#8a96a3";
          const out = p.side === "left" ? -1 : p.side === "right" ? 1 : 0;
          const hole = { x: at.edge.x - out * 9, y: at.y };
          const live = connected.has(key);
          if (!out) return <g key={p.id}><circle cx={at.edge.x} cy={at.edge.y} r={3.5} fill="#d9b86c" />{hit(key, at, p.label)}</g>;
          const chipW = s.reach - 30, numW = 22;
          const chipX = out < 0 ? at.x : at.edge.x + 6 + numW;
          const numX = out < 0 ? at.edge.x - 6 - numW : at.edge.x + 4;
          return (
            <g key={p.id}>
              <circle cx={hole.x} cy={hole.y} r={4} fill="#d9b86c" stroke="#7a6430" strokeWidth={0.8} />
              <circle cx={hole.x} cy={hole.y} r={1.6} fill={pcb} />
              <text x={at.edge.x - out * 18} y={at.y + 3} fontSize={7} textAnchor={out < 0 ? "start" : "end"} fill={silk}>{p.label.split(" ")[0]}</text>
              {p.number && <><rect x={numX} y={at.y - 7} width={numW} height={14} rx={3} fill="#3a4350" /><text x={numX + numW / 2} y={at.y + 3.2} fontSize={8} textAnchor="middle" fill="#fff">{p.number}</text></>}
              <rect x={chipX} y={at.y - 7.5} width={chipW} height={15} rx={4} fill={color} opacity={live ? 1 : 0.8} />
              <text x={chipX + chipW / 2} y={at.y + 3.4} fontSize={8.5} fontWeight={600} textAnchor="middle" fill="#0d1014">{clip(p.label, chipW / 5.4)}</text>
              {hit(key, at, p.label)}
            </g>
          );
        })}
        {v.note && <text x={v.x + s.w / 2} y={v.y + s.h + 14} fontSize={9} textAnchor="middle" fill={t.subtext}>{v.note}</text>}
      </g>
    );
  }

  if (s.view === "schematic") {
    // Schematic symbol: reference and value above, pin stubs with numbers outside, names inside.
    const ink = t.tagColors ? t.ink : t.cardStroke;
    return (
      <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
        <text x={v.x + s.w / 2} y={v.y - 22} fontSize={11} textAnchor="middle" fill={t.text}>{v.tag}</text>
        <text x={v.x + s.w / 2} y={v.y - 8} fontSize={11} textAnchor="middle" fill={t.text}>{clip(v.value || title, s.w / 6)}</text>
        <rect x={v.x} y={v.y} width={s.w} height={s.h} fill={t.tagColors ? t.card : t.sheet ? "#fffbe9" : t.card} stroke={selected ? t.accent : ink} strokeWidth={selected ? 2.2 : 1.4} />
        {pins.map(({ p, at, key }) => {
          const out = p.side === "left" ? -1 : p.side === "right" ? 1 : 0;
          const anchor = out < 0 ? "start" : out > 0 ? "end" : "middle";
          return (
            <g key={p.id}>
              <line x1={at.edge.x} y1={at.edge.y} x2={at.x} y2={at.y} stroke={ink} strokeWidth={1.2} />
              <circle cx={at.x} cy={at.y} r={2} fill="none" stroke={ink} strokeWidth={1} />
              {p.number && <text x={(at.edge.x + at.x) / 2} y={out ? at.y - 3.5 : at.y} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{p.number}</text>}
              <text x={out ? at.edge.x - out * 6 : at.x} y={out ? at.y + 3.4 : p.side === "top" ? at.edge.y + 14 : at.edge.y - 6} fontSize={s.font} textAnchor={anchor} fill={t.text}>{p.label}</text>
              {hit(key, at, `${p.number ?? ""} ${p.label}`)}
            </g>
          );
        })}
        {v.note && <text x={v.x} y={v.y + s.h + 14} fontSize={9} fill={t.subtext}>{v.note}</text>}
      </g>
    );
  }

  // Block and compact: the titled card.
  const compact = s.view === "compact";
  return (
    <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
      <rect x={v.x} y={v.y} width={s.w} height={s.h} rx={r} fill={t.card} stroke={selected ? t.accent : t.cardStroke} strokeWidth={selected ? 2 : node ? 1 : 1.4} />
      {node ? (
        <>
          <path d={`M${v.x + r} ${v.y + 0.5}H${v.x + s.w - r}A${r} ${r} 0 0 1 ${v.x + s.w - 0.5} ${v.y + r}V${v.y + s.header}H${v.x + 0.5}V${v.y + r}A${r} ${r} 0 0 1 ${v.x + r} ${v.y + 0.5}Z`} fill={t.cardHead} />
          <rect x={v.x + 8} y={v.y + s.header / 2 - 3.5} width={7} height={7} rx={2} fill={categoryColor(b.category)} />
          <text x={v.x + 21} y={v.y + s.header / 2 + 4} fontSize={compact ? 9.5 : 11.5} fontWeight={600} fill={t.text}>{clip(title, s.w / (compact ? 5.8 : 6.8) - 6)}</text>
          <text x={v.x + s.w - 8} y={v.y + s.header / 2 + 3.5} fontSize={8.5} fontWeight={700} textAnchor="end" fill={t.subtext}>{v.tag}</text>
        </>
      ) : (
        <>
          <line x1={v.x} x2={v.x + s.w} y1={v.y + s.header} y2={v.y + s.header} stroke={t.cardStroke} strokeWidth={1.4} />
          <text x={v.x + s.w / 2} y={v.y + s.header / 2 + 4} fontSize={compact ? 9.5 : 11.5} textAnchor="middle" fill={t.text}>{clip(title, s.w / 6.6 - 2)}</text>
          <text x={v.x + s.w} y={v.y - 4} fontSize={9} textAnchor="end" fill={t.subtext}>{v.tag}</text>
        </>
      )}
      {!compact && b.glyph && b.glyph !== "board" && <BlockGlyph glyph={b.glyph} x={v.x + s.w / 2} y={v.y + s.header + (s.h - s.header) / 2} t={t} />}
      {pins.map(({ p, at, key }) => {
        const live = connected.has(key);
        const inward = p.side === "left" ? 1 : p.side === "right" ? -1 : 0;
        const anchor = p.side === "left" ? "start" : p.side === "right" ? "end" : "middle";
        const lx = at.x + inward * (node || compact ? 9 : 12);
        const ly = p.side === "top" ? at.y + 16 : p.side === "bottom" ? at.y - 8 : at.y + s.font * 0.38;
        const color = p.type ? PIN_COLORS[p.type] : t.ink;
        return (
          <g key={p.id}>
            {node || compact ? (
              <circle cx={at.x} cy={at.y} r={compact ? 2.8 : 3.6} fill={live ? color : t.card} stroke={live ? color : t.subtext} strokeWidth={1.1} opacity={live ? 1 : 0.6} />
            ) : (
              <>
                <circle cx={at.x} cy={at.y} r={6.5} fill={t.card} stroke={t.cardStroke} strokeWidth={1.1} />
                {p.number && <text x={at.x} y={at.y + 2.6} fontSize={p.number.length > 2 ? 5.5 : 7} textAnchor="middle" fill={t.text}>{p.number}</text>}
              </>
            )}
            <text x={lx} y={ly} fontSize={s.font} textAnchor={anchor} fill={node && !live ? t.subtext : t.text}>
              {(node || compact) && p.number ? <tspan fill={t.subtext}>{p.side === "right" ? "" : p.number + " "}</tspan> : null}
              {p.label}
              {(node || compact) && p.number && p.side === "right" ? <tspan fill={t.subtext}>{" " + p.number}</tspan> : null}
            </text>
            {hit(key, at, `${p.number ?? ""} ${p.label}`)}
          </g>
        );
      })}
      {v.note && <text x={v.x + 10} y={v.y + s.h + 13} fontSize={9} fill={t.subtext}>{v.note}</text>}
    </g>
  );
}

function SymbolDevice({ v, b, t, selected, interactive, connected }: { v: Device; b: BoardDef; t: Theme; selected: boolean; interactive?: boolean; connected: Set<string> }) {
  const pinDots = b.pins.map((p) => {
    const at = pinPoint(v, b, p.id)!;
    const key = `${v.id}:${p.id}`;
    return (
      <g key={p.id}>
        {t.tagColors && <circle cx={at.x} cy={at.y} r={3} fill={connected.has(key) ? t.ink : t.card} stroke={t.subtext} strokeWidth={connected.has(key) ? 0 : 1} />}
        {interactive && <circle data-pin={key} cx={at.x} cy={at.y} r={8} fill="transparent" style={{ cursor: "crosshair" }}><title>{`${v.tag} ${p.label} — drag to connect`}</title></circle>}
      </g>
    );
  });
  if (b.symbol === "instrument" || b.symbol === "instrument-panel") {
    // ISA bubble: function letters over the loop number; a line through it means panel-mounted.
    const [letters, ...rest] = v.tag.split("-");
    const cx = v.x + 20, cy = v.y + 20;
    return (
      <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
        <circle cx={cx} cy={cy} r={19} fill={t.card} stroke={selected ? t.accent : t.ink} strokeWidth={selected ? 2.2 : 1.4} />
        {b.symbol === "instrument-panel" && <line x1={v.x + 1} x2={v.x + 39} y1={cy} y2={cy} stroke={t.ink} strokeWidth={1.2} />}
        <text x={cx} y={cy - 3} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={t.text}>{letters}</text>
        <text x={cx} y={cy + 11} fontSize={9} textAnchor="middle" fill={t.text}>{rest.join("-")}</text>
        {(v.title || v.value) && <text x={cx} y={v.y + 54} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{v.value || v.title}</text>}
        {pinDots}
      </g>
    );
  }
  if (b.symbol === "tank") {
    const { x, y } = v, w = b.width, h = b.height;
    return (
      <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
        <path d={`M${x} ${y + 12}A${w / 2} 12 0 0 1 ${x + w} ${y + 12}V${y + h - 12}A${w / 2} 12 0 0 1 ${x} ${y + h - 12}Z`}
          fill={t.card} stroke={selected ? t.accent : t.ink} strokeWidth={selected ? 2.2 : 1.4} />
        <text x={x + w / 2} y={y + h / 2 - 2} fontSize={10} fontWeight={600} textAnchor="middle" fill={t.text}>{v.tag}</text>
        <text x={x + w / 2} y={y + h / 2 + 11} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{v.value || v.title || ""}</text>
        {pinDots}
      </g>
    );
  }
  if (b.symbol === "net-label" || b.symbol === "power") {
    const name = labelNet({ boards: { [b.id]: b } }, v) ?? "";
    const pin = pinPoint(v, b, b.pins[0].id)!;
    const key = `${v.id}:${b.pins[0].id}`;
    const w = Math.max(40, name.length * 6.6 + 18);
    const stroke = selected ? t.accent : t.ink;
    return (
      <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
        {b.symbol === "net-label"
          ? <><path d={`M${v.x} ${v.y + 10}L${v.x + 8} ${v.y + 2}H${v.x + w}V${v.y + 18}H${v.x + 8}Z`} fill={t.card} stroke={stroke} strokeWidth={1.2} />
              <text x={v.x + 12} y={v.y + 13.5} fontSize={10} fontWeight={600} fill={t.text}>{name}</text></>
          : <><path d={`M${v.x + 20} ${v.y + 40}V${v.y + 16}M${v.x + 8} ${v.y + 16}H${v.x + 32}`} stroke={stroke} strokeWidth={1.6} fill="none" />
              <text x={v.x + 20} y={v.y + 10} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={t.text}>{name}</text></>}
        <rect x={v.x - 2} y={v.y - 2} width={(b.symbol === "net-label" ? w : b.width) + 4} height={b.height + 4} fill="transparent" />
        {t.tagColors && <circle cx={pin.x} cy={pin.y} r={3} fill={connected.has(key) ? t.ink : t.card} stroke={t.subtext} strokeWidth={1} />}
        {interactive && <circle data-pin={key} cx={pin.x} cy={pin.y} r={8} fill="transparent" style={{ cursor: "crosshair" }}><title>{`${name} — drag to wire`}</title></circle>}
      </g>
    );
  }
  return (
    <g data-device={v.id} style={interactive ? { cursor: "move" } : undefined}>
      <rect x={v.x - 2} y={v.y - 2} width={b.width + 4} height={b.height + 4} fill="transparent" stroke={selected ? t.accent : "none"} strokeDasharray="3 3" />
      <g transform={`translate(${v.x} ${v.y})`} fill="none" stroke={t.ink} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
        <SymbolGlyph kind={b.symbol ?? "terminal"} t={t} />
      </g>
      {b.symbol !== "ground" && <text x={v.x + b.width / 2} y={v.y - 5} fontSize={10} fontWeight={600} textAnchor="middle" fill={t.text}>{v.tag}</text>}
      {b.symbol !== "terminal" &&
        <text x={v.x + b.width / 2} y={v.y + b.height + 11} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{v.value || (b.symbol === "ground" ? labelNet({ boards: { [b.id]: b } }, v) : v.title || b.name)}</text>}
      {b.pins.map((p) => {
        const at = pinPoint(v, b, p.id)!;
        const key = `${v.id}:${p.id}`;
        return (
          <g key={p.id}>
            {t.tagColors && <circle cx={at.x} cy={at.y} r={3} fill={connected.has(key) ? (p.type ? PIN_COLORS[p.type] : t.ink) : t.card} stroke={t.subtext} strokeWidth={connected.has(key) ? 0 : 1} />}
            {interactive && <circle data-pin={key} cx={at.x} cy={at.y} r={8} fill="transparent" style={{ cursor: "crosshair" }}><title>{`${v.tag} ${p.label} — drag to wire`}</title></circle>}
          </g>
        );
      })}
      {v.note && <text x={v.x + b.width / 2} y={v.y + b.height + 22} fontSize={8.5} textAnchor="middle" fill={t.subtext}>{v.note}</text>}
    </g>
  );
}

/** Standard electrical symbols in an 80×40 box, terminals at (0,20) and (80,20). */
export function SymbolGlyph({ kind, t }: { kind: SymbolKind; t: Theme }) {
  const leads = (a = 22, b = 58) => <path d={`M0 20H${a}M${b} 20H80`} />;
  const actuator = <path d="M40 15V3M33 3H47" strokeDasharray="2 2" />;
  switch (kind) {
    case "resistor": return <path d="M0 20H20l3-7 6 14 6-14 6 14 6-14 6 14 6-14 3 7H80" />;
    case "thermistor": return <>{leads()}<rect x={22} y={13} width={36} height={14} /><path d="M18 34L30 22H50L62 8" /></>;
    case "capacitor": return <path d="M0 20H36M36 8V32M44 8V32M44 20H80" />;
    case "diode": return <><path d="M0 20H30M50 20H80M50 8V32" /><path d="M30 8L50 20L30 32Z" /></>;
    case "led": return <><path d="M0 20H30M50 20H80M50 8V32" /><path d="M30 8L50 20L30 32Z" /><path d="M44 6l7-7M47 -1h4v4M50 9l7-7M53 2h4v4" /></>;
    case "fuse": return <>{leads()}<rect x={22} y={14} width={36} height={12} /><path d="M22 20H58" /></>;
    case "breaker": return <>{leads(24, 56)}<circle cx={26} cy={20} r={2.2} /><circle cx={54} cy={20} r={2.2} /><path d="M27 17Q40 2 53 17" /></>;
    case "no-contact": return <><path d="M0 20H28M52 20H80M52 12V20" /><path d="M28 20L50 9" /></>;
    case "nc-contact": return <><path d="M0 20H28M52 20H80M52 20V30" /><path d="M28 20L55 29" /></>;
    case "pb-no": return <><path d="M0 20H28M52 20H80" /><circle cx={28} cy={20} r={2.2} /><circle cx={52} cy={20} r={2.2} /><path d="M24 13H56" />{actuator}</>;
    case "pb-nc": return <><path d="M0 20H28M52 20H80" /><circle cx={28} cy={20} r={2.2} /><circle cx={52} cy={20} r={2.2} /><path d="M24 24H56" /><path d="M40 24V3M33 3H47" strokeDasharray="2 2" /></>;
    case "coil": return <>{leads(28, 52)}<circle cx={40} cy={20} r={12} /></>;
    case "lamp": return <>{leads(28, 52)}<circle cx={40} cy={20} r={12} /><path d="M31.5 11.5L48.5 28.5M48.5 11.5L31.5 28.5" /></>;
    case "motor": return <>{leads(26, 54)}<circle cx={40} cy={20} r={14} /><text x={40} y={25} fontSize={14} textAnchor="middle" fill={t.ink} stroke="none">M</text></>;
    case "solenoid": return <>{leads(26, 54)}<rect x={26} y={8} width={28} height={24} /><path d="M26 32L54 8" /></>;
    case "ground": return <path d="M20 0V16M8 16H32M12 22H28M16 28H24" />;
    case "terminal": return <><path d="M0 15H9M21 15H30" /><circle cx={15} cy={15} r={6} /><path d="M11 19L19 11" /></>;
    case "net-label": case "power": return null; // drawn with their net name in SymbolDevice
    // Process equipment (80 × 40, process connections at the ends).
    case "pump": return <>{leads(26, 54)}<circle cx={40} cy={20} r={14} /><path d="M40 6H54V12" /><path d="M34 13L48 20L34 27Z" fill={t.ink} stroke="none" /></>;
    case "valve": return <>{leads(24, 56)}<path d="M24 9L56 31V9L24 31Z" /></>;
    case "check-valve": return <>{leads(24, 56)}<path d="M24 9L56 31V9L24 31Z" /><path d="M24 31L56 9" /><path d="M34 22L44 22M41 19L44 22L41 25" /></>;
    case "control-valve": return <>{leads(24, 56)}<path d="M24 14L56 36V14L24 36Z" transform="translate(0 -3)" /><path d="M40 22V6M29 6A11 9 0 0 1 51 6Z" /></>;
    case "filter": return <>{leads(22, 58)}<path d="M40 2L58 20L40 38L22 20Z" /><path d="M40 4V36" strokeDasharray="3 2.5" /></>;
    case "heat-exchanger": return <>{leads(26, 54)}<circle cx={40} cy={20} r={14} /><path d="M26 20L30 14L35 26L40 14L45 26L50 14L54 20" /></>;
    case "fan": return <>{leads(26, 54)}<circle cx={40} cy={20} r={14} /><path d="M40 20Q36 9 40 6Q46 12 40 20Q51 19 52 26Q44 30 40 20Q34 29 28 26Q30 18 40 20" /></>;
    case "compressor": return <>{leads(26, 54)}<circle cx={40} cy={20} r={14} /><path d="M29 11L51 15M29 29L51 25" /></>;
    case "tank": return <path d="M0 0" />; // drawn at its own size in SymbolDevice
    case "instrument": case "instrument-panel": return null; // bubble with its tag, drawn in SymbolDevice
    case "outlet": return <>{leads(22, 58)}<circle cx={40} cy={20} r={17} /><rect x={33} y={11} width={3} height={9} /><rect x={44} y={11} width={3} height={9} /><path d="M38 28a2 2 0 0 1 4 0v2h-4z" /></>;
  }
}

function BlockGlyph({ glyph, x, y, t }: { glyph: Glyph; x: number; y: number; t: Theme }) {
  const s = { fill: "none", stroke: t.subtext, strokeWidth: 1.2, strokeLinecap: "round" as const };
  switch (glyph) {
    case "relay": // coil and changeover contact, as on the printed relay blocks
      return <g transform={`translate(${x - 26} ${y - 14})`} {...s}><rect x={0} y={8} width={14} height={14} /><path d="M0 22L14 8" /><path d="M24 22V15L44 6M44 15V22M40 6V2" /><path d="M14 15H22" strokeDasharray="2 2" /></g>;
    case "sensor":
      return <g transform={`translate(${x - 14} ${y - 12})`} {...s}><path d="M0 4H18L28 12L18 20H0Z" /><path d="M6 8v8M11 8v8" /></g>;
    case "supply":
      return <g transform={`translate(${x - 18} ${y - 12})`} {...s}><rect x={0} y={0} width={36} height={24} /><path d="M4 9q4-6 8 0t8 0M22 16h10M22 19h10" strokeDasharray="0" /></g>;
    case "stacklight":
      return <g transform={`translate(${x - 8} ${y - 26})`} {...s}>{[0, 1, 2, 3, 4].map((i) => <rect key={i} x={0} y={i * 9} width={16} height={8} rx={1.5} />)}<path d="M8 45V52M2 52H14" /></g>;
    default: return null;
  }
}

const CATEGORY_COLORS = ["#36d6c3", "#8b87ff", "#e0823d", "#4c8ee8", "#d9c34a", "#e05d5d", "#3fbf8a", "#b98cf0"];
export function categoryColor(category: string) {
  let h = 0;
  for (const c of category) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CATEGORY_COLORS[h % CATEGORY_COLORS.length];
}
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, Math.floor(n) - 1)) + "…" : s);

// ── ISA-5.1 line types and flow arrows ───────────────────────────────────────

const LINE_DASH: Record<string, string | undefined> = { signal: "7 5", mechanical: "10 3 2 3" };
function lineWidth(t: Theme, w: Wire) {
  const base = t.tagColors ? 2 : 1.4;
  return w.line === "process" ? base + 1.2 : w.line ? base * 0.85 : base;
}

/** Points every `step` units along an orthogonal route, with the direction of travel. */
export function alongRoute(points: { x: number; y: number }[], step: number, start = step / 2) {
  const out: { x: number; y: number; dx: number; dy: number }[] = [];
  let next = start;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!len) continue;
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    while (next <= walked + len) { const u = next - walked; out.push({ x: a.x + dx * u, y: a.y + dy * u, dx, dy }); next += step; }
    walked += len;
  }
  return out;
}

/** Pneumatic //, hydraulic L and data-link o marks along the line. */
function LineMarks({ points, kind, color, bg }: { points: { x: number; y: number }[]; kind?: LineKind; color: string; bg: string }) {
  if (kind !== "pneumatic" && kind !== "hydraulic" && kind !== "data") return null;
  const marks = alongRoute(points, kind === "data" ? 26 : 40, kind === "data" ? 18 : 26).slice(0, 200);
  return (
    <g stroke={color} strokeWidth={1.2} fill="none" strokeLinecap="round">
      {marks.map((m, i) => {
        // Normal to the line, for slashes and the L's foot.
        const nx = -m.dy, ny = m.dx;
        if (kind === "data") return <circle key={i} cx={m.x} cy={m.y} r={2.6} fill={bg} />;
        if (kind === "hydraulic") return <path key={i} d={`M${m.x + nx * 5} ${m.y + ny * 5}L${m.x - nx * 5} ${m.y - ny * 5}L${m.x - nx * 5 + m.dx * 5} ${m.y - ny * 5 + m.dy * 5}`} />;
        return <path key={i} d={[-2.5, 2.5].map((o) => `M${m.x + m.dx * o + nx * 5 + m.dx * 2.5} ${m.y + m.dy * o + ny * 5 + m.dy * 2.5}L${m.x + m.dx * o - nx * 5 - m.dx * 2.5} ${m.y + m.dy * o - ny * 5 - m.dy * 2.5}`).join("")} />;
      })}
    </g>
  );
}

/** A filled arrowhead in the middle of the longest run, pointing toward the wire's `to` end. */
function FlowArrow({ points, color, size }: { points: { x: number; y: number }[]; color: string; size: number }) {
  let best = -1, at = 1;
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (len > best) { best = len; at = i; }
  }
  if (best < size * 2) return null;
  const a = points[at - 1], b = points[at], dx = (b.x - a.x) / best, dy = (b.y - a.y) / best;
  const cx = (a.x + b.x) / 2 + dx * size / 2, cy = (a.y + b.y) / 2 + dy * size / 2;
  return <path d={`M${cx} ${cy}L${cx - dx * size * 1.6 - dy * size} ${cy - dy * size * 1.6 + dx * size}L${cx - dx * size * 1.6 + dy * size} ${cy - dy * size * 1.6 - dx * size}Z`} fill={color} />;
}

/** Annotations as plain vectors (sticky notes, shapes, text, pen, tables, connectors) for exports. */
function Annotations({ items, t }: { items: NonNullable<Diagram["annotations"]>; t: Theme }) {
  const byId = new Map(items.map((a) => [a.id, a]));
  const centre = (a: { x: number; y: number; width: number; height: number }) => ({ x: a.x + a.width / 2, y: a.y + a.height / 2 });
  const lines = (text = "", x: number, y: number, size: number, fill: string) => text.split("\n").map((line, i) => <text key={i} x={x} y={y + size * (i + 1) * 1.25} fontSize={size} fill={fill}>{line}</text>);
  return (
    <g>
      {items.map((a) => {
        switch (a.kind) {
          case "connector": {
            const p = byId.get(a.from ?? ""), q = byId.get(a.to ?? "");
            if (!p || !q) return null;
            const c1 = centre(p), c2 = centre(q);
            return <line key={a.id} x1={c1.x} y1={c1.y} x2={c2.x} y2={c2.y} stroke={t.accent} strokeWidth={1.5} />;
          }
          case "rectangle": case "rounded-rectangle":
            return <g key={a.id}><rect x={a.x} y={a.y} width={a.width} height={a.height} rx={a.kind === "rounded-rectangle" ? 14 : 0} fill={a.fill ?? t.accent} opacity={0.75} />{lines(a.text, a.x + 8, a.y + 4, 13, t.text)}</g>;
          case "ellipse":
            return <g key={a.id}><ellipse cx={a.x + a.width / 2} cy={a.y + a.height / 2} rx={a.width / 2} ry={a.height / 2} fill={a.fill ?? t.accent} opacity={0.75} />{lines(a.text, a.x + 8, a.y + 4, 13, t.text)}</g>;
          case "sticky":
            return <g key={a.id}><rect x={a.x} y={a.y} width={a.width} height={a.height} rx={4} fill={a.fill ?? "#f5d36b"} />{lines(a.text, a.x + 8, a.y + 4, 14, "#1d1f24")}</g>;
          case "text":
            return <g key={a.id}>{lines(a.text, a.x + 8, a.y + 2, 14, t.text)}</g>;
          case "pen":
            return <polyline key={a.id} points={(a.points ?? []).map((p) => `${a.x + p.x},${a.y + p.y}`).join(" ")} fill="none" stroke={t.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />;
          case "table": {
            const rows = a.cells ?? [], cols = Math.max(1, ...rows.map((r) => r.length)), rh = a.height / Math.max(1, rows.length), cw = a.width / cols;
            return <g key={a.id}><rect x={a.x} y={a.y} width={a.width} height={a.height} fill={t.card} stroke={t.cardStroke} />
              {rows.map((r, i) => r.map((cell, j) => <text key={`${i}-${j}`} x={a.x + j * cw + 6} y={a.y + i * rh + rh / 2 + 4} fontSize={11} fill={t.text}>{cell}</text>))}</g>;
          }
          default: return <rect key={a.id} x={a.x} y={a.y} width={a.width} height={a.height} fill="none" stroke={t.cardStroke} strokeDasharray="4 3" />;
        }
      })}
    </g>
  );
}
