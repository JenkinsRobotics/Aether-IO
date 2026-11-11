# Aether IO agent control

IO has one validated command API (`src/automation/commands.ts`, catalog in
`service/aether_io_service/automation-commands.json`). The open editor's Aether Agent, the
local CLI and MCP server, and Studio's saved-file worker all run the same code on the
ordinary `.aetherio` document. Agents never get arbitrary script or shell execution.

## Commands

| Command | Writes | What it does |
|---|---|---|
| `io.document.inspect` | no | Summary, devices, wires, nets, placeable boards (`query`), or PCB parts/pads/unrouted |
| `io.check.run` | no | Wiring/system checks + ERC for a sheet, or DRC for the PCB |
| `io.review.run` | no | Design review: checks, ERC, decoupling, footprints/MPNs, DRC, routing, power budget |
| `io.wire.renumber` | yes | Number wires by net from `start` (default 100) |
| `io.export.text` | no | KiCad netlist, SPICE netlist or wire-list CSV (≤ 24 KiB) |
| `io.device.add` / `update` / `remove` | yes | Place a library board, edit designator/title/value/position/view, delete |
| `io.device.extend` | yes | Freeform-style quick connect: copy beside it, wired |
| `io.wire.connect` / `update` / `remove` | yes | Wire pins by device id/designator and pin id/label/number; tags, ISA line type, flow arrow, colour |
| `io.sheet.update` | yes | Theme, size (`infinite` for System), default view, title block |
| `io.pcb.sync` / `board` / `place` / `track` / `pour` / `text` | yes | Footprints from the schematic, outline and rules, placement, L-routed tracks, copper pours, silkscreen |

Sheets are `wiring`, `schematic` (feeds the PCB) and `system` (P&ID and flow). Sheet
coordinates are 1/96 in; PCB coordinates are millimetres from the board's top-left.

## In the app

Open the **Aether Agent** panel (left rail). With a provider connected in Studio →
Plugins → My connections, the agent sees every command as `aether_io_*` plus undo and
redo. Each command is one ordinary undo step. Ask and Plan modes only get the four
read-only commands. Live editor sharing to external agents is CAD/Map-only in the current
session package.

> Inspect the schematic, add a 330 Ω resistor and a red LED from GPIO2 to ground, run
> the checks, then update the PCB and route the new nets.

## Local CLI and MCP

`npm run build` writes `service/aether_io_service/runtime/cli.mjs` (self-contained, Node
22+). One launch picks one file; edits need `--write` and the current hash:

```sh
node service/aether_io_service/runtime/cli.mjs init --file /absolute/bench.aetherio
node service/aether_io_service/runtime/cli.mjs inspect --file /absolute/bench.aetherio
echo '{"sheet":"system","board":"pid-pump"}' | node service/aether_io_service/runtime/cli.mjs \
  run --file /absolute/bench.aetherio --write --command io.device.add --expected-sha256 <hash>
```

MCP (stdio), for Claude Desktop, Claude Code and other local clients:

```json
{"mcpServers":{"aether-io":{"command":"node","args":["/absolute/path/to/Aether-IO/service/aether_io_service/runtime/cli.mjs","mcp","--file","/absolute/bench.aetherio","--write"]}}}
```

MCP tool names use underscores (`io_device_add`). Write tools need `expected_sha256` from
the previous result, so a stale edit is refused. Writes are atomic (temp file + rename).

## Studio saved-file worker

The same build writes `runtime/runner.mjs` and `runtime/native-worker.json` (schema 1,
app `io`). Studio loads it when the manifest is listed in the operator's
`AETHER_NATIVE_PRODUCTS` configuration (see Studio's `crates/server/NATIVE_PRODUCTS.md`);
then `aether-agent run io.device.add …` and Studio's MCP reach saved Drive documents with
revision guards and receipts.
