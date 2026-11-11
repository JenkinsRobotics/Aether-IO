import { expect, test } from "vitest";
import { createProject } from "../model";
import { ioCommands, runCommand, runDocumentCommand } from "./commands";
import { executeIOTool, ioAgentTools, ioReadOnlyTools } from "./live";

test("the catalog validates arguments the way every host does", () => {
  const p = createProject("Bench", true);
  expect(() => runDocumentCommand("io.device.add", p, {})).toThrow(/Missing argument: board/);
  expect(() => runDocumentCommand("io.device.add", p, { board: "esp32-devkit-v1", color: "red" })).toThrow(/Unknown argument: color/);
  expect(() => runDocumentCommand("io.wire.connect", p, { from_device: "A", from_pin: "1", to_device: "B", to_pin: "2", arrow: "yes" })).toThrow(/Invalid arrow/);
  expect(() => runDocumentCommand("io.sheet.update", p, { size: "a0" })).toThrow(/Invalid size/);
  // Studio's file-authority keys are checked by the host, not the product.
  expect(runDocumentCommand("io.document.inspect", p, { app: "io", id: "x" }).result.name).toBe("Bench");
  expect(ioCommands.every((c) => !("app" in c.inputSchema.properties))).toBe(true);
  expect(ioReadOnlyTools).toEqual(["aether_io_document_inspect", "aether_io_check_run", "aether_io_export_text", "aether_io_review_run"]);
  expect(ioAgentTools.map((t) => t.name)).toContain("aether_io_undo");
});

test("an agent builds a schematic, sends it to the PCB, routes and pours", () => {
  let p = createProject("Blink", true);
  const run = (command: string, args: Record<string, unknown>) => { const r = runDocumentCommand(command, p, args); if (r.document) p = r.document; return r.result; };
  const tag = (board: string, extra = {}) => (run("io.device.add", { sheet: "schematic", board, ...extra }).created as { tag: string }).tag;
  expect(tag("resistor", { value: "330" })).toBe("R1");
  expect(tag("led")).toBe("D1");
  const supply = tag("power-5v"), ground = tag("ground");
  run("io.wire.connect", { sheet: "schematic", from_device: supply, from_pin: "1", to_device: "R1", to_pin: "1" });
  run("io.wire.connect", { sheet: "schematic", from_device: "R1", from_pin: "2", to_device: "D1", to_pin: "A" });
  run("io.wire.connect", { sheet: "schematic", from_device: "D1", from_pin: "K", to_device: ground, to_pin: "GND" });
  expect(() => run("io.wire.connect", { sheet: "schematic", from_device: "R1", from_pin: "2", to_device: "D1", to_pin: "A" })).toThrow(/already wired/);
  expect(run("io.check.run", { target: "schematic" }).warnings).toBe(0);
  expect(String(run("io.export.text", { format: "kicad-netlist", sheet: "schematic" }).text)).toMatch(/\(export \(version "E"\)/);
  expect(run("io.pcb.sync", {}).added).toBe(2);
  run("io.pcb.place", { part: "R1", x_mm: 20, y_mm: 20 });
  run("io.pcb.place", { part: "D1", x_mm: 30, y_mm: 25, rot: 90 });
  expect(() => run("io.pcb.place", { part: "D1", x_mm: 30, y_mm: 25, rot: 45 })).toThrow(/Rotation/);
  const before = (run("io.document.inspect", { section: "pcb" }).unrouted as string[]).length;
  run("io.pcb.track", { from_pad: "R1.2", to_pad: "D1.1" });
  expect((run("io.document.inspect", { section: "pcb" }).unrouted as string[]).length).toBe(before - 1);
  run("io.pcb.pour", { net: "GND", layer: "B.Cu" });
  run("io.pcb.text", { text: "BLINK", x_mm: 40, y_mm: 50, side: "bottom" });
  expect(p.pcb!.zones).toHaveLength(1);
  expect(p.pcb!.texts![0].layer).toBe("B.SilkS");
  // Text in, text out: the CLI and Studio worker path.
  const text = runCommand("io.device.update", JSON.stringify(p), { sheet: "schematic", device: "R1", value: "470" });
  expect(JSON.parse(text.content!).schematic.devices.find((v: { tag: string }) => v.tag === "R1").value).toBe("470");
});

test("the live adapter commits one step and refuses stale or read-only edits", async () => {
  let project = createProject("Live", true), commits = 0;
  const state = () => ({ contextKey: "k", project, writable: true, canUndo: false, canRedo: false,
    commit: (next: typeof project) => { project = next; commits++; }, undo: () => {}, redo: () => {} });
  const signal = new AbortController().signal;
  await executeIOTool(state, "k", "aether_io_device_add", { sheet: "system", board: "flow-node" }, signal);
  expect(commits).toBe(1);
  expect(project.system!.devices).toHaveLength(1);
  await expect(executeIOTool(state, "other", "aether_io_document_inspect", {}, signal)).rejects.toThrow(/different document/);
  await expect(executeIOTool(() => ({ ...state(), writable: false }), "k", "aether_io_device_remove", { sheet: "system", device: "A1" }, signal)).rejects.toThrow(/read-only/);
  await expect(executeIOTool(state, "k", "aether_io_undo", {}, signal)).rejects.toThrow(/Nothing to undo/);
});
