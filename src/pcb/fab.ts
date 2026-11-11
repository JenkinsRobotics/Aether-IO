// Fabrication outputs: Gerber X2 (RS-274X with attributes) per layer, Excellon drill,
// pick-and-place and BOM CSV, packed in one zip the way board houses expect.
import type { Diagram } from "../wiring/model";
import { boardDevices, boardOutline, padOn, partBody, placedPads, type Pcb, type PlacedPad } from "./model";
import { zoneFill, type Knockout } from "./pour";
import { silkItems, silkWidth, textStrokes } from "./silk";

const MASK = 0.05; // solder-mask expansion per side
const n6 = (mm: number) => String(Math.round(mm * 1e6)); // 4.6 format, leading zeros omitted
const d4 = (mm: number) => mm.toFixed(6);

class Gerber {
  private apertures = new Map<string, number>();
  private body: string[] = [];
  constructor(private func: string, private h: number) {}
  private ap(def: string) {
    if (!this.apertures.has(def)) this.apertures.set(def, 10 + this.apertures.size);
    const code = this.apertures.get(def)!;
    this.body.push(`D${code}*`);
  }
  private xy = (x: number, y: number) => `X${n6(x)}Y${n6(this.h - y)}`;
  pad(p: PlacedPad, grow = 0) {
    const w = p.aw + 2 * grow, h = p.ah + 2 * grow;
    this.ap(p.shape === "circle" ? `C,${d4(w)}` : p.shape === "oval" ? `O,${d4(w)}X${d4(h)}` : `R,${d4(w)}X${d4(h)}`);
    this.body.push(`${this.xy(p.ax, p.ay)}D03*`);
  }
  flash(x: number, y: number, dia: number) { this.ap(`C,${d4(dia)}`); this.body.push(`${this.xy(x, y)}D03*`); }
  /** Switch between dark (adds copper) and clear (removes what earlier objects drew) polarity. */
  polarity(dark: boolean) { this.body.push(dark ? "%LPD*%" : "%LPC*%"); }
  region(points: [number, number][]) {
    if (points.length < 3) return;
    this.body.push("G36*", ...points.map(([x, y], i) => `${this.xy(x, y)}${i ? "D01" : "D02"}*`), "G37*");
  }
  knockout(k: Knockout) {
    if (k.kind === "pad") this.pad(k.pad, k.grow);
    else if (k.kind === "path") this.path(k.points, k.width);
    else this.flash(k.x, k.y, k.d);
  }
  path(points: [number, number][], width: number) {
    if (points.length < 2) return;
    this.ap(`C,${d4(width)}`);
    points.forEach(([x, y], i) => this.body.push(`${this.xy(x, y)}${i ? "D01" : "D02"}*`));
  }
  toString() {
    const aps = [...this.apertures].map(([def, code]) => `%ADD${code}${def}*%`);
    return [
      "%TF.GenerationSoftware,Aether,IO,0.1*%", `%TF.FileFunction,${this.func}*%`, "%TF.FilePolarity,Positive*%",
      "%FSLAX46Y46*%", "%MOMM*%", "%LPD*%", "G01*", ...aps, ...this.body, "M02*", "",
    ].join("\n");
  }
}

export function fabFiles(pcb: Pcb, s: Diagram, name: string): Record<string, string> {
  const pads = placedPads(pcb, s);
  const h = pcb.board.h;
  const fcu = new Gerber("Copper,L1,Top", h), bcu = new Gerber("Copper,L2,Bot", h);
  const fmask = new Gerber("Soldermask,Top", h), bmask = new Gerber("Soldermask,Bot", h);
  const fsilk = new Gerber("Legend,Top", h), bsilk = new Gerber("Legend,Bot", h), edge = new Gerber("Profile,NP", h);
  // Pours go first; everything after is drawn dark on top of them.
  for (const z of pcb.zones ?? []) {
    const g = z.layer === "F.Cu" ? fcu : bcu, f = zoneFill(pcb, pads, z);
    if (!f.outline.length) continue;
    g.region(f.outline);
    g.polarity(false); f.knockouts.forEach((k) => g.knockout(k));
    g.polarity(true); f.spokes.forEach((sp) => g.path(sp.points, sp.width));
    g.polarity(false); f.knockouts.filter((k) => !k.mine).forEach((k) => g.knockout(k));
    g.polarity(true);
  }
  for (const p of pads) {
    if (padOn(p, "F.Cu")) { fcu.pad(p); fmask.pad(p, MASK); }
    if (padOn(p, "B.Cu")) { bcu.pad(p); bmask.pad(p, MASK); }
  }
  for (const t of pcb.tracks) (t.layer === "F.Cu" ? fcu : bcu).path(t.points, t.width);
  for (const v of pcb.vias) { fcu.flash(v.x, v.y, v.size); bcu.flash(v.x, v.y, v.size); } // vias tented: no mask openings
  for (const part of pcb.parts) {
    const b = partBody(s, part);
    if (b) (part.side === "bottom" ? bsilk : fsilk).path([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y]], 0.15);
  }
  for (const t of silkItems(pcb, s)) for (const st of textStrokes(t)) (t.layer === "F.SilkS" ? fsilk : bsilk).path(st, silkWidth(t.size));
  edge.path(boardOutline(pcb), 0.1);

  // Excellon: plated holes from THT pads and vias, one tool per diameter.
  const holes = [...pads.filter((p) => p.drill).map((p) => ({ x: p.ax, y: p.ay, d: p.drill! })), ...pcb.vias.map((v) => ({ x: v.x, y: v.y, d: v.drill }))];
  const tools = [...new Set(holes.map((x) => x.d.toFixed(3)))].sort();
  const drl = [
    "M48", "; Aether IO drill file", "; FORMAT={-:-/ absolute / metric / decimal}", "FMAT,2", "METRIC,TZ",
    ...tools.map((d, i) => `T${i + 1}C${d}`), "%", "G90", "G05",
    ...tools.flatMap((d, i) => [`T${i + 1}`, ...holes.filter((x) => x.d.toFixed(3) === d).map((x) => `X${x.x.toFixed(3)}Y${(h - x.y).toFixed(3)}`)]),
    "M30", "",
  ].join("\n");

  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const parts = boardDevices(s).filter((v) => pcb.parts.some((p) => p.id === v.id));
  const pos = ["Ref,Val,Package,PosX,PosY,Rot,Side",
    ...pcb.parts.map((p) => { const b = partBody(s, p); return [p.ref, b?.value ?? "", b?.footprint.name ?? "", p.x.toFixed(3), (h - p.y).toFixed(3), String(p.rot), p.side === "bottom" ? "bottom" : "top"].map(cell).join(","); })].join("\n");
  const groups = new Map<string, { refs: string[]; value: string; footprint: string; mpn: string }>();
  for (const v of parts) {
    const b = s.boards[v.board], fp = partBody(s, pcb.parts.find((p) => p.id === v.id)!)?.footprint.name ?? "";
    const key = `${v.value ?? b.partNumber ?? b.name}|${fp}`;
    const g = groups.get(key) ?? { refs: [], value: v.value ?? b.partNumber ?? b.name, footprint: fp, mpn: b.part?.mpn ?? "" };
    g.refs.push(v.tag); groups.set(key, g);
  }
  const bom = ["Designator,Quantity,Value,Footprint,MPN", ...[...groups.values()].map((g) => [g.refs.join(" "), String(g.refs.length), g.value, g.footprint, g.mpn].map(cell).join(","))].join("\n");

  const base = name.replace(/[^A-Za-z0-9_-]+/g, "_") || "board";
  return {
    [`${base}-F_Cu.gtl`]: fcu.toString(), [`${base}-B_Cu.gbl`]: bcu.toString(),
    [`${base}-F_Mask.gts`]: fmask.toString(), [`${base}-B_Mask.gbs`]: bmask.toString(),
    [`${base}-F_Silkscreen.gto`]: fsilk.toString(), [`${base}-B_Silkscreen.gbo`]: bsilk.toString(), [`${base}-Edge_Cuts.gm1`]: edge.toString(),
    [`${base}.drl`]: drl, [`${base}-pos.csv`]: pos, [`${base}-bom.csv`]: bom,
  };
}

// Minimal zip (stored, no compression): enough for a handful of text files.
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder(), chunks: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = enc.encode(text), fname = enc.encode(name), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, fname.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, fname.length, true); cd.setUint32(42, offset, true);
    chunks.push(new Uint8Array(local.buffer), fname, data);
    central.push(new Uint8Array(cd.buffer), fname);
    offset += 30 + fname.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out;
}
