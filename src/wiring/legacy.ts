// Older IO files kept a toy schematic (parts + pin-to-pin wires). Convert it once into a real
// schematic sheet so nothing a person drew disappears when Schematic moved to the wiring engine.
import type { Project } from "../model";
import { BUILT_IN } from "./library";
import { emptyDiagram, type Diagram } from "./model";

const BOARD: Record<string, string> = { mcu: "esp32-devkit-v1", resistor: "resistor", capacitor: "capacitor", led: "led", switch: "pb-no", connector: "terminal" };
const MCU_PINS: Record<string, string> = { vcc: "3V3", gnd: "GND", en: "EN", gpio2: "GPIO2", gpio21: "GPIO21_SDA", gpio22: "GPIO22_SCL" };

export function newSchematic(project?: Project): Diagram {
  const d = emptyDiagram("tabloid");
  d.sheet.theme = "paper";
  d.sheet.deviceView = "schematic";
  d.sheet.title.title = project?.name ? `${project.name} schematic` : "Schematic";
  if (!project?.parts?.length) return d;
  for (const part of project.parts) {
    const board = BUILT_IN.find((b) => b.id === BOARD[part.kind]);
    if (!board) continue;
    d.boards[board.id] = board;
    d.devices.push({ id: `d-${part.id}`, board: board.id, tag: part.id, title: part.name, value: part.value, x: part.position.x, y: part.position.y });
  }
  const key = (k: string) => {
    const [id, pin] = k.split(":");
    const part = project.parts.find((p) => p.id === id);
    if (!part || !d.devices.some((v) => v.id === `d-${id}`)) return null;
    return `d-${id}:${part.kind === "mcu" ? MCU_PINS[pin] ?? pin : pin === "a" ? "1" : "2"}`;
  };
  project.wires.forEach((w, i) => {
    const from = key(w.from), to = key(w.to);
    if (from && to) d.wires.push({ id: `legacy-${i}`, from, to, tags: [] });
  });
  return d;
}

/** A new System sheet: an infinite node-grid canvas with no paper or title block. */
export function newSystemSheet(): Diagram {
  const d = emptyDiagram("infinite");
  d.sheet.theme = "grid";
  d.sheet.title.title = "System diagram";
  return d;
}
