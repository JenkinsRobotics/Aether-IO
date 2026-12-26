// Built-in examples: live, editable documents. The first is a made-up manufacturing cell;
// the tactile sensor recreates a printed Jenkins Robotics wire diagram.
import { BUILT_IN } from "./library";
import { block, emptyDiagram, type BoardDef, type Diagram, type SheetSize, type Wire } from "./model";

const boards = Object.fromEntries(BUILT_IN.map((b) => [b.id, b]));

function builder(size: SheetSize, theme: string, title: Partial<Diagram["sheet"]["title"]>) {
  const d = emptyDiagram(size);
  d.sheet.theme = theme;
  Object.assign(d.sheet.title, title);
  let n = 0;
  const add = (board: string | BoardDef, x: number, y: number, tag: string, extra: { title?: string; note?: string; value?: string } = {}) => {
    if (typeof board !== "string") { d.boards[board.id] = board; board = board.id; }
    else d.boards[board] = boards[board];
    d.devices.push({ id: `d-${tag}`, board, tag, x, y, ...extra });
    return `d-${tag}`;
  };
  /** Find a pin by number or label; "label#2" picks the second pin with that label. */
  const pin = (device: string, ref: string) => {
    const v = d.devices.find((x) => x.id === device)!;
    const [name, nth] = ref.split("#");
    const matches = d.boards[v.board].pins.filter((p) => p.number === name || p.label === name || p.id === name);
    const p = matches[(Number(nth) || 1) - 1];
    if (!p) throw new Error(`Example pin ${ref} not on ${v.tag}`);
    return `${device}:${p.id}`;
  };
  const wire = (a: string, ap: string, b: string, bp: string, tag: string, more: Partial<Wire> = {}) => {
    d.wires.push({ id: `w${++n}`, from: pin(a, ap), to: pin(b, bp), tags: tag ? [tag] : [], ...more });
  };
  return { d, add, wire };
}

// Wire colours follow the sheet's legend: +24 VDC brown, 0 V blue, 120 VAC black / white.
function manufacturingCell(): Diagram {
  const { d, add, wire } = builder("tabloid", "paper", {
    company: "DEMO MANUFACTURING", title: "Conveyor pick-and-place cell", drawing: "DEMO-CELL-01", revision: "A",
    designedBy: "Aether IO", approvedBy: "", date: "2026-01-01", sheet: "1 / 1",
  });
  const rc = add("robot-controller", 70, 50, "RC1", { title: "Pick-and-place robot controller" });
  const cpl = add("wago-750-352", 640, 50, "A1", { title: "WAGO 750-352 EtherNet/IP" });
  const pwr = add("wago-750-602", 640, 170, "A2", { title: "WAGO 750-602 Power Dist" });
  const end = add("wago-750-600", 1000, 170, "A5", { title: "WAGO 750-600 END" });
  const di = add("wago-750-1405", 640, 360, "A3", { title: "WAGO 750-1405 16-IN (PNP)", note: "*Cell inputs to robot" });
  const dout = add("wago-750-1504", 1000, 360, "A4", { title: "WAGO 750-1504 16-OUT (PNP)", note: "*Cell outputs from robot" });
  const mach = add("wago-750-352", 1330, 50, "A10", { title: "Conveyor WAGO 750-352", note: "Conveyor line I/O" });

  const s1 = add("sensor-pnp", 150, 230, "B1", { title: "Part at pick · laser" });
  const s2 = add("sensor-npn", 150, 330, "B2", { title: "Part at place" });
  const sw1 = add("pb-nc", 330, 440, "S1", { title: "Cycle stop · push NC" });
  const sw2 = add("pb-no", 330, 510, "S2", { title: "Cycle start · push NO" });
  const sw3 = add("toggle-no", 330, 580, "S3", { title: "Auto / manual · toggle NO" });
  const sw4 = add("contact-nc", 330, 650, "S4", { title: "Guard door · NC" });

  const k1 = add("relay-spdt-24", 1390, 330, "K1", { title: "Conveyor run · 24 V 6 A" });
  const k2 = add("relay-spdt-24", 1390, 470, "K2", { title: "Gripper valve · 24 V 6 A" });
  const stack = add("stacklight-5", 1390, 610, "H1", { title: "Stack light" });

  d.frames.push({ id: "f-power", x: 40, y: 720, w: 900, h: 230, label: "CELL POWER · 120 VAC 1-PHASE + G" });
  const outlet = add("outlet", 80, 800, "X1", { title: "NEMA 5-15 outlet" });
  const brk = add("breaker", 230, 800, "Q1", { title: "20 A breaker" });
  const disc = add("toggle-no", 380, 800, "Q2", { title: "Disconnect switch" });
  const psu = add("psu-24vdc", 560, 760, "G1", { title: "24 VDC power supply" });
  const pe = add("ground", 800, 880, "PE1");
  const pe2 = add("ground", 560, 900, "PE2");

  wire(rc, "ETH EtherNet/IP", cpl, "X1", "network");
  wire(cpl, "X2", mach, "X1", "network", { reference: true });
  wire(cpl, "1", pwr, "2", "power", { color: "brown" });
  wire(cpl, "2", pwr, "3", "ground", { color: "blue" });
  wire(pwr, "4", pe, "1", "ground", { color: "green" });
  wire(pwr, "+24V bus", end, "+24V bus", "power", { color: "brown" });
  wire(pwr, "0V bus", end, "0V bus", "ground", { color: "blue" });
  wire(pwr, "GND bus", end, "GND bus", "ground", { color: "green" });
  wire(di, "+24V bus", dout, "+24V bus", "power", { color: "brown" });
  wire(di, "0V bus", dout, "0V bus", "ground", { color: "blue" });
  wire(di, "GND bus", dout, "GND bus", "ground", { color: "green" });
  wire(pwr, "+24V bus", di, "+24V bus", "power", { color: "brown" });
  wire(end, "0V bus", dout, "0V bus", "ground", { color: "blue" });

  wire(sw1, "2", di, "1", "io");
  wire(sw2, "2", di, "2", "io");
  wire(s1, "BK", di, "3", "io");
  wire(sw3, "2", di, "10", "io");
  wire(sw4, "2", di, "11", "io");
  wire(s2, "BK", di, "12", "io");
  for (const s of [sw1, sw2, sw3, sw4]) wire(s, "1", pwr, "6", "power", { color: "brown", reference: true });
  for (const s of [s1, s2]) {
    wire(s, "BN", pwr, "6", "power", { color: "brown", reference: true });
    wire(s, "BU", pwr, "7", "ground", { color: "blue", reference: true });
  }

  wire(dout, "1", k1, "A1 coil +", "io");
  wire(dout, "10", k2, "A1 coil +", "io");
  ["2", "3", "4", "5", "6"].forEach((o, i) => wire(dout, o, stack, `L${i + 1} +24V`, "io"));
  wire(k1, "A2 coil −", pwr, "7", "ground", { color: "blue", reference: true });
  wire(k2, "A2 coil −", pwr, "7", "ground", { color: "blue", reference: true });
  wire(stack, "COM 0V", pwr, "7", "ground", { color: "blue", reference: true });

  wire(outlet, "2", brk, "1", "ac", { color: "black" });
  wire(brk, "2", disc, "1", "ac", { color: "black" });
  wire(disc, "2", psu, "L 120VAC", "ac", { color: "black" });
  wire(outlet, "1", psu, "N", "ac", { color: "white" });
  wire(psu, "PE GND", pe2, "1", "ground", { color: "green" });
  wire(psu, "+V 24VDC", pwr, "6", "power", { color: "brown" });
  wire(psu, "-V 0V", pwr, "7", "ground", { color: "blue" });

  d.notes.push({ id: "n-legend", x: 1330, y: 880, size: 11, text: "Wire colours\n+24 VDC brown · 0 V blue\n120 VAC L1 black · N white · PE green" });
  return d;
}

function tactileSensor(): Diagram {
  const { d, add, wire } = builder("letter", "paper", {
    company: "JENKINS ROBOTICS", title: "Biorobotics tactile sensor", drawing: "JRTSWD1", revision: "0",
    designedBy: "Jonathan J.", approvedBy: "", date: "2021-10-01", sheet: "1 / 1",
  });
  const nano = add("arduino-nano", 110, 110, "A1", { title: "Arduino Nano" });
  d.frames.push({ id: "f-out", x: 420, y: 40, w: 290, h: 330, label: "OUTPUTS" });
  const ring = add("neopixel-ring", 500, 90, "P1", { title: "NeoPixel ring 1" });
  const oled = add("oled-ssd1306", 500, 230, "P2", { title: "OLED screen" });
  d.frames.push({ id: "f-in", x: 420, y: 390, w: 600, h: 320, label: "INPUTS" });
  const fsr = add("fsr", 470, 450, "RF1", { title: "FSR" });
  const r1 = add("resistor", 470, 560, "R1", { title: "10 kΩ" });
  const g1 = add("ground", 590, 640, "PE1");
  const th = add("thermistor", 680, 450, "RT1", { title: "Thermistor" });
  const r2 = add("resistor", 680, 560, "R2", { title: "10 kΩ" });
  const g2 = add("ground", 800, 640, "PE2");
  const hall = add("hall-module", 850, 440, "B1", { title: "Hall effect sensor" });

  wire(nano, "6", ring, "DIN", "network");
  wire(nano, "27", ring, "5V", "power", { color: "red" });
  wire(nano, "29", ring, "GND", "ground", { color: "black" });
  wire(nano, "24", oled, "SCL", "network");
  wire(nano, "23", oled, "SDA", "network");
  wire(nano, "27", oled, "VCC", "power", { color: "red" });
  wire(nano, "29", oled, "GND", "ground", { color: "black" });

  wire(fsr, "1", nano, "27", "power", { color: "red", reference: true });
  wire(fsr, "2", r1, "1", "signal");
  wire(r1, "2", g1, "1", "ground", { color: "black" });
  wire(nano, "21", fsr, "2", "signal");
  wire(th, "1", nano, "27", "power", { color: "red", reference: true });
  wire(th, "2", r2, "1", "signal");
  wire(r2, "2", g2, "1", "ground", { color: "black" });
  wire(nano, "19", th, "2", "signal");
  wire(hall, "+5V", nano, "27", "power", { color: "red", reference: true });
  wire(hall, "GND", nano, "4", "ground", { color: "black", reference: true });
  wire(hall, "AO", nano, "20", "signal", { reference: true });
  return d;
}

function servoRig(): Diagram {
  const { d, add, wire } = builder("tabloid", "grid", {
    company: "JENKINS ROBOTICS", title: "Head servo rig", drawing: "JR-HEAD-01", revision: "A", designedBy: "J. Jenkins", date: new Date().toISOString().slice(0, 10), sheet: "1 / 1",
  });
  const psu = add("psu-24vdc", 440, 560, "G1", { title: "Bench supply 5 V 10 A", note: "Servo rail · 5 V" });
  const esp = add("esp32-devkit-v1", 400, 120, "A1", { title: "ESP32 controller", note: "Firmware: Aether hardware stream" });
  const pca = add("pca9685", 860, 120, "A2", { title: "PCA9685 servo driver", note: "I²C 0x40 · 50 Hz" });
  const names = ["Neck pan", "Neck tilt", "Jaw", "Eye L/R", "Eye U/D", "Brow"];
  const servos = names.map((name, i) => add("servo", 1260, 90 + i * 120, `M${i + 1}`, { title: name }));
  const gnd = add("ground", 330, 700, "PE1");
  wire(psu, "+V 24VDC", pca, "V+", "power");
  wire(psu, "-V 0V", pca, "GND", "ground");
  wire(psu, "-V 0V#2", esp, "GND", "ground");
  wire(psu, "PE GND", gnd, "1", "ground");
  wire(esp, "GPIO21 SDA", pca, "SDA", "network");
  wire(esp, "GPIO22 SCL", pca, "SCL", "network");
  wire(esp, "3V3", pca, "VCC", "power");
  servos.forEach((s, i) => {
    wire(pca, `${i}`, s, "SIG", "io");
    wire(s, "V+ 5V", psu, "+V 24VDC#2", "power", { reference: true });
    wire(s, "GND", psu, "-V 0V#2", "ground", { reference: true, planned: i > 3 });
  });
  d.frames.push({ id: "f-head", x: 1220, y: 50, w: 340, h: 760, label: "HEAD" });
  return d;
}

// System examples: infinite canvas, flow arrows and ISA line types.
function avatarFlow(): Diagram {
  const { d, add, wire } = builder("infinite", "grid", { title: "Avatar data flow", drawing: "SYS-AVATAR-01" });
  const node = (id: string, name: string, ins: string[], outs: string[], category = "Avatar pipeline") => block(id, name, category, ins, outs, { width: 180 });
  const mic = add(node("av-mic", "Microphone", [], ["audio"]), 0, 60, "IN1", { note: "48 kHz mono" });
  const stt = add(node("av-stt", "Speech to text", ["audio"], ["text", "partials"]), 260, 40, "STT", { note: "Whisper · streaming" });
  const llm = add(node("av-llm", "Language model", ["text", "tool results"], ["reply stream", "tool calls", "feelings"]), 540, 20, "LLM", { note: "local model" });
  const tools = add(node("av-tools", "Tools", ["tool calls"], ["results"]), 540, 260, "TOOL");
  const tts = add(node("av-tts", "Text to speech", ["reply stream"], ["speech audio", "mouth shape", "emphasis beats"]), 840, 0, "TTS", { note: "Kokoro (MLX)" });
  const spk = add(node("av-spk", "Speaker", ["audio"], []), 1140, 0, "OUT1");
  const anim = add(node("av-anim", "Animation", ["mouth shape", "emphasis beats", "feelings"], ["servo targets"]), 1140, 160, "ANIM", { note: "springs · idle life · gestures" });
  const servo = add(node("av-servo", "Servo driver", ["servo targets"], [], "Hardware"), 1440, 180, "A1", { note: "PCA9685 over I²C" });
  const data = { line: "data" as const, arrow: true };
  wire(mic, "audio", stt, "audio", "signal", data);
  wire(stt, "text", llm, "text", "network", data);
  wire(llm, "tool calls", tools, "tool calls", "network", data);
  wire(tools, "results", llm, "tool results", "network", data);
  wire(llm, "reply stream", tts, "reply stream", "network", data);
  wire(tts, "speech audio", spk, "audio", "signal", data);
  wire(tts, "mouth shape", anim, "mouth shape", "io", data);
  wire(tts, "emphasis beats", anim, "emphasis beats", "io", data);
  wire(llm, "feelings", anim, "feelings", "io", { ...data, planned: true });
  wire(anim, "servo targets", servo, "servo targets", "io", { arrow: true, line: "signal" });
  d.notes.push({ id: "n-legend", x: 0, y: 330, text: "Data links (o) carry streams between stages; dashed is an electrical signal.\nDotted: planned. Turn on Animate flow in the view tray to watch it run.", size: 12 });
  return d;
}

function coolingLoop(): Diagram {
  const { d, add, wire } = builder("infinite", "grid-light", { title: "Cooling water loop", drawing: "PID-COOL-01" });
  const tk = add("pid-tank", 0, 150, "TK-101", { value: "200 L" });
  const p = add("pid-pump", 160, 241, "P-101", { value: "40 L/min" });
  const fl = add("pid-filter", 340, 241, "FL-101");
  const fv = add("pid-control", 520, 241, "FV-101");
  const hx = add("pid-hx", 700, 241, "E-101", { value: "chiller" });
  const pt = add("pid-instrument", 200, 60, "PT-101");
  const tt = add("pid-instrument", 820, 60, "TT-101");
  const tic = add("pid-instrument-panel", 560, -40, "TIC-101", { title: "PLC loop" });
  const proc = { line: "process" as const, arrow: true };
  wire(tk, "Outlet", p, "Suction", "", proc);
  wire(p, "Discharge", fl, "In", "", proc);
  wire(fl, "Out", fv, "In", "", proc);
  wire(fv, "Out", hx, "In", "", proc);
  wire(hx, "Out", tk, "Top", "", proc);
  wire(pt, "Process", p, "Discharge", "");
  wire(tt, "Process", hx, "Out", "");
  wire(tt, "Signal out", tic, "Signal in", "io", { line: "signal", arrow: true });
  wire(tic, "Signal out", fv, "Actuator", "io", { line: "pneumatic", arrow: true });
  d.notes.push({ id: "n-loop", x: 0, y: 330, text: "TIC-101 holds the return temperature by throttling FV-101 (pneumatic //).\nPT-101 watches pump discharge pressure.", size: 12 });
  return d;
}

export const EXAMPLES: { id: string; name: string; tagline: string; description: string; make: () => Diagram; section?: "diagram" | "system" }[] = [
  { id: "manufacturing-cell", name: "Conveyor pick-and-place cell", tagline: "Wire diagram example · manufacturing", description: "A demo manufacturing cell: robot controller, WAGO EtherNet/IP IO, part sensors, operator switches, relays, stack light and 120 VAC supply.", make: manufacturingCell },
  { id: "tactile-sensor", name: "Tactile sensor (Arduino Nano)", tagline: "Wire diagram example · sensors", description: "Recreated from the Jenkins Robotics JRTSWD1 print: NeoPixel ring, OLED, FSR, thermistor and Hall sensor.", make: tactileSensor },
  { id: "servo-rig", name: "ESP32 head servo rig", tagline: "Wire diagram example · servos", description: "ESP32 driving a PCA9685 and six servos on a 5 V rail, in the node-grid look.", make: servoRig },
  { id: "avatar-flow", name: "Avatar data flow", tagline: "System example · data flow", description: "Microphone to speech-to-text, language model, text-to-speech, animation and servos, as flow nodes with data links on an infinite canvas.", make: avatarFlow, section: "system" },
  { id: "cooling-loop", name: "Cooling water loop", tagline: "System example · P&ID", description: "Tank, pump, filter, control valve and heat exchanger with ISA instrument bubbles, process lines and a pneumatic control signal.", make: coolingLoop, section: "system" },
];
