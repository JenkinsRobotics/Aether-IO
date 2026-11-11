import { expect, test } from "vitest";
import { BUILT_IN } from "../wiring/library";
import { addDevice, connect, emptyDiagram, type Diagram } from "../wiring/model";
import { drc } from "./drc";
import { fabFiles, zip } from "./fab";
import { footprintFor, footprintFromName, newPcb, placedPads, ratsnest, syncFromSchematic, zoneNetAt, zoneOutline } from "./model";
import { zoneFill } from "./pour";
import { silkItems, textStrokes } from "./silk";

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

test("a pour joins its net's pads, clears other nets, relieves through-hole pads and stitches vias", () => {
  let s = schematic();
  s = addDevice(s, { ...lib.resistor, part: { footprint: "Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical" } }, 0, 200);
  const hdr = s.devices.at(-1)!, g = s.devices.find((v) => v.board === "ground")!;
  s = connect(s, `${hdr.id}:1`, `${g.id}:1`);
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 12, y: 20 })) };
  const gndPads = () => placedPads(pcb, s).filter((p) => p.net === "GND");
  expect(gndPads()).toHaveLength(2); // LED cathode (SMD) and header pin 1 (THT)
  expect(ratsnest(pcb, placedPads(pcb, s)).some((r) => r.net === "GND")).toBe(true);
  pcb = { ...pcb, zones: [{ id: "z", net: "GND", layer: "F.Cu", points: [[0, 0], [80, 0], [80, 60], [0, 60]] }] };
  const pads = placedPads(pcb, s);
  expect(ratsnest(pcb, pads).some((r) => r.net === "GND")).toBe(false);
  // Clipped inside the rounded board, held back by the clearance.
  const o = zoneOutline(pcb, pcb.zones![0]);
  expect(Math.min(...o.map((p) => p[0]))).toBeCloseTo(0.2);
  expect(Math.max(...o.map((p) => p[1]))).toBeCloseTo(59.8);
  const f = zoneFill(pcb, pads, pcb.zones![0]);
  expect(f.knockouts.filter((k) => k.kind === "pad" && !k.mine).length).toBe(pads.filter((p) => p.net !== "GND").length);
  expect(f.knockouts.filter((k) => k.mine)).toHaveLength(1); // the THT GND pad, relieved
  expect(f.spokes).toHaveLength(4);
  expect(zoneNetAt(pcb, 5, 5)).toBe("GND");
  expect(zoneNetAt(pcb, -5, 5)).toBeUndefined();
  expect(drc(pcb, s).filter((v) => /pour/.test(v.message))).toEqual([]);
  const two = { ...pcb, zones: [...pcb.zones!, { id: "y", net: "+5V", layer: "F.Cu" as const, points: [[10, 10], [30, 10], [30, 30], [10, 30]] as [number, number][] }] };
  expect(drc(two, s).map((v) => v.message)).toContain("The GND and +5V pours overlap on F.Cu.");
});

test("silkscreen text: stroke font, centred, mirrored on the bottom, designators above parts", () => {
  const t = { text: "He", x: 10, y: 10, size: 6, rot: 0 as const, layer: "F.SilkS" as const };
  const top = textStrokes(t), xs = top.flat().map((p) => p[0]);
  expect(top).toHaveLength(5); // H three strokes, E two; lowercase prints as capitals
  expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(10);
  const bottom = textStrokes({ ...t, layer: "B.SilkS" });
  expect(bottom[0][0][0]).toBeCloseTo(20 - top[0][0][0]);
  const s = schematic();
  const { pcb } = syncFromSchematic(newPcb(), s);
  expect(silkItems(pcb, s).map((x) => x.text)).toEqual(["R1", "D1"]);
  expect(silkItems({ ...pcb, showRefs: false, texts: [{ id: "a", ...t }] }, s).map((x) => x.text)).toEqual(["He"]);
});

test("fab output pours with regions and clear polarity, and prints both silkscreens", () => {
  const s = schematic();
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 10, y: 20 })), zones: [{ id: "z", net: "GND", layer: "B.Cu", points: [[0, 0], [80, 0], [80, 60], [0, 60]] }],
    texts: [{ id: "a", text: "REV A", x: 40, y: 50, size: 1.5, layer: "B.SilkS", rot: 0 }] };
  const files = fabFiles(pcb, s, "Pour");
  const bot = files["Pour-B_Cu.gbl"];
  expect(bot).toMatch(/G36\*[\s\S]*G37\*/);
  expect(bot.indexOf("%LPC*%")).toBeGreaterThan(bot.indexOf("G37*"));
  expect(bot.trim().split("\n").filter((l) => /^%LP/.test(l)).at(-1)).toBe("%LPD*%");
  expect(files["Pour-B_Silkscreen.gbo"]).toMatch(/D01\*/);
  expect(files["Pour-F_Silkscreen.gto"].match(/D02\*/g)!.length).toBeGreaterThan(4); // outlines plus R1, D1 strokes
});

test("a bottom-side part mirrors, puts SMD pads on B.Cu and prints on the bottom silkscreen", () => {
  const s = schematic();
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 10, y: 20 })) };
  const top = placedPads(pcb, s).filter((p) => p.ref === "R1");
  const flipped = { ...pcb, parts: pcb.parts.map((p) => (p.ref === "R1" ? { ...p, side: "bottom" as const } : p)) };
  const bottom = placedPads(flipped, s).filter((p) => p.ref === "R1");
  expect(bottom.map((p) => p.layer)).toEqual(["B.Cu", "B.Cu"]);
  expect(bottom[0].ax).toBeCloseTo(2 * 20 - top[0].ax); // pad 1 mirrored about the part origin
  const files = fabFiles(flipped, s, "Flip");
  expect(files["Flip-F_Cu.gtl"].match(/D03\*/g)!.length).toBe(2); // only D1's two pads stay on top
  expect(files["Flip-B_Cu.gbl"].match(/D03\*/g)!.length).toBe(2);
  expect(files["Flip-pos.csv"]).toMatch(/R1,.*,bottom/);
  expect(files["Flip-B_Silkscreen.gbo"]).toMatch(/D01\*/);
});

test("the Gerber reader reads back our own fab files: pads, pours with knockouts, arcs and drills", async () => {
  const { parseFabFile, parseGerber, unzip } = await import("./gerber");
  const s = schematic();
  let { pcb } = syncFromSchematic(newPcb(), s);
  pcb = { ...pcb, parts: pcb.parts.map((p, i) => ({ ...p, x: 20 + i * 10, y: 20 })), vias: [{ id: "v", x: 40, y: 30, size: 0.6, drill: 0.3 }],
    zones: [{ id: "z", net: "GND", layer: "F.Cu", points: [[0, 0], [80, 0], [80, 60], [0, 60]] }] };
  const files = fabFiles(pcb, s, "Read");
  const top = parseFabFile("Read-F_Cu.gtl", files["Read-F_Cu.gtl"]);
  expect(top.role).toBe("F.Cu");
  expect(top.ops.some((o) => o.polarity === "clear")).toBe(true); // pour knockouts
  expect(top.ops.filter((o) => o.polarity === "dark" && o.kind === "fill").length).toBeGreaterThanOrEqual(5); // region + 4 pads + via
  expect(top.bounds.x2).toBeLessThanOrEqual(80);
  const drill = parseFabFile("Read.drl", files["Read.drl"]);
  expect(drill.holes).toEqual([{ x: 40, y: 30, d: 0.3 }]);
  expect(parseFabFile("Read-Edge_Cuts.gm1", files["Read-Edge_Cuts.gm1"]).role).toBe("Edge");
  // An arc and inch units, as other tools write them.
  const arc = parseGerber("x.gbr", "%FSLAX24Y24*%%MOIN*%%ADD10C,0.0100*%D10*G75*X0Y0D02*G03X10000Y0I5000J0D01*M02*");
  expect(arc.ops[0].d).toMatch(/^M0 0A12\.7 12\.7 0 [01] 1 25\.4 0$/);
  // Our own zip opens again.
  expect(Object.keys(await unzip(zip(files)))).toEqual(Object.keys(files));
});
