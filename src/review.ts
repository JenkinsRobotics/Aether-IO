// Design review: one release-readiness list across the whole .aetherio document (Flux's
// review tab, but rule-based and deterministic). Sheet checks and ERC, PCB DRC, then the
// checks a reviewer would ask for: decoupling, footprints, MPNs and the power budget.
import type { Project } from "./model";
import { drc } from "./pcb/drc";
import { ratsnest, placedPads, boardDevices } from "./pcb/model";
import { newSchematic } from "./wiring/legacy";
import { check, nets, pinKey, powerBudget, type Diagram } from "./wiring/model";

export type ReviewLevel = "error" | "warning" | "info" | "pass";
export interface ReviewItem { area: string; level: ReviewLevel; message: string }

const SHEETS = [["diagram", "Wiring"], ["schematic", "Schematic"], ["system", "System"]] as const;

/** ICs and modules (block parts) whose power pins have no capacitor to ground on the same net. */
function decoupling(d: Diagram): ReviewItem[] {
  const net = nets(d), out: ReviewItem[] = [];
  const groundNets = new Set<number>();
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b) continue;
    if (b.symbol === "ground") { const n = net.get(pinKey(v.id, b.pins[0].id)); if (n !== undefined) groundNets.add(n); }
    for (const p of b.pins) if (p.type === "ground") { const n = net.get(pinKey(v.id, p.id)); if (n !== undefined) groundNets.add(n); }
  }
  // Capacitor pairs: (net of one leg, net of the other).
  const caps = d.devices.filter((v) => d.boards[v.board]?.symbol === "capacitor").map((v) => d.boards[v.board].pins.map((p) => net.get(pinKey(v.id, p.id))));
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b || b.style !== "block") continue;
    for (const p of b.pins) {
      if (p.type !== "power" && p.dir !== "power-in") continue;
      const n = net.get(pinKey(v.id, p.id));
      if (n === undefined) continue; // unconnected power pins are ERC's job
      if (!caps.some(([a, c]) => (a === n && c !== undefined && groundNets.has(c)) || (c === n && a !== undefined && groundNets.has(a))))
        out.push({ area: "Schematic", level: "warning", message: `${v.tag} ${p.label} has no decoupling capacitor to ground on its net.` });
    }
  }
  return out;
}

export function designReview(p: Project): ReviewItem[] {
  const out: ReviewItem[] = [];
  for (const [key, area] of SHEETS) {
    const d = p[key];
    if (!d?.devices.length) continue;
    const findings = check(d);
    for (const f of findings) out.push({ area, level: "warning", message: f.message });
    if (!findings.length) out.push({ area, level: "pass", message: `${d.devices.length} devices and ${d.wires.length} wires pass the ${key === "schematic" ? "electrical rule checks" : "wiring checks"}.` });
  }
  // Older files convert their toy schematic on the fly, exactly as the PCB workspace does.
  const s = p.schematic ?? (p.pcb ? newSchematic(p) : undefined);
  if (s?.devices.length) {
    const dec = decoupling(s);
    out.push(...dec);
    if (!dec.length && s.devices.some((v) => s.boards[v.board]?.style === "block")) out.push({ area: "Schematic", level: "pass", message: "Every IC and module power pin has a decoupling capacitor." });
    const parts = boardDevices(s);
    const noMpn = parts.filter((v) => !s.boards[v.board]?.part?.mpn && !v.value);
    if (noMpn.length) out.push({ area: "BOM", level: "info", message: `${noMpn.length} part${noMpn.length === 1 ? "" : "s"} without an MPN or value (${noMpn.slice(0, 6).map((v) => v.tag).join(", ")}${noMpn.length > 6 ? "…" : ""}); add them before ordering.` });
    const noFootprint = parts.filter((v) => !s.boards[v.board]?.part?.footprint);
    if (noFootprint.length) out.push({ area: "PCB", level: "info", message: `${noFootprint.length} part${noFootprint.length === 1 ? " uses" : "s use"} a generated footprint (${noFootprint.slice(0, 6).map((v) => v.tag).join(", ")}${noFootprint.length > 6 ? "…" : ""}); set a KiCad footprint in Components → Part data to be sure.` });
  }
  if (p.pcb && s) {
    const v = drc(p.pcb, s), errors = v.filter((x) => x.level === "error");
    for (const e of errors.slice(0, 20)) out.push({ area: "PCB", level: "error", message: e.message });
    const unrouted = ratsnest(p.pcb, placedPads(p.pcb, s)).length;
    if (unrouted) out.push({ area: "PCB", level: "warning", message: `${unrouted} connection${unrouted === 1 ? "" : "s"} still unrouted.` });
    if (!errors.length && !unrouted) out.push({ area: "PCB", level: "pass", message: "DRC passes and every net is routed." });
    const missing = boardDevices(s).filter((d) => !p.pcb!.parts.some((x) => x.id === d.id));
    if (missing.length) out.push({ area: "PCB", level: "warning", message: `${missing.length} schematic part${missing.length === 1 ? " is" : "s are"} not on the board yet; run Update from schematic.` });
  }
  // Power budget on the sheet that carries the hardware: schematic first, else the wiring diagram.
  const powered = s?.devices.length ? s : p.diagram;
  if (powered) for (const r of powerBudget(powered)) {
    if (!r.supplymA && !r.loadmA) continue;
    const parts = `${r.loads.map((x) => `${x.tag} ${x.mA} mA`).join(", ")}${r.unrated.length ? `; unrated: ${r.unrated.join(", ")}` : ""}`;
    if (!r.supplymA) out.push({ area: "Power", level: "info", message: `${r.net}: ${r.loadmA} mA of load (${parts}) and no rated supply on the rail.` });
    else if (r.loadmA > r.supplymA) out.push({ area: "Power", level: "error", message: `${r.net} is over budget: ${r.loadmA} mA load on ${r.supplymA} mA supply (${parts}).` });
    else {
      const headroom = Math.round((1 - r.loadmA / r.supplymA) * 100);
      out.push({ area: "Power", level: headroom < 20 ? "warning" : "pass", message: `${r.net}: ${r.loadmA} of ${r.supplymA} mA used, ${headroom}% headroom${headroom < 20 ? " (under 20%)" : ""} (${parts || "no rated loads"}).` });
    }
  }
  if (!out.length) out.push({ area: "Document", level: "info", message: "Nothing to review yet: draw a wiring, schematic or system sheet first." });
  const rank: Record<ReviewLevel, number> = { error: 0, warning: 1, info: 2, pass: 3 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
