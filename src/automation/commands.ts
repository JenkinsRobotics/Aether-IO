// One validated command API over the .aetherio document. The in-app agent, the local CLI/MCP
// server and Studio's saved-file worker all run these same pure functions (Aether Map's pattern):
// a command reads a project and returns a result, plus the next project when it writes.
import catalogText from "../../service/aether_io_service/automation-commands.json?raw";
import type { Project } from "../model";
import { drc } from "../pcb/drc";
import { designReview } from "../review";
import { newPcb, padOn, pcbId, placedPads, ratsnest, snapMM, syncFromSchematic, type Pcb } from "../pcb/model";
import { newSchematic, newSystemSheet } from "../wiring/legacy";
import { BUILT_IN } from "../wiring/library";
import { kicadNetlist, spiceNetlist } from "../wiring/netlist";
import {
  SHEETS, TAGS, WIRE_COLORS, addDevice, numberWiresByNet, check, connect, describePin, emptyDiagram, netNames, nets, quickConnect, removeItems, wireListCSV, wireNumber,
  type BoardDef, type Device, type Diagram, type LineKind, type Side, type Wire,
} from "../wiring/model";

type Field = { type: "string" | "number" | "integer" | "boolean"; enum?: unknown[]; minimum?: number; maximum?: number; minLength?: number; maxLength?: number };
export interface Descriptor { id: string; title: string; description: string; writes: boolean; inputSchema: { type: "object"; properties: Record<string, Field>; required: string[]; additionalProperties: false } }
export type Arguments = Record<string, unknown>;

/** Studio checks file authority (app, id, expected_revision); products never see it as an argument. */
export const fileArguments = new Set(["app", "id", "expected_revision"]);
export const catalog = JSON.parse(catalogText) as Descriptor[];
export const ioCommands: Descriptor[] = catalog.map((c) => ({ ...c, inputSchema: { ...c.inputSchema,
  properties: Object.fromEntries(Object.entries(c.inputSchema.properties).filter(([k]) => !fileArguments.has(k))),
  required: c.inputSchema.required.filter((k) => !fileArguments.has(k)),
} }));

/** Every runtime validates against the catalog; provider-side schemas are guidance, not authority. */
export function validateCommand(command: string, args: unknown): asserts args is Arguments {
  const d = ioCommands.find((c) => c.id === command);
  if (!d) throw Error("Unknown Aether IO command.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("Expected an argument object.");
  for (const [key, value] of Object.entries(args)) {
    if (fileArguments.has(key)) continue;
    const f = d.inputSchema.properties[key];
    if (!f) throw Error(`Unknown argument: ${key}.`);
    if (f.type === "boolean") { if (typeof value !== "boolean") throw Error(`Invalid ${key}: use true or false.`); continue; }
    if (f.type === "string") {
      if (typeof value !== "string" || value.length < (f.minLength ?? 0) || value.length > (f.maxLength ?? 10000)) throw Error(`Invalid ${key}.`);
    } else if (typeof value !== "number" || !Number.isFinite(value) || (f.type === "integer" && !Number.isInteger(value)) || value < (f.minimum ?? -Infinity) || value > (f.maximum ?? Infinity)) throw Error(`Invalid ${key}.`);
    if (f.enum && !f.enum.includes(value)) throw Error(`Invalid ${key}: use one of ${f.enum.filter(Boolean).join(", ")}.`);
  }
  for (const key of d.inputSchema.required) if (!Object.hasOwn(args, key)) throw Error(`Missing argument: ${key}.`);
}

// ── Document access ──────────────────────────────────────────────────────────

type SheetName = "wiring" | "schematic" | "system";
const SECTION: Record<SheetName, "diagram" | "schematic" | "system"> = { wiring: "diagram", schematic: "schematic", system: "system" };
function sheetOf(p: Project, name: unknown): { key: "diagram" | "schematic" | "system"; d: Diagram } {
  const sheet = (name ?? "wiring") as SheetName, key = SECTION[sheet];
  const d = p[key] ?? (sheet === "schematic" ? newSchematic(p) : sheet === "system" ? newSystemSheet() : emptyDiagram());
  return { key, d };
}
function findDevice(d: Diagram, ref: unknown): Device {
  const r = String(ref);
  const v = d.devices.find((x) => x.id === r) ?? d.devices.find((x) => x.tag.toLowerCase() === r.toLowerCase());
  if (!v) throw Error(`No device "${r}" on this sheet. Inspect section devices for ids and designators.`);
  return v;
}
function findPin(d: Diagram, v: Device, ref: unknown) {
  const r = String(ref).toLowerCase(), b = d.boards[v.board];
  const p = b?.pins.find((x) => x.id.toLowerCase() === r) ?? b?.pins.find((x) => x.label.toLowerCase() === r) ?? b?.pins.find((x) => x.number?.toLowerCase() === r);
  if (!p) throw Error(`${v.tag} has no pin "${ref}". Its pins: ${b?.pins.map((x) => x.label || x.id).join(", ")}.`);
  return `${v.id}:${p.id}`;
}
const tagList = (s: unknown) => String(s).split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).map((t) => {
  if (!TAGS.some((x) => x.id === t)) throw Error(`Unknown tag ${t}: use ${TAGS.map((x) => x.id).join(", ")}.`);
  return t;
});
const colorOf = (s: unknown) => {
  const c = String(s).toLowerCase();
  if (c && !WIRE_COLORS.some((x) => x.id === c)) throw Error(`Unknown colour ${c}: use ${WIRE_COLORS.map((x) => x.id).join(", ")}.`);
  return c || undefined;
};
/** Optional booleans and strings: an empty string clears the field. */
const opt = <T,>(args: Arguments, key: string, map: (v: unknown) => T) => (Object.hasOwn(args, key) ? { [key]: map(args[key]) } : {});
function wirePatch(args: Arguments): Partial<Wire> {
  return {
    ...opt(args, "tags", tagList), ...opt(args, "color", colorOf),
    ...opt(args, "line", (v) => (v ? (v as LineKind) : undefined)), ...opt(args, "arrow", (v) => (v ? true : undefined)),
    ...opt(args, "planned", (v) => (v ? true : undefined)), ...opt(args, "reference", (v) => (v ? true : undefined)),
    ...opt(args, "gauge", (v) => (v ? String(v) : undefined)),
    ...(args.reset_route ? { path: undefined, mid: undefined } : {}),
  } as Partial<Wire>;
}
const page = <T,>(items: T[], args: Arguments, describe: (x: T) => unknown) => {
  const offset = (args.offset as number | undefined) ?? 0, limit = (args.limit as number | undefined) ?? 25;
  return { total: items.length, items: items.slice(offset, offset + limit).map(describe), next_offset: offset + limit < items.length ? offset + limit : null };
};
const boardSummary = (b: BoardDef) => ({ id: b.id, name: b.name, category: b.category, pins: b.pins.map((p) => p.label || p.id) });
const pcbOf = (p: Project): Pcb => p.pcb ?? newPcb();
const deviceSummary = (d: Diagram) => (v: Device) => ({ id: v.id, tag: v.tag, board: v.board, name: v.title || d.boards[v.board]?.name, value: v.value, x: v.x, y: v.y,
  pins: d.boards[v.board]?.pins.map((p) => p.label || p.id) });

// ── Dispatcher ───────────────────────────────────────────────────────────────

/** Pure: no IO, no history. Writes return the next document; the host commits it as one undo step. */
export function runDocumentCommand(command: string, project: Project, input: unknown): { result: Arguments; document?: Project } {
  validateCommand(command, input);
  const args = Object.fromEntries(Object.entries(input).filter(([k]) => !fileArguments.has(k)));
  const write = (patch: Partial<Project>, result: Arguments = {}) => ({ result: { changed: true, ...result }, document: { ...project, ...patch } });

  switch (command) {
    case "io.document.inspect": {
      const section = (args.section as string | undefined) ?? "summary";
      if (section === "summary") {
        const sheets = Object.fromEntries((["wiring", "schematic", "system"] as SheetName[]).map((s) => {
          const x = project[SECTION[s]];
          return [s, x ? { devices: x.devices.length, wires: x.wires.length, size: x.sheet.size, title: x.sheet.title.title } : null];
        }));
        const pcb = project.pcb;
        return { result: { name: project.name, sheets, pcb: pcb ? { board_mm: [pcb.board.w, pcb.board.h], parts: pcb.parts.length, tracks: pcb.tracks.length, vias: pcb.vias.length, pours: pcb.zones?.length ?? 0 } : null,
          library_boards: project.library?.length ?? 0, built_in_boards: BUILT_IN.length } };
      }
      if (section === "boards") {
        const { d } = sheetOf(project, args.sheet);
        const q = String(args.query ?? "").toLowerCase();
        const all = [...Object.values(d.boards).filter((b) => !BUILT_IN.some((x) => x.id === b.id)), ...(project.library ?? []), ...BUILT_IN];
        const unique = all.filter((b, i) => all.findIndex((x) => x.id === b.id) === i && (!q || `${b.name} ${b.category} ${b.id}`.toLowerCase().includes(q)));
        return { result: page(unique, args, boardSummary) };
      }
      if (section === "pcb") {
        const pcb = pcbOf(project), s = sheetOf(project, "schematic").d, pads = placedPads(pcb, s);
        return { result: { board_mm: pcb.board, rules: pcb.rules, ...page(pcb.parts, args, (part) => ({ ref: part.ref, x_mm: part.x, y_mm: part.y, rot: part.rot,
          pads: pads.filter((x) => x.part === part.id).map((x) => ({ pad: `${part.ref}.${x.id}`, net: x.net ?? null })) })),
          unrouted: ratsnest(pcb, pads).map((r) => `${r.net}: ${r.a.ref}.${r.a.id} → ${r.b.ref}.${r.b.id}`).slice(0, 40) } };
      }
      const { d } = sheetOf(project, args.sheet);
      if (section === "devices") return { result: page(d.devices, args, deviceSummary(d)) };
      if (section === "wires") return { result: page(d.wires, args, (w) => ({ id: w.id, number: wireNumber(d, w.id), from: describePin(d, w.from), to: describePin(d, w.to),
        tags: w.tags, line: w.line, arrow: !!w.arrow, color: w.color, planned: !!w.planned, reference: !!w.reference })) };
      const net = nets(d), names = netNames(d, net), members = new Map<number, string[]>();
      for (const [k, n] of net) members.set(n, [...(members.get(n) ?? []), describePin(d, k)]);
      return { result: page([...members], args, ([n, pins]) => ({ net: names.get(n), pins })) };
    }
    case "io.check.run": {
      if (args.target === "pcb") {
        const v = drc(pcbOf(project), sheetOf(project, "schematic").d);
        return { result: { errors: v.filter((x) => x.level === "error").length, findings: v.slice(0, 60).map((x) => ({ level: x.level, message: x.message })) } };
      }
      const f = check(sheetOf(project, args.target).d);
      return { result: { warnings: f.filter((x) => x.level === "warning").length, findings: f.slice(0, 60).map((x) => ({ level: x.level, message: x.message })) } };
    }
    case "io.review.run": {
      const items = designReview(project);
      return { result: { errors: items.filter((x) => x.level === "error").length, warnings: items.filter((x) => x.level === "warning").length, items: items.slice(0, 80) } };
    }
    case "io.wire.renumber": {
      const { key, d } = sheetOf(project, args.sheet);
      return write({ [key]: numberWiresByNet(d, (args.start as number | undefined) ?? 100) }, { wires: d.wires.length });
    }
    case "io.export.text": {
      const { d } = sheetOf(project, args.sheet);
      const text = args.format === "kicad-netlist" ? kicadNetlist(d, `${project.name}.aetherio`) : args.format === "spice" ? spiceNetlist(d, project.name) : wireListCSV(d);
      if (new TextEncoder().encode(text).length > 24 * 1024) throw Error("The export is larger than 24 KiB; save it from the app instead.");
      return { result: { format: args.format, text } };
    }
    case "io.device.add": {
      const { key, d } = sheetOf(project, args.sheet);
      const board = d.boards[String(args.board)] ?? project.library?.find((b) => b.id === args.board) ?? BUILT_IN.find((b) => b.id === args.board);
      if (!board) throw Error(`Unknown board ${args.board}. Inspect section boards to find one.`);
      const s = SHEETS[d.sheet.size];
      let next = addDevice(d, board, (args.x as number | undefined) ?? s.w / 2 - board.width / 2, (args.y as number | undefined) ?? s.h / 3 + (d.devices.length % 6) * 20);
      const v = next.devices.at(-1)!;
      const extra = { ...opt(args, "tag", String), ...opt(args, "title", String), ...opt(args, "value", String), ...opt(args, "note", String) };
      if (extra.tag && next.devices.some((x) => x.id !== v.id && x.tag === extra.tag)) throw Error(`Designator ${extra.tag} is already used.`);
      next = { ...next, devices: next.devices.map((x) => (x.id === v.id ? { ...x, ...extra } : x)) };
      return write({ [key]: next }, { created: { device_id: v.id, tag: extra.tag ?? v.tag } });
    }
    case "io.device.update": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      const patch = { ...opt(args, "tag", String), ...opt(args, "title", (x) => String(x) || undefined), ...opt(args, "value", (x) => String(x) || undefined),
        ...opt(args, "note", (x) => String(x) || undefined), ...opt(args, "x", Number), ...opt(args, "y", Number), ...opt(args, "view", (x) => x as Device["view"]) };
      if (patch.tag !== undefined && (!patch.tag || d.devices.some((x) => x.id !== v.id && x.tag === patch.tag))) throw Error(`Designator "${patch.tag}" is empty or already used.`);
      return write({ [key]: { ...d, devices: d.devices.map((x) => (x.id === v.id ? { ...x, ...patch } : x)) } }, { device_id: v.id });
    }
    case "io.device.remove": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      return write({ [key]: removeItems(d, new Set([v.id])) }, { removed: v.tag });
    }
    case "io.device.extend": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      const r = quickConnect(d, v.id, args.side as Side);
      if (!r) throw Error("That device cannot be extended.");
      return write({ [key]: r.diagram }, { created: { device_id: r.id, tag: r.diagram.devices.find((x) => x.id === r.id)!.tag, wire_id: r.diagram.wires.at(-1)?.id } });
    }
    case "io.wire.connect": {
      const { key, d } = sheetOf(project, args.sheet);
      const from = findPin(d, findDevice(d, args.from_device), args.from_pin), to = findPin(d, findDevice(d, args.to_device), args.to_pin);
      if (from === to) throw Error("A wire needs two different pins.");
      const wired = connect(d, from, to);
      if (wired === d) throw Error("Those pins are already wired together.");
      const w = wired.wires.at(-1)!;
      const next = { ...wired, wires: wired.wires.map((x) => (x.id === w.id ? { ...x, ...wirePatch(args) } : x)) };
      return write({ [key]: next }, { created: { wire_id: w.id, number: wireNumber(next, w.id) } });
    }
    case "io.wire.update": {
      const { key, d } = sheetOf(project, args.sheet);
      const w = d.wires.find((x) => x.id === args.wire) ?? d.wires.find((x) => wireNumber(d, x.id).toLowerCase() === String(args.wire).toLowerCase());
      if (!w) throw Error(`No wire ${args.wire}. Inspect section wires.`);
      return write({ [key]: { ...d, wires: d.wires.map((x) => (x.id === w.id ? { ...x, ...wirePatch(args) } : x)) } }, { wire_id: w.id });
    }
    case "io.wire.remove": {
      const { key, d } = sheetOf(project, args.sheet);
      const w = d.wires.find((x) => x.id === args.wire) ?? d.wires.find((x) => wireNumber(d, x.id).toLowerCase() === String(args.wire).toLowerCase());
      if (!w) throw Error(`No wire ${args.wire}.`);
      return write({ [key]: { ...d, wires: d.wires.filter((x) => x.id !== w.id) } }, { removed: w.id });
    }
    case "io.sheet.update": {
      const { key, d } = sheetOf(project, args.sheet);
      const title = { ...d.sheet.title, ...opt(args, "title", String), ...opt(args, "drawing", String), ...opt(args, "revision", String), ...opt(args, "company", String) };
      const sheet = { ...d.sheet, title, ...opt(args, "theme", String), ...opt(args, "size", (x) => x as Diagram["sheet"]["size"]), ...(Object.hasOwn(args, "view") ? { deviceView: args.view as Diagram["sheet"]["deviceView"] } : {}), ...(Object.hasOwn(args, "jumps") ? { jumps: args.jumps ? true : undefined } : {}) };
      return write({ [key]: { ...d, sheet } });
    }
    case "io.pcb.sync": {
      const r = syncFromSchematic(pcbOf(project), sheetOf(project, "schematic").d);
      return write({ pcb: r.pcb }, { added: r.added, removed: r.removed });
    }
    case "io.pcb.board": {
      const pcb = pcbOf(project), n = (k: string, fallback: number) => (args[k] as number | undefined) ?? fallback;
      const board = { w: n("w_mm", pcb.board.w), h: n("h_mm", pcb.board.h), radius: n("radius_mm", pcb.board.radius) };
      const rules = { ...pcb.rules, track: n("track_mm", pcb.rules.track), clearance: n("clearance_mm", pcb.rules.clearance) };
      return write({ pcb: { ...pcb, board, rules } });
    }
    case "io.pcb.place": {
      const pcb = pcbOf(project), ref = String(args.part).toLowerCase();
      const part = pcb.parts.find((p) => p.ref.toLowerCase() === ref || p.id === args.part);
      if (!part) throw Error(`No footprint ${args.part}. Run io.pcb.sync first, then inspect section pcb.`);
      if (Object.hasOwn(args, "rot") && (args.rot as number) % 90) throw Error("Rotation must be 0, 90, 180 or 270.");
      const moved = { ...part, x: snapMM(args.x_mm as number), y: snapMM(args.y_mm as number), ...(Object.hasOwn(args, "rot") ? { rot: args.rot as 0 | 90 | 180 | 270 } : {}),
        ...(Object.hasOwn(args, "side") ? { side: args.side === "bottom" ? ("bottom" as const) : undefined } : {}) };
      return write({ pcb: { ...pcb, parts: pcb.parts.map((p) => (p.id === part.id ? moved : p)) } });
    }
    case "io.pcb.track": {
      const pcb = pcbOf(project), pads = placedPads(pcb, sheetOf(project, "schematic").d);
      const pad = (ref: unknown) => {
        const [r, n] = String(ref).split(".");
        const p = pads.find((x) => x.ref.toLowerCase() === r.toLowerCase() && x.id === n);
        if (!p) throw Error(`No pad ${ref}. Use designator.pad, e.g. R1.2.`);
        return p;
      };
      const a = pad(args.from_pad), b = pad(args.to_pad);
      if (a.net && b.net && a.net !== b.net) throw Error(`${args.from_pad} is on ${a.net} but ${args.to_pad} is on ${b.net}.`);
      const layer = (args.layer as "F.Cu" | "B.Cu" | undefined) ?? "F.Cu";
      if (!padOn(a, layer) || !padOn(b, layer)) throw Error(`Both pads must have copper on ${layer}; surface-mount pads are only on their part's side.`);
      const points: [number, number][] = [[a.ax, a.ay], [b.ax, a.ay], [b.ax, b.ay]].filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]) as [number, number][];
      const track = { id: pcbId("t"), net: a.net ?? b.net, layer, width: (args.width_mm as number | undefined) ?? pcb.rules.track, points };
      return write({ pcb: { ...pcb, tracks: [...pcb.tracks, track] } }, { created: { track_id: track.id, net: track.net ?? null } });
    }
    case "io.pcb.pour": {
      const pcb = pcbOf(project), x = (args.x_mm as number | undefined) ?? 0, y = (args.y_mm as number | undefined) ?? 0;
      const w = (args.w_mm as number | undefined) ?? pcb.board.w, h = (args.h_mm as number | undefined) ?? pcb.board.h;
      const zone = { id: pcbId("z"), net: String(args.net), layer: (args.layer as "F.Cu" | "B.Cu" | undefined) ?? "F.Cu", points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][] };
      return write({ pcb: { ...pcb, zones: [...(pcb.zones ?? []), zone] } }, { created: { zone_id: zone.id } });
    }
    case "io.pcb.text": {
      const pcb = pcbOf(project);
      const t = { id: pcbId("s"), text: String(args.text), x: args.x_mm as number, y: args.y_mm as number, size: (args.size_mm as number | undefined) ?? 1.5,
        layer: args.side === "bottom" ? ("B.SilkS" as const) : ("F.SilkS" as const), rot: 0 as const };
      return write({ pcb: { ...pcb, texts: [...(pcb.texts ?? []), t] } }, { created: { text_id: t.id } });
    }
  }
  throw Error("Unknown Aether IO command.");
}

/** Text in, text out, for the CLI and Studio worker: parse, run, serialize the same way the app saves. */
export function runCommand(command: string, content: string, args: unknown): { result: Arguments; content?: string } {
  const project = JSON.parse(content) as Project;
  if (!project?.id || !Array.isArray(project.parts) || !Array.isArray(project.wires) || typeof project.code !== "string") throw Error("This is not an Aether IO document.");
  const r = runDocumentCommand(command, project, args);
  return r.document ? { result: r.result, content: JSON.stringify(r.document) } : { result: r.result };
}
