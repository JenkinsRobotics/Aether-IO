// Netlists from a schematic: KiCad (.net, version E — Pcbnew can import it once footprints are set)
// and SPICE (.cir, for ngspice). Net labels, power ports and grounds are virtual: they name nets
// but are not components.
import { labelNet, netNames, nets, pinKey, type Diagram, type Device } from "./model";

const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const real = (d: Diagram) => d.devices.filter((v) => d.boards[v.board] && labelNet(d, v) === undefined);
const pinNo = (p: { number?: string; id: string }) => p.number ?? p.id;

export function kicadNetlist(d: Diagram, source: string) {
  const net = nets(d), names = netNames(d, net);
  const comps = real(d).map((v) => {
    const b = d.boards[v.board];
    return `    (comp (ref ${q(v.tag)})\n      (value ${q(v.value ?? b.partNumber ?? b.name)})\n      (footprint ${q(b.part?.footprint ?? "")})\n` +
      `      (datasheet ${q(b.part?.datasheet ?? "~")})\n      (libsource (lib "aether_io") (part ${q(b.name)}) (description ${q(b.part?.description ?? "")})))`;
  });
  const members = new Map<number, { ref: string; pin: string }[]>();
  for (const v of real(d)) for (const p of d.boards[v.board].pins) {
    const n = net.get(pinKey(v.id, p.id));
    if (n !== undefined) members.set(n, [...(members.get(n) ?? []), { ref: v.tag, pin: pinNo(p) }]);
  }
  const netsOut = [...members].map(([n, nodes], i) =>
    `    (net (code ${q(String(i + 1))}) (name ${q(names.get(n) ?? `N${n}`)})\n` + nodes.map((x) => `      (node (ref ${q(x.ref)}) (pin ${q(x.pin)}))`).join("\n") + ")");
  return `(export (version "E")\n  (design\n    (source ${q(source)})\n    (date ${q(new Date().toISOString())})\n    (tool "Aether IO"))\n` +
    `  (components\n${comps.join("\n")})\n  (nets\n${netsOut.join("\n")}))\n`;
}

/** SPICE netlist. Passives map to R/C/D; boards become subcircuit calls you supply models for. */
export function spiceNetlist(d: Diagram, title: string) {
  const net = nets(d), names = netNames(d, net);
  const node = (v: Device, pinId: string) => {
    const n = net.get(pinKey(v.id, pinId));
    if (n === undefined) return `NC_${v.tag}_${pinId}`.replace(/[^A-Za-z0-9_]/g, "_");
    const name = names.get(n) ?? `N${n}`;
    return /^(GND|0|VSS|0V)$/i.test(name) ? "0" : name.replace(/[^A-Za-z0-9_+]/g, "_");
  };
  const lines = [`* ${title} — exported by Aether IO`, "* Values come from each part's Value field. Add models for subcircuits and an analysis such as .op or .tran."];
  const needs = new Set<string>();
  for (const v of real(d)) {
    const b = d.boards[v.board];
    const pins = b.pins.map((p) => node(v, p.id));
    const value = v.value?.replace(/\s|Ω|ohm/gi, "") ?? "";
    const missing = value ? "" : " ; set a Value";
    if (b.symbol === "resistor" || b.symbol === "thermistor") lines.push(`R${v.tag.replace(/^R/i, "")} ${pins[0]} ${pins[1]} ${value || "1k"}${missing}`);
    else if (b.symbol === "capacitor") lines.push(`C${v.tag.replace(/^C/i, "")} ${pins[0]} ${pins[1]} ${value || "100n"}${missing}`);
    else if (b.symbol === "diode" || b.symbol === "led") { lines.push(`D${v.tag.replace(/^D/i, "")} ${pins[0]} ${pins[1]} ${value || "DGEN"}`); if (!value) needs.add(".model DGEN D"); }
    else if (b.style === "block") {
      const sub = (b.partNumber ?? b.name).replace(/[^A-Za-z0-9_]/g, "_");
      lines.push(`X${v.tag} ${pins.join(" ")} ${sub}`);
      needs.add(`* .subckt ${sub} ${b.pins.map((p) => p.label.replace(/[^A-Za-z0-9_]/g, "_")).join(" ")} — model needed`);
    } else lines.push(`* ${v.tag} (${b.name}) has no SPICE equivalent and was skipped`);
  }
  return [...lines, ...needs, ".end", ""].join("\n");
}
