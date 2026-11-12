# Aether IO — Alpha 0.1

Release tag: `v0.1.0-alpha.1`. This is a developer preview.

## Shared interface

The approved Model Studio design is the default: a transparent document header,
compact app/settings/account controls, floating resizable side cards, matched
216px default side widths, a separate auxiliary tray and contextual tool trays.
Saved layout and theme preferences remain respected. The shared presentation is
implemented in Aether UI rather than copied into each product. Existing product
commands, document formats and engine ownership are retained.

All eight frontends consume Aether UI `0.2.0-alpha.145` and artwork
`0.2.0-alpha.27`. Product-specific session packages retain their existing runtime
code with compatible peer metadata. Model Studio rendering and environment
presets, shared feature-tree controls, icons and branding remain in Aether UI
and Aether Assets.

## Get the versioned packages

The large dependency archives are attached to the GitHub release. After checking
out this tag, run:

```sh
python3 tools/fetch-vendor.py
```

The script verifies every archive against `vendor-manifest.json` before installing
it in the expected local vendor path. It can be rerun without downloading verified
files. Then follow the normal repository setup instructions.

For the web frontend, run `npm ci` and `npm run build` from `the repository root`.
Use the product README for backend requirements and development commands.

The web build archive is a frontend bundle, not a desktop installer or a bundled
server. Product APIs must be provided for connected operations.

## Current limits

**Wiring diagrams (new).** The Wiring workspace draws live wire diagrams: drag from pin to
pin to wire, move devices and wires follow, crossings hop automatically, and wires carry
tags, colours, gauges and numbers. Boards come from a built-in library (ESP32, Arduino Nano,
Raspberry Pi, PCA9685, WAGO 750 IO, relays, sensors, power) or are built with the IO-list
table and saved to My boards (this browser). Backgrounds: node grid, node grid light, paper,
blueprint. Output: print/PDF and SVG (vector, paper), CSV wire list, parts list. Checks cover
duplicate designators, voltage/type mismatches on a net, supply-to-ground shorts and broken
wires; they are not circuit simulation. Routing uses one movable bend per wire with automatic
lanes; a wire whose simple route would pass behind a device is re-routed around device bodies
(grid search with a bend penalty). Wires do not yet push each other aside, and a dragged bend
switches that wire back to the simple route.
My boards are saved as "My boards.aetherio" in My files (Studio Drive when hosted, the chosen local folder otherwise; this browser only as a fallback). Boards carry part data (manufacturer, MPN, KiCad footprint, datasheet) and import from or export to KiCad symbol libraries (.kicad_sym). Three built-in examples
recreate earlier Affinity prints (RBC pallet training panel, JRTSWD1 tactile sensor) plus an
ESP32 servo rig. Importing Affinity (.afassets/.afdesign) or DWG files is not supported.

**Tool bar.** IO uses Aether CAD's integrated ribbon: the workspace selector sits in the
ribbon and each workspace has its own tabs (Design/Output, Board/Exchange, Layout/Output).
Undo and redo are in the header. Placement and the view toggles now follow the standard app
shell (below).

**System workspace (new).** The `system` section of the `.aetherio` document: P&ID, block
and data-flow diagrams on an infinite canvas (no paper; the dot grid pans and zooms without
end; Fit, SVG and PDF size to the drawing). Library: pump, gate/check/control valve, tank,
filter, heat exchanger, fan, compressor, ISA instrument bubbles (field and panel, with
loop-style tags such as PT-101), and flow nodes (source, process, split, merge, sink). Lines
take ISA-5.1 types (process, electrical signal, pneumatic //, hydraulic L, data link o,
mechanical) and a flow arrow; the tray can show arrows on every line and animate flow.
Selecting a node shows four arrows; clicking one adds a copy beside it, wired from a free pin
facing that way (Freeform-style). Examples: avatar data flow and a cooling-water P&ID.
A top/bottom pin is no longer entered from behind.

**Design review (new).** A Design review tab (Wiring, Schematic, System and PCB reports, and
`io.review.run` for agents) gathers one release-readiness list: sheet checks and ERC,
decoupling capacitors on every IC/module power pin, parts without an MPN or KiCad footprint,
PCB DRC errors, unrouted connections and parts missing from the board, and a power budget
per rail from each part's Load and Supplies ratings (Components → Part data); over budget is
an error and under 20% headroom a warning. A part with power pins on several rails counts its
load on each (conservative). "Number wires by net" gives every wire on one net the same
number from 100; any wire number can be edited.

**Jump traces.** Any wire can be marked as a jump trace. By default every trace is drawn in
full; the view tray's jump-trace toggle (a sheet setting, so prints and exports follow it)
draws marked wires as labelled "→ M1, M2…" stubs instead, grouped per pin.

**Infinite sheets on FreeformCanvas.** System sheets (and any sheet set to Infinite canvas) use
Aether UI's shared FreeformCanvas: its dot grid, zoom and fit controls, and annotations —
sticky notes, text, shapes, ellipses, pen strokes, tables and connectors — from the ribbon's
Annotate group, saved with the sheet and drawn in prints and SVG. IO's devices, pin-to-pin
wires, hop-overs, routing, quick-connect arrows, run dragging, flow animation and jump traces
run unchanged in the canvas's host layer.

**Wire editing.** Press on any run of a wire and drag to move it sideways; a selected wire
shows a handle on every movable run. The pin stubs stay put and square elbows rejoin them,
including after the devices move. Reset route returns to the automatic route. Hop-overs keep
clear of rounded corners, so crossings near a bend no longer draw a loop.

**Standard app shell.** IO runs on Aether UI's locked `StandardAppShell` (UI 0.2.0-alpha.287):
the tool bar with the workspace selector sits on top; the header's mode button switches
floating, docked and canvas layouts. The left tray holds Comments, AI advisor (the IO agent),
Version control, Files (this circuit's sheets, or Studio Drive) and the Objects-tree toggle.
The right tray's five tabs follow the selection: Inspector (the selected device, wire, pour or
text), Properties (a board's IO list; design rules on the PCB), Materials and appearance
(sheet background, size, device view and title block; board outline and silkscreen on the
PCB), Transform (position, rotation and board side) and Effects (flow animation, flow arrows,
wire numbers and jump traces). The center icon tray opens the Boards library window and, on
the PCB, Select, Route and Via; its Reports toggle opens the bottom editor with the wire list,
parts, checks and design review (DRC and unrouted on the PCB). Fit, grid, wire numbers, flow
animation, flow arrows, jump traces and the PCB layer view are in the environment stack beside
it. Save state and status messages show beside the document name. Sheet legends sit along the
top of the canvas, clear of the trays.

**Agent, CLI and MCP (new).** One command API with 19 commands (inspect, checks, design review, netlist
export, devices, wires, sheets, PCB sync/board/place/track/pour/text) drives the in-app
Aether Agent (Studio's provider connection; each command is one undo step; Ask/Plan get the
read-only three), a local CLI and stdio MCP server bundled to
`service/aether_io_service/runtime/cli.mjs` (one launch-selected file, sha256-guarded atomic
writes), and a Studio saved-file worker manifest. See `docs/AGENT_GUIDE.md`. Live editor
sharing to external agents is not available for IO yet (the session package lists CAD/Map),
and the worker is not yet registered with the installed Studio server.

**PCB workspace (new).** The `pcb` section of the `.aetherio` document. Opening it places
the schematic's parts as footprints (generated from each board's KiCad footprint name —
0402–1206 chips, SOD-123, pin headers/sockets, DIP, terminal blocks, 3/5 mm LEDs — or 0805
passives and header columns that follow a board's pinout). Rectangular two-layer board with
rounded corners; drag and rotate footprints on a 0.635 mm grid; ratsnest from schematic nets;
manual routing on top or bottom copper with 0/45/90° bends and vias (V); live DRC for copper
clearance, board edge, track width, overlapping pads and unrouted nets. Copper pours (drag a
rectangle or click to flood the board) fill one net, clear other nets' copper, give same-net
through-hole pads thermal reliefs, join same-net pads in the ratsnest, and give vias dropped in
them their net for stitching; DRC flags overlapping pours of different nets. Silkscreen prints
footprint outlines, reference designators and free text (top, or mirrored on the bottom) in a
vector stroke font. "Fabrication files" saves one zip: Gerber X2 (top/bottom copper with pours,
mask, top/bottom silkscreen, edge cuts), Excellon drill, pick-and-place and BOM CSV. Parts
can go on the bottom (Flip, or F): the footprint mirrors, SMD pads move to B.Cu and its
outline and designator print on the bottom silkscreen. "Preview fabrication files" opens a
built-in Gerber viewer that draws the exported Gerber X2 and Excellon files layer by layer
(pours with their clear-polarity knockouts included); "Open Gerber files" views any Gerber
set or zip (stored or deflated). Aperture macros, as KiCad uses for rounded pads, draw as
circles in the viewer. Not yet: pour island removal, autorouting, push-and-shove, custom
outlines, KiCad .kicad_pcb exchange; the Gerbers are
structurally tested and read back by the built-in viewer, but have not been through a fab
house's checker — review them in an independent Gerber viewer before ordering.

**Schematic workspace (new).** A schematic is its own sheet in the `.aetherio` document, drawn
on the wiring engine on paper with schematic-view symbols. Net labels, power ports (+3V3, +5V,
+12V, +24V, VBAT) and ground join nets by name. Devices take a Value. Pins can carry a direction
(input, output, bidirectional, passive, power in/out, not connected) for electrical rule checks:
outputs driving each other, undriven inputs, unsupplied or unconnected power inputs, wired NC
pins and labels that join nothing. Exports: KiCad netlist (.net; set footprints first) and a
SPICE deck (.cir; passives map to R/C/D, boards become subcircuits you supply). Older files'
toy schematics convert into a schematic sheet when first opened. Wires do not yet route around
device bodies.

**Components workspace (new).** Boards are designed in their own workspace: IO-list table,
live previews of the four device views (block, compact, schematic, pinout) and board details.
Editing a built-in board saves a copy to My boards. Devices choose a view or follow the sheet
default. PCB layout, KiCad/Eagle import and fabrication outputs are planned, not shipped; see
`docs/PCB_AND_OPEN_FORMATS_PLAN.md`.

Includes the shared application home and early circuit/wiring editor. The interface does not provide validated circuit simulation, firmware execution, PCB routing checks or manufacturing exports. The built-in examples are authoring samples, not verified electrical designs.

Third-party components and artwork retain their individual licenses and
attributions. This release does not change those terms.
