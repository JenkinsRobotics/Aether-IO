// What a copper pour actually fills: its clipped outline, minus clearance knockouts around
// other nets' copper, plus thermal spokes to its own through-hole pads. The canvas draws this
// with an SVG mask; the Gerber writer draws the same shapes with clear polarity (LPC).
// Order: fill dark → clear every knockout → spokes dark → clear other nets' knockouts again, so
// a spoke can never bridge into a neighbouring pad.
import { pointInPolygon, zoneOutline, type Pcb, type PlacedPad, type Zone } from "./model";

export type Knockout =
  | { kind: "pad"; pad: PlacedPad; grow: number; mine?: boolean }
  | { kind: "path"; points: [number, number][]; width: number; mine?: boolean }
  | { kind: "circle"; x: number; y: number; d: number; mine?: boolean };
export interface Fill { outline: [number, number][]; knockouts: Knockout[]; spokes: { points: [number, number][]; width: number }[] }

const SPOKE = 0.5; // thermal spoke width, mm

export function zoneFill(pcb: Pcb, pads: PlacedPad[], z: Zone): Fill {
  const outline = zoneOutline(pcb, z);
  const gap = Math.max(z.clearance ?? 0, pcb.rules.clearance);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  // Only knock out copper near this pour, so a second pour on the layer keeps its own copper.
  const box = { x0: Math.min(...xs) - gap, y0: Math.min(...ys) - gap, x1: Math.max(...xs) + gap, y1: Math.max(...ys) + gap };
  const near = (x: number, y: number, r: number) => x + r >= box.x0 && x - r <= box.x1 && y + r >= box.y0 && y - r <= box.y1;
  const knockouts: Knockout[] = [], spokes: Fill["spokes"] = [];
  if (!outline.length) return { outline, knockouts, spokes };
  for (const p of pads) {
    if (!(p.tht || z.layer === "F.Cu") || !near(p.ax, p.ay, Math.max(p.aw, p.ah))) continue;
    const mine = !!z.net && p.net === z.net;
    if (mine && !(p.tht && z.thermals !== false)) continue; // SMD pads join the pour solidly
    knockouts.push({ kind: "pad", pad: p, grow: gap, mine });
    if (mine) { // thermal relief: up to four spokes bridge the gap, each only if it lands in the pour
      const rx = p.aw / 2 + gap + SPOKE, ry = p.ah / 2 + gap + SPOKE;
      for (const [dx, dy] of [[rx, 0], [-rx, 0], [0, ry], [0, -ry]])
        if (pointInPolygon(p.ax + dx, p.ay + dy, outline)) spokes.push({ points: [[p.ax, p.ay], [p.ax + dx, p.ay + dy]], width: SPOKE });
    }
  }
  for (const t of pcb.tracks) {
    if (t.layer !== z.layer || (z.net && t.net === z.net) || !t.points.some(([x, y]) => near(x, y, t.width + gap))) continue;
    knockouts.push({ kind: "path", points: t.points, width: t.width + 2 * gap });
  }
  for (const v of pcb.vias) {
    if ((z.net && v.net === z.net) || !near(v.x, v.y, v.size)) continue;
    knockouts.push({ kind: "circle", x: v.x, y: v.y, d: v.size + 2 * gap });
  }
  return { outline, knockouts, spokes };
}
