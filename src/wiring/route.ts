// Orthogonal wire routing and crossing hop-overs. Pure geometry, no DOM.
import { STUB, type Diagram, type Side, endpointOf, nets } from "./model";

export type P = { x: number; y: number };
const DIR: Record<Side, P> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };
const horizontal = (s: Side) => s === "left" || s === "right";

/**
 * Pin -> short stub -> one movable middle segment -> stub -> pin.
 * `mid` is the x of the vertical run (or y of the horizontal run) and can be dragged.
 */
export function routeWire(a: P & { side: Side }, b: P & { side: Side }, mid?: number): P[] {
  const da = DIR[a.side], db = DIR[b.side];
  const a1 = { x: a.x + da.x * STUB, y: a.y + da.y * STUB };
  const b1 = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };
  let path: P[];
  if (horizontal(a.side) && horizontal(b.side)) {
    let mx = mid;
    if (mx === undefined) {
      if (a.side === b.side) mx = a.side === "right" ? Math.max(a1.x, b1.x) : Math.min(a1.x, b1.x);
      else {
        const facing = a.side === "right" ? a1.x <= b1.x : a1.x >= b1.x;
        mx = facing ? (a1.x + b1.x) / 2 : undefined;
      }
    }
    if (mx === undefined) {
      // Pins face away from each other: leave, cross between them, come back.
      const my = (a1.y + b1.y) / 2;
      path = [a, a1, { x: a1.x, y: my }, { x: b1.x, y: my }, b1, b];
    } else path = [a, a1, { x: mx, y: a1.y }, { x: mx, y: b1.y }, b1, b];
  } else if (!horizontal(a.side) && !horizontal(b.side)) {
    const my = mid ?? (a.side === b.side ? (a.side === "bottom" ? Math.max(a1.y, b1.y) : Math.min(a1.y, b1.y)) : (a1.y + b1.y) / 2);
    path = [a, a1, { x: a1.x, y: my }, { x: b1.x, y: my }, b1, b];
  } else if (horizontal(a.side)) {
    // One L bend, unless it would reach a top/bottom pin from behind (through its device):
    // then turn first and come in from the pin's own side.
    const behind = (b.side === "top" && a1.y > b1.y) || (b.side === "bottom" && a1.y < b1.y);
    path = behind ? [a, a1, { x: a1.x, y: b1.y }, b1, b] : [a, a1, { x: b1.x, y: a1.y }, b1, b];
  } else {
    const behind = (a.side === "top" && b1.y > a1.y) || (a.side === "bottom" && b1.y < a1.y);
    path = behind ? [a, a1, { x: b1.x, y: a1.y }, b1, b] : [a, a1, { x: a1.x, y: b1.y }, b1, b];
  }
  return simplify(path.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })));
}

export function simplify(points: P[]): P[] {
  const out: P[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const prev = out[out.length - 2];
    if (prev && last && ((prev.x === last.x && last.x === p.x) || (prev.y === last.y && last.y === p.y))) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

export interface Routed { id: string; points: P[] }
/**
 * Route every wire. Wires without a hand-placed bend get their own lane: if the default
 * channel would run on top of another net's run, it shifts sideways in 10-unit steps.
 * ponytail: lanes only; wires can still pass behind a device body (move the bend handle). A
 * full obstacle-avoiding router is the upgrade path if dense sheets need it.
 */
export function routeAll(d: Diagram, preview?: (key: string) => (P & { side: Side }) | null): Routed[] {
  const at = (k: string) => preview?.(k) ?? endpointOf(d, k);
  const net = nets(d);
  const used: { net: number | undefined; vertical: boolean; at: number; lo: number; hi: number }[] = [];
  const clash = (pts: P[], n: number | undefined) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], vertical = a.x === b.x;
      const at = vertical ? a.x : a.y, lo = Math.min(vertical ? a.y : a.x, vertical ? b.y : b.x), hi = Math.max(vertical ? a.y : a.x, vertical ? b.y : b.x);
      if (hi - lo < 1) continue;
      if (used.some((u) => u.vertical === vertical && u.net !== n && Math.abs(u.at - at) < 4 && u.lo < hi - 2 && u.hi > lo + 2)) return true;
    }
    return false;
  };
  const out: Routed[] = [];
  for (const w of d.wires) {
    if (w.reference) continue;
    const a = at(w.from), b = at(w.to);
    if (!a || !b) continue;
    const n = net.get(w.from);
    let points = routeWire(a, b, w.mid);
    const seg = middleSegment(points);
    if (w.mid === undefined && seg && clash(points, n)) {
      const p = points[seg[0]], q = points[seg[1]];
      const base = p.x === q.x ? p.x : p.y;
      for (const off of [10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60]) {
        const tryPts = routeWire(a, b, base + off);
        if (!clash(tryPts, n)) { points = tryPts; break; }
      }
    }
    for (let i = 0; i < points.length - 1; i++) {
      const s0 = points[i], s1 = points[i + 1], vertical = s0.x === s1.x;
      used.push({ net: n, vertical, at: vertical ? s0.x : s0.y, lo: Math.min(vertical ? s0.y : s0.x, vertical ? s1.y : s1.x), hi: Math.max(vertical ? s0.y : s0.x, vertical ? s1.y : s1.x) });
    }
    out.push({ id: w.id, points });
  }
  return out;
}

/** The middle segment a user can drag, as indices into the route. */
export function middleSegment(points: P[]): [number, number] | null {
  if (points.length < 4) return null;
  const i = Math.floor((points.length - 2) / 2);
  return [i, i + 1];
}

/**
 * Crossings: a horizontal segment hops over every vertical segment of another wire that
 * crosses it strictly inside both segments. Returns hop x positions per wire, per segment.
 */
export function hops(routes: Routed[]): Map<string, Map<number, number[]>> {
  const verticals: { id: string; x: number; y1: number; y2: number }[] = [];
  for (const r of routes)
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i], b = r.points[i + 1];
      if (a.x === b.x && a.y !== b.y) verticals.push({ id: r.id, x: a.x, y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) });
    }
  const out = new Map<string, Map<number, number[]>>();
  for (const r of routes)
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i], b = r.points[i + 1];
      if (a.y !== b.y || a.x === b.x) continue;
      const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x);
      const xs = verticals
        .filter((v) => v.id !== r.id && v.x > x1 + 3 && v.x < x2 - 3 && a.y > v.y1 + 3 && a.y < v.y2 - 3)
        .map((v) => v.x);
      if (!xs.length) continue;
      const uniq = [...new Set(xs)].sort((p, q) => (a.x < b.x ? p - q : q - p));
      if (!out.has(r.id)) out.set(r.id, new Map());
      out.get(r.id)!.set(i, uniq);
    }
  return out;
}

const HOP = 5;
/** SVG path for a route: optional rounded corners, semicircle hop at each crossing. */
export function wirePath(points: P[], segmentHops?: Map<number, number[]>, radius = 0): string {
  if (!points.length) return "";
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], c = points[i + 2];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nextLen = c ? Math.hypot(c.x - b.x, c.y - b.y) : 0;
    const r = c ? Math.min(radius, len / 2, nextLen / 2) : 0;
    const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
    for (const x of segmentHops?.get(i) ?? []) {
      // Only horizontal segments hop; the arc bulges upward.
      d += `L${x - sx * HOP} ${a.y}A${HOP} ${HOP} 0 0 ${sx > 0 ? 1 : 0} ${x + sx * HOP} ${a.y}`;
    }
    const end = { x: b.x - sx * r, y: b.y - sy * r };
    d += `L${end.x} ${end.y}`;
    if (r > 0 && c) {
      const tx = Math.sign(c.x - b.x), ty = Math.sign(c.y - b.y);
      d += `Q${b.x} ${b.y} ${b.x + tx * r} ${b.y + ty * r}`;
    }
  }
  return d;
}

/** Point halfway along the longest segment, for wire numbers. */
export function labelPoint(points: P[]): P & { vertical: boolean } {
  let best = 0, at = { x: points[0]?.x ?? 0, y: points[0]?.y ?? 0, vertical: false };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > best) { best = len; at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, vertical: a.x === b.x }; }
  }
  return at;
}
