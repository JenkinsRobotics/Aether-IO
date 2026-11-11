# Aether IO — PCB, file types and open formats (plan for approval)

Status: approved to start 2026-11-10; built except where marked planned.
Requested by Jonathan: PCB design like Eagle/KiCad as its own file type and workspace, open
standards for every workspace, and the features a solid electronics app should have.

## Workspaces and documents (like CAD parts and assemblies)

**One file type for everything electrical: `.aetherio`** (Jonathan, 2026-11-10 — matching
CAD's single `.aethercad`). A document carries whichever sections it needs; each workspace
edits one section. There is no separate part, library or PCB file type.

| Workspace | Builds | `.aetherio` section | Status |
|---|---|---|---|
| Components | Boards/parts: IO list, views, footprint link, part data | `library` (reusable boards; "My boards.aetherio") + `diagram.boards` (copies used by a document) | **shipped** |
| Wiring | Panel and device wire diagrams, harness references | `diagram` | **shipped** |
| System | P&ID, block and data-flow diagrams (ISA-5.1 lines, instruments) on an infinite canvas | `system` | **shipped** (0.1.15) |
| Schematic | Component-level circuits, nets, buses, hierarchical sheets | `schematic` | **shipped** (labels, power ports, ERC, netlists; buses and hierarchy planned) |
| PCB | Board outline, stack-up, placement, routing, pours, DRC | `pcb` | **started** (placement, routing, vias, DRC, Gerber/drill out) |
| Harness | Cables, connectors, lengths, manufacturing drawing | `diagram` / `harness` | planned |
| Firmware | Pin map, code, upload | `code` | planned |
| Simulation | SPICE run on the schematic | `simulation` | planned |
| 3D / Manufacture | Board 3D with Aether CAD, fab outputs | from `pcb` | planned |

One electrical model underneath: parts → pins → nets. Wiring, schematic and PCB are views of it,
so a wire drawn in one is a ratsnest line in the PCB (forward annotation) and a pin swap on the
board flows back (back annotation). Native files stay plain, versioned JSON with a published schema.

## Open formats (import / export)

| Area | Format | Direction | Why |
|---|---|---|---|
| Schematic + symbols | KiCad 6+ `.kicad_sch`, `.kicad_sym` | import + export | the open EDA standard; huge free libraries |
| PCB + footprints | KiCad `.kicad_pcb`, `.kicad_mod` | import + export | round-trip with KiCad; footprint libraries |
| Legacy | Eagle `.sch` / `.brd` / `.lbr` (XML) | import | Eagle is end-of-life (June 2026): migration path |
| Netlist | KiCad `.net`, EDIF 2.0.0 | export | hand a design to any PCB tool |
| Fabrication | Gerber X2 (RS-274X), Excellon drill | export | what every board house takes |
| Fabrication | IPC-2581 (XML) | export | open, single-file fab + assembly data |
| Assembly | Pick-and-place (centroid) CSV, BOM CSV | export | PCBA ordering |
| Test | IPC-D-356 netlist | export | bare-board electrical test |
| Autorouting | Specctra DSN / SES | export + import | use Freerouting (external) without linking it |
| ECAD↔MCAD | STEP (board 3D), IDF / IDX | export | enclosure fit in Aether CAD |
| Outline | DXF | import + export | board outlines from CAD; prints for AutoCAD users |
| Simulation | SPICE netlist (`.cir`) | export | ngspice |
| Harness | WireViz YAML | import + export | open harness description |
| Firmware | C header / PlatformIO pin map | export | `#define` per IO-list pin |
| Drawings | SVG, PDF (vector) | export | **shipped** for wiring |
| Data | CSV wire list, parts list | export | **shipped** for wiring |

Closed formats (Altium, OrCAD, Affinity `.afassets`, DWG) are not read directly. Bring them in
through an open export (KiCad/IPC-2581/DXF/SVG/PDF).

## PCB workspace: features by phase

1. **Board basics.** Outline (draw, or DXF/STEP from Aether CAD). Layer stack-up (2/4/6).
   Footprints with SMD/THT pads. Placement synced from the schematic, with ratsnest.
   Silkscreen, courtyard, fab layers. Grid/snap, measure.
2. **Routing.** Interactive traces and vias. Net classes (width/clearance). Copper pours with
   thermal reliefs. Teardrops. Walk-around routing first, push-and-shove later; Freerouting via DSN/SES.
3. **Checks.** DRC (clearance, width, annular ring, drill, edge, unrouted nets). ERC on the
   schematic (pin directions, conflicting outputs, power flags).
4. **Outputs.** Gerber X2, Excellon, IPC-2581, pick-and-place, BOM. Fab-house presets
   (JLCPCB, PCBWay, OSH Park). A built-in Gerber viewer to check the output before ordering.
5. **3D and fit.** STEP models on footprints; board export to Aether CAD for enclosure fit.
6. **Advanced.** Length tuning, differential pairs, impedance from stack-up, panelization,
   stitching vias, design reuse blocks.

Engine: product-owned TypeScript document/DRC core in `aether-io`, browser-first. Heavy work
(DRC on big boards, autorouting, Gerber generation) moves to a worker or the Studio server
later. External tools (Freerouting, ngspice) are run through open files, never linked.

## Other features a solid electronics app needs

- **Schematic depth.** Net labels, global labels, power ports, buses, hierarchical sheets,
  multi-unit parts (relay coil and contacts on different sheets, cross-referenced).
- **Panel layout (industrial).** A to-scale DIN-rail panel view with duct, terminal strips,
  breakers and PLC cards, linked to the wiring devices. Terminal strip designer and report.
- **Harness designer.** Cables, connectors (housing + terminals + seals), wire lengths, bundle
  drawing, cut list. WireViz-compatible.
- **Part data.** Manufacturer part numbers, datasheet links, variants (fitted / do-not-fit),
  optional supplier pricing and stock.
- **Calculators.** Wire gauge and ampacity, voltage drop over a run, LED/resistor, IPC-2152
  trace width, power budget per rail (sum of device loads against supply rating).
- **Live hardware.** Connect to an ESP32/Pi over serial or Wi-Fi and light wires with real
  signal activity, like the Jaeger Avatar flow view. Same channel model Aether Animation uses
  for hardware output.
- **Firmware link.** Generate the pin map from the IO list. Warn when code uses a pin the
  drawing doesn't wire.
- **PDM.** Visual revision compare of sheets and boards (Studio PDM), release packages (PDF +
  Gerbers + BOM in one approved set).
- **Agent.** "Add a PCA9685 and wire channels 0–3 to the head servos." Uses the same validated
  commands as the UI, always undoable.

## Proposed order

1. **Shipped:** shared library — My boards is the `library` section of "My boards.aetherio" in
   My files (Studio Drive, or the local folder), part data and a KiCad footprint link per board,
   KiCad symbol library import/export (`.kicad_sym`). KiCad footprint import moves to step 3.
2. **Shipped:** Schematic workspace on the wiring engine — net labels, power ports, values,
   pin directions with ERC, KiCad netlist and SPICE export. Still open: buses, hierarchical
   sheets, multi-unit parts, obstacle-avoiding routing.
3. **Started (0.1.13):** PCB phase 1 and the core of phases 2–4 — footprints from KiCad names,
   schematic sync and ratsnest, manual two-layer routing with vias, live DRC, Gerber X2 +
   Excellon + pick-and-place + BOM zip. 0.1.14 adds copper pours (thermals, stitching vias) and
   silkscreen text; 0.1.19 adds bottom-side parts and a built-in Gerber/Excellon viewer.
   Next: custom outlines, KiCad footprint and `.kicad_pcb` exchange, IPC-2581, then
   Freerouting via DSN/SES.
4. Harness and panel layout; WireViz and DXF.
5. Live hardware flow and firmware pin maps.

Each step ships with tests, honest limits in `ALPHA_0_1.md`, and promotion to the local install.
