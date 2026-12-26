// Board library: built-in boards plus the boards a person builds and saves.
// Placed devices copy their board into the document, so a file opens anywhere.
import { block, freshPinId, layoutBoard, rowsFrom, symbolBoard, type BoardDef, type Glyph, type PinRow } from "./model";

const range = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i));

export const BUILT_IN: BoardDef[] = [
  // Microcontrollers and computers
  block("esp32-devkit-v1", "ESP32 DevKit V1", "Microcontrollers",
    ["EN", "GPIO36 VP", "GPIO39 VN", "GPIO34", "GPIO35", "GPIO32", "GPIO33", "GPIO25", "GPIO26", "GPIO27", "GPIO14", "GPIO12", "GPIO13", "GND", "VIN 5V"],
    ["GPIO23", "GPIO22 SCL", "GPIO1 TX0", "GPIO3 RX0", "GPIO21 SDA", "GPIO19", "GPIO18", "GPIO5", "GPIO17 TX2", "GPIO16 RX2", "GPIO4", "GPIO2", "GPIO15", "GND", "3V3"],
    { partNumber: "ESP32-WROOM-32", width: 240, glyph: "board" }),
  block("arduino-nano", "Arduino Nano", "Microcontrollers",
    ["1:D1 TX", "2:D0 RX", "3:RESET", "4:GND", "5:D2", "6:D3", "7:D4", "8:D5", "9:D6", "10:D7", "11:D8", "12:D9", "13:D10", "14:D11", "15:D12"],
    ["30:VIN", "29:GND", "28:RESET", "27:+5V", "26:A7", "25:A6", "24:A5 SCL", "23:A4 SDA", "22:A3", "21:A2", "20:A1", "19:A0", "18:AREF", "17:3V3", "16:D13"],
    { partNumber: "ATmega328P", width: 220, glyph: "board" }),
  block("rpi-40pin", "Raspberry Pi 40-pin header", "Microcontrollers",
    ["1:3V3", "3:GPIO2 SDA", "5:GPIO3 SCL", "7:GPIO4", "9:GND", "11:GPIO17", "13:GPIO27", "15:GPIO22", "17:3V3", "19:GPIO10 MOSI", "21:GPIO9 MISO", "23:GPIO11 SCLK", "25:GND", "27:ID_SD", "29:GPIO5", "31:GPIO6", "33:GPIO13", "35:GPIO19", "37:GPIO26", "39:GND"],
    ["2:5V", "4:5V", "6:GND", "8:GPIO14 TXD", "10:GPIO15 RXD", "12:GPIO18", "14:GND", "16:GPIO23", "18:GPIO24", "20:GND", "22:GPIO25", "24:GPIO8 CE0", "26:GPIO7 CE1", "28:ID_SC", "30:GND", "32:GPIO12", "34:GND", "36:GPIO16", "38:GPIO20", "40:GPIO21"],
    { width: 260, glyph: "board" }),
  block("pca9685", "PCA9685 16-ch servo driver", "Motion",
    ["GND", "OE", "SCL", "SDA", "VCC", "V+"], range(16, (i) => `${i}:PWM ${i}`), { partNumber: "PCA9685", width: 220 }),
  block("servo", "Hobby servo", "Motion", ["GND", "V+ 5V", "SIG"], [], { width: 140 }),
  symbolBoard("dc-motor", "DC motor", "Motion", "motor", ["M+", "M−"]),

  // PLC and industrial IO (WAGO 750 series as drawn on panel prints)
  block("wago-750-352", "WAGO 750-352 EtherNet/IP", "PLC & IO",
    ["1:+24 VDC", "2:0V"], ["X1:ETH 1", "X2:ETH 2"], { partNumber: "750-352", width: 230 }),
  block("wago-750-602", "WAGO 750-602 Power Dist", "PLC & IO",
    ["2:+24V", "6:+24V", "3:0V", "7:0V", "4:GND", "8:GND"], ["", "+24V bus", "", "0V bus", "", "GND bus"], { partNumber: "750-602", width: 230 }),
  block("wago-750-1405", "WAGO 750-1405 16-IN (PNP)", "PLC & IO",
    range(16, (i) => `${i + 1}:DI ${i + 1}`), ["+24V bus", "0V bus", "GND bus"], { partNumber: "750-1405", width: 230 }),
  block("wago-750-1504", "WAGO 750-1504 16-OUT (PNP)", "PLC & IO",
    ["+24V bus", "0V bus", "GND bus"], range(16, (i) => `${i + 1}:DO ${i + 1}`), { partNumber: "750-1504", width: 230 }),
  block("wago-750-600", "WAGO 750-600 END", "PLC & IO",
    ["+24V bus", "0V bus", "GND bus"], [], { partNumber: "750-600", width: 200 }),
  block("robot-controller", "Robot controller", "PLC & IO",
    ["+24 VDC", "+24 VDC", "+24 VDC"], ["ETH EtherNet/IP"], { width: 260, minHeight: 130 }),

  // Field devices
  block("relay-spdt-24", "Relay SPDT 24 V 6 A", "Relays & contacts",
    ["A1 coil +", "A2 coil −"], ["COM", "NO", "NC"], { width: 170, glyph: "relay" }),
  block("relay-spdt-120", "Relay SPDT 120 VAC 6 A", "Relays & contacts",
    ["A1 coil", "A2 coil"], ["COM", "NO", "NC"], { width: 170, glyph: "relay" }),
  block("sensor-pnp", "Sensor 3-wire PNP", "Sensors", ["BN:+24V", "BU:0V"], ["BK:OUT"], { width: 150, glyph: "sensor" }),
  block("sensor-npn", "Sensor 3-wire NPN", "Sensors", ["BN:+24V", "BU:0V"], ["BK:OUT"], { width: 150, glyph: "sensor" }),
  block("hall-module", "Hall effect module", "Sensors", ["DO", "+5V", "GND", "AO"], [], { width: 150, glyph: "sensor" }),
  symbolBoard("thermistor", "Thermistor", "Sensors", "thermistor"),
  symbolBoard("fsr", "Force sensing resistor", "Sensors", "resistor"),
  block("neopixel-ring", "NeoPixel ring", "Displays & light", ["DIN", "5V", "GND"], ["DOUT"], { width: 150 }),
  block("oled-ssd1306", "OLED SSD1306 (I²C)", "Displays & light", ["GND", "VCC", "SCL", "SDA"], [], { width: 150 }),
  block("stacklight-5", "Stack light 5-tier", "Displays & light",
    ["L1 +24V", "L2 +24V", "L3 +24V", "L4 +24V", "L5 +24V", "COM 0V"], [], { width: 160, glyph: "stacklight" }),
  symbolBoard("lamp", "Pilot lamp", "Displays & light", "lamp"),
  symbolBoard("solenoid", "Solenoid valve", "Motion", "solenoid", ["A1", "A2"]),

  // Power
  block("psu-24vdc", "Power supply 24 VDC", "Power",
    ["L 120VAC", "N", "PE GND"], ["+V 24VDC", "+V 24VDC", "-V 0V", "-V 0V"], { width: 190, glyph: "supply" }),
  symbolBoard("fuse", "Fuse", "Power", "fuse"),
  symbolBoard("breaker", "Circuit breaker", "Power", "breaker"),
  symbolBoard("outlet", "NEMA 5-15 outlet", "Power", "outlet", ["N", "L1 120VAC"]),
  symbolBoard("terminal", "Terminal", "Power", "terminal"),
  symbolBoard("ground", "Ground", "Power", "ground"),

  // Schematic: net labels and power ports join nets by name, wired or not.
  symbolBoard("net-label", "Net label", "Schematic", "net-label", ["NET", ""]),
  symbolBoard("power-3v3", "+3V3", "Schematic", "power", ["+3V3", ""]),
  symbolBoard("power-5v", "+5V", "Schematic", "power", ["+5V", ""]),
  symbolBoard("power-12v", "+12V", "Schematic", "power", ["+12V", ""]),
  symbolBoard("power-24v", "+24V", "Schematic", "power", ["+24V", ""]),
  symbolBoard("power-vbat", "VBAT", "Schematic", "power", ["VBAT", ""]),
  // Symbols
  symbolBoard("pb-no", "Push button NO", "Switches", "pb-no"),
  symbolBoard("pb-nc", "Push button NC", "Switches", "pb-nc"),
  symbolBoard("toggle-no", "Toggle switch NO", "Switches", "no-contact"),
  symbolBoard("contact-nc", "Contact NC", "Switches", "nc-contact"),
  symbolBoard("coil", "Relay coil", "Relays & contacts", "coil", ["A1", "A2"]),
  symbolBoard("resistor", "Resistor", "Passive", "resistor"),
  symbolBoard("capacitor", "Capacitor", "Passive", "capacitor"),
  symbolBoard("led", "LED", "Passive", "led", ["A", "K"]),
  symbolBoard("diode", "Diode", "Passive", "diode", ["A", "K"]),

  // System diagrams: process equipment and instruments (ISA-5.1), then flow nodes.
  symbolBoard("pid-pump", "Pump", "Process (P&ID)", "pump", ["Suction", "Discharge"]),
  symbolBoard("pid-valve", "Gate valve", "Process (P&ID)", "valve", ["In", "Out"]),
  symbolBoard("pid-check", "Check valve", "Process (P&ID)", "check-valve", ["In", "Out"]),
  symbolBoard("pid-control", "Control valve", "Process (P&ID)", "control-valve", ["In", "Out"]),
  symbolBoard("pid-tank", "Tank / vessel", "Process (P&ID)", "tank"),
  symbolBoard("pid-filter", "Filter", "Process (P&ID)", "filter", ["In", "Out"]),
  symbolBoard("pid-hx", "Heat exchanger", "Process (P&ID)", "heat-exchanger", ["In", "Out"]),
  symbolBoard("pid-fan", "Fan / blower", "Process (P&ID)", "fan", ["In", "Out"]),
  symbolBoard("pid-compressor", "Compressor", "Process (P&ID)", "compressor", ["Suction", "Discharge"]),
  symbolBoard("pid-instrument", "Instrument (field)", "Process (P&ID)", "instrument"),
  symbolBoard("pid-instrument-panel", "Instrument (panel)", "Process (P&ID)", "instrument-panel"),
  block("flow-source", "Source", "Flow", [], ["Out"], { width: 140 }),
  block("flow-node", "Process node", "Flow", ["In"], ["Out"], { width: 150 }),
  block("flow-split", "Split", "Flow", ["In"], ["Out A", "Out B"], { width: 140 }),
  block("flow-merge", "Merge", "Flow", ["In A", "In B"], ["Out"], { width: 140 }),
  block("flow-sink", "Sink", "Flow", ["In"], [], { width: 140 }),
];

const KEY = "aether-io.boards.v1";
export function readUserBoards(): BoardDef[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((b) => b && typeof b.id === "string" && Array.isArray(b.pins)) : [];
  } catch { return []; }
}
export function saveUserBoard(board: BoardDef): BoardDef[] {
  const next = [board, ...readUserBoards().filter((b) => b.id !== board.id)];
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: board still lives in the document */ }
  return next;
}
export function deleteUserBoard(id: string): BoardDef[] {
  const next = readUserBoards().filter((b) => b.id !== id);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

// Board builder draft: the IO list is a table of rows.
export interface BoardDraft {
  id?: string; name: string; partNumber: string; category: string; width: number; glyph: Glyph | ""; rows: PinRow[];
}
export function draftFrom(board?: BoardDef): BoardDraft {
  return {
    id: board?.id, name: board?.name ?? "New board", partNumber: board?.partNumber ?? "", category: board?.category ?? "My boards",
    width: board?.width ?? 220, glyph: board?.glyph ?? "",
    rows: board ? rowsFrom(board) : [1, 2, 3, 4].map((n) => ({ id: freshPinId(), number: String(n), label: n === 1 ? "VIN" : n === 2 ? "GND" : `IO ${n - 2}`, side: "left" as const })),
  };
}
export function boardFromDraft(draft: BoardDraft, id: string): BoardDef {
  return layoutBoard({ id, name: draft.name.trim() || "Untitled board", category: draft.category.trim() || "My boards", partNumber: draft.partNumber.trim() || undefined,
    width: Math.max(80, Math.min(600, draft.width || 220)), glyph: draft.glyph || undefined }, draft.rows);
}
