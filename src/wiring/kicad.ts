// KiCad 6+ symbol libraries (.kicad_sym, s-expressions) <-> Aether boards.
// Pins keep their numbers, names, sides and header gaps; KiCad's 2.54 mm grid maps to one pin slot.
import { inferType, layoutBoard, type BoardDef, type PinDir, type PinRow, type Side, HEADER, PIN_PITCH } from "./model";

const KICAD_DIR: Record<string, PinDir> = {
  input: "in", output: "out", bidirectional: "bidir", tri_state: "bidir", passive: "passive",
  power_in: "power-in", power_out: "power-out", open_collector: "out", open_emitter: "out", no_connect: "nc",
};
const DIR_KICAD: Record<PinDir, string> = { in: "input", out: "output", bidir: "bidirectional", passive: "passive", "power-in": "power_in", "power-out": "power_out", nc: "no_connect" };
type S = string | S[];
const GRID = 2.54;

/** Minimal s-expression reader: lists, quoted strings (with escapes) and bare atoms. */
export function parseSexpr(text: string): S[] {
  let i = 0;
  const out: S[] = [];
  const stack: S[][] = [out];
  while (i < text.length) {
    const c = text[i];
    if (c === "(") { const list: S[] = []; stack.at(-1)!.push(list); stack.push(list); i++; }
    else if (c === ")") { if (stack.length < 2) throw new Error("Unbalanced parenthesis in KiCad file."); stack.pop(); i++; }
    else if (c === '"') {
      let s = "";
      for (i++; i < text.length && text[i] !== '"'; i++) {
        if (text[i] === "\\") { i++; s += text[i] === "n" ? "\n" : text[i]; } else s += text[i];
      }
      if (i >= text.length) throw new Error("Unterminated string in KiCad file.");
      stack.at(-1)!.push(s); i++;
    } else if (/\s/.test(c)) i++;
    else { const m = /^[^\s()"]+/.exec(text.slice(i))!; stack.at(-1)!.push(m[0]); i += m[0].length; }
  }
  if (stack.length !== 1) throw new Error("Unbalanced parenthesis in KiCad file.");
  return out;
}
const head = (s: S) => (Array.isArray(s) ? s[0] : undefined);
const kids = (s: S, name: string) => (Array.isArray(s) ? (s.filter((x) => head(x) === name) as S[][]) : []);
const kid = (s: S, name: string) => kids(s, name)[0];

/** Every symbol in a .kicad_sym library as an Aether board. */
export function importKicadSymbols(text: string, idFor: (name: string) => string): BoardDef[] {
  const root = parseSexpr(text).find((x) => head(x) === "kicad_symbol_lib");
  if (!root) throw new Error("Not a KiCad symbol library (.kicad_sym, KiCad 6 or newer).");
  const symbols = kids(root, "symbol");
  const byName = new Map(symbols.map((s) => [s[1] as string, s]));
  const pinsOf = (s: S[]): S[][] => {
    const own = [...kids(s, "pin"), ...kids(s, "symbol").flatMap((u) => kids(u, "pin"))];
    const parent = kid(s, "extends");
    return own.length || !parent ? own : pinsOf(byName.get(parent[1] as string) ?? []);
  };
  return symbols.map((s) => {
    const name = s[1] as string;
    const prop = (key: string) => {
      const p = kids(s, "property").find((x) => x[1] === key);
      const v = p?.[2] as string | undefined;
      return v && v !== "~" ? v : undefined;
    };
    const pins = pinsOf(s).map((p) => {
      const at = kid(p, "at") ?? [];
      const x = Number(at[1]), y = Number(at[2]), angle = Number(at[3] ?? 0);
      const side: Side = angle === 0 ? "left" : angle === 180 ? "right" : angle === 90 ? "bottom" : "top";
      const pinName = (kid(p, "name")?.[1] as string) ?? "";
      const number = (kid(p, "number")?.[1] as string) ?? "";
      const electrical = p[1] as string;
      return { x, y, side, label: pinName && pinName !== "~" ? pinName : number, number: number || undefined, electrical };
    });
    // Rows follow the drawing: top to bottom on the sides, left to right across top/bottom.
    const yTop = Math.max(...pins.filter((p) => p.side === "left" || p.side === "right").map((p) => p.y), 0);
    const rows: PinRow[] = [];
    const seen = new Set<string>();
    for (const side of ["left", "right"] as Side[]) {
      const list = pins.filter((p) => p.side === side).sort((a, b) => b.y - a.y);
      let next = 0;
      for (const p of list) {
        const slot = Math.max(next, Math.round((yTop - p.y) / GRID));
        for (; next < slot; next++) rows.push({ id: `gap-${side}-${next}`, label: "", side });
        next = slot + 1;
        rows.push(row(p, side, seen));
      }
    }
    for (const side of ["top", "bottom"] as Side[]) pins.filter((p) => p.side === side).sort((a, b) => a.x - b.x).forEach((p) => rows.push(row(p, side, seen)));
    const longest = (side: Side) => Math.max(0, ...rows.filter((r) => r.side === side).map((r) => r.label.length));
    const width = Math.min(600, Math.max(160, Math.round(((longest("left") + longest("right")) * 6.4 + 60) / 10) * 10));
    const value = prop("Value");
    const board = layoutBoard({ id: idFor(name), name, category: "KiCad import", partNumber: value && value !== name ? value : undefined, width }, rows);
    const part = { footprint: prop("Footprint"), datasheet: prop("Datasheet"), description: prop("Description") ?? prop("ki_description") };
    return Object.values(part).some(Boolean) ? { ...board, part } : board;
  });

  function row(p: { label: string; number?: string; electrical: string }, side: Side, seen: Set<string>): PinRow {
    const power = p.electrical === "power_in" || p.electrical === "power_out";
    const ground = inferType(p.label) === "ground";
    let id = (p.number ? `${side[0]}${p.number}` : p.label).replace(/[^A-Za-z0-9+\-_.]/g, "_");
    // KiCad allows stacked pins with one number; keep ids unique.
    while (seen.has(id)) id += "_";
    seen.add(id);
    return { id, number: p.number, label: p.label, side, type: power ? (ground ? "ground" : "power") : undefined, dir: KICAD_DIR[p.electrical] };
  }
}
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
const mm = (v: number) => String(Math.round(v * 1000) / 1000);

/** One or more boards as a KiCad symbol library. */
export function exportKicadSymbols(boards: BoardDef[]): string {
  const symbols = boards.filter((b) => b.style === "block").map((b) => {
    const half = Math.max(2, Math.ceil(b.width / 2 / PIN_PITCH)) * GRID; // body half-width on the grid
    const slots = Math.max(1, ...b.pins.filter((p) => p.side === "left" || p.side === "right").map((p) => Math.round((p.offset - HEADER - 17) / PIN_PITCH) + 1));
    const top = Math.ceil((slots + 1) / 2) * GRID, bottom = top - (slots + 1) * GRID;
    const pins = b.pins.map((p) => {
      const kind = p.dir ? DIR_KICAD[p.dir] : p.type === "power" || p.type === "ground" ? "power_in" : p.type ? "bidirectional" : "passive";
      let at: [number, number, number];
      if (p.side === "left" || p.side === "right") {
        const y = top - (Math.round((p.offset - HEADER - 17) / PIN_PITCH) + 1) * GRID;
        at = p.side === "left" ? [-half - GRID, y, 0] : [half + GRID, y, 180];
      } else {
        const x = Math.round(((p.offset / b.width) * 2 - 1) * half / GRID) * GRID;
        at = p.side === "top" ? [x, top + GRID, 270] : [x, bottom - GRID, 90];
      }
      return `      (pin ${kind} line (at ${mm(at[0])} ${mm(at[1])} ${at[2]}) (length ${GRID})\n        (name ${q(p.label)} (effects (font (size 1.27 1.27))))\n        (number ${q(p.number ?? p.id)} (effects (font (size 1.27 1.27)))))`;
    }).join("\n");
    const prop = (key: string, value: string, y: number, hide = false) =>
      `    (property ${q(key)} ${q(value)} (at 0 ${mm(y)} 0) (effects (font (size 1.27 1.27))${hide ? " hide" : ""}))`;
    const name = b.name.replace(/[:/\\]/g, "_");
    return [
      `  (symbol ${q(name)} (in_bom yes) (on_board yes)`,
      prop("Reference", b.glyph === "relay" ? "K" : "U", top + 2 * GRID),
      prop("Value", b.partNumber ?? b.name, top + GRID),
      prop("Footprint", b.part?.footprint ?? "", bottom - GRID, true),
      prop("Datasheet", b.part?.datasheet ?? "~", bottom - 2 * GRID, true),
      prop("Description", b.part?.description ?? "", bottom - 3 * GRID, true),
      `    (symbol ${q(`${name}_0_1`)}`,
      `      (rectangle (start ${mm(-half)} ${mm(top)}) (end ${mm(half)} ${mm(bottom)}) (stroke (width 0.254) (type default)) (fill (type background)))`,
      `    )`,
      `    (symbol ${q(`${name}_1_1`)}`,
      pins,
      `    )`,
      `  )`,
    ].join("\n");
  });
  return `(kicad_symbol_lib (version 20231120) (generator "aether_io")\n${symbols.join("\n")}\n)\n`;
}
