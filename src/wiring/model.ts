// Wiring diagram document: reusable board definitions, placed devices and live
// pin-to-pin wires. Geometry is in sheet units (1 unit = 1/96 in).
export type Side = "left" | "right" | "top" | "bottom";
export type PinType = "power" | "ground" | "ac" | "io" | "network" | "signal";
export type SymbolKind =
  | "resistor" | "capacitor" | "led" | "diode" | "fuse" | "breaker"
  | "no-contact" | "nc-contact" | "pb-no" | "pb-nc" | "coil" | "lamp"
  | "motor" | "solenoid" | "thermistor" | "ground" | "terminal" | "outlet"
  | "net-label" | "power"
  // Process and instrumentation (ISA-5.1 / ISO 10628 style) for System diagrams.
  | "pump" | "valve" | "check-valve" | "control-valve" | "tank" | "filter" | "heat-exchanger" | "fan" | "compressor"
  | "instrument" | "instrument-panel";
/** Line types for P&ID and system diagrams (ISA-5.1). Unset: an ordinary wire. */
export type LineKind = "process" | "signal" | "pneumatic" | "hydraulic" | "data" | "mechanical";
export const LINE_KINDS: { id: LineKind; label: string }[] = [
  { id: "process", label: "Process line (pipe)" }, { id: "signal", label: "Electrical signal (dashed)" },
  { id: "pneumatic", label: "Pneumatic signal (//)" }, { id: "hydraulic", label: "Hydraulic signal (L)" },
  { id: "data", label: "Data / software link (o)" }, { id: "mechanical", label: "Mechanical link" },
];
export type Glyph = "relay" | "sensor" | "supply" | "stacklight" | "board";

export interface PinDef {
  id: string;
  label: string;
  number?: string;
  side: Side;
  /** Distance along the side from its top/left corner. */
  offset: number;
  type?: PinType;
  /** Nominal voltage, used by the mismatch check (e.g. "24V", "5V"). */
  voltage?: string;
  /** Electrical direction for rule checks (KiCad's pin types). Unset pins are not checked. */
  dir?: PinDir;
}
export type PinDir = "in" | "out" | "bidir" | "passive" | "power-in" | "power-out" | "nc";
export const PIN_DIRS: { id: PinDir; label: string }[] = [
  { id: "in", label: "Input" }, { id: "out", label: "Output" }, { id: "bidir", label: "Bidirectional" },
  { id: "passive", label: "Passive" }, { id: "power-in", label: "Power in" }, { id: "power-out", label: "Power out" }, { id: "nc", label: "Not connected" },
];
export interface BoardDef {
  id: string;
  name: string;
  partNumber?: string;
  category: string;
  /** Block: titled box with labelled pins. Symbol: standard electrical symbol. */
  style: "block" | "symbol";
  symbol?: SymbolKind;
  glyph?: Glyph;
  width: number;
  height: number;
  pins: PinDef[];
  /** Purchasing and layout data; footprint uses KiCad's "Library:Footprint" form. */
  part?: PartData;
}
export interface PartData {
  manufacturer?: string; mpn?: string; footprint?: string; datasheet?: string; description?: string;
  /** Current this part draws from its supply rail, for the power budget. */
  loadmA?: number;
  /** Current this part can supply on its output rail (power supplies, regulators). */
  supplymA?: number;
}
export interface Device {
  id: string;
  board: string;
  /** Designator shown on the sheet and in wire references, e.g. "K7". */
  tag: string;
  title?: string;
  /** One-line footer on the card, e.g. "IP 192.168.1.1". */
  note?: string;
  /** Component value for schematics and netlists, e.g. "10k", "100nF", "ESP32-WROOM-32". */
  value?: string;
  /** How this device is drawn; falls back to the sheet's default view. */
  view?: DeviceView;
  x: number;
  y: number;
}
export interface Wire {
  id: string;
  from: string; // "deviceId:pinId"
  to: string;
  tags: string[];
  color?: string;
  gauge?: string;
  /** Position of the movable middle segment (x for horizontal runs, y for vertical). */
  mid?: number;
  /** A hand-shaped route: the bend points between the two pin stubs (sheet units). */
  path?: { x: number; y: number }[];
  /** A jump trace: drawn as two labelled stubs instead of a full run when the sheet shows jump traces. */
  reference?: boolean;
  /** Drawn dotted: designed but not yet wired or verified on the bench. */
  planned?: boolean;
  /** P&ID line type; changes how the line is drawn, not what it connects. */
  line?: LineKind;
  /** Flow direction arrow, pointing from `from` to `to`. */
  arrow?: boolean;
  /** Printed wire number; unset wires are numbered W1, W2… in drawing order. */
  number?: string;
}
export interface Frame { id: string; x: number; y: number; w: number; h: number; label: string }
/** A freeform annotation on an infinite sheet (Aether UI FreeformCanvas item): note, shape, sticky, pen, table, connector. */
export interface Annotation {
  id: string; kind: string; x: number; y: number; width: number; height: number;
  text?: string; fill?: string; points?: readonly { x: number; y: number }[]; cells?: readonly (readonly string[])[];
  from?: string; to?: string; src?: string; name?: string;
}
export interface Note { id: string; x: number; y: number; text: string; size: number }
export interface TitleBlock {
  company: string; title: string; drawing: string; revision: string;
  designedBy: string; approvedBy: string; date: string; sheet: string;
}
/** "infinite": no paper or title block; the canvas grows with the drawing (System default). */
export type SheetSize = "letter" | "tabloid" | "infinite";
export interface Diagram {
  version: 1;
  /** theme: the background the document opens with (node grid, paper, …); viewers may switch. */
  sheet: { size: SheetSize; title: TitleBlock; theme?: string; deviceView?: DeviceView;
    /** Draw wires marked as jump traces as labelled stubs ("jump to …") instead of full runs. Off: every trace is drawn. */
    jumps?: boolean };
  boards: Record<string, BoardDef>;
  devices: Device[];
  wires: Wire[];
  frames: Frame[];
  notes: Note[];
  /** Freeform annotations (infinite sheets): sticky notes, shapes, text, pen strokes, tables. */
  annotations?: Annotation[];
}

export const SHEETS: Record<SheetSize, { w: number; h: number; label: string }> = {
  letter: { w: 1056, h: 816, label: "Letter 11 × 8.5 in" },
  tabloid: { w: 1632, h: 1056, label: "Tabloid 17 × 11 in" },
  infinite: { w: 1632, h: 1056, label: "Infinite canvas" },
};
export const GRID = 5;
export const snap = (v: number) => Math.round(v / GRID) * GRID;
export const PIN_PITCH = 20;
export const HEADER = 24;
export const STUB = 14;

export const TAGS: { id: string; label: string; color: string }[] = [
  { id: "power", label: "Power", color: "#e0823d" },
  { id: "ground", label: "Ground / 0 V", color: "#4c8ee8" },
  { id: "ac", label: "AC mains", color: "#e05d5d" },
  { id: "io", label: "IO", color: "#3fbf8a" },
  { id: "signal", label: "Analog signal", color: "#b98cf0" },
  { id: "network", label: "Network / bus", color: "#d9c34a" },
];
export const WIRE_COLORS: { id: string; label: string; hex: string }[] = [
  { id: "black", label: "Black", hex: "#1d1d1d" },
  { id: "brown", label: "Brown", hex: "#8a5a2b" },
  { id: "red", label: "Red", hex: "#d23b3b" },
  { id: "orange", label: "Orange", hex: "#e8822a" },
  { id: "yellow", label: "Yellow", hex: "#d6b400" },
  { id: "green", label: "Green", hex: "#2f9e4f" },
  { id: "blue", label: "Blue", hex: "#2d6fd6" },
  { id: "violet", label: "Violet", hex: "#8a4fd0" },
  { id: "grey", label: "Grey", hex: "#7a7f87" },
  { id: "white", label: "White", hex: "#bdbdbd" }, // drawn light grey so it shows on paper
];

export function emptyDiagram(size: SheetSize = "tabloid"): Diagram {
  return {
    version: 1,
    sheet: { size, title: { company: "", title: "Wire diagram", drawing: "", revision: "A", designedBy: "", approvedBy: "", date: new Date().toISOString().slice(0, 10), sheet: "1 / 1" } },
    boards: {}, devices: [], wires: [], frames: [], notes: [],
  };
}

export const pinKey = (device: string, pin: string) => `${device}:${pin}`;
export function splitKey(key: string) {
  const i = key.indexOf(":");
  return { device: key.slice(0, i), pin: key.slice(i + 1) };
}

/** Infer a pin's type from its label so library entries stay short. */
export function inferType(label: string): PinType | undefined {
  const l = label.toUpperCase().trim();
  if (/^\d+$/.test(l)) return undefined; // a bare terminal number is passive
  const dc = /(^|[^0-9.])(24|12|5|3\.3) ?V(DC)?\b/;
  if (/GND|GROUND|^PE\b|(^|[^0-9])0 ?V(DC)?\b|^-V\b|^V-|^DC-|^BU\b|[-−]24 ?V/.test(l)) return "ground";
  if (/VAC\b/.test(l) || (/^(L|N|L\d)( |$)/.test(l) && !dc.test(l))) return "ac";
  if (dc.test(l) || /3V3|VCC|VIN|V\+|^\+V|VDD|VBUS|^BN\b|^DC\+/.test(l)) return "power";
  if (/(ETH|ETHERNET|CAN|RS485|SDA|SCL|TX|RX|MOSI|MISO|SCK|USB|DIN)/.test(l)) return "network";
  if (/^(A\d|ANALOG|ADC|AO\b|AI\b)/.test(l)) return "signal";
  return "io";
}

/** One editable row of a board's IO list. An empty label is a spacer that keeps a header gap. */
export interface PinRow { id: string; number?: string; label: string; side: Side; type?: PinType; voltage?: string; dir?: PinDir }

/** Lay out a block board from its IO list: the box grows to fit however many pins it has. */
export function layoutBoard(
  meta: Pick<BoardDef, "id" | "name" | "category"> & Partial<Pick<BoardDef, "partNumber" | "width" | "glyph">> & { minHeight?: number },
  rows: PinRow[],
): BoardDef {
  const width = meta.width ?? 220;
  const on = (side: Side) => rows.filter((r) => r.side === side);
  const left = on("left"), right = on("right"), top = on("top"), bottom = on("bottom");
  const slots = Math.max(left.length, right.length);
  const height = Math.max(meta.minHeight ?? 0, HEADER + 14 + slots * PIN_PITCH + (bottom.length ? 10 : 0));
  const pins: PinDef[] = [];
  const place = (list: PinRow[], at: (i: number) => number) =>
    list.forEach((r, i) => {
      const label = r.label.trim();
      if (!label) return;
      pins.push({ id: r.id, label, number: r.number?.trim() || undefined, side: r.side, offset: at(i), type: r.type ?? inferType(label), ...(r.voltage?.trim() ? { voltage: r.voltage.trim() } : {}), ...(r.dir ? { dir: r.dir } : {}) });
    });
  const slot = (i: number) => HEADER + 17 + i * PIN_PITCH;
  const across = (list: PinRow[]) => (i: number) => Math.round((width / (list.length + 1)) * (i + 1));
  place(left, slot); place(right, slot); place(top, across(top)); place(bottom, across(bottom));
  return { id: meta.id, name: meta.name, category: meta.category, style: "block", width, height, pins, partNumber: meta.partNumber, glyph: meta.glyph };
}

/** The IO list of a block board, with spacer rows restored where the header has gaps. */
export function rowsFrom(board: BoardDef): PinRow[] {
  const rows: PinRow[] = [];
  for (const side of ["left", "right", "top", "bottom"] as Side[]) {
    const pins = board.pins.filter((p) => p.side === side).sort((a, b) => a.offset - b.offset);
    let next = 0;
    for (const p of pins) {
      if (side === "left" || side === "right") {
        const index = Math.round((p.offset - HEADER - 17) / PIN_PITCH);
        for (; next < index; next++) rows.push({ id: freshPinId(), label: "", side });
        next = index + 1;
      }
      rows.push({ id: p.id, number: p.number, label: p.label, side, type: p.type === inferType(p.label) ? undefined : p.type, voltage: p.voltage, dir: p.dir });
    }
  }
  return rows;
}
let pinCounter = 0;
export const freshPinId = () => `p${Date.now().toString(36)}${(pinCounter++).toString(36)}`;

/**
 * Build a block board from pin lists. Each entry is "label" or "number:label".
 * Empty strings leave a gap so pins line up with the real header.
 */
export function block(
  id: string, name: string, category: string,
  left: string[], right: string[] = [],
  opts: Partial<Pick<BoardDef, "partNumber" | "width" | "glyph">> & { top?: string[]; bottom?: string[]; minHeight?: number } = {},
): BoardDef {
  const rows: PinRow[] = [];
  const add = (list: string[], side: Side) =>
    list.forEach((entry) => {
      if (!entry) { rows.push({ id: freshPinId(), label: "", side }); return; }
      const m = /^([^:]+):(.*)$/.exec(entry);
      const number = m ? m[1] : undefined;
      const label = m ? m[2] : entry;
      let pid = (number ? `${side[0]}${number}` : label).replace(/[^A-Za-z0-9+\-_.]/g, "_");
      while (rows.some((p) => p.id === pid)) pid += "_";
      rows.push({ id: pid, number, label, side });
    });
  add(left, "left"); add(right, "right"); add(opts.top ?? [], "top"); add(opts.bottom ?? [], "bottom");
  return layoutBoard({ id, name, category, ...opts }, rows);
}

/** Replace a board in the document; wires to pins that no longer exist are removed. */
export function applyBoard(d: Diagram, board: BoardDef): Diagram {
  const keep = new Set(board.pins.map((p) => p.id));
  const users = new Set(d.devices.filter((v) => v.board === board.id).map((v) => v.id));
  const alive = (key: string) => { const { device, pin } = splitKey(key); return !users.has(device) || keep.has(pin); };
  return { ...d, boards: { ...d.boards, [board.id]: board }, wires: d.wires.filter((w) => alive(w.from) && alive(w.to)) };
}

export function symbolBoard(id: string, name: string, category: string, symbol: SymbolKind, labels: [string, string] = ["1", "2"]): BoardDef {
  // Net label and power port: one pin; the device's title is the net name.
  if (symbol === "net-label")
    return { id, name, category, style: "symbol", symbol, width: 70, height: 20, pins: [{ id: "1", label: labels[0], side: "left", offset: 10, dir: "passive" }] };
  if (symbol === "power")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [{ id: "1", label: labels[0], side: "bottom", offset: 20, type: inferType(labels[0]) ?? "power", dir: "power-out" }] };
  if (symbol === "ground")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [{ id: "1", label: "GND", side: "top", offset: 20, type: "ground" }] };
  if (symbol === "terminal")
    return { id, name, category, style: "symbol", symbol, width: 30, height: 30, pins: [{ id: "1", label: "1", side: "left", offset: 15 }, { id: "2", label: "2", side: "right", offset: 15 }] };
  if (symbol === "tank")
    return { id, name, category, style: "symbol", symbol, width: 60, height: 90, pins: [
      { id: "1", label: "Inlet", side: "left", offset: 21 }, { id: "2", label: "Outlet", side: "right", offset: 61 },
      { id: "3", label: "Top", side: "top", offset: 30 }, { id: "4", label: "Drain", side: "bottom", offset: 30 },
    ] };
  if (symbol === "control-valve")
    return { id, name, category, style: "symbol", symbol, width: 80, height: 40, pins: [
      { id: "1", label: labels[0], side: "left", offset: 20 }, { id: "2", label: labels[1], side: "right", offset: 20 },
      { id: "3", label: "Actuator", side: "top", offset: 40 },
    ] };
  if (symbol === "instrument" || symbol === "instrument-panel")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [
      { id: "1", label: "Signal in", side: "left", offset: 20 }, { id: "2", label: "Signal out", side: "right", offset: 20 },
      { id: "3", label: "Process", side: "bottom", offset: 20 },
    ] };
  return {
    id, name, category, style: "symbol", symbol, width: 80, height: 40,
    pins: [
      { id: "1", label: labels[0], side: "left", offset: 20, type: inferType(labels[0]), dir: "passive" },
      { id: "2", label: labels[1], side: "right", offset: 20, type: inferType(labels[1]), dir: "passive" },
    ],
  };
}

/**
 * Device views, like widget sizes: the same board drawn as a card, a dense compact card,
 * a schematic symbol with numbered pin stubs, or a board-style pinout with function chips.
 * Wires attach wherever the view puts the pin (the outer end of a stub or chip).
 */
export type DeviceView = "block" | "compact" | "schematic" | "pinout";
export const DEVICE_VIEWS: { id: DeviceView; label: string; hint: string }[] = [
  { id: "block", label: "Block", hint: "Card with labelled pins" },
  { id: "compact", label: "Compact", hint: "Small, dense card" },
  { id: "schematic", label: "Schematic", hint: "Symbol with numbered pin stubs" },
  { id: "pinout", label: "Pinout", hint: "Board drawing with function labels" },
];
export interface Shape { view: DeviceView; w: number; h: number; header: number; first: number; pitch: number; reach: number; font: number }
export function deviceShape(board: BoardDef, view: DeviceView = "block"): Shape {
  if (board.style !== "block" || view === "block")
    return { view: board.style === "block" ? "block" : "block", w: board.width, h: board.height, header: HEADER, first: HEADER + 17, pitch: PIN_PITCH, reach: 0, font: 9.5 };
  const slots = Math.max(1, ...board.pins.filter((p) => p.side === "left" || p.side === "right").map((p) => Math.round((p.offset - HEADER - 17) / PIN_PITCH) + 1));
  const bottom = board.pins.some((p) => p.side === "bottom") ? 10 : 0;
  if (view === "compact") return { view, w: Math.max(110, Math.round(board.width * 0.72)), h: 18 + 9 + slots * 13 + bottom, header: 18, first: 18 + 10, pitch: 13, reach: 0, font: 8 };
  if (view === "schematic") return { view, w: board.width, h: 12 + slots * PIN_PITCH + bottom, header: 0, first: 16, pitch: PIN_PITCH, reach: 26, font: 9.5 };
  return { view, w: Math.max(130, Math.round(board.width * 0.62)), h: 70 + slots * PIN_PITCH + 46 + bottom, header: 70, first: 70 + 12, pitch: PIN_PITCH, reach: 100, font: 9 };
}
export const viewOf = (d: Pick<Diagram, "sheet">, device: Device) => device.view ?? d.sheet.deviceView ?? "block";

export function pinPoint(device: Device, board: BoardDef, pinId: string, view: DeviceView = "block") {
  const pin = board.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const s = deviceShape(board, view);
  const { x, y } = device;
  const along = pin.side === "left" || pin.side === "right"
    ? s.first + Math.round((pin.offset - HEADER - 17) / PIN_PITCH) * s.pitch
    : Math.round((pin.offset * s.w) / board.width);
  const point =
    pin.side === "left" ? { x: x - s.reach, y: y + along } :
    pin.side === "right" ? { x: x + s.w + s.reach, y: y + along } :
    pin.side === "top" ? { x: x + along, y: y - s.reach } :
    { x: x + along, y: y + s.h + s.reach };
  return { ...point, side: pin.side, pin, edge: { x: pin.side === "left" ? x : pin.side === "right" ? x + s.w : point.x, y: pin.side === "top" ? y : pin.side === "bottom" ? y + s.h : point.y } };
}

export function endpointOf(d: Diagram, key: string) {
  const { device, pin } = splitKey(key);
  const dev = d.devices.find((v) => v.id === device);
  const board = dev && d.boards[dev.board];
  return dev && board ? pinPoint(dev, board, pin, viewOf(d, dev)) : null;
}

/** A device's drawn box (pin stubs excluded) in sheet units. */
export function deviceBox(d: Pick<Diagram, "boards" | "sheet">, v: Device) {
  const b = d.boards[v.board];
  if (!b) return null;
  const s = deviceShape(b, viewOf(d, v));
  return { x: v.x, y: v.y, w: s.w, h: s.h, reach: s.reach };
}

/**
 * Freeform-style quick connect: a copy of the device placed beside it on `side`, wired from a
 * free pin facing that way to the copy's pin facing back. Returns the new device's id too.
 */
export function quickConnect(d: Diagram, deviceId: string, side: Side): { diagram: Diagram; id: string } | null {
  const v = d.devices.find((x) => x.id === deviceId), box = v && deviceBox(d, v), b = v && d.boards[v.board];
  if (!v || !box || !b) return null;
  const gap = 90 + box.reach * 2;
  const x = side === "left" ? v.x - box.w - gap : side === "right" ? v.x + box.w + gap : v.x;
  const y = side === "top" ? v.y - box.h - gap : side === "bottom" ? v.y + box.h + gap : v.y;
  const placed = addDevice(d, b, snap(x), snap(y));
  const copy = placed.devices.at(-1)!;
  const opposite: Record<Side, Side> = { left: "right", right: "left", top: "bottom", bottom: "top" };
  const used = new Set(d.wires.flatMap((w) => [w.from, w.to]));
  const pick = (want: Side, fallback: Side, owner: string, skipUsed: boolean) => {
    const on = (s: Side) => b.pins.filter((p) => p.side === s && !(skipUsed && used.has(pinKey(owner, p.id))));
    return (on(want)[0] ?? on(fallback)[0] ?? b.pins[0])?.id;
  };
  const from = pick(side, side === "left" ? "left" : "right", v.id, true);
  const to = pick(opposite[side], side === "left" ? "right" : "left", copy.id, false);
  const wired = from && to ? connect(placed, pinKey(v.id, from), pinKey(copy.id, to)) : placed;
  return { diagram: wired, id: copy.id };
}

/** The drawn area: the paper for sheet sizes; the drawing plus a margin on an infinite canvas. */
export function sheetBounds(d: Diagram, margin = 80) {
  const paper = SHEETS[d.sheet.size];
  if (d.sheet.size !== "infinite") return { x: 0, y: 0, w: paper.w, h: paper.h };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x: number, y: number, w: number, h: number) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); };
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b) continue;
    const s = deviceShape(b, viewOf(d, v));
    add(v.x - s.reach - 20, v.y - 30, s.w + 2 * s.reach + 40, s.h + 50);
  }
  for (const f of d.frames) add(f.x, f.y, f.w, f.h);
  for (const n of d.notes) add(n.x, n.y - n.size, n.text.length * n.size * 0.6, n.size * 1.4 * n.text.split("\n").length);
  for (const a of d.annotations ?? []) if (a.kind !== "connector") add(a.x, a.y, a.width, a.height);
  if (x1 === Infinity) return { x: 0, y: 0, w: 1200, h: 800 };
  return { x: Math.floor(x1 - margin), y: Math.floor(y1 - margin), w: Math.ceil(x2 - x1 + 2 * margin), h: Math.ceil(y2 - y1 + 2 * margin) };
}

let counter = 0;
export const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

// P&ID equipment and instruments take loop-style tags: P-101, PT-101.
const PID_TAGS: Record<string, string> = { pump: "P", valve: "V", "check-valve": "V", "control-valve": "FV", tank: "TK", filter: "FL", "heat-exchanger": "E", fan: "FN", compressor: "CP", instrument: "PT", "instrument-panel": "PI" };

export function nextTag(d: Diagram, board: BoardDef) {
  const pid = board.style === "symbol" ? PID_TAGS[board.symbol ?? ""] : undefined;
  if (pid) {
    let n = 101;
    while (d.devices.some((v) => v.tag === `${pid}-${n}`)) n++;
    return `${pid}-${n}`;
  }
  const prefix = board.style === "symbol"
    ? ({ resistor: "R", thermistor: "RT", capacitor: "C", led: "D", diode: "D", fuse: "F", breaker: "Q", coil: "K", lamp: "H", motor: "M", solenoid: "Y", outlet: "X", terminal: "X", ground: "PE" } as Record<string, string>)[board.symbol ?? ""] ?? "S"
    : board.glyph === "relay" ? "K" : board.glyph === "sensor" ? "B" : board.glyph === "supply" ? "G" : "A";
  let n = 1;
  while (d.devices.some((v) => v.tag === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function addDevice(d: Diagram, board: BoardDef, x: number, y: number): Diagram {
  const device: Device = { id: uid("d"), board: board.id, tag: nextTag(d, board), x: snap(x), y: snap(y) };
  return { ...d, boards: { ...d.boards, [board.id]: board }, devices: [...d.devices, device] };
}

export function connect(d: Diagram, from: string, to: string, tags?: string[]): Diagram {
  if (from === to || !endpointOf(d, from) || !endpointOf(d, to)) return d;
  if (d.wires.some((w) => (w.from === from && w.to === to) || (w.from === to && w.to === from))) return d;
  const a = endpointOf(d, from)!.pin, b = endpointOf(d, to)!.pin;
  const tag = tags ?? [pickTag(a.type, b.type)];
  return { ...d, wires: [...d.wires, { id: uid("w"), from, to, tags: tag }] };
}
function pickTag(a?: PinType, b?: PinType): string {
  for (const t of ["ac", "power", "ground", "network", "signal"] as PinType[]) if (a === t || b === t) return t;
  return "io";
}

export function moveDevices(d: Diagram, ids: ReadonlySet<string>, dx: number, dy: number): Diagram {
  return { ...d, devices: d.devices.map((v) => (ids.has(v.id) ? { ...v, x: snap(v.x + dx), y: snap(v.y + dy) } : v)) };
}

/** Devices whose body centre lies inside the frame move with it. */
export function devicesInFrame(d: Diagram, f: Frame) {
  return d.devices.filter((v) => {
    const b = d.boards[v.board];
    if (!b) return false;
    const s = deviceShape(b, viewOf(d, v));
    const cx = v.x + s.w / 2, cy = v.y + s.h / 2;
    return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
  }).map((v) => v.id);
}

export function removeItems(d: Diagram, ids: ReadonlySet<string>): Diagram {
  const devices = d.devices.filter((v) => !ids.has(v.id));
  const alive = new Set(devices.map((v) => v.id));
  const wires = d.wires.filter((w) => !ids.has(w.id) && alive.has(splitKey(w.from).device) && alive.has(splitKey(w.to).device));
  return { ...d, devices, wires, frames: d.frames.filter((f) => !ids.has(f.id)), notes: d.notes.filter((n) => !ids.has(n.id)) };
}

/** Group pins into electrical nets (union-find over wires). Returns pinKey -> net index. */
export function nets(d: Diagram) {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const r = find(p);
    parent.set(k, r);
    return r;
  };
  const join = (a: string, b: string) => parent.set(find(a), find(b));
  for (const w of d.wires) join(w.from, w.to);
  // Net labels, power ports and ground symbols with the same name are one net, wired or not.
  const labelled: string[] = [];
  for (const v of d.devices) {
    const name = labelNet(d, v);
    const pin = d.boards[v.board]?.pins[0];
    if (name && pin) { const k = pinKey(v.id, pin.id); join(k, `net:${name}`); labelled.push(k); }
  }
  const ids = new Map<string, number>();
  const out = new Map<string, number>();
  for (const k of [...d.wires.flatMap((w) => [w.from, w.to]), ...labelled]) {
    const r = find(k);
    if (!ids.has(r)) ids.set(r, ids.size + 1);
    out.set(k, ids.get(r)!);
  }
  return out;
}

/** The net name a label-like device stands for (net label, power port, ground). */
export function labelNet(d: Pick<Diagram, "boards">, v: Device): string | undefined {
  const b = d.boards[v.board];
  if (b?.style !== "symbol") return undefined;
  if (b.symbol === "ground") return v.title?.trim() || "GND";
  if (b.symbol === "net-label" || b.symbol === "power") return v.title?.trim() || b.pins[0]?.label;
  return undefined;
}

/** Net number -> name: the first label on it, else KiCad-style "Net-(R1-Pad2)". */
export function netNames(d: Diagram, net = nets(d)) {
  const names = new Map<number, string>();
  for (const v of d.devices) {
    const name = labelNet(d, v), pin = d.boards[v.board]?.pins[0];
    const n = pin && net.get(pinKey(v.id, pin.id));
    if (name && n !== undefined && !names.has(n)) names.set(n, name);
  }
  for (const [k, n] of net) if (!names.has(n)) {
    const { device, pin } = splitKey(k);
    const v = d.devices.find((x) => x.id === device), p = v && d.boards[v.board]?.pins.find((x) => x.id === pin);
    names.set(n, `Net-(${v?.tag ?? "?"}-${p?.number ?? p?.label ?? pin})`);
  }
  return names;
}

export function describePin(d: Diagram, key: string) {
  const { device, pin } = splitKey(key);
  const dev = d.devices.find((v) => v.id === device);
  const p = dev && d.boards[dev.board]?.pins.find((x) => x.id === pin);
  if (!dev || !p) return key;
  return `${dev.tag} ${p.number ? p.number + " " : ""}${p.label}`.trim();
}

/** Wire numbers follow drawing order, so they stay stable as wires are added. */
export const wireNumber = (d: Diagram, id: string) => {
  const i = d.wires.findIndex((w) => w.id === id);
  return d.wires[i]?.number || `W${i + 1}`;
};

/** Industrial numbering: every wire on one net shares a number (100, 101, …), in drawing order. */
export function numberWiresByNet(d: Diagram, start = 100): Diagram {
  const net = nets(d), byNet = new Map<number, string>();
  let next = start;
  return { ...d, wires: d.wires.map((w) => {
    const n = net.get(w.from) ?? -1;
    if (!byNet.has(n)) byNet.set(n, String(next++));
    return { ...w, number: byNet.get(n) };
  }) };
}

export interface Rail { net: string; supplymA: number; loadmA: number; suppliers: string[]; loads: { tag: string; mA: number }[]; unrated: string[] }
/**
 * Power budget per rail: parts with a power pin on a net share that rail. A part with a supply
 * rating feeds it; every other powered part draws its load. Parts without a rating are listed.
 * ponytail: a supply's input and output rails are not told apart; rate it on the output only.
 */
export function powerBudget(d: Diagram): Rail[] {
  const net = nets(d), names = netNames(d, net), rails = new Map<number, Rail>();
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b || b.style === "symbol" && labelNet(d, v) !== undefined) continue;
    for (const p of b.pins) {
      if (p.type !== "power" && p.dir !== "power-in" && p.dir !== "power-out") continue;
      const n = net.get(pinKey(v.id, p.id));
      if (n === undefined) continue;
      const r = rails.get(n) ?? { net: names.get(n) ?? "?", supplymA: 0, loadmA: 0, suppliers: [], loads: [], unrated: [] };
      rails.set(n, r);
      if (r.suppliers.includes(v.tag) || r.loads.some((x) => x.tag === v.tag) || r.unrated.includes(v.tag)) continue;
      if (b.part?.supplymA) { r.supplymA += b.part.supplymA; r.suppliers.push(v.tag); }
      else if (b.part?.loadmA) { r.loadmA += b.part.loadmA; r.loads.push({ tag: v.tag, mA: b.part.loadmA }); }
      else r.unrated.push(v.tag);
    }
  }
  return [...rails.values()].sort((a, b) => a.net.localeCompare(b.net));
}

export function wireList(d: Diagram) {
  const net = nets(d), names = netNames(d, net);
  return d.wires.map((w) => ({
    number: wireNumber(d, w.id),
    from: describePin(d, w.from),
    to: describePin(d, w.to),
    net: names.get(net.get(w.from) ?? -1) ?? "?",
    tags: w.tags.join(" "),
    color: w.color ?? "",
    gauge: w.gauge ?? "",
  }));
}

export function wireListCSV(d: Diagram) {
  const rows = wireList(d);
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return ["Wire,From,To,Net,Tags,Color,Gauge", ...rows.map((r) => [r.number, r.from, r.to, r.net, r.tags, r.color, r.gauge].map(cell).join(","))].join("\n");
}

export function billOfMaterials(d: Diagram) {
  const by = new Map<string, { board: BoardDef; tags: string[] }>();
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b) continue;
    const e = by.get(b.id) ?? { board: b, tags: [] };
    e.tags.push(v.tag);
    by.set(b.id, e);
  }
  return [...by.values()].map((e) => ({ id: e.board.id, name: e.board.name, part: e.board.partNumber ?? "", quantity: e.tags.length, tags: e.tags.join(", ") }));
}

export interface Finding { level: "warning" | "info"; message: string; items: string[] }
export function check(d: Diagram): Finding[] {
  const out: Finding[] = [];
  const tags = new Map<string, string[]>();
  for (const v of d.devices) tags.set(v.tag, [...(tags.get(v.tag) ?? []), v.id]);
  for (const [tag, ids] of tags) if (ids.length > 1) out.push({ level: "warning", message: `Designator ${tag} is used ${ids.length} times.`, items: ids });
  const net = nets(d);
  const members = new Map<number, string[]>();
  for (const [k, n] of net) members.set(n, [...(members.get(n) ?? []), k]);
  for (const keys of members.values()) {
    const pins = keys.map((k) => ({ k, p: endpointOf(d, k)?.pin })).filter((x) => x.p);
    const volts = new Set(pins.map((x) => x.p!.voltage).filter(Boolean));
    if (volts.size > 1) out.push({ level: "warning", message: `Different voltages on one net: ${[...volts].join(", ")} (${keys.map((k) => describePin(d, k)).join(" · ")}).`, items: keys.map((k) => splitKey(k).device) });
    const types = new Set(pins.map((x) => x.p!.type));
    if (types.has("ac") && types.has("power")) out.push({ level: "warning", message: `AC mains joined to a DC pin: ${keys.map((k) => describePin(d, k)).join(" · ")}.`, items: keys.map((k) => splitKey(k).device) });
    if (types.has("power") && types.has("ground")) out.push({ level: "warning", message: `Supply joined to ground (short?): ${keys.map((k) => describePin(d, k)).join(" · ")}.`, items: keys.map((k) => splitKey(k).device) });
  }
  out.push(...erc(d, net, members));
  const broken = d.wires.filter((w) => !endpointOf(d, w.from) || !endpointOf(d, w.to));
  if (broken.length) out.push({ level: "warning", message: `${broken.length} wire(s) point to a missing pin.`, items: broken.map((w) => w.id) });
  const used = new Set(net.keys());
  let open = 0;
  for (const v of d.devices) for (const p of d.boards[v.board]?.pins ?? []) if (!used.has(pinKey(v.id, p.id)) && p.type !== "io") open++;
  if (open) out.push({ level: "info", message: `${open} power, ground or bus pin(s) are not connected.`, items: [] });
  return out;
}

/**
 * Electrical rules, from pin directions (only pins with a direction are judged):
 * two outputs fighting, inputs with no driver, power inputs with no supply, wired NC pins,
 * unconnected power inputs, and net labels that join nothing.
 */
export function erc(d: Diagram, net = nets(d), members?: Map<number, string[]>): Finding[] {
  const out: Finding[] = [];
  const groups = members ?? (() => { const m = new Map<number, string[]>(); for (const [k, n] of net) m.set(n, [...(m.get(n) ?? []), k]); return m; })();
  const names = netNames(d, net);
  const isLabel = (k: string) => { const v = d.devices.find((x) => x.id === splitKey(k).device); return !!v && labelNet(d, v) !== undefined; };
  const dirOf = (k: string) => endpointOf(d, k)?.pin.dir;
  const symbolOf = (k: string) => d.boards[d.devices.find((v) => v.id === splitKey(k).device)?.board ?? ""]?.symbol;
  const isNetLabel = (k: string) => symbolOf(k) === "net-label";
  const where = (keys: string[]) => keys.map((k) => describePin(d, k)).join(" · ");
  const owners = (keys: string[]) => [...new Set(keys.map((k) => splitKey(k).device))];
  for (const [n, keys] of groups) {
    const pins = keys.filter((k) => !isLabel(k));
    const labels = keys.filter(isLabel);
    const dirs = pins.map(dirOf);
    const name = names.get(n) ?? `N${n}`;
    const outs = pins.filter((k) => dirOf(k) === "out");
    if (outs.length > 1) out.push({ level: "warning", message: `Outputs drive each other on ${name}: ${where(outs)}.`, items: owners(outs) });
    const supplied = labels.some((k) => dirOf(k) === "power-out" || symbolOf(k) === "ground") || dirs.includes("power-out");
    const powerIns = pins.filter((k) => dirOf(k) === "power-in");
    if (powerIns.length && !supplied) out.push({ level: "warning", message: `Power input not supplied on ${name}: ${where(powerIns)}. Connect a supply or add a power port.`, items: owners(powerIns) });
    const ins = pins.filter((k) => dirOf(k) === "in");
    const driven = supplied || dirs.some((x) => x === "out" || x === "bidir" || x === "passive" || x === "power-out");
    if (ins.length && !driven) out.push({ level: "warning", message: `Input not driven on ${name}: ${where(ins)}.`, items: owners(ins) });
    const nc = pins.filter((k) => dirOf(k) === "nc");
    if (nc.length) out.push({ level: "warning", message: `A not-connected pin is wired: ${where(nc)}.`, items: owners(nc) });
    if (labels.length && !pins.length) out.push({ level: "warning", message: `Net ${name} has labels but no pins.`, items: owners(labels) });
    else if (labels.length === 1 && pins.length === 1 && isNetLabel(labels[0]))
      out.push({ level: "warning", message: `Net label ${name} joins nothing else (only ${where(pins)}).`, items: owners([...pins, ...labels]) });
  }
  for (const v of d.devices) for (const p of d.boards[v.board]?.pins ?? [])
    if (p.dir === "power-in" && !net.has(pinKey(v.id, p.id))) out.push({ level: "warning", message: `Power input ${v.tag} ${p.number ?? ""} ${p.label} is not connected.`.replace(/\s+/g, " "), items: [v.id] });
  return out;
}

export function isDiagram(value: unknown): value is Diagram {
  const d = value as Diagram;
  return !!d && d.version === 1 && Array.isArray(d.devices) && Array.isArray(d.wires) && typeof d.boards === "object" && !!d.sheet;
}
