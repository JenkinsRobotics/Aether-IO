// Orthogonal wire routing and crossing hop-overs. Pure geometry, no DOM.
import { STUB, type Diagram, type Side, deviceBox, endpointOf, nets } from "./model";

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
 * A wire whose simple route would pass behind a device body is re-routed around the bodies
 * (routeAround); wires with a hand-placed bend keep it.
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
  const boxes: Box[] = d.devices.flatMap((v) => { const b = deviceBox(d, v); return b ? [{ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 }] : []; });
  const out: Routed[] = [];
  for (const w of d.wires) {
    if (w.reference && d.sheet.jumps) continue; // drawn as jump stubs instead
    const a = at(w.from), b = at(w.to);
    if (!a || !b) continue;
    const n = net.get(w.from);
    let points = w.path?.length ? shapedRoute(a, b, w.path) : routeWire(a, b, w.mid);
    const seg = middleSegment(points);
    if (!w.path?.length && w.mid === undefined && seg && clash(points, n)) {
      const p = points[seg[0]], q = points[seg[1]];
      const base = p.x === q.x ? p.x : p.y;
      for (const off of [10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60]) {
        const tryPts = routeWire(a, b, base + off);
        if (!clash(tryPts, n)) { points = tryPts; break; }
      }
    }
    if (!w.path?.length && w.mid === undefined && throughBody(points, boxes)) points = routeAround(a, b, boxes) ?? points;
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
export function hops(routes: Routed[], radius = 0): Map<string, Map<number, number[]>> {
  // A hop needs straight wire on both sides: keep clear of each segment's rounded corners.
  const clear = Math.max(3, radius + HOP + 1);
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
        .filter((v) => v.id !== r.id && v.x > x1 + clear && v.x < x2 - clear && a.y > v.y1 + clear && a.y < v.y2 - clear)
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

// ── Obstacle avoidance ──────────────────────────────────────────────────────

export interface Box { x: number; y: number; w: number; h: number }
/** Does any run between the stubs cross a device body? (The stubs themselves touch their own device.) */
export function throughBody(points: P[], boxes: Box[]) {
  for (let i = 1; i < points.length - 2; i++) {
    const a = points[i], b = points[i + 1];
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    if (boxes.some((r) => x2 > r.x && x1 < r.x + r.w && y2 > r.y && y1 < r.y + r.h)) return true;
  }
  return false;
}

const STEP = 10, TURN = 8, MAX_CELLS = 60000;
const DIRS: P[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
const dirIndex = (d: P) => DIRS.findIndex((x) => x.x === d.x && x.y === d.y);

/**
 * A* on a 10-unit grid between the two stub ends, around inflated device bodies, with a
 * penalty per bend so routes stay clean and orthogonal. Null when no route fits the search box.
 * ponytail: per-wire search, no rip-up between wires; lanes still keep parallel runs apart.
 */
export function routeAround(a: P & { side: Side }, b: P & { side: Side }, boxes: Box[]): P[] | null {
  const da = DIR[a.side], db = DIR[b.side];
  const a1 = { x: a.x + da.x * STUB, y: a.y + da.y * STUB }, b1 = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };
  const pad = 160;
  const x0 = Math.min(a1.x, b1.x) - pad, y0 = Math.min(a1.y, b1.y) - pad;
  // The grid is anchored on a1 so the route leaves the pin exactly.
  const ox = a1.x - Math.ceil((a1.x - x0) / STEP) * STEP, oy = a1.y - Math.ceil((a1.y - y0) / STEP) * STEP;
  const W = Math.ceil((Math.max(a1.x, b1.x) + pad - ox) / STEP) + 1, H = Math.ceil((Math.max(a1.y, b1.y) + pad - oy) / STEP) + 1;
  if (W * H > MAX_CELLS) return null;
  const blocked = new Uint8Array(W * H);
  for (const r of boxes) {
    const i1 = Math.max(0, Math.floor((r.x - ox) / STEP)), i2 = Math.min(W - 1, Math.ceil((r.x + r.w - ox) / STEP));
    const j1 = Math.max(0, Math.floor((r.y - oy) / STEP)), j2 = Math.min(H - 1, Math.ceil((r.y + r.h - oy) / STEP));
    for (let j = j1; j <= j2; j++) for (let i = i1; i <= i2; i++) {
      const cx = ox + i * STEP, cy = oy + j * STEP;
      if (cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h) blocked[j * W + i] = 1;
    }
  }
  const si = Math.round((a1.x - ox) / STEP), sj = Math.round((a1.y - oy) / STEP);
  const gi = Math.round((b1.x - ox) / STEP), gj = Math.round((b1.y - oy) / STEP);
  if (gi < 0 || gj < 0 || gi >= W || gj >= H) return null;
  blocked[sj * W + si] = 0; blocked[gj * W + gi] = 0;
  const arrive = dirIndex({ x: -db.x, y: -db.y });
  const cost = new Float64Array(W * H * 4).fill(Infinity), from = new Int32Array(W * H * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, st: number) => { heap.push([f, st]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const h = (i: number, j: number) => Math.abs(i - gi) + Math.abs(j - gj);
  const start = (sj * W + si) * 4 + dirIndex(da);
  cost[start] = 0; push(h(si, sj), start);
  let goal = -1;
  while (heap.length) {
    const [, st] = pop();
    const cell = st >> 2, dir = st & 3, i = cell % W, j = (cell / W) | 0, c = cost[st];
    if (i === gi && j === gj) { goal = st; if (dir === arrive) break; }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (dir + 2) % 4) continue; // no U-turns
      const ni = i + DIRS[nd].x, nj = j + DIRS[nd].y;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H || blocked[nj * W + ni]) continue;
      const next = (nj * W + ni) * 4 + nd;
      const nc = c + 1 + (nd === dir ? 0 : TURN) + (ni === gi && nj === gj && nd !== arrive ? TURN : 0);
      if (nc < cost[next]) { cost[next] = nc; from[next] = st; push(nc + h(ni, nj), next); }
    }
  }
  if (goal < 0) return null;
  const cells: P[] = [];
  for (let st = goal; st >= 0; st = from[st]) { const cell = st >> 2; cells.push({ x: ox + (cell % W) * STEP, y: oy + ((cell / W) | 0) * STEP }); }
  cells.reverse();
  const end = cells[cells.length - 1];
  const tail = end.x === b1.x && end.y === b1.y ? [] : [{ x: b1.x, y: end.y }];
  return simplify([a, a1, ...cells.slice(1), ...tail, b1, b].map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })));
}

// ── Hand-shaped routes ──────────────────────────────────────────────────────

/** Join points with square elbows wherever two neighbours do not share an x or a y. */
export function orthogonal(points: P[]): P[] {
  const out: P[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && last.x !== p.x && last.y !== p.y) {
      // Bend so the run leaving the previous point continues the way it came in.
      const before = out.at(-2);
      const horizontalIn = before ? before.y === last.y : true;
      out.push(horizontalIn ? { x: p.x, y: last.y } : { x: last.x, y: p.y });
    }
    out.push(p);
  }
  return out;
}

/** A wire's saved bend points between its pin stubs; elbows keep it square as devices move. */
export function shapedRoute(a: P & { side: Side }, b: P & { side: Side }, path: P[]): P[] {
  const da = DIR[a.side], db = DIR[b.side];
  const a1 = { x: a.x + da.x * STUB, y: a.y + da.y * STUB }, b1 = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };
  return simplify(orthogonal([{ x: a.x, y: a.y }, a1, ...path, b1, { x: b.x, y: b.y }]));
}

/** A wire's route with its stub ends as their own points, so every run but the stubs can be dragged. */
export function editableRoute(d: Diagram, wireId: string): P[] {
  const w = d.wires.find((x) => x.id === wireId), r = routeAll(d).find((x) => x.id === wireId);
  const a = w && endpointOf(d, w.from), b = w && endpointOf(d, w.to);
  if (!r || !a || !b) return [];
  const a1 = { x: a.x + DIR[a.side].x * STUB, y: a.y + DIR[a.side].y * STUB }, b1 = { x: b.x + DIR[b.side].x * STUB, y: b.y + DIR[b.side].y * STUB };
  const pts = r.points.map((p) => ({ x: p.x, y: p.y }));
  const same = (p: P, q: P) => p.x === q.x && p.y === q.y;
  if (!same(pts[1], a1)) pts.splice(1, 0, a1);
  if (!same(pts[pts.length - 2], b1)) pts.splice(pts.length - 1, 0, b1);
  return pts;
}

/**
 * Drag segment i of an editable route (between points i and i+1) to `to` along its normal. The pin stubs
 * never move: dragging the first or last run adds an elbow beside the stub instead. Returns the
 * new bend points to save as the wire's path.
 */
export function dragSegment(points: P[], i: number, to: number): P[] {
  const pts = points.map((p) => ({ ...p }));
  const horizontal = pts[i].y === pts[i + 1].y;
  const set = (p: P) => (horizontal ? (p.y = to) : (p.x = to));
  set(pts[i]); set(pts[i + 1]);
  if (i === 1) pts.splice(1, 0, { ...points[1] }); // keep the start stub; an elbow joins it
  if (i + 1 === points.length - 2) pts.splice(pts.length - 1, 0, { ...points[points.length - 2] });
  // Interior bend points only: drop the pins and their stub ends (elbows only ever go between).
  return simplify(orthogonal(pts).slice(2, -2));
}
