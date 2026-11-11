// A small Gerber (RS-274X / X2) and Excellon reader for previewing fabrication files: apertures
// (C, R, O, P), flashes, draws, G02/G03 arcs, regions and clear polarity. Output is SVG path
// data in millimetres, y up, so the viewer draws what a fab house will read.
// ponytail: aperture macros (%AM) draw as their bounding circle and are reported; full macro
// evaluation is the upgrade path if KiCad round-rect pads need to look exact.

export type Polarity = "dark" | "clear";
export interface GerberOp { polarity: Polarity; kind: "fill" | "stroke"; d: string; width?: number }
export interface GerberLayer { name: string; role: LayerRole; ops: GerberOp[]; holes: { x: number; y: number; d: number }[]; warnings: string[]; bounds: Bounds }
export type LayerRole = "F.Cu" | "B.Cu" | "F.Mask" | "B.Mask" | "F.Silk" | "B.Silk" | "Edge" | "Drill" | "Other";
type Bounds = { x1: number; y1: number; x2: number; y2: number };
type Aperture = { shape: "C" | "R" | "O" | "P" | "M"; w: number; h: number; sides?: number };

const f = (n: number) => +n.toFixed(4);

export function roleOf(name: string, text: string): LayerRole {
  const fn = /%TF\.FileFunction,([^*]+)\*%/.exec(text)?.[1] ?? "";
  const n = name.toLowerCase();
  if (/^m48/i.test(text.trimStart()) || /\.(drl|xln)$/.test(n)) return "Drill";
  if (/Copper,L1|\.gtl$|f_cu/.test(fn + n)) return "F.Cu";
  if (/Copper,L\d+,Bot|\.gbl$|b_cu/.test(fn + n)) return "B.Cu";
  if (/Soldermask,Top|\.gts$|f_mask/.test(fn + n)) return "F.Mask";
  if (/Soldermask,Bot|\.gbs$|b_mask/.test(fn + n)) return "B.Mask";
  if (/Legend,Top|\.gto$|f_silk/.test(fn + n)) return "F.Silk";
  if (/Legend,Bot|\.gbo$|b_silk/.test(fn + n)) return "B.Silk";
  if (/Profile|\.gm1$|\.gko$|edge_cuts/.test(fn + n)) return "Edge";
  return "Other";
}

export function parseGerber(name: string, text: string): GerberLayer {
  const ops: GerberOp[] = [], warnings = new Set<string>();
  const b: Bounds = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  const grow = (x: number, y: number, r = 0) => { b.x1 = Math.min(b.x1, x - r); b.y1 = Math.min(b.y1, y - r); b.x2 = Math.max(b.x2, x + r); b.y2 = Math.max(b.y2, y + r); };
  const apertures = new Map<number, Aperture>();
  let decX = 6, decY = 6, unit = 1, polarity: Polarity = "dark", interp = 1, multi = true;
  let ap: Aperture | undefined, x = 0, y = 0;
  let region: string[] | null = null, contour = "";
  let stroke: { d: string; width: number } | null = null; // consecutive draws with one aperture share a path
  const endStroke = () => { if (stroke) ops.push({ polarity, kind: "stroke", d: stroke.d, width: stroke.width }); stroke = null; };
  const coord = (v: string | undefined, dec: number, current: number) => (v === undefined ? current : (Number(v) / 10 ** dec) * unit);
  const flash = (a: Aperture, cx: number, cy: number) => {
    const w = a.w, h = a.h;
    grow(cx, cy, Math.max(w, h) / 2);
    if (a.shape === "C" || a.shape === "M") ops.push({ polarity, kind: "fill", d: `M${f(cx - w / 2)} ${f(cy)}a${f(w / 2)} ${f(w / 2)} 0 1 0 ${f(w)} 0a${f(w / 2)} ${f(w / 2)} 0 1 0 ${f(-w)} 0Z` });
    else if (a.shape === "R") ops.push({ polarity, kind: "fill", d: `M${f(cx - w / 2)} ${f(cy - h / 2)}h${f(w)}v${f(h)}h${f(-w)}Z` });
    else if (a.shape === "O") {
      const r = Math.min(w, h) / 2;
      ops.push({ polarity, kind: "fill", d: w >= h
        ? `M${f(cx - w / 2 + r)} ${f(cy - r)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 0 ${f(2 * r)}h${f(-(w - 2 * r))}a${f(r)} ${f(r)} 0 0 1 0 ${f(-2 * r)}Z`
        : `M${f(cx - r)} ${f(cy - h / 2 + r)}a${f(r)} ${f(r)} 0 0 1 ${f(2 * r)} 0v${f(h - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(-2 * r)} 0Z` });
    } else {
      const n = a.sides ?? 6, r = w / 2;
      ops.push({ polarity, kind: "fill", d: Array.from({ length: n }, (_, k) => `${k ? "L" : "M"}${f(cx + r * Math.cos((2 * Math.PI * k) / n))} ${f(cy + r * Math.sin((2 * Math.PI * k) / n))}`).join("") + "Z" });
    }
  };
  const arc = (x0: number, y0: number, x1: number, y1: number, i: number, j: number, ccw: boolean) => {
    const cx = x0 + i, cy = y0 + j, r = Math.hypot(i, j);
    if (!multi) warnings.add("Single-quadrant arcs (G74) are drawn as multi-quadrant.");
    const a0 = Math.atan2(y0 - cy, x0 - cx), a1 = Math.atan2(y1 - cy, x1 - cx);
    let span = ccw ? a1 - a0 : a0 - a1;
    while (span <= 1e-9) span += 2 * Math.PI;
    if (Math.hypot(x1 - x0, y1 - y0) < 1e-6) { // full circle: two halves
      const mx = cx * 2 - x0, my = cy * 2 - y0;
      return `A${f(r)} ${f(r)} 0 0 ${ccw ? 1 : 0} ${f(mx)} ${f(my)}A${f(r)} ${f(r)} 0 0 ${ccw ? 1 : 0} ${f(x1)} ${f(y1)}`;
    }
    return `A${f(r)} ${f(r)} 0 ${span > Math.PI ? 1 : 0} ${ccw ? 1 : 0} ${f(x1)} ${f(y1)}`;
  };

  // Tokenise: %…% blocks hold extended commands; everything else splits on '*'.
  const tokens: { ext: boolean; body: string }[] = [];
  for (const part of text.split("%").map((p, i) => ({ p, ext: i % 2 === 1 })))
    for (const body of part.p.split("*")) { const t = body.replace(/\s+/g, ""); if (t) tokens.push({ ext: part.ext, body: t }); }

  for (const { ext, body } of tokens) {
    if (ext) {
      let m: RegExpExecArray | null;
      if ((m = /^FS[LT]?A?X(\d)(\d)Y(\d)(\d)/.exec(body))) { decX = Number(m[2]); decY = Number(m[4]); }
      else if (body === "MOIN") unit = 25.4;
      else if (body === "MOMM") unit = 1;
      else if (body === "LPD") { endStroke(); polarity = "dark"; }
      else if (body === "LPC") { endStroke(); polarity = "clear"; }
      else if ((m = /^ADD(\d+)([A-Za-z_][\w.$]*),?(.*)$/.exec(body))) {
        const [, code, shape, params] = m, v = params.split("X").map(Number).map((n) => n * unit);
        if (shape === "C") apertures.set(Number(code), { shape: "C", w: v[0], h: v[0] });
        else if (shape === "R" || shape === "O") apertures.set(Number(code), { shape, w: v[0], h: v[1] ?? v[0] });
        else if (shape === "P") apertures.set(Number(code), { shape: "P", w: v[0], h: v[0], sides: v[1] / unit });
        else { apertures.set(Number(code), { shape: "M", w: Math.max(0.2, ...v.filter((n) => n > 0 && n < 50)), h: 0 }); warnings.add("Aperture macros are drawn as circles (approximate)."); }
      } else if (/^AM/.test(body)) warnings.add("Aperture macros are drawn as circles (approximate).");
      continue;
    }
    let s = body;
    const g = /^G0?(\d+)/.exec(s);
    if (g) {
      const n = Number(g[1]);
      if (n === 1 || n === 2 || n === 3) interp = n;
      else if (n === 74) multi = false;
      else if (n === 75) multi = true;
      else if (n === 36) { endStroke(); region = []; contour = ""; }
      else if (n === 37) { if (contour) region!.push(contour + "Z"); if (region?.length) ops.push({ polarity, kind: "fill", d: region.join("") }); region = null; }
      else if (n === 4) continue; // comment
      s = s.slice(g[0].length);
      if (!s) continue;
    }
    if (/^M0?2/.test(s)) break;
    const sel = /^D(\d+)$/.exec(s);
    if (sel && Number(sel[1]) >= 10) { endStroke(); ap = apertures.get(Number(sel[1])); continue; }
    const m = /^(?:X([+-]?\d+))?(?:Y([+-]?\d+))?(?:I([+-]?\d+))?(?:J([+-]?\d+))?D0?([123])$/.exec(s);
    if (!m) continue;
    const nx = coord(m[1], decX, x), ny = coord(m[2], decY, y), i = coord(m[3], decX, 0), j = coord(m[4], decY, 0), op = Number(m[5]);
    if (region) {
      if (op === 2) { if (contour) region.push(contour + "Z"); contour = `M${f(nx)} ${f(ny)}`; }
      else if (op === 1) { if (!contour) contour = `M${f(x)} ${f(y)}`; contour += interp === 1 ? `L${f(nx)} ${f(ny)}` : arc(x, y, nx, ny, i, j, interp === 3); }
      grow(nx, ny);
    } else if (op === 3 && ap) { endStroke(); flash(ap, nx, ny); }
    else if (op === 1 && ap) {
      const width = ap.w;
      if (!stroke || stroke.width !== width) { endStroke(); stroke = { d: `M${f(x)} ${f(y)}`, width }; }
      stroke.d += interp === 1 ? `L${f(nx)} ${f(ny)}` : arc(x, y, nx, ny, i, j, interp === 3);
      grow(x, y, width / 2); grow(nx, ny, width / 2);
    } else if (op === 2) endStroke();
    x = nx; y = ny;
  }
  endStroke();
  return { name, role: roleOf(name, text), ops, holes: [], warnings: [...warnings], bounds: b };
}

export function parseExcellon(name: string, text: string): GerberLayer {
  const tools = new Map<string, number>(), holes: GerberLayer["holes"] = [];
  let unit = 1, tool = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^INCH/.test(line)) unit = 25.4;
    else if (/^METRIC/.test(line)) unit = 1;
    let m: RegExpExecArray | null;
    if ((m = /^T(\d+)C([\d.]+)/.exec(line))) tools.set(String(Number(m[1])), Number(m[2]) * unit);
    else if ((m = /^T(\d+)$/.exec(line))) tool = tools.get(String(Number(m[1]))) ?? 0;
    else if ((m = /^X([+-]?[\d.]+)Y([+-]?[\d.]+)/.exec(line)) && tool) {
      // Decimal coordinates only (KiCad's default); integers are read as 3.3 metric / 2.4 inch.
      const v = (s: string) => (s.includes(".") ? Number(s) : Number(s) / (unit === 1 ? 1000 : 10000)) * unit;
      holes.push({ x: v(m[1]), y: v(m[2]), d: tool });
    }
  }
  const xs = holes.map((h) => h.x), ys = holes.map((h) => h.y);
  return { name, role: "Drill", ops: [], holes, warnings: [], bounds: { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) } };
}

export const parseFabFile = (name: string, text: string) => (roleOf(name, text) === "Drill" ? parseExcellon(name, text) : parseGerber(name, text));

/** Read every file from a zip: stored entries directly, deflated ones through the browser's DecompressionStream. */
export async function unzip(bytes: Uint8Array): Promise<Record<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out: Record<string, string> = {};
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw Error("That file is not a zip.");
  let at = view.getUint32(end + 16, true);
  const count = view.getUint16(end + 10, true);
  for (let k = 0; k < count; k++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw Error("The zip's directory is damaged.");
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extra + comment;
    if (name.endsWith("/")) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) out[name] = new TextDecoder().decode(data);
    else if (method === 8) out[name] = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return out;
}
