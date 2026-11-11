// Design rule checks: copper clearance between nets, copper off the board, unrouted nets,
// tracks thinner than the rule, and overlapping footprints.
import type { Diagram } from "../wiring/model";
import { padOn, partBody, placedPads, ratsnest, zoneOutline, type CopperLayer, type Pcb, type PlacedPad } from "./model";

export interface Violation { level: "error" | "warning"; message: string; at?: [number, number]; items: string[] }
type Seg = { a: [number, number]; b: [number, number]; r: number; net?: string; layer: string; id: string };

const dot = (ax: number, ay: number, bx: number, by: number) => ax * bx + ay * by;
function pointSeg(px: number, py: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dot(dx, dy, dx, dy);
  const t = len ? Math.max(0, Math.min(1, dot(px - a[0], py - a[1], dx, dy) / len)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function segSeg(p: Seg, q: Seg) {
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d1 = cross(q.a, q.b, p.a), d2 = cross(q.a, q.b, p.b), d3 = cross(p.a, p.b, q.a), d4 = cross(p.a, p.b, q.b);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSeg(p.a[0], p.a[1], q.a, q.b), pointSeg(p.b[0], p.b[1], q.a, q.b), pointSeg(q.a[0], q.a[1], p.a, p.b), pointSeg(q.b[0], q.b[1], p.a, p.b));
}
/** Distance from a segment's centreline to an axis-aligned pad rectangle (0 if they meet). */
function segRect(s: Seg, p: PlacedPad) {
  const x0 = p.ax - p.aw / 2, x1 = p.ax + p.aw / 2, y0 = p.ay - p.ah / 2, y1 = p.ay + p.ah / 2;
  const insideRect = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (insideRect(...s.a) || insideRect(...s.b)) return 0;
  const edges: [number, number][][] = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
  return Math.min(...edges.map(([a, b]) => segSeg(s, { a, b, r: 0, layer: "", id: "" })));
}

export function drc(pcb: Pcb, s: Diagram): Violation[] {
  const out: Violation[] = [];
  const pads = placedPads(pcb, s);
  const { clearance, track } = pcb.rules;
  const segs: Seg[] = pcb.tracks.flatMap((t) => t.points.slice(1).map((b, i) => ({ a: t.points[i], b, r: t.width / 2, net: t.net, layer: t.layer, id: t.id })));
  const fmt = (v: number) => `${Math.max(0, v).toFixed(2)} mm`;

  // Track to track.
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const p = segs[i], q = segs[j];
    if (p.layer !== q.layer || p.id === q.id || (p.net && p.net === q.net)) continue;
    const gap = segSeg(p, q) - p.r - q.r;
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Clearance ${fmt(gap)} between tracks of ${p.net ?? "no net"} and ${q.net ?? "no net"} on ${p.layer} (rule ${clearance} mm).`, at: p.a, items: [p.id, q.id] });
  }
  // Track to pad.
  for (const sg of segs) for (const p of pads) {
    if (!padOn(p, sg.layer as CopperLayer) || (sg.net && sg.net === p.net)) continue;
    const gap = segRect(sg, p) - sg.r;
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Clearance ${fmt(gap)} between a ${sg.net ?? "no-net"} track and ${p.ref} pad ${p.id} (${p.net ?? "no net"}) on ${sg.layer}.`, at: [p.ax, p.ay], items: [sg.id, p.part] });
  }
  // Pad to pad (overlapping parts).
  for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
    const a = pads[i], b = pads[j];
    if (a.part === b.part || (a.net && a.net === b.net) || !(["F.Cu", "B.Cu"] as const).some((l) => padOn(a, l) && padOn(b, l))) continue;
    const gx = Math.abs(a.ax - b.ax) - (a.aw + b.aw) / 2, gy = Math.abs(a.ay - b.ay) - (a.ah + b.ah) / 2;
    const gap = Math.max(gx, gy);
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Pads too close: ${a.ref}.${a.id} and ${b.ref}.${b.id} (${fmt(gap)}).`, at: [a.ax, a.ay], items: [a.part, b.part] });
  }
  // Board edge.
  const { w, h } = pcb.board;
  const off = (x: number, y: number, r: number) => x - r < clearance || y - r < clearance || x + r > w - clearance || y + r > h - clearance;
  for (const sg of segs) if (off(...sg.a, sg.r) || off(...sg.b, sg.r)) out.push({ level: "error", message: `Track on ${sg.layer} runs off the board or within ${clearance} mm of its edge.`, at: sg.a, items: [sg.id] });
  for (const part of pcb.parts) {
    const body = partBody(s, part);
    if (body && (body.x < 0 || body.y < 0 || body.x + body.w > w || body.y + body.h > h)) out.push({ level: "warning", message: `${part.ref} is not fully on the board.`, at: [part.x, part.y], items: [part.id] });
  }
  for (const t of pcb.tracks) if (t.width < track - 1e-6) out.push({ level: "warning", message: `A ${t.net ?? ""} track is ${t.width} mm, thinner than the ${track} mm rule.`, items: [t.id] });
  // Pours: each needs a net, and two nets' pours on one layer must not overlap.
  const zones = (pcb.zones ?? []).map((z) => {
    const o = zoneOutline(pcb, z), xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
    return { z, empty: !o.length, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  for (const { z, empty } of zones) {
    if (!z.net) out.push({ level: "warning", message: `A pour on ${z.layer} has no net, so it connects nothing.`, items: [z.id] });
    else if (!pads.some((p) => p.net === z.net)) out.push({ level: "warning", message: `The ${z.net} pour has no ${z.net} pads on the board.`, items: [z.id] });
    if (empty) out.push({ level: "warning", message: `A pour on ${z.layer} lies outside the board.`, items: [z.id] });
  }
  // ponytail: bounding-box overlap; exact for rectangles, conservative for other shapes.
  for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
    const a = zones[i], b = zones[j];
    if (a.z.layer !== b.z.layer || a.z.net === b.z.net || a.empty || b.empty) continue;
    if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1)
      out.push({ level: "error", message: `The ${a.z.net ?? "no-net"} and ${b.z.net ?? "no-net"} pours overlap on ${a.z.layer}.`, at: [(Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2], items: [a.z.id, b.z.id] });
  }
  const unrouted = ratsnest(pcb, pads);
  if (unrouted.length) out.push({ level: "warning", message: `${unrouted.length} connection${unrouted.length === 1 ? "" : "s"} still unrouted (${[...new Set(unrouted.map((u) => u.net))].slice(0, 6).join(", ")}${unrouted.length > 6 ? "…" : ""}).`, items: [] });
  return out;
}
