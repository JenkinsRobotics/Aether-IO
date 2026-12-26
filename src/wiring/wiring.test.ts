import type { BoardDef } from "./model";
import { expect, test } from "vitest";
import { addDevice, block, check, connect, emptyDiagram, moveDevices, nets, removeItems, wireListCSV, symbolBoard, endpointOf } from "./model";
import { hops, routeAll, routeWire, wirePath } from "./route";

const plc = block("plc", "PLC", "Test", ["1:+24V", "2:0V", "3:DI 1"], ["4:DO 1"]);
const lamp = symbolBoard("lamp", "Lamp", "Test", "lamp", ["+24V", "0V"]);

test("wires follow their devices when a device moves", () => {
  let d = addDevice(emptyDiagram(), plc, 100, 100);
  d = addDevice(d, lamp, 500, 100);
  const [a, b] = d.devices;
  d = connect(d, `${a.id}:r4`, `${b.id}:1`);
  const before = routeAll(d)[0].points;
  d = moveDevices(d, new Set([b.id]), 0, 60);
  const after = routeAll(d)[0].points;
  expect(after[0]).toEqual(before[0]);
  expect(after.at(-1)!.y).toBe(before.at(-1)!.y + 60);
  // Every segment stays orthogonal.
  for (let i = 0; i < after.length - 1; i++) expect(after[i].x === after[i + 1].x || after[i].y === after[i + 1].y).toBe(true);
});

test("connect rejects duplicates, self-loops and missing pins, and picks a tag from the pins", () => {
  let d = addDevice(emptyDiagram(), plc, 0, 0);
  d = addDevice(d, lamp, 400, 0);
  const [a, b] = d.devices;
  const once = connect(d, `${a.id}:l1`, `${b.id}:1`);
  expect(once.wires[0].tags).toEqual(["power"]);
  expect(connect(once, `${b.id}:1`, `${a.id}:l1`)).toBe(once);
  expect(connect(once, `${a.id}:l1`, `${a.id}:l1`)).toBe(once);
  expect(connect(once, `${a.id}:nope`, `${b.id}:2`)).toBe(once);
});

test("a horizontal run hops over another wire's vertical run, never its own", () => {
  const h = { id: "h", points: [{ x: 0, y: 50 }, { x: 200, y: 50 }] };
  const v = { id: "v", points: [{ x: 100, y: 0 }, { x: 100, y: 100 }] };
  const map = hops([h, v]);
  expect(map.get("h")!.get(0)).toEqual([100]);
  expect(map.has("v")).toBe(false);
  expect(wirePath(h.points, map.get("h"))).toContain("A5 5");
  // Touching at an end is a connection, not a crossing.
  expect(hops([h, { id: "t", points: [{ x: 200, y: 0 }, { x: 200, y: 100 }] }]).size).toBe(0);
});

test("pins facing away still route orthogonally through the gap", () => {
  const pts = routeWire({ x: 300, y: 0, side: "right" }, { x: 0, y: 100, side: "left" });
  for (let i = 0; i < pts.length - 1; i++) expect(pts[i].x === pts[i + 1].x || pts[i].y === pts[i + 1].y).toBe(true);
  expect(pts[0]).toEqual({ x: 300, y: 0 });
  expect(pts.at(-1)).toEqual({ x: 0, y: 100 });
});

test("nets join through shared pins; deleting a device drops its wires; checks find shorts", () => {
  let d = addDevice(emptyDiagram(), plc, 0, 0);
  d = addDevice(d, lamp, 400, 0);
  const [a, b] = d.devices;
  d = connect(d, `${a.id}:l1`, `${b.id}:1`);
  d = connect(d, `${b.id}:1`, `${a.id}:l2`);
  const n = nets(d);
  expect(n.get(`${a.id}:l1`)).toBe(n.get(`${a.id}:l2`));
  expect(check(d).some((f) => f.message.includes("short"))).toBe(true);
  expect(wireListCSV(d).split("\n")).toHaveLength(3);
  const gone = removeItems(d, new Set([b.id]));
  expect(gone.wires).toHaveLength(0);
  expect(endpointOf(gone, `${a.id}:l1`)).not.toBeNull();
});

import { EXAMPLES } from "./examples";
import { boardFromDraft, draftFrom, BUILT_IN } from "./library";
test("every built-in example resolves all of its pins and survives a JSON round trip", () => {
  for (const e of EXAMPLES) {
    const d = JSON.parse(JSON.stringify(e.make()));
    expect(d.wires.length).toBeGreaterThan(5);
    for (const w of d.wires) { expect(endpointOf(d, w.from)).not.toBeNull(); expect(endpointOf(d, w.to)).not.toBeNull(); }
    expect(check(d).some((f) => f.message.includes("missing pin"))).toBe(false);
  }
});
test("board builder text round-trips a board, keeping numbers, sides and voltages", () => {
  const esp = BUILT_IN.find((b) => b.id === "esp32-devkit-v1")!;
  const again = boardFromDraft(draftFrom(esp), esp.id);
  expect(again.pins.map((p) => [p.side, p.label, p.offset])).toEqual(esp.pins.map((p) => [p.side, p.label, p.offset]));
  const custom = boardFromDraft({ ...draftFrom(), name: "Mine", rows: [
    { id: "a", number: "1", label: "VIN", side: "left", voltage: "5V" }, { id: "b", number: "2", label: "GND", side: "left" },
    { id: "gap", label: "", side: "right" }, { id: "c", label: "OUT", side: "right" },
  ] }, "u1");
  expect(custom.pins.find((p) => p.label === "VIN")!.voltage).toBe("5V");
  expect(custom.pins.find((p) => p.label === "OUT")!.offset).toBe(custom.pins.find((p) => p.label === "GND")!.offset);
});
import { inferType } from "./model";
test("pin types: DC rails are not mistaken for AC, bare terminal numbers stay passive, and examples check clean", () => {
  expect(inferType("L1 +24V")).toBe("power");
  expect(inferType("L 120VAC")).toBe("ac");
  expect(inferType("N")).toBe("ac");
  expect(inferType("-V 0V")).toBe("ground");
  expect(inferType("COM")).toBe("io");
  expect(inferType("2")).toBeUndefined();
  for (const e of EXAMPLES) expect(check(e.make()).filter((f) => f.level === "warning").map((f) => f.message)).toEqual([]);
});
test("wires from different nets never share a channel: the second takes the next lane", () => {
  let d = addDevice(emptyDiagram(), plc, 0, 0);
  d = addDevice(d, lamp, 600, 0);
  d = addDevice(d, lamp, 600, 100);
  const [a, b, c] = d.devices;
  d = connect(d, `${a.id}:l3`, `${b.id}:1`);
  d = connect(d, `${a.id}:r4`, `${c.id}:1`);
  const [r1, r2] = routeAll(d);
  const xs = (pts: { x: number; y: number }[]) => pts.slice(1).filter((p, i) => p.x === pts[i].x).map((p) => p.x);
  for (const x of xs(r2.points)) expect(xs(r1.points)).not.toContain(x);
});

import { applyBoard, layoutBoard, rowsFrom } from "./model";
test("editing a device's IO list resizes the board, keeps wired pins, and drops wires to deleted pins", () => {
  let d = addDevice(emptyDiagram(), plc, 0, 0);
  d = addDevice(d, lamp, 400, 0);
  const [a, b] = d.devices;
  d = connect(d, `${a.id}:l1`, `${b.id}:1`);
  d = connect(d, `${a.id}:r4`, `${b.id}:2`);
  const rows = rowsFrom(d.boards.plc);
  const grown = layoutBoard(d.boards.plc, [...rows.filter((r) => r.id !== "r4"), ...Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, label: `DI ${i + 9}`, side: "left" as const }))]);
  expect(grown.height).toBeGreaterThan(d.boards.plc.height);
  const next = applyBoard(d, grown);
  expect(next.wires.map((w) => w.from)).toEqual([`${a.id}:l1`]);
  expect(endpointOf(next, `${a.id}:l1`)).toEqual(endpointOf(d, `${a.id}:l1`));
});

import { exportKicadSymbols, importKicadSymbols, parseSexpr } from "./kicad";
test("KiCad symbols round-trip: names, numbers, sides, order and part data survive", () => {
  const esp = { ...BUILT_IN.find((b) => b.id === "esp32-devkit-v1")!, part: { footprint: "Module:ESP32-DevKitC", datasheet: "https://example.com/esp32.pdf" } };
  const text = exportKicadSymbols([esp]);
  expect(parseSexpr(text)[0][0]).toBe("kicad_symbol_lib");
  const [back] = importKicadSymbols(text, (n) => `k-${n}`);
  const shape = (b: BoardDef) => b.pins.map((p) => [p.side, p.label, Math.round((p.offset - 41) / 20)]);
  expect(shape(back)).toEqual(shape(esp));
  expect(back.part?.footprint).toBe("Module:ESP32-DevKitC");
  expect(back.pins.find((p) => p.label === "GND")?.type).toBe("ground");
  const dirs = { ...esp, pins: esp.pins.map((p) => ({ ...p, dir: p.label === "EN" ? ("in" as const) : p.label === "3V3" ? ("power-out" as const) : undefined })) };
  const [withDirs] = importKicadSymbols(exportKicadSymbols([dirs]), () => "x");
  expect(withDirs.pins.find((p) => p.label === "EN")?.dir).toBe("in");
  expect(withDirs.pins.find((p) => p.label === "3V3")?.dir).toBe("power-out");
});
test("KiCad import reads a hand-written library with units, gaps, hidden names and escapes", () => {
  const lib = `(kicad_symbol_lib (version 20231120) (generator "test")
    (symbol "Relay \\"SPDT\\"" (property "Reference" "K" (at 0 0 0)) (property "Value" "G5LE" (at 0 0 0)) (property "Datasheet" "~" (at 0 0 0))
      (symbol "R_1_1" (pin passive line (at -7.62 2.54 0) (length 2.54) (name "A1" (effects)) (number "1" (effects)))
                      (pin passive line (at -7.62 -2.54 0) (length 2.54) (name "A2" (effects)) (number "2" (effects))))
      (symbol "R_2_1" (pin passive line (at 7.62 2.54 180) (length 2.54) (name "~" (effects)) (number "3" (effects)))
                      (pin power_in line (at 0 7.62 270) (length 2.54) (name "VCC" (effects)) (number "4" (effects))))))`;
  const [b] = importKicadSymbols(lib, () => "r");
  expect(b.name).toBe('Relay "SPDT"');
  expect(b.partNumber).toBe("G5LE");
  expect(b.part).toBeUndefined();
  const left = b.pins.filter((p) => p.side === "left").map((p) => Math.round((p.offset - 41) / 20));
  expect(left).toEqual([0, 2]); // the 5.08 mm gap stays a gap
  expect(b.pins.find((p) => p.number === "3")?.label).toBe("3");
  expect(b.pins.find((p) => p.number === "4")).toMatchObject({ side: "top", type: "power" });
});

import { kicadNetlist, spiceNetlist } from "./netlist";
import { erc, netNames } from "./model";
test("schematic: power ports and net labels join nets by name; netlists and ERC follow", () => {
  const lib = Object.fromEntries(BUILT_IN.map((b) => [b.id, b]));
  let d = emptyDiagram("letter");
  d = addDevice(d, lib["power-5v"], 0, 0);
  d = addDevice(d, lib.resistor, 100, 0);
  d = addDevice(d, lib["net-label"], 300, 0);
  d = addDevice(d, lib["net-label"], 400, 200);
  d = addDevice(d, lib.led, 500, 200);
  d = addDevice(d, lib.ground, 700, 200);
  const [p5, r1, la, lb, d1, g] = d.devices;
  d = { ...d, devices: d.devices.map((v) => v.id === la.id || v.id === lb.id ? { ...v, title: "SIG" } : v.id === r1.id ? { ...v, value: "330" } : v) };
  d = connect(d, `${p5.id}:1`, `${r1.id}:1`);
  d = connect(d, `${r1.id}:2`, `${la.id}:1`);
  d = connect(d, `${lb.id}:1`, `${d1.id}:1`);
  d = connect(d, `${d1.id}:2`, `${g.id}:1`);
  const n = nets(d);
  expect(n.get(`${r1.id}:2`)).toBe(n.get(`${d1.id}:1`)); // joined only by the SIG labels
  const names = new Set(netNames(d).values());
  expect(names).toEqual(new Set(["+5V", "SIG", "GND"]));
  const kicad = kicadNetlist(d, "test.aetherio");
  expect(kicad).toContain('(net (code "2") (name "SIG")');
  expect(kicad).not.toContain('(ref "PE1")'); // grounds and ports are not components
  const spice = spiceNetlist(d, "Test");
  expect(spice).toMatch(/^R1 \+5V SIG 330$/m);
  expect(spice).toMatch(/^D1 SIG 0 DGEN$/m);
  expect(erc(d)).toEqual([]);
});
test("ERC flags fighting outputs, unsupplied power inputs and lonely net labels", () => {
  const chip = layoutBoard({ id: "chip", name: "Chip", category: "T" }, [
    { id: "o", label: "OUT", side: "right", dir: "out" }, { id: "v", label: "VCC", side: "left", dir: "power-in" },
  ]);
  let d = addDevice(emptyDiagram(), chip, 0, 0);
  d = addDevice(d, chip, 0, 200);
  d = addDevice(d, BUILT_IN.find((b) => b.id === "net-label")!, 400, 0);
  const [a, b, l] = d.devices;
  d = connect(d, `${a.id}:o`, `${b.id}:o`);
  d = connect(d, `${a.id}:v`, `${l.id}:1`);
  const messages = erc(d).map((f) => f.message).join("\n");
  expect(messages).toMatch(/Outputs drive each other/);
  expect(messages).toMatch(/Power input not supplied/);
  expect(messages).toMatch(/joins nothing else/);
  expect(messages).toMatch(/Power input A2 VCC is not connected/);
});

import { newSchematic } from "./legacy";
import { createProject } from "../model";
test("an old toy schematic converts into a real sheet with every wire on a real pin", () => {
  const old = createProject("Starter");
  const sheet = newSchematic(old);
  expect(sheet.devices).toHaveLength(old.parts.length);
  expect(sheet.wires).toHaveLength(old.wires.length);
  for (const w of sheet.wires) { expect(endpointOf(sheet, w.from)).not.toBeNull(); expect(endpointOf(sheet, w.to)).not.toBeNull(); }
  expect(sheet.sheet.deviceView).toBe("schematic");
  expect(newSchematic(createProject("Blank", true)).devices).toHaveLength(0);
});

test("quick connect adds a copy beside the node and wires the facing pins (Freeform style)", async () => {
  const { quickConnect, sheetBounds, nextTag } = await import("./model");
  const node = block("node", "Node", "Flow", ["In"], ["Out"], { width: 150 });
  let d = addDevice(emptyDiagram("infinite"), node, 0, 0);
  const first = d.devices[0];
  const r = quickConnect(d, first.id, "right")!;
  d = r.diagram;
  const copy = d.devices.find((v) => v.id === r.id)!;
  expect(copy.x).toBeGreaterThan(first.x + 150);
  expect(copy.y).toBe(first.y);
  expect(d.wires).toHaveLength(1);
  expect(d.wires[0].from).toBe(`${first.id}:Out`);
  expect(d.wires[0].to).toBe(`${copy.id}:In`);
  // Going left wires the copy's output into this node's input.
  const left = quickConnect(d, first.id, "left")!;
  expect(left.diagram.wires.at(-1)!.from).toBe(`${first.id}:In`);
  // Infinite sheets size to the drawing, wherever it is.
  const b = sheetBounds(d);
  expect(b.x).toBeLessThan(0);
  expect(b.x + b.w).toBeGreaterThan(copy.x + 150);
  // P&ID equipment takes loop-style tags.
  const pump = symbolBoard("p", "Pump", "P&ID", "pump", ["Suction", "Discharge"]);
  const withPump = addDevice(emptyDiagram(), pump, 0, 0);
  expect(withPump.devices[0].tag).toBe("P-101");
  expect(nextTag(withPump, pump)).toBe("P-102");
});

test("line marks sample along the route and the system examples build cleanly", async () => {
  const { alongRoute } = await import("./DiagramSvg");
  const marks = alongRoute([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], 40, 20);
  expect(marks.map((m) => [m.x, m.y])).toEqual([[20, 0], [60, 0], [100, 0], [100, 40]]);
  expect(marks[3].dy).toBe(1);
  const { EXAMPLES } = await import("./examples");
  for (const id of ["avatar-flow", "cooling-loop"]) {
    const e = EXAMPLES.find((x) => x.id === id)!;
    expect(e.section).toBe("system");
    const d = e.make();
    expect(d.sheet.size).toBe("infinite");
    expect(d.wires.every((w) => endpointOf(d, w.from) && endpointOf(d, w.to))).toBe(true);
    expect(d.wires.some((w) => w.arrow)).toBe(true);
  }
});

test("a wire whose straight run would pass behind a device routes around it", async () => {
  const { throughBody } = await import("./route");
  const { deviceBox } = await import("./model");
  const node = block("n", "Node", "T", ["In"], ["Out"], { width: 120 });
  let d = addDevice(emptyDiagram(), node, 0, 100);
  d = addDevice(d, node, 600, 100);
  d = addDevice(d, node, 300, 80); // sits right on the straight line between them
  const [a, b, blocker] = d.devices;
  d = connect(d, `${a.id}:Out`, `${b.id}:In`);
  const pts = routeAll(d)[0].points;
  const box = deviceBox(d, blocker)!;
  expect(throughBody(pts, [box])).toBe(false);
  expect(pts.every((p, i) => !i || p.x === pts[i - 1].x || p.y === pts[i - 1].y)).toBe(true); // still orthogonal
  const start = endpointOf(d, `${a.id}:Out`)!, end = endpointOf(d, `${b.id}:In`)!;
  expect([pts[0], pts.at(-1)]).toEqual([{ x: start.x, y: start.y }, { x: end.x, y: end.y }]);
  // Nothing in the way: the straight run is kept.
  const open = { ...d, devices: d.devices.filter((v) => v.id !== blocker.id) };
  expect(routeAll(open)[0].points).toHaveLength(2);
});

test("routing the densest example stays fast", async () => {
  const { EXAMPLES } = await import("./examples");
  const d = EXAMPLES.find((e) => e.id === "manufacturing-cell")!.make();
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) routeAll(d);
  expect((performance.now() - t0) / 5).toBeLessThan(60);
});

test("jump traces: drawn in full by default, as stubs only when the sheet asks", async () => {
  const { EXAMPLES } = await import("./examples");
  const d = EXAMPLES.find((e) => e.id === "servo-rig")!.make();
  const marked = d.wires.filter((w) => w.reference).length;
  expect(marked).toBeGreaterThan(0);
  expect(routeAll(d)).toHaveLength(d.wires.length); // every trace routed
  expect(routeAll({ ...d, sheet: { ...d.sheet, jumps: true } })).toHaveLength(d.wires.length - marked);
});

test("dragging any run reshapes the wire, keeps it square and follows the devices", async () => {
  const { dragSegment, editableRoute, hops: hopsOf } = await import("./route");
  let d = addDevice(emptyDiagram(), plc, 100, 100);
  d = addDevice(d, lamp, 500, 300);
  const [a, b] = d.devices;
  d = connect(d, `${a.id}:r4`, `${b.id}:1`);
  const pts = editableRoute(d, d.wires[0].id); // pin, stub end, …, stub end, pin
  expect(pts).toHaveLength(6);
  const square = (ps: { x: number; y: number }[]) => ps.every((p, i) => !i || p.x === ps[i - 1].x || p.y === ps[i - 1].y);
  // Drag the run leaving the start stub (horizontal) down: the stub stays, an elbow joins it.
  expect(pts[1].y).toBe(pts[2].y);
  const path = dragSegment(pts, 1, pts[1].y + 60);
  d = { ...d, wires: d.wires.map((w) => ({ ...w, path })) };
  const shaped = routeAll(d)[0].points;
  expect(shaped[0]).toEqual(pts[0]);
  expect(shaped.at(-1)).toEqual(pts.at(-1));
  expect(square(shaped)).toBe(true);
  expect(shaped.some((p) => p.y === pts[1].y + 60)).toBe(true);
  // Move the lamp: the wire still reaches it, still square.
  d = moveDevices(d, new Set([b.id]), 40, 20);
  const moved = routeAll(d)[0].points;
  const end = endpointOf(d, `${b.id}:1`)!;
  expect([moved.at(-1)!.x, moved.at(-1)!.y]).toEqual([end.x, end.y]);
  expect(square(moved)).toBe(true);
  // No hop inside a rounded corner: crossings that close to a bend just cross.
  const h = hopsOf([{ id: "h", points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] }, { id: "v", points: [{ x: 96, y: 0 }, { x: 96, y: 100 }] }], 10);
  expect(h.size).toBe(0);
  expect(hopsOf([{ id: "h", points: [{ x: 0, y: 50 }, { x: 100, y: 50 }] }, { id: "v", points: [{ x: 50, y: 0 }, { x: 50, y: 100 }] }], 10).get("h")!.get(0)).toEqual([50]);
});

test("freeform annotations widen an infinite sheet and are drawn in exports", async () => {
  const { sheetBounds } = await import("./model");
  const { diagramSVG } = await import("./export");
  const d = { ...emptyDiagram("infinite"), annotations: [
    { id: "s", kind: "sticky", x: 900, y: 600, width: 160, height: 120, text: "Check pump seal" },
    { id: "r", kind: "rounded-rectangle", x: -300, y: 0, width: 100, height: 60 },
    { id: "c", kind: "connector", x: 0, y: 0, width: 0, height: 0, from: "s", to: "r" },
  ] };
  const b = sheetBounds(d);
  expect(b.x).toBeLessThanOrEqual(-300);
  expect(b.x + b.w).toBeGreaterThanOrEqual(1060);
  const svg = diagramSVG(d);
  expect(svg).toContain("Check pump seal");
  expect(svg).toMatch(/<line[^>]+x1="980"/); // connector between the two centres
});
