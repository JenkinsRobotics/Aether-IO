// PCB section of an .aetherio document. Units are millimetres, origin at the board's top-left,
// y down (exports flip to Gerber's y up). Footprints are generated from the board's KiCad
// footprint name, so pads always line up with the schematic's pins.
import { labelNet, netNames, nets, pinKey, type BoardDef, type Diagram, type PinDef } from "../wiring/model";

export type CopperLayer = "F.Cu" | "B.Cu";
export interface Pad { id: string; pin?: string; x: number; y: number; shape: "rect" | "circle" | "oval"; w: number; h: number; drill?: number }
export interface Footprint { name: string; pads: Pad[]; body: { x: number; y: number; w: number; h: number } }
export interface PcbPart { id: string; ref: string; x: number; y: number; rot: 0 | 90 | 180 | 270; /** Mounted on the bottom: footprint mirrored, SMD pads on B.Cu. */ side?: "bottom" }
export interface Track { id: string; net?: string; layer: CopperLayer; width: number; points: [number, number][] }
export interface Via { id: string; net?: string; x: number; y: number; size: number; drill: number }
export interface Rules { track: number; clearance: number; viaSize: number; viaDrill: number }
/** Copper pour: a polygon flooded with one net, kept clear of other nets' copper. */
export interface Zone { id: string; net?: string; layer: CopperLayer; points: [number, number][]; clearance?: number; thermals?: boolean }
export type SilkLayer = "F.SilkS" | "B.SilkS";
export interface SilkText { id: string; text: string; x: number; y: number; size: number; layer: SilkLayer; rot: 0 | 90 | 180 | 270 }
export interface Pcb {
  version: 1;
  board: { w: number; h: number; radius: number };
  rules: Rules;
  parts: PcbPart[];
  tracks: Track[];
  vias: Via[];
  zones?: Zone[];
  texts?: SilkText[];
  /** Print reference designators on the top silkscreen (default on). */
  showRefs?: boolean;
}

export const GRID = 0.635;
export const snapMM = (v: number, g = GRID) => Math.round(Math.round(v / g) * g * 1e4) / 1e4;
export const newPcb = (): Pcb => ({ version: 1, board: { w: 80, h: 60, radius: 2 }, rules: { track: 0.25, clearance: 0.2, viaSize: 0.6, viaDrill: 0.3 }, parts: [], tracks: [], vias: [] });

let counter = 0;
export const pcbId = (p: string) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

// ── Footprints ───────────────────────────────────────────────────────────────

/** Two-pad SMD chip (IPC-7351-ish nominal sizes). */
const CHIPS: Record<string, { pad: [number, number]; at: number; body: [number, number] }> = {
  "0402": { pad: [0.6, 0.6], at: 0.5, body: [1.0, 0.5] },
  "0603": { pad: [0.9, 0.95], at: 0.8, body: [1.6, 0.8] },
  "0805": { pad: [1.0, 1.45], at: 0.95, body: [2.0, 1.25] },
  "1206": { pad: [1.15, 1.8], at: 1.475, body: [3.2, 1.6] },
  "SOD-123": { pad: [0.9, 1.2], at: 1.65, body: [2.8, 1.8] },
};
function chip(name: string, size: keyof typeof CHIPS): Footprint {
  const c = CHIPS[size];
  return { name, pads: [1, 2].map((n) => ({ id: String(n), x: n === 1 ? -c.at : c.at, y: 0, shape: "rect" as const, w: c.pad[0], h: c.pad[1] })), body: { x: -c.body[0] / 2, y: -c.body[1] / 2, w: c.body[0], h: c.body[1] } };
}
/** Through-hole header grid: rows × cols at pitch; pad 1 square. */
function header(name: string, rows: number, cols: number, pitch = 2.54, colGap = pitch): Footprint {
  const pads: Pad[] = [];
  let n = 1;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++)
    pads.push({ id: String(n), x: c * colGap, y: r * pitch, shape: n === 1 ? "rect" : "circle", w: 1.7, h: 1.7, drill: 1.0 }), n++;
  const w = (cols - 1) * colGap, h = (rows - 1) * pitch;
  return { name, pads, body: { x: -1.27, y: -1.27, w: w + 2.54, h: h + 2.54 } };
}
function dip(name: string, count: number, row = 7.62): Footprint {
  const half = count / 2;
  const pads: Pad[] = [];
  for (let i = 0; i < count; i++) {
    const left = i < half;
    pads.push({ id: String(i + 1), x: left ? 0 : row, y: (left ? i : count - 1 - i) * 2.54, shape: i === 0 ? "rect" : "oval", w: 1.6, h: 1.6, drill: 0.8 });
  }
  return { name, pads, body: { x: 1.27, y: -1.27, w: row - 2.54, h: (half - 1) * 2.54 + 2.54 } };
}

/** Read a KiCad footprint name ("Resistor_SMD:R_0805_2012Metric", "PinHeader_1x04_P2.54mm", "DIP-8_W7.62mm"). */
export function footprintFromName(name: string): Footprint | null {
  const n = name.split(":").pop() ?? name;
  const chipSize = /(?:^|_)(?:R|C|L|LED|D)_(0402|0603|0805|1206)/.exec(n)?.[1] ?? (/SOD-123/.test(n) ? "SOD-123" : undefined);
  if (chipSize) return chip(name, chipSize as keyof typeof CHIPS);
  const hdr = /(?:PinHeader|PinSocket)_(\d+)x(\d+)_P([\d.]+)mm/.exec(n);
  if (hdr) return header(name, Number(hdr[2]), Number(hdr[1]), Number(hdr[3]));
  const d = /DIP-(\d+)(?:_W([\d.]+)mm)?/.exec(n);
  if (d) return dip(name, Number(d[1]), d[2] ? Number(d[2]) : 7.62);
  const tb = /TerminalBlock.*?1x(\d+)_P([\d.]+)mm/.exec(n);
  if (tb) { const f = header(name, Number(tb[1]), 1, Number(tb[2])); f.pads.forEach((p) => { p.w = p.h = 2.6; p.drill = 1.3; }); return f; }
  if (/LED_D[35]\.0mm/.test(n)) return { name, pads: [{ id: "1", x: 0, y: 0, shape: "rect", w: 1.8, h: 1.8, drill: 0.9 }, { id: "2", x: 2.54, y: 0, shape: "circle", w: 1.8, h: 1.8, drill: 0.9 }], body: { x: -1.25, y: -2.5, w: 5, h: 5 } };
  return null;
}

/** Sensible default when a board names no footprint: passives get 0805, terminals 5.08 mm blocks, boards headers. */
function defaultFootprint(b: BoardDef): Footprint {
  if (b.style === "symbol") {
    if (b.symbol === "resistor" || b.symbol === "thermistor") return chip("Resistor_SMD:R_0805_2012Metric", "0805");
    if (b.symbol === "capacitor") return chip("Capacitor_SMD:C_0805_2012Metric", "0805");
    if (b.symbol === "led") return chip("LED_SMD:LED_0805_2012Metric", "0805");
    if (b.symbol === "diode") return chip("Diode_SMD:D_SOD-123", "SOD-123");
    const f = header(`TerminalBlock_1x${b.pins.length}_P5.08mm`, b.pins.length, 1, 5.08);
    f.pads.forEach((p) => { p.w = p.h = 2.6; p.drill = 1.3; });
    return f;
  }
  // A board with side pins becomes two header columns that follow its pinout, gaps included.
  const side = (s: PinDef["side"]) => b.pins.filter((p) => p.side === s).length;
  const tall = Math.max(side("left"), side("right"));
  const gap = tall >= 10 ? 22.86 : Math.max(7.62, Math.ceil(b.width / 220 * 3) * 2.54);
  const slot = (p: PinDef) => Math.round((p.offset - 41) / 20);
  const pads: Pad[] = b.pins.map((p, i) => {
    const across = Math.round((p.offset / b.width) * gap / 2.54) * 2.54;
    const [x, y] = p.side === "left" ? [0, slot(p) * 2.54] : p.side === "right" ? [gap, slot(p) * 2.54] : p.side === "top" ? [across, -2.54] : [across, (tall + 0) * 2.54];
    return { id: String(i + 1), pin: p.id, x, y, shape: i === 0 ? "rect" : "circle", w: 1.7, h: 1.7, drill: 1.0 };
  });
  return { name: `Aether:${b.name}`, pads, body: { x: -1.9, y: -3.2, w: gap + 3.8, h: tall * 2.54 + 3.8 } };
}

/** The footprint a board uses, with every pad tied to the board pin it carries. */
export function footprintFor(b: BoardDef): Footprint {
  const named = b.part?.footprint ? footprintFromName(b.part.footprint) : null;
  const f = named ?? defaultFootprint(b);
  if (f.pads.every((p) => p.pin)) return f;
  // Pads take pins by matching number, then in pin order.
  const byNumber = new Map(b.pins.filter((p) => p.number).map((p) => [p.number!, p.id]));
  const free = b.pins.filter((p) => !p.number || !f.pads.some((pad) => pad.id === p.number));
  let k = 0;
  return { ...f, pads: f.pads.map((pad) => ({ ...pad, pin: byNumber.get(pad.id) ?? free[k++]?.id })) };
}

// ── Placement against the schematic ─────────────────────────────────────────

export interface PlacedPad extends Pad { part: string; ref: string; ax: number; ay: number; aw: number; ah: number; net?: string; tht: boolean; /** The copper layer an SMD pad is on (through-hole pads are on both). */ layer: CopperLayer }
/** Is this pad's copper on the layer? */
export const padOn = (p: Pick<PlacedPad, "tht" | "layer">, layer: CopperLayer) => p.tht || p.layer === layer;
const rotate = (x: number, y: number, rot: number): [number, number] =>
  rot === 90 ? [-y, x] : rot === 180 ? [-x, -y] : rot === 270 ? [y, -x] : [x, y];

/** Parts that belong on the board: real components, not labels or power ports. */
export function boardDevices(s: Diagram) {
  return s.devices.filter((v) => s.boards[v.board] && labelNet(s, v) === undefined);
}

/** Add footprints for new schematic parts (in a row below the board), drop ones that left. */
export function syncFromSchematic(pcb: Pcb, s: Diagram): { pcb: Pcb; added: number; removed: number } {
  const devices = boardDevices(s);
  const keep = pcb.parts.filter((p) => devices.some((v) => v.id === p.id)).map((p) => ({ ...p, ref: devices.find((v) => v.id === p.id)!.tag }));
  let x = 2, y = pcb.board.h + 6, rowH = 0, added = 0;
  for (const v of devices) {
    if (keep.some((p) => p.id === v.id)) continue;
    const f = footprintFor(s.boards[v.board]);
    if (x + f.body.w > Math.max(pcb.board.w, 120)) { x = 2; y += rowH + 4; rowH = 0; }
    keep.push({ id: v.id, ref: v.tag, x: snapMM(x - f.body.x), y: snapMM(y - f.body.y), rot: 0 });
    x += f.body.w + 4; rowH = Math.max(rowH, f.body.h); added++;
  }
  const removed = pcb.parts.length - (keep.length - added);
  return { pcb: { ...pcb, parts: keep }, added, removed };
}

/** Every pad on the board in board coordinates, with its net from the schematic. */
export function placedPads(pcb: Pcb, s: Diagram): PlacedPad[] {
  const net = nets(s), names = netNames(s, net);
  const out: PlacedPad[] = [];
  for (const part of pcb.parts) {
    const v = s.devices.find((d) => d.id === part.id);
    const b = v && s.boards[v.board];
    if (!b) continue;
    const flip = part.side === "bottom" ? -1 : 1; // seen from the top, a bottom part is mirrored
    for (const pad of footprintFor(b).pads) {
      const [rx, ry] = rotate(pad.x * flip, pad.y, part.rot);
      const turned = part.rot === 90 || part.rot === 270;
      const n = pad.pin !== undefined ? net.get(pinKey(part.id, pad.pin)) : undefined;
      out.push({ ...pad, part: part.id, ref: part.ref, ax: part.x + rx, ay: part.y + ry, aw: turned ? pad.h : pad.w, ah: turned ? pad.w : pad.h, net: n !== undefined ? names.get(n) : undefined, tht: !!pad.drill, layer: part.side === "bottom" ? "B.Cu" : "F.Cu" });
    }
  }
  return out;
}

export function partBody(s: Diagram, part: PcbPart) {
  const v = s.devices.find((d) => d.id === part.id);
  const b = v && s.boards[v.board];
  if (!b) return null;
  const f = footprintFor(b), r = f.body;
  const flip = part.side === "bottom" ? -1 : 1;
  const corners = [[r.x, r.y], [r.x + r.w, r.y + r.h]].map(([x, y]) => rotate(x * flip, y, part.rot));
  const x = Math.min(corners[0][0], corners[1][0]), y = Math.min(corners[0][1], corners[1][1]);
  return { x: part.x + x, y: part.y + y, w: Math.abs(corners[1][0] - corners[0][0]), h: Math.abs(corners[1][1] - corners[0][1]), footprint: f, value: v!.value ?? b.partNumber ?? b.name };
}

// ── Board outline and pours ──────────────────────────────────────────────────

/** Board outline (rounded corners as short segments), optionally inset; closed, clockwise in y-down. */
export function boardOutline(pcb: Pcb, inset = 0): [number, number][] {
  const w = pcb.board.w - 2 * inset, h = pcb.board.h - 2 * inset, r = Math.max(0, pcb.board.radius - inset), o = inset;
  if (r <= 0) return [[o, o], [o + w, o], [o + w, o + h], [o, o + h], [o, o]];
  const pts: [number, number][] = [];
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= 8; i++) { const a = ((from + i * 90 / 8) * Math.PI) / 180; pts.push([o + cx + r * Math.cos(a), o + cy + r * Math.sin(a)]); }
  };
  corner(w - r, r, 270); corner(w - r, h - r, 0); corner(r, h - r, 90); corner(r, r, 180);
  pts.push(pts[0]);
  return pts;
}

/** Sutherland–Hodgman: clip a polygon to a convex one (the board outline is convex). */
function clip(subject: [number, number][], by: [number, number][]): [number, number][] {
  const side = (a: [number, number], b: [number, number], p: [number, number]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const ring = by.slice(0, -1);
  const sign = Math.sign(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
  const last = subject.at(-1)!;
  let out = subject.length > 1 && subject[0][0] === last[0] && subject[0][1] === last[1] ? subject.slice(0, -1) : subject;
  for (let i = 0; i < ring.length && out.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const pin = side(a, b, p) * sign >= 0, qin = side(a, b, q) * sign >= 0;
      if (pin) out.push(p);
      if (pin !== qin) {
        const dx = q[0] - p[0], dy = q[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1];
        const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / (dx * ey - dy * ex);
        out.push([p[0] + t * dx, p[1] + t * dy]);
      }
    }
  }
  return out.length ? [...out, out[0]] : [];
}

/** The area a pour may fill: its polygon clipped to the board, held back from the edge. */
export function zoneOutline(pcb: Pcb, z: Zone) {
  return clip(z.points, boardOutline(pcb, Math.max(z.clearance ?? 0, pcb.rules.clearance)));
}
export function pointInPolygon(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The net of the pour under a point (top layer first), for stitching vias. */
export function zoneNetAt(pcb: Pcb, x: number, y: number) {
  const zs = [...(pcb.zones ?? [])].sort((a, b) => (a.layer === b.layer ? 0 : a.layer === "F.Cu" ? -1 : 1));
  return zs.find((z) => z.net && pointInPolygon(x, y, zoneOutline(pcb, z)))?.net;
}

// ── Connectivity and ratsnest ────────────────────────────────────────────────

const inside = (x: number, y: number, p: PlacedPad) => Math.abs(x - p.ax) <= p.aw / 2 + 1e-6 && Math.abs(y - p.ay) <= p.ah / 2 + 1e-6;

/**
 * Which pads copper already joins: pads, track vertices and vias are unioned when they touch
 * on a shared layer. Returns a cluster id per pad.
 */
export function copperClusters(pcb: Pcb, pads: PlacedPad[]) {
  const parent = new Map<string, string>();
  const find = (k: string): string => { const p = parent.get(k) ?? k; if (p === k) return k; const r = find(p); parent.set(k, r); return r; };
  const join = (a: string, b: string) => parent.set(find(a), find(b));
  const near = (a: [number, number], b: [number, number], r = 0.05) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= r;
  pcb.tracks.forEach((t) => {
    for (let i = 1; i < t.points.length; i++) join(`t:${t.id}:0`, `t:${t.id}:${i}`);
    t.points.forEach((pt, i) => {
      const me = `t:${t.id}:${i}`;
      pads.forEach((p, k) => { if (padOn(p, t.layer) && inside(pt[0], pt[1], p)) join(me, `p:${k}`); });
      pcb.vias.forEach((v) => { if (near(pt, [v.x, v.y], v.size / 2)) join(me, `v:${v.id}`); });
      pcb.tracks.forEach((o) => { if (o.id !== t.id && o.layer === t.layer) o.points.forEach((q, j) => { if (near(pt, q)) join(me, `t:${o.id}:${j}`); }); });
    });
  });
  // A pour joins the same-net copper inside it.
  // ponytail: islands the knockouts cut off still count as joined; flood-fill the pour if that bites.
  for (const z of pcb.zones ?? []) {
    if (!z.net) continue;
    const poly = zoneOutline(pcb, z), me = `z:${z.id}`, inZone = (x: number, y: number) => pointInPolygon(x, y, poly);
    pads.forEach((p, k) => { if (p.net === z.net && padOn(p, z.layer) && inZone(p.ax, p.ay)) join(me, `p:${k}`); });
    pcb.tracks.forEach((t) => { if (t.net === z.net && t.layer === z.layer) t.points.forEach((pt, i) => { if (inZone(...pt)) join(me, `t:${t.id}:${i}`); }); });
    pcb.vias.forEach((v) => { if (v.net === z.net && inZone(v.x, v.y)) join(me, `v:${v.id}`); });
  }
  // Pads of one footprint that share a number (e.g. two GND pins) are not joined: only copper joins.
  return pads.map((_, k) => find(`p:${k}`));
}

/** Airwires: for each net, the shortest links that still need copper between pad clusters. */
export function ratsnest(pcb: Pcb, pads: PlacedPad[]) {
  const cluster = copperClusters(pcb, pads);
  const lines: { net: string; a: PlacedPad; b: PlacedPad }[] = [];
  const byNet = new Map<string, number[]>();
  pads.forEach((p, k) => { if (p.net) byNet.set(p.net, [...(byNet.get(p.net) ?? []), k]); });
  for (const [net, ks] of byNet) {
    // Prim over clusters: grow from the first cluster, always taking the shortest pad-to-pad hop.
    const groups = [...new Set(ks.map((k) => cluster[k]))];
    if (groups.length < 2) continue;
    const done = new Set([groups[0]]);
    while (done.size < groups.length) {
      let best: { a: number; b: number; d: number } | null = null;
      for (const a of ks) if (done.has(cluster[a])) for (const b of ks) if (!done.has(cluster[b])) {
        const d = Math.hypot(pads[a].ax - pads[b].ax, pads[a].ay - pads[b].ay);
        if (!best || d < best.d) best = { a, b, d };
      }
      if (!best) break;
      lines.push({ net, a: pads[best.a], b: pads[best.b] });
      done.add(cluster[best.b]);
    }
  }
  return lines;
}

export const isPcb = (v: unknown): v is Pcb => !!v && (v as Pcb).version === 1 && Array.isArray((v as Pcb).parts) && Array.isArray((v as Pcb).tracks);
