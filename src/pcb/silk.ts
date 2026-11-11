// Silkscreen text as strokes: Gerber has no fonts, so text is drawn with a small vector stroke
// font, the same strokes on screen and in the file. Glyphs sit on a 4 × 6 grid (y down); each
// point is two digits "xy", strokes are separated by commas. Lowercase prints as capitals.
import type { Diagram } from "../wiring/model";
import { partBody, type Pcb, type SilkText } from "./model";

const GLYPHS: Record<string, string> = {
  A: "06 02 20 42 46,04 44", B: "06 00 30 41 42 33 03,33 44 45 36 06", C: "41 30 10 01 05 16 36 45", D: "00 30 41 45 36 06 00",
  E: "40 00 06 46,03 33", F: "40 00 06,03 33", G: "41 30 10 01 05 16 36 45 43 23", H: "00 06,40 46,03 43", I: "10 30,20 26,16 36",
  J: "40 45 36 16 05", K: "00 06,40 03 46", L: "00 06 46", M: "06 00 23 40 46", N: "06 00 46 40", O: "10 30 41 45 36 16 05 01 10",
  P: "06 00 30 41 42 33 03", Q: "10 30 41 45 36 16 05 01 10,24 46", R: "06 00 30 41 42 33 03,23 46", S: "41 30 10 01 02 13 33 44 45 36 16 05",
  T: "00 40,20 26", U: "00 05 16 36 45 40", V: "00 26 40", W: "00 16 23 36 40", X: "00 46,40 06", Y: "00 23 40,23 26", Z: "00 40 06 46",
  0: "10 30 41 45 36 16 05 01 10,05 41", 1: "11 20 26,16 36", 2: "01 10 30 41 42 06 46", 3: "01 10 30 41 42 33 13,33 44 45 36 16 05",
  4: "30 04 44,30 36", 5: "40 00 02 32 43 45 36 16 05", 6: "41 30 10 01 05 16 36 45 44 33 13 04", 7: "00 40 16",
  8: "13 02 01 10 30 41 42 33 13 04 05 16 36 45 44 33", 9: "42 33 13 02 01 10 30 41 45 36 16 05",
  "-": "03 43", "+": "03 43,21 25", ".": "25 26", ",": "25 17", "/": "06 40", ":": "21 22,24 25", "(": "30 11 15 36", ")": "10 31 35 16",
  _: "06 46", "=": "02 42,04 44", "#": "10 16,30 36,02 42,04 44", "%": "00 01,06 40,45 46", "'": "20 22", "*": "21 25,02 44,04 42",
  "<": "40 03 46", ">": "00 43 06", "!": "20 24,25 26", "?": "01 10 30 41 42 24,25 26", "~": "03 12 34 43",
};
const ADVANCE = 6; // grid units per character (4 glyph + 2 space)

/** Line width for text of a given cap height; fabs want ≥ 0.15 mm silk. */
export const silkWidth = (size: number) => Math.max(0.15, size * 0.15);

/** The strokes of a text item in board millimetres, centred on (x, y), mirrored on the bottom side. */
export function textStrokes(t: Pick<SilkText, "text" | "x" | "y" | "size" | "rot" | "layer">): [number, number][][] {
  const k = t.size / 6, chars = [...t.text.toUpperCase()];
  const half = ((chars.length * ADVANCE - 2) * k) / 2, mirror = t.layer === "B.SilkS" ? -1 : 1;
  const a = (t.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const place = (gx: number, gy: number): [number, number] => {
    const lx = (gx * k - half) * mirror, ly = gy * k - t.size / 2;
    return [t.x + lx * cos - ly * sin, t.y + lx * sin + ly * cos];
  };
  return chars.flatMap((c, i) => (GLYPHS[c] ?? "").split(",").filter(Boolean).map((stroke) =>
    stroke.split(" ").map((xy) => place(i * ADVANCE + Number(xy[0]), Number(xy[1])))));
}

export const REF_SIZE = 1;
/** Everything printed on silkscreen: reference designators above each footprint, then free text. */
export function silkItems(pcb: Pcb, s: Diagram): (Omit<SilkText, "id"> & { id: string; ref?: boolean })[] {
  const refs = pcb.showRefs === false ? [] : pcb.parts.flatMap((p) => {
    const b = partBody(s, p);
    return b ? [{ id: `ref:${p.id}`, ref: true, text: p.ref, x: b.x + b.w / 2, y: b.y - 0.4 - REF_SIZE / 2, size: REF_SIZE, layer: p.side === "bottom" ? "B.SilkS" as const : "F.SilkS" as const, rot: 0 as const }] : [];
  });
  return [...refs, ...(pcb.texts ?? [])];
}
