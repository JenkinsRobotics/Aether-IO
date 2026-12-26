import { writeFileSync, readFileSync, renameSync, unlinkSync, lstatSync } from "node:fs";
import { resolve, basename, join, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { argv, stdout, stdin } from "node:process";
function createProject(name, blank = false) {
  const parts = blank ? [] : [
    {
      id: "J1",
      kind: "connector",
      name: "Power input",
      value: "3.3 V",
      position: { x: 110, y: 250 },
      board: { x: 290, y: 235 }
    },
    {
      id: "U1",
      kind: "mcu",
      name: "Controller",
      value: "ESP32-WROOM-32",
      position: { x: 460, y: 250 },
      board: { x: 520, y: 260 }
    },
    {
      id: "R1",
      kind: "resistor",
      name: "LED resistor",
      value: "330 Ω",
      position: { x: 740, y: 245 },
      board: { x: 760, y: 250 }
    },
    {
      id: "D1",
      kind: "led",
      name: "Status LED",
      value: "Green · 0603",
      position: { x: 950, y: 245 },
      board: { x: 800, y: 440 }
    },
    {
      id: "C1",
      kind: "capacitor",
      name: "Decoupling",
      value: "100 nF",
      position: { x: 290, y: 130 },
      board: { x: 320, y: 410 }
    },
    {
      id: "SW1",
      kind: "switch",
      name: "Reset button",
      value: "Normally open",
      position: { x: 280, y: 470 },
      board: { x: 550, y: 480 }
    }
  ];
  const pairs = [
    ["J1:a", "U1:vcc"],
    ["J1:b", "U1:gnd"],
    ["U1:gpio2", "R1:a"],
    ["R1:b", "D1:a"],
    ["D1:b", "U1:gnd"],
    ["C1:a", "U1:vcc"],
    ["C1:b", "U1:gnd"],
    ["SW1:a", "U1:en"],
    ["SW1:b", "U1:gnd"]
  ];
  return {
    id: crypto.randomUUID(),
    name,
    updated: (/* @__PURE__ */ new Date()).toISOString(),
    parts,
    wires: blank ? [] : pairs.map(([from, to], i) => ({ id: `net${i}`, from, to })),
    code: "// ESP32 status indicator\n// Source editor preview — compilation is not connected.\nconst int LED_PIN = 2;\n\nvoid setup() {\n  pinMode(LED_PIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_PIN, HIGH);\n  delay(500);\n  digitalWrite(LED_PIN, LOW);\n  delay(500);\n}\n"
  };
}
const catalogText = `[
 {
  "id": "io.document.inspect",
  "title": "Inspect document",
  "description": "Read the open .aetherio document: section summary (counts per sheet), devices, wires, nets, boards (placeable library, filter with query), or pcb (parts, pads, unrouted). Page with offset/limit. Coordinates: sheet units of 1/96 in, PCB millimetres.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "section": {
     "type": "string",
     "enum": [
      "summary",
      "devices",
      "wires",
      "nets",
      "boards",
      "pcb"
     ]
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "query": {
     "type": "string",
     "minLength": 1,
     "maxLength": 80
    },
    "offset": {
     "type": "integer",
     "minimum": 0,
     "maximum": 100000
    },
    "limit": {
     "type": "integer",
     "minimum": 1,
     "maximum": 50
    }
   },
   "required": [
    "app",
    "id"
   ],
   "additionalProperties": false
  },
  "writes": false,
  "annotations": {
   "readOnlyHint": true,
   "destructiveHint": false,
   "idempotentHint": true,
   "openWorldHint": false
  }
 },
 {
  "id": "io.check.run",
  "title": "Run checks",
  "description": "Run the rule checks: wiring/system checks plus ERC (pin directions) for a sheet, or DRC for the PCB. Read-only.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "target": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system",
      "pcb"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "target"
   ],
   "additionalProperties": false
  },
  "writes": false,
  "annotations": {
   "readOnlyHint": true,
   "destructiveHint": false,
   "idempotentHint": true,
   "openWorldHint": false
  }
 },
 {
  "id": "io.export.text",
  "title": "Export text",
  "description": "Return a text export: KiCad netlist, SPICE netlist or wire-list CSV of a sheet. Read-only; at most 24 KiB.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "format": {
     "type": "string",
     "enum": [
      "kicad-netlist",
      "spice",
      "wire-list-csv"
     ]
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "format"
   ],
   "additionalProperties": false
  },
  "writes": false,
  "annotations": {
   "readOnlyHint": true,
   "destructiveHint": false,
   "idempotentHint": true,
   "openWorldHint": false
  }
 },
 {
  "id": "io.review.run",
  "title": "Design review",
  "description": "Release-readiness review of the whole document: sheet checks and ERC, decoupling capacitors on IC power pins, footprints and MPNs, PCB DRC and routing, and the power budget per rail. Read-only.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    }
   },
   "required": [
    "app",
    "id"
   ],
   "additionalProperties": false
  },
  "writes": false,
  "annotations": {
   "readOnlyHint": true,
   "destructiveHint": false,
   "idempotentHint": true,
   "openWorldHint": false
  }
 },
 {
  "id": "io.device.add",
  "title": "Add device",
  "description": "Place a board from the library (use inspect section boards for ids) on a sheet. x/y in sheet units; omitted places it near the centre. Returns created device_id and tag. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "board": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "x": {
     "type": "number",
     "minimum": -100000,
     "maximum": 100000
    },
    "y": {
     "type": "number",
     "minimum": -100000,
     "maximum": 100000
    },
    "tag": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40
    },
    "title": {
     "type": "string",
     "minLength": 1,
     "maxLength": 200
    },
    "value": {
     "type": "string",
     "minLength": 1,
     "maxLength": 80
    },
    "note": {
     "type": "string",
     "minLength": 1,
     "maxLength": 200
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "board"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.device.update",
  "title": "Update device",
  "description": "Change a device's designator, title, value, note, position or view. device: id or designator. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "device": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "tag": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40
    },
    "title": {
     "type": "string",
     "maxLength": 200
    },
    "value": {
     "type": "string",
     "maxLength": 80
    },
    "note": {
     "type": "string",
     "maxLength": 200
    },
    "x": {
     "type": "number",
     "minimum": -100000,
     "maximum": 100000
    },
    "y": {
     "type": "number",
     "minimum": -100000,
     "maximum": 100000
    },
    "view": {
     "type": "string",
     "enum": [
      "block",
      "compact",
      "schematic",
      "pinout"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "device"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.device.remove",
  "title": "Remove device",
  "description": "Remove a device and its wires. device: id or designator. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "device": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "device"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": true,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.device.extend",
  "title": "Extend flow",
  "description": "Freeform-style quick connect: add a copy of a device beside it (side) and wire a free pin facing that way to the copy. Returns created device_id. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "device": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "side": {
     "type": "string",
     "enum": [
      "left",
      "right",
      "top",
      "bottom"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "device",
    "side"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.wire.connect",
  "title": "Connect pins",
  "description": "Wire two pins. Devices by id or designator; pins by id, label or number. Optional tags (comma list: power, ground, ac, io, signal, network), ISA line type, flow arrow, colour, planned. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "from_device": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "from_pin": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "to_device": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "to_pin": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "tags": {
     "type": "string",
     "maxLength": 200
    },
    "line": {
     "type": "string",
     "enum": [
      "",
      "process",
      "signal",
      "pneumatic",
      "hydraulic",
      "data",
      "mechanical"
     ]
    },
    "arrow": {
     "type": "boolean"
    },
    "color": {
     "type": "string",
     "maxLength": 20
    },
    "planned": {
     "type": "boolean"
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "from_device",
    "from_pin",
    "to_device",
    "to_pin"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.wire.update",
  "title": "Update wire",
  "description": "Change a wire's tags, line type, flow arrow, colour, gauge, planned or reference (off-page stub) flags. reset_route drops a hand-shaped route. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "wire": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "tags": {
     "type": "string",
     "maxLength": 200
    },
    "line": {
     "type": "string",
     "enum": [
      "",
      "process",
      "signal",
      "pneumatic",
      "hydraulic",
      "data",
      "mechanical"
     ]
    },
    "arrow": {
     "type": "boolean"
    },
    "color": {
     "type": "string",
     "maxLength": 20
    },
    "gauge": {
     "type": "string",
     "maxLength": 40
    },
    "planned": {
     "type": "boolean"
    },
    "reference": {
     "type": "boolean"
    },
    "reset_route": {
     "type": "boolean"
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "wire"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.wire.remove",
  "title": "Remove wire",
  "description": "Delete a wire by id. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "wire": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "wire"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": true,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.sheet.update",
  "title": "Update sheet",
  "description": "Change a sheet's background theme, size (letter, tabloid, infinite), default device view, title block, or jumps (draw wires marked as jump traces as labelled stubs; off draws every trace). Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "theme": {
     "type": "string",
     "enum": [
      "grid",
      "grid-light",
      "paper",
      "blueprint"
     ]
    },
    "size": {
     "type": "string",
     "enum": [
      "letter",
      "tabloid",
      "infinite"
     ]
    },
    "view": {
     "type": "string",
     "enum": [
      "block",
      "compact",
      "schematic",
      "pinout"
     ]
    },
    "title": {
     "type": "string",
     "maxLength": 200
    },
    "drawing": {
     "type": "string",
     "maxLength": 80
    },
    "revision": {
     "type": "string",
     "maxLength": 20
    },
    "company": {
     "type": "string",
     "maxLength": 120
    },
    "jumps": {
     "type": "boolean"
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.sync",
  "title": "Update PCB from schematic",
  "description": "Place footprints for new schematic parts below the board and drop parts that left the schematic. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.board",
  "title": "Set board and rules",
  "description": "Set the PCB outline (mm) and design rules. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "w_mm": {
     "type": "number",
     "minimum": 5,
     "maximum": 500
    },
    "h_mm": {
     "type": "number",
     "minimum": 5,
     "maximum": 500
    },
    "radius_mm": {
     "type": "number",
     "minimum": 0,
     "maximum": 20
    },
    "track_mm": {
     "type": "number",
     "minimum": 0.1,
     "maximum": 5
    },
    "clearance_mm": {
     "type": "number",
     "minimum": 0.1,
     "maximum": 2
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.place",
  "title": "Place footprint",
  "description": "Move a footprint (by designator) to x_mm/y_mm from the board's top-left, optionally rotated or moved to the bottom side (mirrored, SMD pads on B.Cu). Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "part": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "x_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "y_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "rot": {
     "type": "integer",
     "minimum": 0,
     "maximum": 270
    },
    "side": {
     "type": "string",
     "enum": [
      "top",
      "bottom"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "part",
    "x_mm",
    "y_mm"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.track",
  "title": "Route track",
  "description": "Route a track between two pads (\\"R1.2\\", \\"U1.15\\") with one 90\\u00b0 bend, on the top or bottom layer. Undoable; check DRC after.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "from_pad": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "to_pad": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "layer": {
     "type": "string",
     "enum": [
      "F.Cu",
      "B.Cu"
     ]
    },
    "width_mm": {
     "type": "number",
     "minimum": 0.1,
     "maximum": 5
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "from_pad",
    "to_pad"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.pour",
  "title": "Add copper pour",
  "description": "Pour a net on a layer over the whole board, or a rectangle (x_mm, y_mm, w_mm, h_mm). Thermal reliefs on through-hole pads. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "net": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "layer": {
     "type": "string",
     "enum": [
      "F.Cu",
      "B.Cu"
     ]
    },
    "x_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "y_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "w_mm": {
     "type": "number",
     "minimum": 1,
     "maximum": 1000
    },
    "h_mm": {
     "type": "number",
     "minimum": 1,
     "maximum": 1000
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "net"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.pcb.text",
  "title": "Add silkscreen text",
  "description": "Print text on the top or bottom (mirrored) silkscreen at x_mm/y_mm. Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "text": {
     "type": "string",
     "minLength": 1,
     "maxLength": 80
    },
    "x_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "y_mm": {
     "type": "number",
     "minimum": -500,
     "maximum": 1000
    },
    "size_mm": {
     "type": "number",
     "minimum": 0.8,
     "maximum": 20
    },
    "side": {
     "type": "string",
     "enum": [
      "top",
      "bottom"
     ]
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision",
    "text",
    "x_mm",
    "y_mm"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 },
 {
  "id": "io.wire.renumber",
  "title": "Number wires by net",
  "description": "Number every wire on a sheet by net (all wires on one net share a number), starting at start (default 100). Undoable.",
  "inputSchema": {
   "type": "object",
   "properties": {
    "app": {
     "type": "string",
     "minLength": 1,
     "maxLength": 40,
     "enum": [
      "io"
     ]
    },
    "id": {
     "type": "string",
     "minLength": 1,
     "maxLength": 128
    },
    "expected_revision": {
     "type": "integer",
     "minimum": 0,
     "maximum": 9007199254740991
    },
    "sheet": {
     "type": "string",
     "enum": [
      "wiring",
      "schematic",
      "system"
     ]
    },
    "start": {
     "type": "integer",
     "minimum": 1,
     "maximum": 99999
    }
   },
   "required": [
    "app",
    "id",
    "expected_revision"
   ],
   "additionalProperties": false
  },
  "writes": true,
  "annotations": {
   "readOnlyHint": false,
   "destructiveHint": false,
   "idempotentHint": false,
   "openWorldHint": false
  }
 }
]
`;
const SHEETS$1 = {
  letter: { w: 1056, h: 816, label: "Letter 11 × 8.5 in" },
  tabloid: { w: 1632, h: 1056, label: "Tabloid 17 × 11 in" },
  infinite: { w: 1632, h: 1056, label: "Infinite canvas" }
};
const GRID$1 = 5;
const snap = (v) => Math.round(v / GRID$1) * GRID$1;
const PIN_PITCH = 20;
const HEADER = 24;
const TAGS = [
  { id: "power", label: "Power", color: "#e0823d" },
  { id: "ground", label: "Ground / 0 V", color: "#4c8ee8" },
  { id: "ac", label: "AC mains", color: "#e05d5d" },
  { id: "io", label: "IO", color: "#3fbf8a" },
  { id: "signal", label: "Analog signal", color: "#b98cf0" },
  { id: "network", label: "Network / bus", color: "#d9c34a" }
];
const WIRE_COLORS = [
  { id: "black", label: "Black", hex: "#1d1d1d" },
  { id: "brown", label: "Brown", hex: "#8a5a2b" },
  { id: "red", label: "Red", hex: "#d23b3b" },
  { id: "orange", label: "Orange", hex: "#e8822a" },
  { id: "yellow", label: "Yellow", hex: "#d6b400" },
  { id: "green", label: "Green", hex: "#2f9e4f" },
  { id: "blue", label: "Blue", hex: "#2d6fd6" },
  { id: "violet", label: "Violet", hex: "#8a4fd0" },
  { id: "grey", label: "Grey", hex: "#7a7f87" },
  { id: "white", label: "White", hex: "#bdbdbd" }
  // drawn light grey so it shows on paper
];
function emptyDiagram(size = "tabloid") {
  return {
    version: 1,
    sheet: { size, title: { company: "", title: "Wire diagram", drawing: "", revision: "A", designedBy: "", approvedBy: "", date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), sheet: "1 / 1" } },
    boards: {},
    devices: [],
    wires: [],
    frames: [],
    notes: []
  };
}
const pinKey = (device, pin) => `${device}:${pin}`;
function splitKey(key) {
  const i = key.indexOf(":");
  return { device: key.slice(0, i), pin: key.slice(i + 1) };
}
function inferType(label) {
  const l = label.toUpperCase().trim();
  if (/^\d+$/.test(l)) return void 0;
  const dc = /(^|[^0-9.])(24|12|5|3\.3) ?V(DC)?\b/;
  if (/GND|GROUND|^PE\b|(^|[^0-9])0 ?V(DC)?\b|^-V\b|^V-|^DC-|^BU\b|[-−]24 ?V/.test(l)) return "ground";
  if (/VAC\b/.test(l) || /^(L|N|L\d)( |$)/.test(l) && !dc.test(l)) return "ac";
  if (dc.test(l) || /3V3|VCC|VIN|V\+|^\+V|VDD|VBUS|^BN\b|^DC\+/.test(l)) return "power";
  if (/(ETH|ETHERNET|CAN|RS485|SDA|SCL|TX|RX|MOSI|MISO|SCK|USB|DIN)/.test(l)) return "network";
  if (/^(A\d|ANALOG|ADC|AO\b|AI\b)/.test(l)) return "signal";
  return "io";
}
function layoutBoard(meta, rows) {
  const width = meta.width ?? 220;
  const on = (side) => rows.filter((r) => r.side === side);
  const left = on("left"), right = on("right"), top = on("top"), bottom = on("bottom");
  const slots = Math.max(left.length, right.length);
  const height = Math.max(meta.minHeight ?? 0, HEADER + 14 + slots * PIN_PITCH + (bottom.length ? 10 : 0));
  const pins = [];
  const place = (list, at) => list.forEach((r, i) => {
    const label = r.label.trim();
    if (!label) return;
    pins.push({ id: r.id, label, number: r.number?.trim() || void 0, side: r.side, offset: at(i), type: r.type ?? inferType(label), ...r.voltage?.trim() ? { voltage: r.voltage.trim() } : {}, ...r.dir ? { dir: r.dir } : {} });
  });
  const slot = (i) => HEADER + 17 + i * PIN_PITCH;
  const across = (list) => (i) => Math.round(width / (list.length + 1) * (i + 1));
  place(left, slot);
  place(right, slot);
  place(top, across(top));
  place(bottom, across(bottom));
  return { id: meta.id, name: meta.name, category: meta.category, style: "block", width, height, pins, partNumber: meta.partNumber, glyph: meta.glyph };
}
let pinCounter = 0;
const freshPinId = () => `p${Date.now().toString(36)}${(pinCounter++).toString(36)}`;
function block(id, name, category, left, right = [], opts = {}) {
  const rows = [];
  const add = (list, side) => list.forEach((entry) => {
    if (!entry) {
      rows.push({ id: freshPinId(), label: "", side });
      return;
    }
    const m = /^([^:]+):(.*)$/.exec(entry);
    const number = m ? m[1] : void 0;
    const label = m ? m[2] : entry;
    let pid = (number ? `${side[0]}${number}` : label).replace(/[^A-Za-z0-9+\-_.]/g, "_");
    while (rows.some((p) => p.id === pid)) pid += "_";
    rows.push({ id: pid, number, label, side });
  });
  add(left, "left");
  add(right, "right");
  add(opts.top ?? [], "top");
  add(opts.bottom ?? [], "bottom");
  return layoutBoard({ id, name, category, ...opts }, rows);
}
function symbolBoard(id, name, category, symbol, labels = ["1", "2"]) {
  if (symbol === "net-label")
    return { id, name, category, style: "symbol", symbol, width: 70, height: 20, pins: [{ id: "1", label: labels[0], side: "left", offset: 10, dir: "passive" }] };
  if (symbol === "power")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [{ id: "1", label: labels[0], side: "bottom", offset: 20, type: inferType(labels[0]) ?? "power", dir: "power-out" }] };
  if (symbol === "ground")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [{ id: "1", label: "GND", side: "top", offset: 20, type: "ground" }] };
  if (symbol === "terminal")
    return { id, name, category, style: "symbol", symbol, width: 30, height: 30, pins: [{ id: "1", label: "1", side: "left", offset: 15 }, { id: "2", label: "2", side: "right", offset: 15 }] };
  if (symbol === "tank")
    return { id, name, category, style: "symbol", symbol, width: 60, height: 90, pins: [
      { id: "1", label: "Inlet", side: "left", offset: 21 },
      { id: "2", label: "Outlet", side: "right", offset: 61 },
      { id: "3", label: "Top", side: "top", offset: 30 },
      { id: "4", label: "Drain", side: "bottom", offset: 30 }
    ] };
  if (symbol === "control-valve")
    return { id, name, category, style: "symbol", symbol, width: 80, height: 40, pins: [
      { id: "1", label: labels[0], side: "left", offset: 20 },
      { id: "2", label: labels[1], side: "right", offset: 20 },
      { id: "3", label: "Actuator", side: "top", offset: 40 }
    ] };
  if (symbol === "instrument" || symbol === "instrument-panel")
    return { id, name, category, style: "symbol", symbol, width: 40, height: 40, pins: [
      { id: "1", label: "Signal in", side: "left", offset: 20 },
      { id: "2", label: "Signal out", side: "right", offset: 20 },
      { id: "3", label: "Process", side: "bottom", offset: 20 }
    ] };
  return {
    id,
    name,
    category,
    style: "symbol",
    symbol,
    width: 80,
    height: 40,
    pins: [
      { id: "1", label: labels[0], side: "left", offset: 20, type: inferType(labels[0]), dir: "passive" },
      { id: "2", label: labels[1], side: "right", offset: 20, type: inferType(labels[1]), dir: "passive" }
    ]
  };
}
function deviceShape(board, view = "block") {
  if (board.style !== "block" || view === "block")
    return { view: board.style === "block" ? "block" : "block", w: board.width, h: board.height, header: HEADER, first: HEADER + 17, pitch: PIN_PITCH, reach: 0, font: 9.5 };
  const slots = Math.max(1, ...board.pins.filter((p) => p.side === "left" || p.side === "right").map((p) => Math.round((p.offset - HEADER - 17) / PIN_PITCH) + 1));
  const bottom = board.pins.some((p) => p.side === "bottom") ? 10 : 0;
  if (view === "compact") return { view, w: Math.max(110, Math.round(board.width * 0.72)), h: 18 + 9 + slots * 13 + bottom, header: 18, first: 18 + 10, pitch: 13, reach: 0, font: 8 };
  if (view === "schematic") return { view, w: board.width, h: 12 + slots * PIN_PITCH + bottom, header: 0, first: 16, pitch: PIN_PITCH, reach: 26, font: 9.5 };
  return { view, w: Math.max(130, Math.round(board.width * 0.62)), h: 70 + slots * PIN_PITCH + 46 + bottom, header: 70, first: 70 + 12, pitch: PIN_PITCH, reach: 100, font: 9 };
}
const viewOf = (d, device) => device.view ?? d.sheet.deviceView ?? "block";
function pinPoint(device, board, pinId, view = "block") {
  const pin = board.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const s = deviceShape(board, view);
  const { x, y } = device;
  const along = pin.side === "left" || pin.side === "right" ? s.first + Math.round((pin.offset - HEADER - 17) / PIN_PITCH) * s.pitch : Math.round(pin.offset * s.w / board.width);
  const point = pin.side === "left" ? { x: x - s.reach, y: y + along } : pin.side === "right" ? { x: x + s.w + s.reach, y: y + along } : pin.side === "top" ? { x: x + along, y: y - s.reach } : { x: x + along, y: y + s.h + s.reach };
  return { ...point, side: pin.side, pin, edge: { x: pin.side === "left" ? x : pin.side === "right" ? x + s.w : point.x, y: pin.side === "top" ? y : pin.side === "bottom" ? y + s.h : point.y } };
}
function endpointOf(d, key) {
  const { device, pin } = splitKey(key);
  const dev = d.devices.find((v) => v.id === device);
  const board = dev && d.boards[dev.board];
  return dev && board ? pinPoint(dev, board, pin, viewOf(d, dev)) : null;
}
function deviceBox(d, v) {
  const b = d.boards[v.board];
  if (!b) return null;
  const s = deviceShape(b, viewOf(d, v));
  return { x: v.x, y: v.y, w: s.w, h: s.h, reach: s.reach };
}
function quickConnect(d, deviceId, side) {
  const v = d.devices.find((x2) => x2.id === deviceId), box = v && deviceBox(d, v), b = v && d.boards[v.board];
  if (!v || !box || !b) return null;
  const gap = 90 + box.reach * 2;
  const x = side === "left" ? v.x - box.w - gap : side === "right" ? v.x + box.w + gap : v.x;
  const y = side === "top" ? v.y - box.h - gap : side === "bottom" ? v.y + box.h + gap : v.y;
  const placed = addDevice(d, b, snap(x), snap(y));
  const copy = placed.devices.at(-1);
  const opposite = { left: "right", right: "left", top: "bottom", bottom: "top" };
  const used = new Set(d.wires.flatMap((w) => [w.from, w.to]));
  const pick = (want, fallback, owner, skipUsed) => {
    const on = (s) => b.pins.filter((p) => p.side === s && !(skipUsed && used.has(pinKey(owner, p.id))));
    return (on(want)[0] ?? on(fallback)[0] ?? b.pins[0])?.id;
  };
  const from = pick(side, side === "left" ? "left" : "right", v.id, true);
  const to = pick(opposite[side], side === "left" ? "right" : "left", copy.id, false);
  const wired = from && to ? connect(placed, pinKey(v.id, from), pinKey(copy.id, to)) : placed;
  return { diagram: wired, id: copy.id };
}
let counter$1 = 0;
const uid = (prefix) => `${prefix}${Date.now().toString(36)}${(counter$1++).toString(36)}`;
const PID_TAGS = { pump: "P", valve: "V", "check-valve": "V", "control-valve": "FV", tank: "TK", filter: "FL", "heat-exchanger": "E", fan: "FN", compressor: "CP", instrument: "PT", "instrument-panel": "PI" };
function nextTag(d, board) {
  const pid = board.style === "symbol" ? PID_TAGS[board.symbol ?? ""] : void 0;
  if (pid) {
    let n2 = 101;
    while (d.devices.some((v) => v.tag === `${pid}-${n2}`)) n2++;
    return `${pid}-${n2}`;
  }
  const prefix = board.style === "symbol" ? { resistor: "R", thermistor: "RT", capacitor: "C", led: "D", diode: "D", fuse: "F", breaker: "Q", coil: "K", lamp: "H", motor: "M", solenoid: "Y", outlet: "X", terminal: "X", ground: "PE" }[board.symbol ?? ""] ?? "S" : board.glyph === "relay" ? "K" : board.glyph === "sensor" ? "B" : board.glyph === "supply" ? "G" : "A";
  let n = 1;
  while (d.devices.some((v) => v.tag === `${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
function addDevice(d, board, x, y) {
  const device = { id: uid("d"), board: board.id, tag: nextTag(d, board), x: snap(x), y: snap(y) };
  return { ...d, boards: { ...d.boards, [board.id]: board }, devices: [...d.devices, device] };
}
function connect(d, from, to, tags) {
  if (from === to || !endpointOf(d, from) || !endpointOf(d, to)) return d;
  if (d.wires.some((w) => w.from === from && w.to === to || w.from === to && w.to === from)) return d;
  const a = endpointOf(d, from).pin, b = endpointOf(d, to).pin;
  const tag = [pickTag(a.type, b.type)];
  return { ...d, wires: [...d.wires, { id: uid("w"), from, to, tags: tag }] };
}
function pickTag(a, b) {
  for (const t of ["ac", "power", "ground", "network", "signal"]) if (a === t || b === t) return t;
  return "io";
}
function removeItems(d, ids) {
  const devices = d.devices.filter((v) => !ids.has(v.id));
  const alive = new Set(devices.map((v) => v.id));
  const wires = d.wires.filter((w) => !ids.has(w.id) && alive.has(splitKey(w.from).device) && alive.has(splitKey(w.to).device));
  return { ...d, devices, wires, frames: d.frames.filter((f) => !ids.has(f.id)), notes: d.notes.filter((n) => !ids.has(n.id)) };
}
function nets(d) {
  const parent = /* @__PURE__ */ new Map();
  const find = (k) => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const r = find(p);
    parent.set(k, r);
    return r;
  };
  const join2 = (a, b) => parent.set(find(a), find(b));
  for (const w of d.wires) join2(w.from, w.to);
  const labelled = [];
  for (const v of d.devices) {
    const name = labelNet(d, v);
    const pin = d.boards[v.board]?.pins[0];
    if (name && pin) {
      const k = pinKey(v.id, pin.id);
      join2(k, `net:${name}`);
      labelled.push(k);
    }
  }
  const ids = /* @__PURE__ */ new Map();
  const out = /* @__PURE__ */ new Map();
  for (const k of [...d.wires.flatMap((w) => [w.from, w.to]), ...labelled]) {
    const r = find(k);
    if (!ids.has(r)) ids.set(r, ids.size + 1);
    out.set(k, ids.get(r));
  }
  return out;
}
function labelNet(d, v) {
  const b = d.boards[v.board];
  if (b?.style !== "symbol") return void 0;
  if (b.symbol === "ground") return v.title?.trim() || "GND";
  if (b.symbol === "net-label" || b.symbol === "power") return v.title?.trim() || b.pins[0]?.label;
  return void 0;
}
function netNames(d, net = nets(d)) {
  const names = /* @__PURE__ */ new Map();
  for (const v of d.devices) {
    const name = labelNet(d, v), pin = d.boards[v.board]?.pins[0];
    const n = pin && net.get(pinKey(v.id, pin.id));
    if (name && n !== void 0 && !names.has(n)) names.set(n, name);
  }
  for (const [k, n] of net) if (!names.has(n)) {
    const { device, pin } = splitKey(k);
    const v = d.devices.find((x) => x.id === device), p = v && d.boards[v.board]?.pins.find((x) => x.id === pin);
    names.set(n, `Net-(${v?.tag ?? "?"}-${p?.number ?? p?.label ?? pin})`);
  }
  return names;
}
function describePin(d, key) {
  const { device, pin } = splitKey(key);
  const dev = d.devices.find((v) => v.id === device);
  const p = dev && d.boards[dev.board]?.pins.find((x) => x.id === pin);
  if (!dev || !p) return key;
  return `${dev.tag} ${p.number ? p.number + " " : ""}${p.label}`.trim();
}
const wireNumber = (d, id) => {
  const i = d.wires.findIndex((w) => w.id === id);
  return d.wires[i]?.number || `W${i + 1}`;
};
function numberWiresByNet(d, start = 100) {
  const net = nets(d), byNet = /* @__PURE__ */ new Map();
  let next = start;
  return { ...d, wires: d.wires.map((w) => {
    const n = net.get(w.from) ?? -1;
    if (!byNet.has(n)) byNet.set(n, String(next++));
    return { ...w, number: byNet.get(n) };
  }) };
}
function powerBudget(d) {
  const net = nets(d), names = netNames(d, net), rails = /* @__PURE__ */ new Map();
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b || b.style === "symbol" && labelNet(d, v) !== void 0) continue;
    for (const p of b.pins) {
      if (p.type !== "power" && p.dir !== "power-in" && p.dir !== "power-out") continue;
      const n = net.get(pinKey(v.id, p.id));
      if (n === void 0) continue;
      const r = rails.get(n) ?? { net: names.get(n) ?? "?", supplymA: 0, loadmA: 0, suppliers: [], loads: [], unrated: [] };
      rails.set(n, r);
      if (r.suppliers.includes(v.tag) || r.loads.some((x) => x.tag === v.tag) || r.unrated.includes(v.tag)) continue;
      if (b.part?.supplymA) {
        r.supplymA += b.part.supplymA;
        r.suppliers.push(v.tag);
      } else if (b.part?.loadmA) {
        r.loadmA += b.part.loadmA;
        r.loads.push({ tag: v.tag, mA: b.part.loadmA });
      } else r.unrated.push(v.tag);
    }
  }
  return [...rails.values()].sort((a, b) => a.net.localeCompare(b.net));
}
function wireList(d) {
  const net = nets(d), names = netNames(d, net);
  return d.wires.map((w) => ({
    number: wireNumber(d, w.id),
    from: describePin(d, w.from),
    to: describePin(d, w.to),
    net: names.get(net.get(w.from) ?? -1) ?? "?",
    tags: w.tags.join(" "),
    color: w.color ?? "",
    gauge: w.gauge ?? ""
  }));
}
function wireListCSV(d) {
  const rows = wireList(d);
  const cell = (s) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  return ["Wire,From,To,Net,Tags,Color,Gauge", ...rows.map((r) => [r.number, r.from, r.to, r.net, r.tags, r.color, r.gauge].map(cell).join(","))].join("\n");
}
function check(d) {
  const out = [];
  const tags = /* @__PURE__ */ new Map();
  for (const v of d.devices) tags.set(v.tag, [...tags.get(v.tag) ?? [], v.id]);
  for (const [tag, ids] of tags) if (ids.length > 1) out.push({ level: "warning", message: `Designator ${tag} is used ${ids.length} times.`, items: ids });
  const net = nets(d);
  const members = /* @__PURE__ */ new Map();
  for (const [k, n] of net) members.set(n, [...members.get(n) ?? [], k]);
  for (const keys of members.values()) {
    const pins = keys.map((k) => ({ k, p: endpointOf(d, k)?.pin })).filter((x) => x.p);
    const volts = new Set(pins.map((x) => x.p.voltage).filter(Boolean));
    if (volts.size > 1) out.push({ level: "warning", message: `Different voltages on one net: ${[...volts].join(", ")} (${keys.map((k) => describePin(d, k)).join(" · ")}).`, items: keys.map((k) => splitKey(k).device) });
    const types = new Set(pins.map((x) => x.p.type));
    if (types.has("ac") && types.has("power")) out.push({ level: "warning", message: `AC mains joined to a DC pin: ${keys.map((k) => describePin(d, k)).join(" · ")}.`, items: keys.map((k) => splitKey(k).device) });
    if (types.has("power") && types.has("ground")) out.push({ level: "warning", message: `Supply joined to ground (short?): ${keys.map((k) => describePin(d, k)).join(" · ")}.`, items: keys.map((k) => splitKey(k).device) });
  }
  out.push(...erc(d, net, members));
  const broken = d.wires.filter((w) => !endpointOf(d, w.from) || !endpointOf(d, w.to));
  if (broken.length) out.push({ level: "warning", message: `${broken.length} wire(s) point to a missing pin.`, items: broken.map((w) => w.id) });
  const used = new Set(net.keys());
  let open = 0;
  for (const v of d.devices) for (const p of d.boards[v.board]?.pins ?? []) if (!used.has(pinKey(v.id, p.id)) && p.type !== "io") open++;
  if (open) out.push({ level: "info", message: `${open} power, ground or bus pin(s) are not connected.`, items: [] });
  return out;
}
function erc(d, net = nets(d), members) {
  const out = [];
  const groups = members ?? (() => {
    const m = /* @__PURE__ */ new Map();
    for (const [k, n] of net) m.set(n, [...m.get(n) ?? [], k]);
    return m;
  })();
  const names = netNames(d, net);
  const isLabel = (k) => {
    const v = d.devices.find((x) => x.id === splitKey(k).device);
    return !!v && labelNet(d, v) !== void 0;
  };
  const dirOf = (k) => endpointOf(d, k)?.pin.dir;
  const symbolOf = (k) => d.boards[d.devices.find((v) => v.id === splitKey(k).device)?.board ?? ""]?.symbol;
  const isNetLabel = (k) => symbolOf(k) === "net-label";
  const where = (keys) => keys.map((k) => describePin(d, k)).join(" · ");
  const owners = (keys) => [...new Set(keys.map((k) => splitKey(k).device))];
  for (const [n, keys] of groups) {
    const pins = keys.filter((k) => !isLabel(k));
    const labels = keys.filter(isLabel);
    const dirs = pins.map(dirOf);
    const name = names.get(n) ?? `N${n}`;
    const outs = pins.filter((k) => dirOf(k) === "out");
    if (outs.length > 1) out.push({ level: "warning", message: `Outputs drive each other on ${name}: ${where(outs)}.`, items: owners(outs) });
    const supplied = labels.some((k) => dirOf(k) === "power-out" || symbolOf(k) === "ground") || dirs.includes("power-out");
    const powerIns = pins.filter((k) => dirOf(k) === "power-in");
    if (powerIns.length && !supplied) out.push({ level: "warning", message: `Power input not supplied on ${name}: ${where(powerIns)}. Connect a supply or add a power port.`, items: owners(powerIns) });
    const ins = pins.filter((k) => dirOf(k) === "in");
    const driven = supplied || dirs.some((x) => x === "out" || x === "bidir" || x === "passive" || x === "power-out");
    if (ins.length && !driven) out.push({ level: "warning", message: `Input not driven on ${name}: ${where(ins)}.`, items: owners(ins) });
    const nc = pins.filter((k) => dirOf(k) === "nc");
    if (nc.length) out.push({ level: "warning", message: `A not-connected pin is wired: ${where(nc)}.`, items: owners(nc) });
    if (labels.length && !pins.length) out.push({ level: "warning", message: `Net ${name} has labels but no pins.`, items: owners(labels) });
    else if (labels.length === 1 && pins.length === 1 && isNetLabel(labels[0]))
      out.push({ level: "warning", message: `Net label ${name} joins nothing else (only ${where(pins)}).`, items: owners([...pins, ...labels]) });
  }
  for (const v of d.devices) for (const p of d.boards[v.board]?.pins ?? [])
    if (p.dir === "power-in" && !net.has(pinKey(v.id, p.id))) out.push({ level: "warning", message: `Power input ${v.tag} ${p.number ?? ""} ${p.label} is not connected.`.replace(/\s+/g, " "), items: [v.id] });
  return out;
}
const GRID = 0.635;
const snapMM = (v, g = GRID) => Math.round(Math.round(v / g) * g * 1e4) / 1e4;
const newPcb = () => ({ version: 1, board: { w: 80, h: 60, radius: 2 }, rules: { track: 0.25, clearance: 0.2, viaSize: 0.6, viaDrill: 0.3 }, parts: [], tracks: [], vias: [] });
let counter = 0;
const pcbId = (p) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;
const CHIPS = {
  "0402": { pad: [0.6, 0.6], at: 0.5, body: [1, 0.5] },
  "0603": { pad: [0.9, 0.95], at: 0.8, body: [1.6, 0.8] },
  "0805": { pad: [1, 1.45], at: 0.95, body: [2, 1.25] },
  "1206": { pad: [1.15, 1.8], at: 1.475, body: [3.2, 1.6] },
  "SOD-123": { pad: [0.9, 1.2], at: 1.65, body: [2.8, 1.8] }
};
function chip(name, size) {
  const c = CHIPS[size];
  return { name, pads: [1, 2].map((n) => ({ id: String(n), x: n === 1 ? -c.at : c.at, y: 0, shape: "rect", w: c.pad[0], h: c.pad[1] })), body: { x: -c.body[0] / 2, y: -c.body[1] / 2, w: c.body[0], h: c.body[1] } };
}
function header(name, rows, cols, pitch = 2.54, colGap = pitch) {
  const pads = [];
  let n = 1;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++)
    pads.push({ id: String(n), x: c * colGap, y: r * pitch, shape: n === 1 ? "rect" : "circle", w: 1.7, h: 1.7, drill: 1 }), n++;
  const w = (cols - 1) * colGap, h = (rows - 1) * pitch;
  return { name, pads, body: { x: -1.27, y: -1.27, w: w + 2.54, h: h + 2.54 } };
}
function dip(name, count, row = 7.62) {
  const half = count / 2;
  const pads = [];
  for (let i = 0; i < count; i++) {
    const left = i < half;
    pads.push({ id: String(i + 1), x: left ? 0 : row, y: (left ? i : count - 1 - i) * 2.54, shape: i === 0 ? "rect" : "oval", w: 1.6, h: 1.6, drill: 0.8 });
  }
  return { name, pads, body: { x: 1.27, y: -1.27, w: row - 2.54, h: (half - 1) * 2.54 + 2.54 } };
}
function footprintFromName(name) {
  const n = name.split(":").pop() ?? name;
  const chipSize = /(?:^|_)(?:R|C|L|LED|D)_(0402|0603|0805|1206)/.exec(n)?.[1] ?? (/SOD-123/.test(n) ? "SOD-123" : void 0);
  if (chipSize) return chip(name, chipSize);
  const hdr = /(?:PinHeader|PinSocket)_(\d+)x(\d+)_P([\d.]+)mm/.exec(n);
  if (hdr) return header(name, Number(hdr[2]), Number(hdr[1]), Number(hdr[3]));
  const d = /DIP-(\d+)(?:_W([\d.]+)mm)?/.exec(n);
  if (d) return dip(name, Number(d[1]), d[2] ? Number(d[2]) : 7.62);
  const tb = /TerminalBlock.*?1x(\d+)_P([\d.]+)mm/.exec(n);
  if (tb) {
    const f = header(name, Number(tb[1]), 1, Number(tb[2]));
    f.pads.forEach((p) => {
      p.w = p.h = 2.6;
      p.drill = 1.3;
    });
    return f;
  }
  if (/LED_D[35]\.0mm/.test(n)) return { name, pads: [{ id: "1", x: 0, y: 0, shape: "rect", w: 1.8, h: 1.8, drill: 0.9 }, { id: "2", x: 2.54, y: 0, shape: "circle", w: 1.8, h: 1.8, drill: 0.9 }], body: { x: -1.25, y: -2.5, w: 5, h: 5 } };
  return null;
}
function defaultFootprint(b) {
  if (b.style === "symbol") {
    if (b.symbol === "resistor" || b.symbol === "thermistor") return chip("Resistor_SMD:R_0805_2012Metric", "0805");
    if (b.symbol === "capacitor") return chip("Capacitor_SMD:C_0805_2012Metric", "0805");
    if (b.symbol === "led") return chip("LED_SMD:LED_0805_2012Metric", "0805");
    if (b.symbol === "diode") return chip("Diode_SMD:D_SOD-123", "SOD-123");
    const f = header(`TerminalBlock_1x${b.pins.length}_P5.08mm`, b.pins.length, 1, 5.08);
    f.pads.forEach((p) => {
      p.w = p.h = 2.6;
      p.drill = 1.3;
    });
    return f;
  }
  const side = (s) => b.pins.filter((p) => p.side === s).length;
  const tall = Math.max(side("left"), side("right"));
  const gap = tall >= 10 ? 22.86 : Math.max(7.62, Math.ceil(b.width / 220 * 3) * 2.54);
  const slot = (p) => Math.round((p.offset - 41) / 20);
  const pads = b.pins.map((p, i) => {
    const across = Math.round(p.offset / b.width * gap / 2.54) * 2.54;
    const [x, y] = p.side === "left" ? [0, slot(p) * 2.54] : p.side === "right" ? [gap, slot(p) * 2.54] : p.side === "top" ? [across, -2.54] : [across, (tall + 0) * 2.54];
    return { id: String(i + 1), pin: p.id, x, y, shape: i === 0 ? "rect" : "circle", w: 1.7, h: 1.7, drill: 1 };
  });
  return { name: `Aether:${b.name}`, pads, body: { x: -1.9, y: -3.2, w: gap + 3.8, h: tall * 2.54 + 3.8 } };
}
function footprintFor(b) {
  const named = b.part?.footprint ? footprintFromName(b.part.footprint) : null;
  const f = named ?? defaultFootprint(b);
  if (f.pads.every((p) => p.pin)) return f;
  const byNumber = new Map(b.pins.filter((p) => p.number).map((p) => [p.number, p.id]));
  const free = b.pins.filter((p) => !p.number || !f.pads.some((pad) => pad.id === p.number));
  let k = 0;
  return { ...f, pads: f.pads.map((pad) => ({ ...pad, pin: byNumber.get(pad.id) ?? free[k++]?.id })) };
}
const padOn = (p, layer) => p.tht || p.layer === layer;
const rotate = (x, y, rot) => rot === 90 ? [-y, x] : rot === 180 ? [-x, -y] : rot === 270 ? [y, -x] : [x, y];
function boardDevices(s) {
  return s.devices.filter((v) => s.boards[v.board] && labelNet(s, v) === void 0);
}
function syncFromSchematic(pcb, s) {
  const devices = boardDevices(s);
  const keep = pcb.parts.filter((p) => devices.some((v) => v.id === p.id)).map((p) => ({ ...p, ref: devices.find((v) => v.id === p.id).tag }));
  let x = 2, y = pcb.board.h + 6, rowH = 0, added = 0;
  for (const v of devices) {
    if (keep.some((p) => p.id === v.id)) continue;
    const f = footprintFor(s.boards[v.board]);
    if (x + f.body.w > Math.max(pcb.board.w, 120)) {
      x = 2;
      y += rowH + 4;
      rowH = 0;
    }
    keep.push({ id: v.id, ref: v.tag, x: snapMM(x - f.body.x), y: snapMM(y - f.body.y), rot: 0 });
    x += f.body.w + 4;
    rowH = Math.max(rowH, f.body.h);
    added++;
  }
  const removed = pcb.parts.length - (keep.length - added);
  return { pcb: { ...pcb, parts: keep }, added, removed };
}
function placedPads(pcb, s) {
  const net = nets(s), names = netNames(s, net);
  const out = [];
  for (const part of pcb.parts) {
    const v = s.devices.find((d) => d.id === part.id);
    const b = v && s.boards[v.board];
    if (!b) continue;
    const flip = part.side === "bottom" ? -1 : 1;
    for (const pad of footprintFor(b).pads) {
      const [rx, ry] = rotate(pad.x * flip, pad.y, part.rot);
      const turned = part.rot === 90 || part.rot === 270;
      const n = pad.pin !== void 0 ? net.get(pinKey(part.id, pad.pin)) : void 0;
      out.push({ ...pad, part: part.id, ref: part.ref, ax: part.x + rx, ay: part.y + ry, aw: turned ? pad.h : pad.w, ah: turned ? pad.w : pad.h, net: n !== void 0 ? names.get(n) : void 0, tht: !!pad.drill, layer: part.side === "bottom" ? "B.Cu" : "F.Cu" });
    }
  }
  return out;
}
function partBody(s, part) {
  const v = s.devices.find((d) => d.id === part.id);
  const b = v && s.boards[v.board];
  if (!b) return null;
  const f = footprintFor(b), r = f.body;
  const flip = part.side === "bottom" ? -1 : 1;
  const corners = [[r.x, r.y], [r.x + r.w, r.y + r.h]].map(([x2, y2]) => rotate(x2 * flip, y2, part.rot));
  const x = Math.min(corners[0][0], corners[1][0]), y = Math.min(corners[0][1], corners[1][1]);
  return { x: part.x + x, y: part.y + y, w: Math.abs(corners[1][0] - corners[0][0]), h: Math.abs(corners[1][1] - corners[0][1]), footprint: f, value: v.value ?? b.partNumber ?? b.name };
}
function boardOutline(pcb, inset = 0) {
  const w = pcb.board.w - 2 * inset, h = pcb.board.h - 2 * inset, r = Math.max(0, pcb.board.radius - inset), o = inset;
  if (r <= 0) return [[o, o], [o + w, o], [o + w, o + h], [o, o + h], [o, o]];
  const pts = [];
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= 8; i++) {
      const a = (from + i * 90 / 8) * Math.PI / 180;
      pts.push([o + cx + r * Math.cos(a), o + cy + r * Math.sin(a)]);
    }
  };
  corner(w - r, r, 270);
  corner(w - r, h - r, 0);
  corner(r, h - r, 90);
  corner(r, r, 180);
  pts.push(pts[0]);
  return pts;
}
function clip(subject, by) {
  const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const ring = by.slice(0, -1);
  const sign = Math.sign(ring.reduce((s, p, i) => {
    const q2 = ring[(i + 1) % ring.length];
    return s + p[0] * q2[1] - q2[0] * p[1];
  }, 0)) || 1;
  const last = subject.at(-1);
  let out = subject.length > 1 && subject[0][0] === last[0] && subject[0][1] === last[1] ? subject.slice(0, -1) : subject;
  for (let i = 0; i < ring.length && out.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q2 = input[(j + 1) % input.length];
      const pin = side(a, b, p) * sign >= 0, qin = side(a, b, q2) * sign >= 0;
      if (pin) out.push(p);
      if (pin !== qin) {
        const dx = q2[0] - p[0], dy = q2[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1];
        const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / (dx * ey - dy * ex);
        out.push([p[0] + t * dx, p[1] + t * dy]);
      }
    }
  }
  return out.length ? [...out, out[0]] : [];
}
function zoneOutline(pcb, z) {
  return clip(z.points, boardOutline(pcb, Math.max(z.clearance ?? 0, pcb.rules.clearance)));
}
function pointInPolygon(x, y, poly) {
  let inside2 = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside2 = !inside2;
  }
  return inside2;
}
const inside = (x, y, p) => Math.abs(x - p.ax) <= p.aw / 2 + 1e-6 && Math.abs(y - p.ay) <= p.ah / 2 + 1e-6;
function copperClusters(pcb, pads) {
  const parent = /* @__PURE__ */ new Map();
  const find = (k) => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const r = find(p);
    parent.set(k, r);
    return r;
  };
  const join2 = (a, b) => parent.set(find(a), find(b));
  const near = (a, b, r = 0.05) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= r;
  pcb.tracks.forEach((t) => {
    for (let i = 1; i < t.points.length; i++) join2(`t:${t.id}:0`, `t:${t.id}:${i}`);
    t.points.forEach((pt, i) => {
      const me = `t:${t.id}:${i}`;
      pads.forEach((p, k) => {
        if (padOn(p, t.layer) && inside(pt[0], pt[1], p)) join2(me, `p:${k}`);
      });
      pcb.vias.forEach((v) => {
        if (near(pt, [v.x, v.y], v.size / 2)) join2(me, `v:${v.id}`);
      });
      pcb.tracks.forEach((o) => {
        if (o.id !== t.id && o.layer === t.layer) o.points.forEach((q2, j) => {
          if (near(pt, q2)) join2(me, `t:${o.id}:${j}`);
        });
      });
    });
  });
  for (const z of pcb.zones ?? []) {
    if (!z.net) continue;
    const poly = zoneOutline(pcb, z), me = `z:${z.id}`, inZone = (x, y) => pointInPolygon(x, y, poly);
    pads.forEach((p, k) => {
      if (p.net === z.net && padOn(p, z.layer) && inZone(p.ax, p.ay)) join2(me, `p:${k}`);
    });
    pcb.tracks.forEach((t) => {
      if (t.net === z.net && t.layer === z.layer) t.points.forEach((pt, i) => {
        if (inZone(...pt)) join2(me, `t:${t.id}:${i}`);
      });
    });
    pcb.vias.forEach((v) => {
      if (v.net === z.net && inZone(v.x, v.y)) join2(me, `v:${v.id}`);
    });
  }
  return pads.map((_, k) => find(`p:${k}`));
}
function ratsnest(pcb, pads) {
  const cluster = copperClusters(pcb, pads);
  const lines = [];
  const byNet = /* @__PURE__ */ new Map();
  pads.forEach((p, k) => {
    if (p.net) byNet.set(p.net, [...byNet.get(p.net) ?? [], k]);
  });
  for (const [net, ks] of byNet) {
    const groups = [...new Set(ks.map((k) => cluster[k]))];
    if (groups.length < 2) continue;
    const done = /* @__PURE__ */ new Set([groups[0]]);
    while (done.size < groups.length) {
      let best = null;
      for (const a of ks) if (done.has(cluster[a])) {
        for (const b of ks) if (!done.has(cluster[b])) {
          const d = Math.hypot(pads[a].ax - pads[b].ax, pads[a].ay - pads[b].ay);
          if (!best || d < best.d) best = { a, b, d };
        }
      }
      if (!best) break;
      lines.push({ net, a: pads[best.a], b: pads[best.b] });
      done.add(cluster[best.b]);
    }
  }
  return lines;
}
const dot = (ax, ay, bx, by) => ax * bx + ay * by;
function pointSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dot(dx, dy, dx, dy);
  const t = len ? Math.max(0, Math.min(1, dot(px - a[0], py - a[1], dx, dy) / len)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function segSeg(p, q2) {
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d1 = cross(q2.a, q2.b, p.a), d2 = cross(q2.a, q2.b, p.b), d3 = cross(p.a, p.b, q2.a), d4 = cross(p.a, p.b, q2.b);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSeg(p.a[0], p.a[1], q2.a, q2.b), pointSeg(p.b[0], p.b[1], q2.a, q2.b), pointSeg(q2.a[0], q2.a[1], p.a, p.b), pointSeg(q2.b[0], q2.b[1], p.a, p.b));
}
function segRect(s, p) {
  const x0 = p.ax - p.aw / 2, x1 = p.ax + p.aw / 2, y0 = p.ay - p.ah / 2, y1 = p.ay + p.ah / 2;
  const insideRect = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (insideRect(...s.a) || insideRect(...s.b)) return 0;
  const edges = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
  return Math.min(...edges.map(([a, b]) => segSeg(s, { a, b })));
}
function drc(pcb, s) {
  const out = [];
  const pads = placedPads(pcb, s);
  const { clearance, track } = pcb.rules;
  const segs = pcb.tracks.flatMap((t) => t.points.slice(1).map((b, i) => ({ a: t.points[i], b, r: t.width / 2, net: t.net, layer: t.layer, id: t.id })));
  const fmt = (v) => `${Math.max(0, v).toFixed(2)} mm`;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const p = segs[i], q2 = segs[j];
    if (p.layer !== q2.layer || p.id === q2.id || p.net && p.net === q2.net) continue;
    const gap = segSeg(p, q2) - p.r - q2.r;
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Clearance ${fmt(gap)} between tracks of ${p.net ?? "no net"} and ${q2.net ?? "no net"} on ${p.layer} (rule ${clearance} mm).`, at: p.a, items: [p.id, q2.id] });
  }
  for (const sg of segs) for (const p of pads) {
    if (!padOn(p, sg.layer) || sg.net && sg.net === p.net) continue;
    const gap = segRect(sg, p) - sg.r;
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Clearance ${fmt(gap)} between a ${sg.net ?? "no-net"} track and ${p.ref} pad ${p.id} (${p.net ?? "no net"}) on ${sg.layer}.`, at: [p.ax, p.ay], items: [sg.id, p.part] });
  }
  for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
    const a = pads[i], b = pads[j];
    if (a.part === b.part || a.net && a.net === b.net || !["F.Cu", "B.Cu"].some((l) => padOn(a, l) && padOn(b, l))) continue;
    const gx = Math.abs(a.ax - b.ax) - (a.aw + b.aw) / 2, gy = Math.abs(a.ay - b.ay) - (a.ah + b.ah) / 2;
    const gap = Math.max(gx, gy);
    if (gap < clearance - 1e-6) out.push({ level: "error", message: `Pads too close: ${a.ref}.${a.id} and ${b.ref}.${b.id} (${fmt(gap)}).`, at: [a.ax, a.ay], items: [a.part, b.part] });
  }
  const { w, h } = pcb.board;
  const off = (x, y, r) => x - r < clearance || y - r < clearance || x + r > w - clearance || y + r > h - clearance;
  for (const sg of segs) if (off(...sg.a, sg.r) || off(...sg.b, sg.r)) out.push({ level: "error", message: `Track on ${sg.layer} runs off the board or within ${clearance} mm of its edge.`, at: sg.a, items: [sg.id] });
  for (const part of pcb.parts) {
    const body = partBody(s, part);
    if (body && (body.x < 0 || body.y < 0 || body.x + body.w > w || body.y + body.h > h)) out.push({ level: "warning", message: `${part.ref} is not fully on the board.`, at: [part.x, part.y], items: [part.id] });
  }
  for (const t of pcb.tracks) if (t.width < track - 1e-6) out.push({ level: "warning", message: `A ${t.net ?? ""} track is ${t.width} mm, thinner than the ${track} mm rule.`, items: [t.id] });
  const zones = (pcb.zones ?? []).map((z) => {
    const o = zoneOutline(pcb, z), xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
    return { z, empty: !o.length, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  for (const { z, empty } of zones) {
    if (!z.net) out.push({ level: "warning", message: `A pour on ${z.layer} has no net, so it connects nothing.`, items: [z.id] });
    else if (!pads.some((p) => p.net === z.net)) out.push({ level: "warning", message: `The ${z.net} pour has no ${z.net} pads on the board.`, items: [z.id] });
    if (empty) out.push({ level: "warning", message: `A pour on ${z.layer} lies outside the board.`, items: [z.id] });
  }
  for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
    const a = zones[i], b = zones[j];
    if (a.z.layer !== b.z.layer || a.z.net === b.z.net || a.empty || b.empty) continue;
    if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1)
      out.push({ level: "error", message: `The ${a.z.net ?? "no-net"} and ${b.z.net ?? "no-net"} pours overlap on ${a.z.layer}.`, at: [(Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2], items: [a.z.id, b.z.id] });
  }
  const unrouted = ratsnest(pcb, pads);
  if (unrouted.length) out.push({ level: "warning", message: `${unrouted.length} connection${unrouted.length === 1 ? "" : "s"} still unrouted (${[...new Set(unrouted.map((u) => u.net))].slice(0, 6).join(", ")}${unrouted.length > 6 ? "…" : ""}).`, items: [] });
  return out;
}
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const BUILT_IN = [
  // Microcontrollers and computers
  block(
    "esp32-devkit-v1",
    "ESP32 DevKit V1",
    "Microcontrollers",
    ["EN", "GPIO36 VP", "GPIO39 VN", "GPIO34", "GPIO35", "GPIO32", "GPIO33", "GPIO25", "GPIO26", "GPIO27", "GPIO14", "GPIO12", "GPIO13", "GND", "VIN 5V"],
    ["GPIO23", "GPIO22 SCL", "GPIO1 TX0", "GPIO3 RX0", "GPIO21 SDA", "GPIO19", "GPIO18", "GPIO5", "GPIO17 TX2", "GPIO16 RX2", "GPIO4", "GPIO2", "GPIO15", "GND", "3V3"],
    { partNumber: "ESP32-WROOM-32", width: 240, glyph: "board" }
  ),
  block(
    "arduino-nano",
    "Arduino Nano",
    "Microcontrollers",
    ["1:D1 TX", "2:D0 RX", "3:RESET", "4:GND", "5:D2", "6:D3", "7:D4", "8:D5", "9:D6", "10:D7", "11:D8", "12:D9", "13:D10", "14:D11", "15:D12"],
    ["30:VIN", "29:GND", "28:RESET", "27:+5V", "26:A7", "25:A6", "24:A5 SCL", "23:A4 SDA", "22:A3", "21:A2", "20:A1", "19:A0", "18:AREF", "17:3V3", "16:D13"],
    { partNumber: "ATmega328P", width: 220, glyph: "board" }
  ),
  block(
    "rpi-40pin",
    "Raspberry Pi 40-pin header",
    "Microcontrollers",
    ["1:3V3", "3:GPIO2 SDA", "5:GPIO3 SCL", "7:GPIO4", "9:GND", "11:GPIO17", "13:GPIO27", "15:GPIO22", "17:3V3", "19:GPIO10 MOSI", "21:GPIO9 MISO", "23:GPIO11 SCLK", "25:GND", "27:ID_SD", "29:GPIO5", "31:GPIO6", "33:GPIO13", "35:GPIO19", "37:GPIO26", "39:GND"],
    ["2:5V", "4:5V", "6:GND", "8:GPIO14 TXD", "10:GPIO15 RXD", "12:GPIO18", "14:GND", "16:GPIO23", "18:GPIO24", "20:GND", "22:GPIO25", "24:GPIO8 CE0", "26:GPIO7 CE1", "28:ID_SC", "30:GND", "32:GPIO12", "34:GND", "36:GPIO16", "38:GPIO20", "40:GPIO21"],
    { width: 260, glyph: "board" }
  ),
  block(
    "pca9685",
    "PCA9685 16-ch servo driver",
    "Motion",
    ["GND", "OE", "SCL", "SDA", "VCC", "V+"],
    range(16, (i) => `${i}:PWM ${i}`),
    { partNumber: "PCA9685", width: 220 }
  ),
  block("servo", "Hobby servo", "Motion", ["GND", "V+ 5V", "SIG"], [], { width: 140 }),
  symbolBoard("dc-motor", "DC motor", "Motion", "motor", ["M+", "M−"]),
  // PLC and industrial IO (WAGO 750 series as drawn on panel prints)
  block(
    "wago-750-352",
    "WAGO 750-352 EtherNet/IP",
    "PLC & IO",
    ["1:+24 VDC", "2:0V"],
    ["X1:ETH 1", "X2:ETH 2"],
    { partNumber: "750-352", width: 230 }
  ),
  block(
    "wago-750-602",
    "WAGO 750-602 Power Dist",
    "PLC & IO",
    ["2:+24V", "6:+24V", "3:0V", "7:0V", "4:GND", "8:GND"],
    ["", "+24V bus", "", "0V bus", "", "GND bus"],
    { partNumber: "750-602", width: 230 }
  ),
  block(
    "wago-750-1405",
    "WAGO 750-1405 16-IN (PNP)",
    "PLC & IO",
    range(16, (i) => `${i + 1}:DI ${i + 1}`),
    ["+24V bus", "0V bus", "GND bus"],
    { partNumber: "750-1405", width: 230 }
  ),
  block(
    "wago-750-1504",
    "WAGO 750-1504 16-OUT (PNP)",
    "PLC & IO",
    ["+24V bus", "0V bus", "GND bus"],
    range(16, (i) => `${i + 1}:DO ${i + 1}`),
    { partNumber: "750-1504", width: 230 }
  ),
  block(
    "wago-750-600",
    "WAGO 750-600 END",
    "PLC & IO",
    ["+24V bus", "0V bus", "GND bus"],
    [],
    { partNumber: "750-600", width: 200 }
  ),
  block(
    "robot-controller",
    "Robot controller",
    "PLC & IO",
    ["+24 VDC", "+24 VDC", "+24 VDC"],
    ["ETH EtherNet/IP"],
    { width: 260, minHeight: 130 }
  ),
  // Field devices
  block(
    "relay-spdt-24",
    "Relay SPDT 24 V 6 A",
    "Relays & contacts",
    ["A1 coil +", "A2 coil −"],
    ["COM", "NO", "NC"],
    { width: 170, glyph: "relay" }
  ),
  block(
    "relay-spdt-120",
    "Relay SPDT 120 VAC 6 A",
    "Relays & contacts",
    ["A1 coil", "A2 coil"],
    ["COM", "NO", "NC"],
    { width: 170, glyph: "relay" }
  ),
  block("sensor-pnp", "Sensor 3-wire PNP", "Sensors", ["BN:+24V", "BU:0V"], ["BK:OUT"], { width: 150, glyph: "sensor" }),
  block("sensor-npn", "Sensor 3-wire NPN", "Sensors", ["BN:+24V", "BU:0V"], ["BK:OUT"], { width: 150, glyph: "sensor" }),
  block("hall-module", "Hall effect module", "Sensors", ["DO", "+5V", "GND", "AO"], [], { width: 150, glyph: "sensor" }),
  symbolBoard("thermistor", "Thermistor", "Sensors", "thermistor"),
  symbolBoard("fsr", "Force sensing resistor", "Sensors", "resistor"),
  block("neopixel-ring", "NeoPixel ring", "Displays & light", ["DIN", "5V", "GND"], ["DOUT"], { width: 150 }),
  block("oled-ssd1306", "OLED SSD1306 (I²C)", "Displays & light", ["GND", "VCC", "SCL", "SDA"], [], { width: 150 }),
  block(
    "stacklight-5",
    "Stack light 5-tier",
    "Displays & light",
    ["L1 +24V", "L2 +24V", "L3 +24V", "L4 +24V", "L5 +24V", "COM 0V"],
    [],
    { width: 160, glyph: "stacklight" }
  ),
  symbolBoard("lamp", "Pilot lamp", "Displays & light", "lamp"),
  symbolBoard("solenoid", "Solenoid valve", "Motion", "solenoid", ["A1", "A2"]),
  // Power
  block(
    "psu-24vdc",
    "Power supply 24 VDC",
    "Power",
    ["L 120VAC", "N", "PE GND"],
    ["+V 24VDC", "+V 24VDC", "-V 0V", "-V 0V"],
    { width: 190, glyph: "supply" }
  ),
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
  block("flow-sink", "Sink", "Flow", ["In"], [], { width: 140 })
];
const BOARD = { mcu: "esp32-devkit-v1", resistor: "resistor", capacitor: "capacitor", led: "led", switch: "pb-no", connector: "terminal" };
const MCU_PINS = { vcc: "3V3", gnd: "GND", en: "EN", gpio2: "GPIO2", gpio21: "GPIO21_SDA", gpio22: "GPIO22_SCL" };
function newSchematic(project) {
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
  const key = (k) => {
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
function newSystemSheet() {
  const d = emptyDiagram("infinite");
  d.sheet.theme = "grid";
  d.sheet.title.title = "System diagram";
  return d;
}
const SHEETS = [["diagram", "Wiring"], ["schematic", "Schematic"], ["system", "System"]];
function decoupling(d) {
  const net = nets(d), out = [];
  const groundNets = /* @__PURE__ */ new Set();
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b) continue;
    if (b.symbol === "ground") {
      const n = net.get(pinKey(v.id, b.pins[0].id));
      if (n !== void 0) groundNets.add(n);
    }
    for (const p of b.pins) if (p.type === "ground") {
      const n = net.get(pinKey(v.id, p.id));
      if (n !== void 0) groundNets.add(n);
    }
  }
  const caps = d.devices.filter((v) => d.boards[v.board]?.symbol === "capacitor").map((v) => d.boards[v.board].pins.map((p) => net.get(pinKey(v.id, p.id))));
  for (const v of d.devices) {
    const b = d.boards[v.board];
    if (!b || b.style !== "block") continue;
    for (const p of b.pins) {
      if (p.type !== "power" && p.dir !== "power-in") continue;
      const n = net.get(pinKey(v.id, p.id));
      if (n === void 0) continue;
      if (!caps.some(([a, c]) => a === n && c !== void 0 && groundNets.has(c) || c === n && a !== void 0 && groundNets.has(a)))
        out.push({ area: "Schematic", level: "warning", message: `${v.tag} ${p.label} has no decoupling capacitor to ground on its net.` });
    }
  }
  return out;
}
function designReview(p) {
  const out = [];
  for (const [key, area] of SHEETS) {
    const d = p[key];
    if (!d?.devices.length) continue;
    const findings = check(d);
    for (const f of findings) out.push({ area, level: "warning", message: f.message });
    if (!findings.length) out.push({ area, level: "pass", message: `${d.devices.length} devices and ${d.wires.length} wires pass the ${key === "schematic" ? "electrical rule checks" : "wiring checks"}.` });
  }
  const s = p.schematic ?? (p.pcb ? newSchematic(p) : void 0);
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
    const missing = boardDevices(s).filter((d) => !p.pcb.parts.some((x) => x.id === d.id));
    if (missing.length) out.push({ area: "PCB", level: "warning", message: `${missing.length} schematic part${missing.length === 1 ? " is" : "s are"} not on the board yet; run Update from schematic.` });
  }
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
  const rank = { error: 0, warning: 1, info: 2, pass: 3 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
const q = (s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const real = (d) => d.devices.filter((v) => d.boards[v.board] && labelNet(d, v) === void 0);
const pinNo = (p) => p.number ?? p.id;
function kicadNetlist(d, source) {
  const net = nets(d), names = netNames(d, net);
  const comps = real(d).map((v) => {
    const b = d.boards[v.board];
    return `    (comp (ref ${q(v.tag)})
      (value ${q(v.value ?? b.partNumber ?? b.name)})
      (footprint ${q(b.part?.footprint ?? "")})
      (datasheet ${q(b.part?.datasheet ?? "~")})
      (libsource (lib "aether_io") (part ${q(b.name)}) (description ${q(b.part?.description ?? "")})))`;
  });
  const members = /* @__PURE__ */ new Map();
  for (const v of real(d)) for (const p of d.boards[v.board].pins) {
    const n = net.get(pinKey(v.id, p.id));
    if (n !== void 0) members.set(n, [...members.get(n) ?? [], { ref: v.tag, pin: pinNo(p) }]);
  }
  const netsOut = [...members].map(([n, nodes], i) => `    (net (code ${q(String(i + 1))}) (name ${q(names.get(n) ?? `N${n}`)})
` + nodes.map((x) => `      (node (ref ${q(x.ref)}) (pin ${q(x.pin)}))`).join("\n") + ")");
  return `(export (version "E")
  (design
    (source ${q(source)})
    (date ${q((/* @__PURE__ */ new Date()).toISOString())})
    (tool "Aether IO"))
  (components
${comps.join("\n")})
  (nets
${netsOut.join("\n")}))
`;
}
function spiceNetlist(d, title) {
  const net = nets(d), names = netNames(d, net);
  const node = (v, pinId) => {
    const n = net.get(pinKey(v.id, pinId));
    if (n === void 0) return `NC_${v.tag}_${pinId}`.replace(/[^A-Za-z0-9_]/g, "_");
    const name = names.get(n) ?? `N${n}`;
    return /^(GND|0|VSS|0V)$/i.test(name) ? "0" : name.replace(/[^A-Za-z0-9_+]/g, "_");
  };
  const lines = [`* ${title} — exported by Aether IO`, "* Values come from each part's Value field. Add models for subcircuits and an analysis such as .op or .tran."];
  const needs = /* @__PURE__ */ new Set();
  for (const v of real(d)) {
    const b = d.boards[v.board];
    const pins = b.pins.map((p) => node(v, p.id));
    const value = v.value?.replace(/\s|Ω|ohm/gi, "") ?? "";
    const missing = value ? "" : " ; set a Value";
    if (b.symbol === "resistor" || b.symbol === "thermistor") lines.push(`R${v.tag.replace(/^R/i, "")} ${pins[0]} ${pins[1]} ${value || "1k"}${missing}`);
    else if (b.symbol === "capacitor") lines.push(`C${v.tag.replace(/^C/i, "")} ${pins[0]} ${pins[1]} ${value || "100n"}${missing}`);
    else if (b.symbol === "diode" || b.symbol === "led") {
      lines.push(`D${v.tag.replace(/^D/i, "")} ${pins[0]} ${pins[1]} ${value || "DGEN"}`);
      if (!value) needs.add(".model DGEN D");
    } else if (b.style === "block") {
      const sub = (b.partNumber ?? b.name).replace(/[^A-Za-z0-9_]/g, "_");
      lines.push(`X${v.tag} ${pins.join(" ")} ${sub}`);
      needs.add(`* .subckt ${sub} ${b.pins.map((p) => p.label.replace(/[^A-Za-z0-9_]/g, "_")).join(" ")} — model needed`);
    } else lines.push(`* ${v.tag} (${b.name}) has no SPICE equivalent and was skipped`);
  }
  return [...lines, ...needs, ".end", ""].join("\n");
}
const fileArguments = /* @__PURE__ */ new Set(["app", "id", "expected_revision"]);
const catalog = JSON.parse(catalogText);
const ioCommands = catalog.map((c) => ({ ...c, inputSchema: {
  ...c.inputSchema,
  properties: Object.fromEntries(Object.entries(c.inputSchema.properties).filter(([k]) => !fileArguments.has(k))),
  required: c.inputSchema.required.filter((k) => !fileArguments.has(k))
} }));
function validateCommand(command, args) {
  const d = ioCommands.find((c) => c.id === command);
  if (!d) throw Error("Unknown Aether IO command.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("Expected an argument object.");
  for (const [key, value] of Object.entries(args)) {
    if (fileArguments.has(key)) continue;
    const f = d.inputSchema.properties[key];
    if (!f) throw Error(`Unknown argument: ${key}.`);
    if (f.type === "boolean") {
      if (typeof value !== "boolean") throw Error(`Invalid ${key}: use true or false.`);
      continue;
    }
    if (f.type === "string") {
      if (typeof value !== "string" || value.length < (f.minLength ?? 0) || value.length > (f.maxLength ?? 1e4)) throw Error(`Invalid ${key}.`);
    } else if (typeof value !== "number" || !Number.isFinite(value) || f.type === "integer" && !Number.isInteger(value) || value < (f.minimum ?? -Infinity) || value > (f.maximum ?? Infinity)) throw Error(`Invalid ${key}.`);
    if (f.enum && !f.enum.includes(value)) throw Error(`Invalid ${key}: use one of ${f.enum.filter(Boolean).join(", ")}.`);
  }
  for (const key of d.inputSchema.required) if (!Object.hasOwn(args, key)) throw Error(`Missing argument: ${key}.`);
}
const SECTION = { wiring: "diagram", schematic: "schematic", system: "system" };
function sheetOf(p, name) {
  const sheet = name ?? "wiring", key = SECTION[sheet];
  const d = p[key] ?? (sheet === "schematic" ? newSchematic(p) : sheet === "system" ? newSystemSheet() : emptyDiagram());
  return { key, d };
}
function findDevice(d, ref) {
  const r = String(ref);
  const v = d.devices.find((x) => x.id === r) ?? d.devices.find((x) => x.tag.toLowerCase() === r.toLowerCase());
  if (!v) throw Error(`No device "${r}" on this sheet. Inspect section devices for ids and designators.`);
  return v;
}
function findPin(d, v, ref) {
  const r = String(ref).toLowerCase(), b = d.boards[v.board];
  const p = b?.pins.find((x) => x.id.toLowerCase() === r) ?? b?.pins.find((x) => x.label.toLowerCase() === r) ?? b?.pins.find((x) => x.number?.toLowerCase() === r);
  if (!p) throw Error(`${v.tag} has no pin "${ref}". Its pins: ${b?.pins.map((x) => x.label || x.id).join(", ")}.`);
  return `${v.id}:${p.id}`;
}
const tagList = (s) => String(s).split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).map((t) => {
  if (!TAGS.some((x) => x.id === t)) throw Error(`Unknown tag ${t}: use ${TAGS.map((x) => x.id).join(", ")}.`);
  return t;
});
const colorOf = (s) => {
  const c = String(s).toLowerCase();
  if (c && !WIRE_COLORS.some((x) => x.id === c)) throw Error(`Unknown colour ${c}: use ${WIRE_COLORS.map((x) => x.id).join(", ")}.`);
  return c || void 0;
};
const opt = (args, key, map) => Object.hasOwn(args, key) ? { [key]: map(args[key]) } : {};
function wirePatch(args) {
  return {
    ...opt(args, "tags", tagList),
    ...opt(args, "color", colorOf),
    ...opt(args, "line", (v) => v ? v : void 0),
    ...opt(args, "arrow", (v) => v ? true : void 0),
    ...opt(args, "planned", (v) => v ? true : void 0),
    ...opt(args, "reference", (v) => v ? true : void 0),
    ...opt(args, "gauge", (v) => v ? String(v) : void 0),
    ...args.reset_route ? { path: void 0, mid: void 0 } : {}
  };
}
const page = (items, args, describe) => {
  const offset = args.offset ?? 0, limit = args.limit ?? 25;
  return { total: items.length, items: items.slice(offset, offset + limit).map(describe), next_offset: offset + limit < items.length ? offset + limit : null };
};
const boardSummary = (b) => ({ id: b.id, name: b.name, category: b.category, pins: b.pins.map((p) => p.label || p.id) });
const pcbOf = (p) => p.pcb ?? newPcb();
const deviceSummary = (d) => (v) => ({
  id: v.id,
  tag: v.tag,
  board: v.board,
  name: v.title || d.boards[v.board]?.name,
  value: v.value,
  x: v.x,
  y: v.y,
  pins: d.boards[v.board]?.pins.map((p) => p.label || p.id)
});
function runDocumentCommand(command, project, input) {
  validateCommand(command, input);
  const args = Object.fromEntries(Object.entries(input).filter(([k]) => !fileArguments.has(k)));
  const write = (patch, result = {}) => ({ result: { changed: true, ...result }, document: { ...project, ...patch } });
  switch (command) {
    case "io.document.inspect": {
      const section = args.section ?? "summary";
      if (section === "summary") {
        const sheets = Object.fromEntries(["wiring", "schematic", "system"].map((s) => {
          const x = project[SECTION[s]];
          return [s, x ? { devices: x.devices.length, wires: x.wires.length, size: x.sheet.size, title: x.sheet.title.title } : null];
        }));
        const pcb = project.pcb;
        return { result: {
          name: project.name,
          sheets,
          pcb: pcb ? { board_mm: [pcb.board.w, pcb.board.h], parts: pcb.parts.length, tracks: pcb.tracks.length, vias: pcb.vias.length, pours: pcb.zones?.length ?? 0 } : null,
          library_boards: project.library?.length ?? 0,
          built_in_boards: BUILT_IN.length
        } };
      }
      if (section === "boards") {
        const { d: d2 } = sheetOf(project, args.sheet);
        const q2 = String(args.query ?? "").toLowerCase();
        const all = [...Object.values(d2.boards).filter((b) => !BUILT_IN.some((x) => x.id === b.id)), ...project.library ?? [], ...BUILT_IN];
        const unique = all.filter((b, i) => all.findIndex((x) => x.id === b.id) === i && (!q2 || `${b.name} ${b.category} ${b.id}`.toLowerCase().includes(q2)));
        return { result: page(unique, args, boardSummary) };
      }
      if (section === "pcb") {
        const pcb = pcbOf(project), s = sheetOf(project, "schematic").d, pads = placedPads(pcb, s);
        return { result: {
          board_mm: pcb.board,
          rules: pcb.rules,
          ...page(pcb.parts, args, (part) => ({
            ref: part.ref,
            x_mm: part.x,
            y_mm: part.y,
            rot: part.rot,
            pads: pads.filter((x) => x.part === part.id).map((x) => ({ pad: `${part.ref}.${x.id}`, net: x.net ?? null }))
          })),
          unrouted: ratsnest(pcb, pads).map((r) => `${r.net}: ${r.a.ref}.${r.a.id} → ${r.b.ref}.${r.b.id}`).slice(0, 40)
        } };
      }
      const { d } = sheetOf(project, args.sheet);
      if (section === "devices") return { result: page(d.devices, args, deviceSummary(d)) };
      if (section === "wires") return { result: page(d.wires, args, (w) => ({
        id: w.id,
        number: wireNumber(d, w.id),
        from: describePin(d, w.from),
        to: describePin(d, w.to),
        tags: w.tags,
        line: w.line,
        arrow: !!w.arrow,
        color: w.color,
        planned: !!w.planned,
        reference: !!w.reference
      })) };
      const net = nets(d), names = netNames(d, net), members = /* @__PURE__ */ new Map();
      for (const [k, n] of net) members.set(n, [...members.get(n) ?? [], describePin(d, k)]);
      return { result: page([...members], args, ([n, pins]) => ({ net: names.get(n), pins })) };
    }
    case "io.check.run": {
      if (args.target === "pcb") {
        const v = drc(pcbOf(project), sheetOf(project, "schematic").d);
        return { result: { errors: v.filter((x) => x.level === "error").length, findings: v.slice(0, 60).map((x) => ({ level: x.level, message: x.message })) } };
      }
      const f = check(sheetOf(project, args.target).d);
      return { result: { warnings: f.filter((x) => x.level === "warning").length, findings: f.slice(0, 60).map((x) => ({ level: x.level, message: x.message })) } };
    }
    case "io.review.run": {
      const items = designReview(project);
      return { result: { errors: items.filter((x) => x.level === "error").length, warnings: items.filter((x) => x.level === "warning").length, items: items.slice(0, 80) } };
    }
    case "io.wire.renumber": {
      const { key, d } = sheetOf(project, args.sheet);
      return write({ [key]: numberWiresByNet(d, args.start ?? 100) }, { wires: d.wires.length });
    }
    case "io.export.text": {
      const { d } = sheetOf(project, args.sheet);
      const text = args.format === "kicad-netlist" ? kicadNetlist(d, `${project.name}.aetherio`) : args.format === "spice" ? spiceNetlist(d, project.name) : wireListCSV(d);
      if (new TextEncoder().encode(text).length > 24 * 1024) throw Error("The export is larger than 24 KiB; save it from the app instead.");
      return { result: { format: args.format, text } };
    }
    case "io.device.add": {
      const { key, d } = sheetOf(project, args.sheet);
      const board = d.boards[String(args.board)] ?? project.library?.find((b) => b.id === args.board) ?? BUILT_IN.find((b) => b.id === args.board);
      if (!board) throw Error(`Unknown board ${args.board}. Inspect section boards to find one.`);
      const s = SHEETS$1[d.sheet.size];
      let next = addDevice(d, board, args.x ?? s.w / 2 - board.width / 2, args.y ?? s.h / 3 + d.devices.length % 6 * 20);
      const v = next.devices.at(-1);
      const extra = { ...opt(args, "tag", String), ...opt(args, "title", String), ...opt(args, "value", String), ...opt(args, "note", String) };
      if (extra.tag && next.devices.some((x) => x.id !== v.id && x.tag === extra.tag)) throw Error(`Designator ${extra.tag} is already used.`);
      next = { ...next, devices: next.devices.map((x) => x.id === v.id ? { ...x, ...extra } : x) };
      return write({ [key]: next }, { created: { device_id: v.id, tag: extra.tag ?? v.tag } });
    }
    case "io.device.update": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      const patch = {
        ...opt(args, "tag", String),
        ...opt(args, "title", (x) => String(x) || void 0),
        ...opt(args, "value", (x) => String(x) || void 0),
        ...opt(args, "note", (x) => String(x) || void 0),
        ...opt(args, "x", Number),
        ...opt(args, "y", Number),
        ...opt(args, "view", (x) => x)
      };
      if (patch.tag !== void 0 && (!patch.tag || d.devices.some((x) => x.id !== v.id && x.tag === patch.tag))) throw Error(`Designator "${patch.tag}" is empty or already used.`);
      return write({ [key]: { ...d, devices: d.devices.map((x) => x.id === v.id ? { ...x, ...patch } : x) } }, { device_id: v.id });
    }
    case "io.device.remove": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      return write({ [key]: removeItems(d, /* @__PURE__ */ new Set([v.id])) }, { removed: v.tag });
    }
    case "io.device.extend": {
      const { key, d } = sheetOf(project, args.sheet), v = findDevice(d, args.device);
      const r = quickConnect(d, v.id, args.side);
      if (!r) throw Error("That device cannot be extended.");
      return write({ [key]: r.diagram }, { created: { device_id: r.id, tag: r.diagram.devices.find((x) => x.id === r.id).tag, wire_id: r.diagram.wires.at(-1)?.id } });
    }
    case "io.wire.connect": {
      const { key, d } = sheetOf(project, args.sheet);
      const from = findPin(d, findDevice(d, args.from_device), args.from_pin), to = findPin(d, findDevice(d, args.to_device), args.to_pin);
      if (from === to) throw Error("A wire needs two different pins.");
      const wired = connect(d, from, to);
      if (wired === d) throw Error("Those pins are already wired together.");
      const w = wired.wires.at(-1);
      const next = { ...wired, wires: wired.wires.map((x) => x.id === w.id ? { ...x, ...wirePatch(args) } : x) };
      return write({ [key]: next }, { created: { wire_id: w.id, number: wireNumber(next, w.id) } });
    }
    case "io.wire.update": {
      const { key, d } = sheetOf(project, args.sheet);
      const w = d.wires.find((x) => x.id === args.wire) ?? d.wires.find((x) => wireNumber(d, x.id).toLowerCase() === String(args.wire).toLowerCase());
      if (!w) throw Error(`No wire ${args.wire}. Inspect section wires.`);
      return write({ [key]: { ...d, wires: d.wires.map((x) => x.id === w.id ? { ...x, ...wirePatch(args) } : x) } }, { wire_id: w.id });
    }
    case "io.wire.remove": {
      const { key, d } = sheetOf(project, args.sheet);
      const w = d.wires.find((x) => x.id === args.wire) ?? d.wires.find((x) => wireNumber(d, x.id).toLowerCase() === String(args.wire).toLowerCase());
      if (!w) throw Error(`No wire ${args.wire}.`);
      return write({ [key]: { ...d, wires: d.wires.filter((x) => x.id !== w.id) } }, { removed: w.id });
    }
    case "io.sheet.update": {
      const { key, d } = sheetOf(project, args.sheet);
      const title = { ...d.sheet.title, ...opt(args, "title", String), ...opt(args, "drawing", String), ...opt(args, "revision", String), ...opt(args, "company", String) };
      const sheet = { ...d.sheet, title, ...opt(args, "theme", String), ...opt(args, "size", (x) => x), ...Object.hasOwn(args, "view") ? { deviceView: args.view } : {}, ...Object.hasOwn(args, "jumps") ? { jumps: args.jumps ? true : void 0 } : {} };
      return write({ [key]: { ...d, sheet } });
    }
    case "io.pcb.sync": {
      const r = syncFromSchematic(pcbOf(project), sheetOf(project, "schematic").d);
      return write({ pcb: r.pcb }, { added: r.added, removed: r.removed });
    }
    case "io.pcb.board": {
      const pcb = pcbOf(project), n = (k, fallback) => args[k] ?? fallback;
      const board = { w: n("w_mm", pcb.board.w), h: n("h_mm", pcb.board.h), radius: n("radius_mm", pcb.board.radius) };
      const rules = { ...pcb.rules, track: n("track_mm", pcb.rules.track), clearance: n("clearance_mm", pcb.rules.clearance) };
      return write({ pcb: { ...pcb, board, rules } });
    }
    case "io.pcb.place": {
      const pcb = pcbOf(project), ref = String(args.part).toLowerCase();
      const part = pcb.parts.find((p) => p.ref.toLowerCase() === ref || p.id === args.part);
      if (!part) throw Error(`No footprint ${args.part}. Run io.pcb.sync first, then inspect section pcb.`);
      if (Object.hasOwn(args, "rot") && args.rot % 90) throw Error("Rotation must be 0, 90, 180 or 270.");
      const moved = {
        ...part,
        x: snapMM(args.x_mm),
        y: snapMM(args.y_mm),
        ...Object.hasOwn(args, "rot") ? { rot: args.rot } : {},
        ...Object.hasOwn(args, "side") ? { side: args.side === "bottom" ? "bottom" : void 0 } : {}
      };
      return write({ pcb: { ...pcb, parts: pcb.parts.map((p) => p.id === part.id ? moved : p) } });
    }
    case "io.pcb.track": {
      const pcb = pcbOf(project), pads = placedPads(pcb, sheetOf(project, "schematic").d);
      const pad = (ref) => {
        const [r, n] = String(ref).split(".");
        const p = pads.find((x) => x.ref.toLowerCase() === r.toLowerCase() && x.id === n);
        if (!p) throw Error(`No pad ${ref}. Use designator.pad, e.g. R1.2.`);
        return p;
      };
      const a = pad(args.from_pad), b = pad(args.to_pad);
      if (a.net && b.net && a.net !== b.net) throw Error(`${args.from_pad} is on ${a.net} but ${args.to_pad} is on ${b.net}.`);
      const layer = args.layer ?? "F.Cu";
      if (!padOn(a, layer) || !padOn(b, layer)) throw Error(`Both pads must have copper on ${layer}; surface-mount pads are only on their part's side.`);
      const points = [[a.ax, a.ay], [b.ax, a.ay], [b.ax, b.ay]].filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
      const track = { id: pcbId("t"), net: a.net ?? b.net, layer, width: args.width_mm ?? pcb.rules.track, points };
      return write({ pcb: { ...pcb, tracks: [...pcb.tracks, track] } }, { created: { track_id: track.id, net: track.net ?? null } });
    }
    case "io.pcb.pour": {
      const pcb = pcbOf(project), x = args.x_mm ?? 0, y = args.y_mm ?? 0;
      const w = args.w_mm ?? pcb.board.w, h = args.h_mm ?? pcb.board.h;
      const zone = { id: pcbId("z"), net: String(args.net), layer: args.layer ?? "F.Cu", points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] };
      return write({ pcb: { ...pcb, zones: [...pcb.zones ?? [], zone] } }, { created: { zone_id: zone.id } });
    }
    case "io.pcb.text": {
      const pcb = pcbOf(project);
      const t = {
        id: pcbId("s"),
        text: String(args.text),
        x: args.x_mm,
        y: args.y_mm,
        size: args.size_mm ?? 1.5,
        layer: args.side === "bottom" ? "B.SilkS" : "F.SilkS",
        rot: 0
      };
      return write({ pcb: { ...pcb, texts: [...pcb.texts ?? [], t] } }, { created: { text_id: t.id } });
    }
  }
  throw Error("Unknown Aether IO command.");
}
function runCommand(command, content, args) {
  const project = JSON.parse(content);
  if (!project?.id || !Array.isArray(project.parts) || !Array.isArray(project.wires) || typeof project.code !== "string") throw Error("This is not an Aether IO document.");
  const r = runDocumentCommand(command, project, args);
  return r.document ? { result: r.result, content: JSON.stringify(r.document) } : { result: r.result };
}
const options = argv.slice(3), mode = argv[2];
const option = (name) => {
  const at = options.indexOf(name);
  return at < 0 ? void 0 : options[at + 1];
};
const filename = option("--file"), writable = options.includes("--write");
const path = filename ? resolve(filename) : null;
const LIMIT = 8 * 1024 * 1024;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const object = (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw Error("Expected an object.");
  return v;
};
function read() {
  if (!path) throw Error("Launch with --file /absolute/circuit.aetherio.");
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > LIMIT) throw Error("Choose a regular .aetherio file no larger than 8 MiB.");
  return readFileSync(path, "utf8");
}
function execute(command, input) {
  const { expected_sha256, ...args } = object(input);
  if (["app", "id", "expected_revision"].some((k) => Object.hasOwn(args, k))) throw Error("Local commands cannot choose Studio file authority.");
  const descriptor = ioCommands.find((c) => c.id === command);
  if (!descriptor) throw Error("Unknown command.");
  const content = read(), before = hash(content);
  if (descriptor.writes && (!writable || expected_sha256 !== before)) throw Error("Editing requires --write and the current expected_sha256 from inspection.");
  const result = runCommand(command, content, args);
  if (result.content !== void 0) {
    if (hash(read()) !== before) throw Error("The file changed while preparing this command. Inspect again.");
    if (Buffer.byteLength(result.content) > LIMIT) throw Error("Result exceeds 8 MiB.");
    const temp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
    try {
      writeFileSync(temp, result.content, { flag: "wx", mode: 384 });
      renameSync(temp, path);
    } finally {
      try {
        unlinkSync(temp);
      } catch {
      }
    }
  }
  return { changed: result.content !== void 0, file_sha256: hash(result.content ?? content), result: result.result };
}
const localTools = ioCommands.filter((c) => writable || !c.writes).map((c) => ({
  name: c.id.replaceAll(".", "_"),
  description: c.description,
  inputSchema: {
    ...c.inputSchema,
    properties: { ...c.inputSchema.properties, ...c.writes ? { expected_sha256: { type: "string", minLength: 64, maxLength: 64, description: "Current file hash from inspection; refuses stale edits." } } : {} },
    required: [...c.inputSchema.required, ...c.writes ? ["expected_sha256"] : []]
  }
}));
function mcp() {
  read();
  const receipts = /* @__PURE__ */ new Map();
  createInterface({ input: stdin, crlfDelay: Infinity }).on("line", (line) => {
    let id = null;
    try {
      if (Buffer.byteLength(line) > 262144) throw Error("MCP request exceeds 256 KiB.");
      const request = object(JSON.parse(line));
      if (!Object.hasOwn(request, "id")) return;
      id = request.id;
      const key = JSON.stringify(id), previous = receipts.get(key);
      if (previous) {
        if (previous.request !== line) throw Error("Request ID reused with different arguments.");
        stdout.write(JSON.stringify(previous.response) + "\n");
        return;
      }
      let result;
      switch (request.method) {
        case "initialize":
          result = { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "aether-io", version: "0.1.0" } };
          break;
        case "ping":
          result = {};
          break;
        case "tools/list":
          result = { tools: localTools };
          break;
        case "tools/call": {
          const params = object(request.params), tool = localTools.find((t) => t.name === params.name);
          if (!tool) throw Error("Tool unavailable in this connection.");
          try {
            result = { content: [{ type: "text", text: JSON.stringify(execute(tool.name.replaceAll("_", "."), params.arguments ?? {})) }] };
          } catch (error) {
            result = { isError: true, content: [{ type: "text", text: error.message }] };
          }
          break;
        }
        default:
          throw Error("Unsupported MCP method.");
      }
      const response = { jsonrpc: "2.0", id, result };
      receipts.set(key, { request: line, response });
      if (receipts.size > 100) receipts.delete(receipts.keys().next().value);
      stdout.write(JSON.stringify(response) + "\n");
    } catch (error) {
      stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32602, message: error.message } }) + "\n");
    }
  });
}
try {
  if (mode === "mcp") mcp();
  else if (mode === "catalog") stdout.write(JSON.stringify({ tools: localTools }) + "\n");
  else if (mode === "init") {
    if (!path) throw Error("Use --file for the new document. Existing files are never overwritten.");
    const bytes = JSON.stringify(createProject(basename(path).replace(/\.aetherio$/i, ""), true));
    writeFileSync(path, bytes, { flag: "wx", mode: 384 });
    stdout.write(JSON.stringify({ created: true, file_sha256: hash(bytes) }) + "\n");
  } else if (mode === "inspect") stdout.write(JSON.stringify(execute("io.document.inspect", {})) + "\n");
  else if (mode === "run") {
    const args = JSON.parse(readFileSync(stdin.fd, "utf8") || "{}");
    const sha = option("--expected-sha256");
    stdout.write(JSON.stringify(execute(option("--command") ?? "", { ...object(args), ...sha ? { expected_sha256: sha } : {} })) + "\n");
  } else throw Error("Use init, inspect, catalog, run --command io.…, or mcp; --file selects the document; --write permits guarded edits.");
} catch (error) {
  stdout.write(JSON.stringify({ error: error.message }) + "\n");
  process.exitCode = 1;
}
