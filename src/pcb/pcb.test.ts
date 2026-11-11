import { expect, test } from "vitest";
import { BUILT_IN } from "../wiring/library";
import { addDevice, connect, emptyDiagram, type Diagram } from "../wiring/model";
import { drc } from "./drc";
import { fabFiles, zip } from "./fab";
import { footprintFor, footprintFromName, newPcb, placedPads, ratsnest, syncFromSchematic } from "./model";

const lib = Object.fromEntries(BUILT_IN.map((b) => [b.id, b]));
function schematic(): Diagram {
  let d = emptyDiagram("letter");
  d = addDevice(d, { ...lib.resistor, part: { footprint: "Resistor_SMD:R_0805_2012Metric" } }, 0, 0);
  d = addDevice(d, lib.led, 200, 0);
  d = addDevice(d, lib["power-5v"], 0, 100);
  d = addDevice(d, lib.ground, 300, 100);
  const [r, led, p5, g] = d.devices;
  d = connect(d, `${p5.id}:1`, `${r.id}:1`);
  d = connect(d, `${r.id}:2`, `${led.id}:1`);
  d = connect(d, `${led.id}:2`, `${g.id}:1`);
  return d;
}

test("footprint names from KiCad libraries generate matching pads", () => {
  expect(footprintFromName("Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical")!.pads).toHaveLength(4);
  expect(footprintFromName("Package_DIP:DIP-8_W7.62mm")!.pads.map((p) => p.x)).toEqual([0, 0, 0, 0, 7.62, 7.62, 7.62, 7.62]);
  expect(footprintFromName("Capacitor_SMD:C_0603_1608Metric")!.pads[0].w).toBe(0.9);
  const esp = footprintFor(lib["esp32-devkit-v1"]);
  expect(esp.pads).toHaveLength(30);
  expect(new Set(esp.pads.map((p) => p.pin)).size).toBe(30); // every pad carries a distinct pin
  expect(Math.max(...esp.pads.map((p) => p.x))).toBeCloseTo(22.86);
});

test("sync places schematic parts (not labels), pads take nets, and routing shrinks the ratsnest", () => {
  const s = schematic();
  const { pcb, added } = syncFromSchematic(newPcb(), s);
  expect(added).toBe(2); // resistor and LED; +5V and GND are labels, not parts
  const pads = placedPads(pcb, s);
  expect(pads.map((p) => p.net).sort()).toEqual(["+5V", "GND", "Net-(R1-2)", "Net-(R1-2)"]);
  const before = ratsnest(pcb, pads);
  expect(before.map((l) => l.net)).toEqual(["Net-(R1-2)"]);
  const [a, b] = pads.filter((p) => p.net === "Net-(R1-2)");
  const routed = { ...pcb, tracks: [{ id: "t1", net: "Net-(R1-2)", layer: "F.Cu" as const, width: 0.25, points: [[a.ax, a.ay], [b.ax, b.ay]] as [number, number][] }] };
  expect(ratsnest(routed, placedPads(routed, s))).toHaveLength(0);
  // Re-syncing keeps placement and drops parts that left the schematic.
  const fewer = { ...s, devices: s.devices.filter((v) => v.tag !== "D1") };
  const again = syncFromSchematic(routed, fewer);
  expect(again.removed).toBe(1);
  expect(again.pcb.parts[0]).toEqual(routed.parts[0]);
});

test("DRC finds clearance and edge violations but not same-net copper", () => {
  const s = schematic();
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 10, y: 20 })) };
  const ok = drc(pcb, s);
  expect(ok.filter((v) => v.level === "error")).toEqual([]);
  const pads = placedPads(pcb, s);
  const p5 = pads.find((p) => p.net === "+5V")!;
  const close = { ...pcb, tracks: [
    { id: "a", net: "GND", layer: "F.Cu" as const, width: 0.25, points: [[p5.ax - 3, p5.ay + 0.9], [p5.ax + 3, p5.ay + 0.9]] as [number, number][] },
    { id: "b", net: "GND", layer: "F.Cu" as const, width: 0.25, points: [[0.05, 5], [10, 5]] as [number, number][] },
  ] };
  const messages = drc(close, s).map((v) => v.message).join("\n");
  expect(messages).toMatch(/Clearance .* GND-? ?track and R1 pad 1 \(\+5V\)/);
  expect(messages).toMatch(/runs off the board/);
});

test("fabrication zip holds valid-looking Gerber X2, Excellon and CSVs, and unzips", () => {
  const s = schematic();
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 10, y: 20 })), vias: [{ id: "v", x: 40, y: 30, size: 0.6, drill: 0.3 }] };
  const files = fabFiles(pcb, s, "Blink board");
  const top = files["Blink_board-F_Cu.gtl"];
  expect(top.startsWith("%TF.GenerationSoftware,Aether,IO,0.1*%")).toBe(true);
  expect(top).toMatch(/%FSLAX46Y46\*%/);
  expect(top).toMatch(/%ADD10R,1\.000000X1\.450000\*%/);
  expect(top.trim().endsWith("M02*")).toBe(true);
  expect(files["Blink_board-Edge_Cuts.gm1"]).toMatch(/D02\*[\s\S]*D01\*/);
  expect(files["Blink_board.drl"]).toMatch(/T1C0\.300[\s\S]*X40\.000Y30\.000/);
  expect(files["Blink_board-bom.csv"].split("\n")).toHaveLength(3);
  // Walk the zip the way an unzipper does: local headers in order, then the end record.
  const bytes = zip(files), view = new DataView(bytes.buffer);
  const names: string[] = [];
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true), len = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + len));
    const data = new TextDecoder().decode(bytes.subarray(at + 30 + len, at + 30 + len + size));
    expect(data).toBe(files[name]);
    names.push(name);
    at += 30 + len + size;
  }
  expect(names).toEqual(Object.keys(files));
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  expect(view.getUint16(end + 10, true)).toBe(names.length);
  expect(view.getUint32(end + 16, true)).toBe(at); // central directory starts right after the data
});
