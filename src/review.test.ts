import { expect, test } from "vitest";
import { createProject } from "./model";
import { designReview } from "./review";
import { BUILT_IN } from "./wiring/library";
import { addDevice, connect, emptyDiagram, numberWiresByNet, powerBudget, wireNumber, block, type BoardDef } from "./wiring/model";

const lib = Object.fromEntries(BUILT_IN.map((b) => [b.id, b]));
const mcu: BoardDef = { ...block("mcu", "MCU", "Test", ["VCC 3V3", "GND"], ["IO1"]), part: { loadmA: 120, mpn: "MCU-1" } };
const psu: BoardDef = { ...block("psu", "PSU", "Test", ["+3V3 OUT", "GND"], []), part: { supplymA: 500 } };

function sheet(withCap: boolean) {
  let d = addDevice(emptyDiagram(), mcu, 0, 0);
  d = addDevice(d, psu, 300, 0);
  d = addDevice(d, lib.ground, 300, 200);
  const [u, g, gnd] = d.devices;
  d = connect(d, `${g.id}:+3V3_OUT`, `${u.id}:VCC_3V3`);
  d = connect(d, `${g.id}:GND`, `${u.id}:GND`);
  d = connect(d, `${u.id}:GND`, `${gnd.id}:1`);
  if (withCap) {
    d = addDevice(d, lib.capacitor, 100, 200);
    const c = d.devices.at(-1)!;
    d = connect(d, `${c.id}:1`, `${u.id}:VCC_3V3`);
    d = connect(d, `${c.id}:2`, `${gnd.id}:1`);
  }
  return d;
}

test("power budget totals each rail from part ratings", () => {
  const rails = powerBudget(sheet(false));
  const rail = rails.find((r) => r.supplymA)!;
  expect(rail.supplymA).toBe(500);
  expect(rail.loadmA).toBe(120);
  expect(rail.loads.map((x) => x.tag)).toEqual(["A1"]);
});

test("wires on one net share a number", () => {
  const d = numberWiresByNet(sheet(false));
  const [w1, w2, w3] = d.wires;
  expect(wireNumber(d, w1.id)).toBe("100");
  expect(wireNumber(d, w2.id)).toBe("101");
  expect(wireNumber(d, w3.id)).toBe("101"); // same ground net
});

test("design review flags missing decoupling and reports the power budget", () => {
  const p = { ...createProject("Review", true), schematic: sheet(false) };
  const items = designReview(p);
  expect(items.some((x) => /A1 VCC 3V3 has no decoupling capacitor/.test(x.message))).toBe(true);
  expect(items.find((x) => x.area === "Power")!.message).toMatch(/120 of 500 mA used, 76% headroom/);
  const fixed = designReview({ ...p, schematic: sheet(true) });
  expect(fixed.some((x) => /decoupling/.test(x.message) && x.level === "warning")).toBe(false);
  expect(fixed.some((x) => x.level === "pass" && /decoupling capacitor/.test(x.message))).toBe(true);
  const over = designReview({ ...p, schematic: { ...sheet(true), boards: { ...sheet(true).boards, mcu: { ...mcu, part: { loadmA: 900 } } } } });
  expect(over[0].level).toBe("error");
  expect(over[0].message).toMatch(/over budget: 900 mA load on 500 mA/);
});
