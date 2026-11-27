// Everything the Wiring workspace contributes to the standard IO shell:
// canvas, ribbon tools, Objects tree, Boards library, Properties and Reports.
import { useMemo, useState, type ReactNode } from "react";
import {
  AetherIcon, Button, Checkbox, DataTable, FieldRow, Inspector, InspectorActions, InspectorSection,
  NumberField, SearchField, SelectField, TextField, TreePanel, type AetherIconName,
} from "@aether/ui";
import { WiringCanvas } from "./WiringCanvas";
import { PinTable } from "./PinTable";
import { exportKicadSymbols, importKicadSymbols } from "./kicad";
import { kicadNetlist, spiceNetlist } from "./netlist";
import { DiagramSvg, THEMES, categoryColor, theme as themeById } from "./DiagramSvg";
import { BUILT_IN, boardFromDraft, draftFrom } from "./library";
import { LIBRARY_FILE, useBoardLibrary } from "./boardLibrary";
import {
  DEVICE_VIEWS, SHEETS, TAGS, WIRE_COLORS, addDevice, labelNet, applyBoard, deviceShape, layoutBoard, rowsFrom, splitKey, type DeviceView, billOfMaterials, check, describePin, emptyDiagram, removeItems, uid, wireList, wireNumber,
  LINE_KINDS, numberWiresByNet, type BoardDef, type Diagram, type Glyph, type SheetSize, type Wire,
} from "./model";
import { exportSVG, exportWireList, printPDF, save } from "./export";

export interface WiringTool { id: string; label: string; icon: AetherIconName; disabled?: boolean; active?: boolean }
/** A ribbon group; `tab` names the ribbon tab it sits on. */
export interface ToolGroup { id: string; label: string; tab: string; tools: WiringTool[] }

export function useWiringWorkspace({ diagram, blank, sheetKey, name, onChange, notice, openWorkspace, review }: {
  diagram: Diagram | undefined; name: string; onChange: (d: Diagram) => void; notice: (text: string) => void;
  /** The sheet to start from when the document has none yet (Schematic: paper, schematic view). */
  blank?: () => Diagram | undefined;
  /** Identifies the document and sheet, so a blank sheet is rebuilt when either changes. */
  sheetKey?: string;
  /** Switch the app between the Components (board design) and Wiring workspaces. */
  openWorkspace: (id: "components" | "wiring") => void;
  /** The document-wide design review, shown as a report tab. */
  review?: { content: ReactNode; count: number };
}) {
  // Built-in boards follow the app's library (pin ids are stable), so fixes reach old documents.
  const d = useMemo(() => {
    const base = diagram ?? blank?.() ?? emptyDiagram();
    const boards = { ...base.boards };
    for (const b of BUILT_IN) if (boards[b.id]) boards[b.id] = b;
    return { ...base, boards };
  }, [diagram, sheetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = themeById(d.sheet.theme ?? "grid");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set());
  const [showNumbers, setShowNumbers] = useState(true);
  const [animate, setAnimate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [arrows, setArrows] = useState(false);
  /** Infinite sheets: the FreeformCanvas annotation tool; "select" leaves the canvas to IO. */
  const [annotate, setAnnotate] = useState("select");
  const infinite = d.sheet.size === "infinite";
  const [fitSignal, setFitSignal] = useState(0);
  const boardLibrary = useBoardLibrary(notice);
  const userBoards = boardLibrary.boards;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [report, setReport] = useState("wires");
  const findings = useMemo(() => check(d), [d]);
  const warnings = findings.filter((f) => f.level === "warning").length;
  // Boards that only live in this document (edited copies) are listed with the library.
  const boards = useMemo(() => {
    const known = new Set([...userBoards, ...BUILT_IN].map((b) => b.id));
    const local = Object.values(d.boards).filter((b) => !known.has(b.id) && b.style === "block");
    return [...userBoards, ...local.map((b) => ({ ...b, category: "This document" })), ...BUILT_IN];
  }, [userBoards, d.boards]);
  const editBoard = (b: BoardDef | null) => { setEditingId(b?.id ?? null); openWorkspace("components"); };
  const newBoard = () => {
    const b = boardFromDraft(draftFrom(), uid("user-"));
    boardLibrary.put(b);
    editBoard(b);
    notice("New board in My boards. Name it and fill in its IO list; it saves as you type.");
  };

  const place = (board: BoardDef, at?: { x: number; y: number }) => {
    const s = SHEETS[d.sheet.size];
    const p = at ?? { x: s.w / 2 - board.width / 2 + (d.devices.length % 6) * 15, y: s.h / 3 + (d.devices.length % 6) * 15 };
    const next = addDevice(d, board, p.x, p.y);
    onChange(next);
    setSelected(new Set([next.devices.at(-1)!.id]));
    notice(`${board.name} placed. Drag from any pin to another pin to wire it.`);
  };
  const remove = () => {
    if (!selected.size) return;
    onChange(removeItems(d, selected));
    setSelected(new Set());
  };
  const duplicate = () => {
    const devices = d.devices.filter((v) => selected.has(v.id));
    if (!devices.length) return;
    let next = d;
    for (const v of devices) next = addDevice(next, d.boards[v.board], v.x + 30, v.y + 30);
    onChange(next);
    setSelected(new Set(next.devices.slice(-devices.length).map((v) => v.id)));
  };
  const addFrame = () => {
    const f = { id: uid("f"), x: 80, y: 80, w: 400, h: 260, label: "GROUP" };
    onChange({ ...d, frames: [...d.frames, f] });
    setSelected(new Set([f.id]));
  };
  const addNote = () => {
    const n = { id: uid("n"), x: 100, y: 100, text: "Note", size: 12 };
    onChange({ ...d, notes: [...d.notes, n] });
    setSelected(new Set([n.id]));
  };

  const tools: ToolGroup[] = [
    { id: "add", label: "Add", tab: "Design", tools: [
      { id: "wiring:board", label: "New board", icon: "cpu" },
      { id: "wiring:frame", label: "Group box", icon: "rectangle-dashed" },
      ...(infinite ? [] : [{ id: "wiring:note", label: "Text", icon: "text" as AetherIconName }]),
      { id: "wiring:netlabel", label: "Net label", icon: "tag" },
      { id: "wiring:power", label: "Power", icon: "bolt" },
      { id: "wiring:ground", label: "Ground", icon: "arrow-down" },
    ] },
    { id: "edit", label: "Edit", tab: "Design", tools: [
      { id: "wiring:duplicate", label: "Duplicate", icon: "duplicate", disabled: !d.devices.some((v) => selected.has(v.id)) },
      { id: "wiring:delete", label: "Delete", icon: "delete", disabled: !selected.size },
      { id: "wiring:renumber", label: "Number wires by net", icon: "list-numbered", disabled: !d.wires.length },
    ] },
    // Infinite sheets annotate with the shared FreeformCanvas tools, driven from the ribbon.
    ...(infinite ? [{ id: "annotate", label: "Annotate", tab: "Design", tools: ([
      ["select", "Select", "cursor"], ["sticky", "Sticky note", "notes"], ["text", "Text", "text"], ["rounded-rectangle", "Shape", "rectangle"],
      ["ellipse", "Ellipse", "circle"], ["pen", "Pen", "pencil"], ["table", "Table", "grid-3"], ["connector", "Connector", "connector"],
    ] as const).map(([tool, label, icon]) => ({ id: `annotate:${tool}`, label, icon: icon as AetherIconName, active: annotate === tool })) }] : []),
    { id: "output", label: "Output", tab: "Output", tools: [
      { id: "wiring:pdf", label: "Print / PDF", icon: "file-pdf" },
      { id: "wiring:svg", label: "Export SVG", icon: "file-vector" },
      { id: "wiring:csv", label: "Wire list CSV", icon: "file-spreadsheet" },
      { id: "wiring:kicad-net", label: "KiCad netlist", icon: "file-code" },
      { id: "wiring:spice", label: "SPICE netlist", icon: "pulse" },
    ] },
  ];
  // View toggles live in the right-side tray, not the ribbon (as in Aether CAD).
  const viewTools: WiringTool[] = [
    { id: "wiring:fit", label: "Fit sheet", icon: "fit" },
    { id: "wiring:numbers", label: "Wire numbers", icon: "list-numbered", active: showNumbers },
    { id: "wiring:animate", label: animate ? "Pause flow animation" : "Animate flow", icon: animate ? "pause" : "play", active: animate },
    { id: "wiring:arrows", label: arrows ? "Hide flow arrows" : "Show flow arrows on every line", icon: "arrow-right", active: arrows },
    ...(infinite ? [] : [{ id: "wiring:grid", label: showGrid ? "Hide grid" : "Show grid", icon: "grid-dots" as AetherIconName, active: showGrid }]),
    { id: "wiring:jumps", label: d.sheet.jumps ? "Show jump traces as full wires" : `Draw jump traces as stubs (${d.wires.filter((w) => w.reference).length} marked)`, icon: "link", active: !!d.sheet.jumps },
  ];
  const command = (id: string) => {
    if (id.startsWith("annotate:")) { setAnnotate(id.slice(9)); return true; }
    switch (id) {
      case "wiring:board": newBoard(); return true;
      case "wiring:frame": addFrame(); return true;
      case "wiring:note": addNote(); return true;
      case "wiring:netlabel": place(BUILT_IN.find((b) => b.id === "net-label")!); return true;
      case "wiring:power": place(BUILT_IN.find((b) => b.id === "power-5v")!); return true;
      case "wiring:ground": place(BUILT_IN.find((b) => b.id === "ground")!); return true;
      case "wiring:kicad-net": save(`${name}.net`, "application/x-kicad-netlist", kicadNetlist(d, `${name}.aetherio`)); notice("KiCad netlist saved. Set footprints on boards before importing it into Pcbnew."); return true;
      case "wiring:spice": save(`${name}.cir`, "application/x-spice", spiceNetlist(d, name)); notice("SPICE netlist saved. Add models for subcircuits and an analysis line, then run it in ngspice."); return true;
      case "wiring:duplicate": duplicate(); return true;
      case "wiring:delete": remove(); return true;
      case "wiring:numbers": setShowNumbers((v) => !v); return true;
      case "wiring:animate": setAnimate((v) => !v); return true;
      case "wiring:arrows": setArrows((v) => !v); return true;
      case "wiring:grid": setShowGrid((v) => !v); return true;
      case "wiring:jumps": onChange({ ...d, sheet: { ...d.sheet, jumps: !d.sheet.jumps || undefined } }); notice(d.sheet.jumps ? "Every trace is drawn in full." : "Wires marked as jump traces are drawn as labelled stubs. Prints and exports follow this sheet setting."); return true;
      case "wiring:renumber": onChange(numberWiresByNet(d)); setShowNumbers(true); notice("Wires numbered by net from 100: every wire on one net shares its number. Edit any number in the wire's properties."); return true;
      case "wiring:fit": setFitSignal((n) => n + 1); return true;
      case "wiring:pdf": printPDF(d, name); notice("Print opened. Choose Save as PDF to keep it as vector artwork."); return true;
      case "wiring:svg": exportSVG(d, name); return true;
      case "wiring:csv": exportWireList(d, name); return true;
    }
    return false;
  };

  const canvas = (
    <WiringCanvas diagram={d} theme={t} selected={selected} onSelect={setSelected} onChange={onChange} onDelete={remove}
      onDropBoard={(id, at) => { const b = boards.find((x) => x.id === id) ?? d.boards[id]; if (b) place(b, at); }}
      onNotice={notice} showNumbers={showNumbers} animate={animate} showGrid={showGrid} arrows={arrows} tool={annotate} onToolChange={setAnnotate} tagFilter={tagFilter} onTagFilter={setTagFilter}
      findings={warnings} fitSignal={fitSignal} />
  );

  const objects = (
    <TreePanel title="Objects" ariaLabel="Wiring objects"
      nodes={[
        { id: "devices", label: `Devices (${d.devices.length})`, icon: <AetherIcon name="cpu" />, children: d.devices.map((v) => ({ id: v.id, label: `${v.tag} · ${v.title || d.boards[v.board]?.name}`, icon: <AetherIcon name={d.boards[v.board]?.style === "symbol" ? "connector" : "hardware"} /> })) },
        { id: "wires", label: `Wires (${d.wires.length})`, icon: <AetherIcon name="link" />, children: d.wires.map((w) => ({ id: w.id, label: `${wireNumber(d, w.id)} · ${describePin(d, w.from)} → ${describePin(d, w.to)}`, icon: <AetherIcon name="link" /> })) },
        ...(d.frames.length ? [{ id: "frames", label: "Groups", icon: <AetherIcon name="rectangle-dashed" />, children: d.frames.map((f) => ({ id: f.id, label: f.label, icon: <AetherIcon name="rectangle-dashed" /> })) }] : []),
      ]}
      selectedIDs={selected}
      onSelect={(ids) => setSelected(new Set(ids.filter((id) => !["devices", "wires", "frames"].includes(id))))}
      secondary={<div className="io-tree-summary"><span>{d.devices.length} devices</span><span>{d.wires.length} wires</span></div>}
    />
  );

  const library = <BoardLibrary boards={boards} userIDs={new Set(userBoards.map((b) => b.id))} onPlace={(b) => place(b)}
    onNew={newBoard} onEdit={editBoard}
    onDelete={(b) => boardLibrary.drop(b.id)} />;

  // The right side is split into short tabs rather than one long scroll.
  const pane = (which: Pane) => <WiringProperties pane={which} d={d} selected={selected} onChange={onChange}
    onSaveBoard={(b) => { boardLibrary.put(b); notice(`${b.name} saved to My boards — reuse it from the Boards panel.`); }}
    onEditBoard={editBoard} />;
  const properties = pane("item"), ioList = pane("io"), sheetPane = pane("sheet"), titlePane = pane("title");
  // Transform: where the selected device, group box or text sits on the sheet.
  const one = selected.size === 1 ? [...selected][0] : undefined;
  const placed = one ? (["devices", "frames", "notes"] as const).map((key) => ({ key, item: (d[key] as { id: string; x: number; y: number }[]).find((x) => x.id === one) })).find((x) => x.item) : undefined;
  const move = (patch: { x?: number; y?: number }) => placed && onChange({ ...d, [placed.key]: (d[placed.key] as { id: string }[]).map((x) => (x.id === one ? { ...x, ...patch } : x)) });
  const transformPane = placed?.item ? (
    <Inspector><InspectorSection title="Position on the sheet">
      <FieldRow label="X"><NumberField aria-label="Position X" value={placed.item.x} step={10} onValueChange={(v) => v != null && move({ x: v })} /></FieldRow>
      <FieldRow label="Y"><NumberField aria-label="Position Y" value={placed.item.y} step={10} onValueChange={(v) => v != null && move({ y: v })} /></FieldRow>
      <p className="io-wiring-help">Wires follow their pins. Drag on the sheet for free placement.</p>
    </InspectorSection></Inspector>
  ) : <Hint text={one ? "Wires take their shape from their pins; drag any run of a wire to move it." : "Select a device, group box or text to set its position."} />;
  // Effects: how lines are drawn on this sheet (the same switches as the environment stack).
  const effectsPane = (
    <Inspector><InspectorSection title="Flow and lines">
      <Checkbox label="Animate flow along every line" checked={animate} onChange={(e) => setAnimate(e.target.checked)} />
      <Checkbox label="Flow arrows on every line" checked={arrows} onChange={(e) => setArrows(e.target.checked)} />
      <Checkbox label="Wire numbers" checked={showNumbers} onChange={(e) => setShowNumbers(e.target.checked)} />
      <Checkbox label={`Draw jump traces as labelled stubs (${d.wires.filter((w) => w.reference).length} marked)`} checked={!!d.sheet.jumps}
        onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, jumps: e.target.checked || undefined } })} />
      <p className="io-wiring-help">A single wire's line type, flow arrow and jump-trace mark are in Inspector. Prints and exports follow the jump-trace setting.</p>
    </InspectorSection></Inspector>
  );

  const reports = (
    <div className="io-wiring-reports">
      <div className="io-bottom-tabs">
        {[["wires", `Wire list (${d.wires.length})`], ["bom", "Parts"], ["checks", `Checks${warnings ? ` (${warnings})` : ""}`], ...(review ? [["review", `Design review${review.count ? ` (${review.count})` : ""}`]] : [])].map(([id, label]) => (
          <Button key={id} aria-pressed={report === id} onClick={() => setReport(id)}>{label}</Button>
        ))}
        <span>Generated from the drawing · updates as you wire</span>
      </div>
      <div className="io-bottom-scroll">
        {report === "wires" ? (
          <DataTable ariaLabel="Wire list" rows={wireList(d).map((r, i) => ({ ...r, id: d.wires[i].id }))} rowID={(r) => r.id}
            selectedIDs={selected} onSelect={(ids) => setSelected(new Set(ids))}
            columns={[
              { id: "n", header: "Wire", cell: (r) => r.number }, { id: "from", header: "From", cell: (r) => r.from }, { id: "to", header: "To", cell: (r) => r.to },
              { id: "net", header: "Net", cell: (r) => r.net }, { id: "tags", header: "Tags", cell: (r) => r.tags }, { id: "color", header: "Colour", cell: (r) => r.color }, { id: "gauge", header: "Gauge", cell: (r) => r.gauge },
            ]} />
        ) : report === "review" && review ? review.content : report === "bom" ? (
          <DataTable ariaLabel="Parts list" rows={billOfMaterials(d)} rowID={(r) => r.id} selectedIDs={new Set<string>()} onSelect={() => {}}
            columns={[{ id: "q", header: "Qty", cell: (r) => String(r.quantity) }, { id: "name", header: "Part", cell: (r) => r.name }, { id: "pn", header: "Part number", cell: (r) => r.part }, { id: "tags", header: "Designators", cell: (r) => r.tags }]} />
        ) : (
          <ul className="io-wiring-findings">
            {findings.length ? findings.map((f, i) => (
              <li key={i} data-level={f.level}>
                <AetherIcon name={f.level === "warning" ? "status-error" : "info"} /><span>{f.message}</span>
                {f.items.length > 0 && <Button onClick={() => setSelected(new Set(f.items))}>Select</Button>}
              </li>
            )) : <li data-level="ok"><AetherIcon name="status-ok" /><span>No issues found. Checks cover duplicate designators, voltage and type mismatches on a net, supply-to-ground shorts and broken wires — not a full electrical simulation.</span></li>}
          </ul>
        )}
      </div>
    </div>
  );

  // ── Components workspace: design a board once, reuse it in any wiring diagram. ──
  const editing = editingId ? boards.find((b) => b.id === editingId) ?? d.boards[editingId] : undefined;
  const source = !editing ? null : userBoards.some((b) => b.id === editing.id) ? "user" : BUILT_IN.some((b) => b.id === editing.id) ? "builtin" : "document";
  const updateBoard = (next: BoardDef) => {
    if (source === "builtin") {
      // Built-ins stay as shipped; the first edit makes your own copy.
      const copy = { ...next, id: uid("user-"), category: "My boards", name: next.name === editing!.name ? `${next.name} (custom)` : next.name };
      boardLibrary.put(copy);
      setEditingId(copy.id);
      notice(`Saved as ${copy.name} in My boards. The built-in board is unchanged.`);
      return;
    }
    if (source === "user") boardLibrary.put(next);
    if (d.boards[next.id]) onChange(applyBoard(d, next));
  };
  const importKicad = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".kicad_sym";
    input.multiple = true;
    input.onchange = async () => {
      try {
        const found: BoardDef[] = [];
        for (const f of input.files ?? []) found.push(...importKicadSymbols(await f.text(), (n) => uid(`kicad-${n.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 24)}-`)));
        if (!found.length) { notice("No symbols found in that library."); return; }
        boardLibrary.putMany(found);
        setEditingId(found[0].id);
        notice(`Imported ${found.length} KiCad symbol${found.length === 1 ? "" : "s"} into My boards.`);
      } catch (error) { notice(error instanceof Error ? error.message : "Couldn't read that KiCad file."); }
    };
    input.click();
  };
  const componentTools: ToolGroup[] = [
    { id: "board", label: "Board", tab: "Board", tools: [
      { id: "component:new", label: "New board", icon: "plus" },
      { id: "component:duplicate", label: "Duplicate", icon: "duplicate", disabled: !editing },
      { id: "component:delete", label: "Delete", icon: "delete", disabled: source !== "user" },
    ] },
    { id: "kicad", label: "KiCad", tab: "Exchange", tools: [
      { id: "component:kicad-import", label: "Import symbols", icon: "import" },
      { id: "component:kicad-export", label: "Export symbol", icon: "export", disabled: !editing || editing.style !== "block" },
      { id: "component:kicad-export-all", label: "Export My boards", icon: "file-download", disabled: !userBoards.length },
    ] },
    { id: "use", label: "Use", tab: "Board", tools: [
      { id: "component:place", label: "Place in wiring", icon: "link", disabled: !editing },
      { id: "component:save", label: "Save to My boards", icon: "save", disabled: source !== "document" },
    ] },
  ];
  const componentCommand = (id: string) => {
    if (id === "component:new") newBoard();
    else if (id === "component:duplicate" && editing) {
      const copy = { ...editing, id: uid("user-"), name: `${editing.name} copy`, category: editing.category === "This document" ? "My boards" : editing.category };
      boardLibrary.put(copy); setEditingId(copy.id);
    } else if (id === "component:delete" && editing && source === "user") { boardLibrary.drop(editing.id); setEditingId(null); }
    else if (id === "component:kicad-import") importKicad();
    else if (id === "component:kicad-export" && editing) save(`${editing.name}.kicad_sym`, "application/x-kicad-symbol", exportKicadSymbols([editing]));
    else if (id === "component:kicad-export-all") save("My boards.kicad_sym", "application/x-kicad-symbol", exportKicadSymbols(userBoards));
    else if (id === "component:place" && editing) { openWorkspace("wiring"); place(editing); }
    else if (id === "component:save" && editing) { boardLibrary.put({ ...editing, category: "My boards" }); notice(`${editing.name} saved to My boards.`); }
    else return false;
    return true;
  };
  const componentLibrary = <BoardLibrary boards={boards} userIDs={new Set(userBoards.map((b) => b.id))} selectedId={editingId ?? undefined}
    onPlace={(b) => setEditingId(b.id)} onNew={newBoard} onEdit={(b) => setEditingId(b.id)} onDelete={(b) => { boardLibrary.drop(b.id); if (b.id === editingId) setEditingId(null); }}
    placeHint="Open this board" />;
  const componentEditor = <ComponentEditor board={editing} source={source} theme={t} onChange={updateBoard} onNew={newBoard} />;
  const libraryHome = boardLibrary.where === "file" ? `${LIBRARY_FILE} in My files` : boardLibrary.where === "loading" ? "My boards (opening…)" : "this browser (no Studio or local folder connected)";
  const componentProperties = <ComponentProperties pane="board" board={editing} source={source} onChange={updateBoard} libraryHome={libraryHome} />;
  const componentPart = <ComponentProperties pane="part" board={editing} source={source} onChange={updateBoard} libraryHome={libraryHome} />;

  // The right tray's header: the one selected device by designator and title, or how many are selected.
  const pickedDevice = one ? d.devices.find((v) => v.id === one) : undefined;
  const selectionName = pickedDevice ? [pickedDevice.tag, pickedDevice.title].filter(Boolean).join(" · ") : selected.size > 1 ? `${selected.size} selected` : undefined;

  return {
    canvas, objects, library, properties, ioList, sheetPane, titlePane, transformPane, effectsPane, reports, tools, viewTools, selected, selectionName,
    command: (id: string) => (id.startsWith("component:") ? componentCommand(id) : command(id)),
    componentTools, componentLibrary, componentEditor, componentProperties, componentPart,
  };
}

function BoardLibrary({ boards, userIDs, onPlace, onNew, onEdit, onDelete, selectedId, placeHint = "Place on the sheet, or drag it there" }: {
  boards: BoardDef[]; userIDs: Set<string>; onPlace: (b: BoardDef) => void; onNew: () => void; onEdit: (b: BoardDef) => void; onDelete: (b: BoardDef) => void;
  selectedId?: string; placeHint?: string;
}) {
  const [q, setQ] = useState("");
  const shown = boards.filter((b) => `${b.name} ${b.partNumber ?? ""} ${b.category}`.toLowerCase().includes(q.toLowerCase()));
  const groups = new Map<string, BoardDef[]>();
  for (const b of shown) { const k = userIDs.has(b.id) ? "My boards" : b.category; groups.set(k, [...(groups.get(k) ?? []), b]); }
  return (
    <div className="io-inspector io-board-library">
      <div className="io-board-library-head">
        <SearchField ariaLabel="Search boards" placeholder="Search boards" value={q} onQueryChange={setQ} delayMilliseconds={0} />
        <Button onClick={onNew}><AetherIcon name="plus" /> New board</Button>
      </div>
      {[...groups].map(([group, list]) => (
        <section key={group}>
          <h4>{group}</h4>
          {list.map((b) => (
            <div key={b.id} className="io-board-item" draggable data-selected={b.id === selectedId || undefined}
              onDragStart={(e) => { e.dataTransfer.setData("application/x-aether-board", b.id); e.dataTransfer.effectAllowed = "copy"; }}>
              <button type="button" className="io-board-place" onClick={() => onPlace(b)} title={placeHint}>
                <BoardThumb b={b} />
                <span><strong>{b.name}</strong><small>{b.partNumber ? `${b.partNumber} · ` : ""}{b.pins.length} pins</small></span>
              </button>
              <button type="button" className="io-board-icon" aria-label={`Edit ${b.name}`} title={userIDs.has(b.id) ? "Edit in Components" : "Open in Components (edits save as your copy)"} onClick={() => onEdit(b)}><AetherIcon name="pencil" /></button>
              {userIDs.has(b.id) && <button type="button" className="io-board-icon" aria-label={`Delete ${b.name}`} onClick={() => onDelete(b)}><AetherIcon name="delete" /></button>}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function BoardThumb({ b }: { b: BoardDef }) {
  const d: Diagram = { ...emptyDiagram("letter"), boards: { [b.id]: b }, devices: [{ id: "thumb", board: b.id, tag: "", x: 0, y: 0 }] };
  return (
    <span className="io-board-thumb" style={{ borderColor: categoryColor(b.category) }} aria-hidden>
      <DiagramSvg diagram={d} theme={themeById("grid")} bare viewBox={`-12 -8 ${b.width + 24} ${b.height + 16}`} width={44} height={36} />
    </span>
  );
}

type Pane = "item" | "io" | "sheet" | "title";
/** An object tab with nothing for this selection: one line under the shell's header. */
export const Hint = ({ text }: { text: string }) => <p className="io-wiring-help">{text}</p>;

function WiringProperties({ pane, d, selected, onChange, onEditBoard, onSaveBoard }: {
  pane: Pane; d: Diagram; selected: ReadonlySet<string>; onChange: (d: Diagram) => void; onEditBoard: (b: BoardDef) => void; onSaveBoard: (b: BoardDef) => void;
}) {
  const ids = [...selected];
  const device = ids.length === 1 ? d.devices.find((v) => v.id === ids[0]) : undefined;
  const wire = ids.length === 1 ? d.wires.find((w) => w.id === ids[0]) : undefined;
  const frame = ids.length === 1 ? d.frames.find((f) => f.id === ids[0]) : undefined;
  const note = ids.length === 1 ? d.notes.find((n) => n.id === ids[0]) : undefined;
  const set = <K extends "devices" | "wires" | "frames" | "notes">(key: K, id: string, patch: Partial<Diagram[K][number]>) =>
    onChange({ ...d, [key]: (d[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) });

  const tb = d.sheet.title;
  const setTitle = (patch: Partial<typeof tb>) => onChange({ ...d, sheet: { ...d.sheet, title: { ...tb, ...patch } } });
  if (pane === "io") {
    const b = device && d.boards[device.board];
    if (device && b?.style === "block") return <Inspector><DeviceIO d={d} deviceId={device.id} board={b} onChange={onChange} onSaveBoard={onSaveBoard} onEditBoard={onEditBoard} /></Inspector>;
    return <Hint text={device ? "Standard symbols have fixed terminals; select a board to edit its IO list." : "Select a board on the sheet to edit its IO list here. The card grows and shrinks with the pin count."} />;
  }
  if (pane === "title") return (
    <Inspector><InspectorSection title="Title block">
      {([["company", "Company"], ["title", "Title"], ["drawing", "Drawing no."], ["revision", "Revision"], ["designedBy", "Designed by"], ["approvedBy", "Approved by"], ["date", "Date"], ["sheet", "Sheet"]] as const).map(([k, label]) => (
        <FieldRow key={k} label={label}><TextField aria-label={label} value={tb[k]} onChange={(e) => setTitle({ [k]: e.target.value })} /></FieldRow>
      ))}
    </InspectorSection></Inspector>
  );
  if (pane === "sheet") return (
    <Inspector><InspectorSection title="Sheet">
      <FieldRow label="Background">
        <SelectField aria-label="Background theme" value={d.sheet.theme ?? "grid"} options={THEMES.map((x) => ({ value: x.id, label: x.label }))}
          onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, theme: e.target.value } })} />
      </FieldRow>
      <FieldRow label="Size">
        <SelectField aria-label="Sheet size" value={d.sheet.size} options={Object.entries(SHEETS).map(([value, s]) => ({ value, label: s.label }))}
          onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, size: e.target.value as SheetSize } })} />
      </FieldRow>
      <FieldRow label="Device view">
        <SelectField aria-label="Default device view" value={d.sheet.deviceView ?? "block"} options={DEVICE_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
          onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, deviceView: e.target.value as DeviceView } })} />
      </FieldRow>
      <p className="io-wiring-help">Exports and prints use Paper so they stay clean vector line work. A device can override the default view in Properties.</p>
    </InspectorSection></Inspector>
  );
  if (device) {
    const b = d.boards[device.board];
    return (
      <Inspector>
        <InspectorSection title={`${device.tag} · ${b?.name ?? "Missing board"}`}>
          <FieldRow label="Designator"><TextField aria-label="Designator" value={device.tag} onChange={(e) => set("devices", device.id, { tag: e.target.value })} /></FieldRow>
          {b && labelNet(d, device) !== undefined
            ? <FieldRow label="Net name"><TextField aria-label="Net name" placeholder={labelNet(d, { ...device, title: undefined })} value={device.title ?? ""} onChange={(e) => set("devices", device.id, { title: e.target.value || undefined })} /></FieldRow>
            : <>
              <FieldRow label="Title"><TextField aria-label="Title" placeholder={b?.name} value={device.title ?? ""} onChange={(e) => set("devices", device.id, { title: e.target.value || undefined })} /></FieldRow>
              <FieldRow label="Value"><TextField aria-label="Value" placeholder={b?.style === "symbol" ? "e.g. 10k, 100nF" : b?.partNumber ?? "e.g. part number"} value={device.value ?? ""} onChange={(e) => set("devices", device.id, { value: e.target.value || undefined })} /></FieldRow>
            </>}
          <FieldRow label="Note"><TextField aria-label="Note" placeholder="Shown under the device" value={device.note ?? ""} onChange={(e) => set("devices", device.id, { note: e.target.value || undefined })} /></FieldRow>
        </InspectorSection>
        {b && b.style === "block" && <InspectorSection title="View">
          <FieldRow label="Draw as">
            <SelectField aria-label="Device view" value={device.view ?? "sheet"}
              options={[{ value: "sheet", label: "Sheet default" }, ...DEVICE_VIEWS.map((v) => ({ value: v.id, label: v.label }))]}
              onChange={(e) => set("devices", device.id, { view: e.target.value === "sheet" ? undefined : (e.target.value as DeviceView) })} />
          </FieldRow>
          <p className="io-wiring-help">{device.view ? DEVICE_VIEWS.find((v) => v.id === device.view)?.hint : `Follows the sheet default (${DEVICE_VIEWS.find((v) => v.id === (d.sheet.deviceView ?? "block"))?.label}).`} Wires stay on their pins.</p>
        </InspectorSection>}
        {b && b.style === "block" && <p className="io-wiring-help">Its {b.pins.length} pins are in the IO list tab.</p>}
        {b && b.style !== "block" && <InspectorSection title="Symbol">
          <p className="io-wiring-help">Standard {b.name.toLowerCase()} symbol · {b.pins.length} terminal{b.pins.length === 1 ? "" : "s"}.</p>
        </InspectorSection>}
      </Inspector>
    );
  }
  if (wire) {
    return (
      <Inspector>
        <InspectorSection title={`${wireNumber(d, wire.id)} · wire`}>
          <p className="io-wiring-help">{describePin(d, wire.from)} → {describePin(d, wire.to)}</p>
          <FieldRow label="Tags">
            <div className="io-wiring-tags">
              {TAGS.map((tag) => (
                <Checkbox key={tag.id} label={tag.label} checked={wire.tags.includes(tag.id)}
                  onChange={(e) => set("wires", wire.id, { tags: e.target.checked ? [...wire.tags, tag.id] : wire.tags.filter((x) => x !== tag.id) })} />
              ))}
            </div>
          </FieldRow>
          <FieldRow label="Wire colour">
            <SelectField aria-label="Wire colour" value={wire.color ?? ""} options={[{ value: "", label: "Ink (theme)" }, ...WIRE_COLORS.map((c) => ({ value: c.id, label: c.label }))]}
              onChange={(e) => set("wires", wire.id, { color: e.target.value || undefined })} />
          </FieldRow>
          <FieldRow label="Wire number"><TextField aria-label="Wire number" placeholder={`W${d.wires.findIndex((x) => x.id === wire.id) + 1}`} value={wire.number ?? ""} onChange={(e) => set("wires", wire.id, { number: e.target.value || undefined })} /></FieldRow>
          <FieldRow label="Gauge"><TextField aria-label="Gauge" placeholder="e.g. 18 AWG" value={wire.gauge ?? ""} onChange={(e) => set("wires", wire.id, { gauge: e.target.value || undefined })} /></FieldRow>
          {(wire.path || wire.mid !== undefined) && <InspectorActions><Button onClick={() => set("wires", wire.id, { path: undefined, mid: undefined })}><AetherIcon name="refresh" /> Reset route</Button></InspectorActions>}
          <p className="io-wiring-help">Drag any run of the wire to move it; the pin ends stay put and elbows keep it square.</p>
          <Checkbox label="Jump trace (labelled stubs when the sheet shows jump traces)" checked={!!wire.reference} onChange={(e) => set("wires", wire.id, { reference: e.target.checked || undefined })} />
          <Checkbox label="Planned — dotted until wired and verified" checked={!!wire.planned} onChange={(e) => set("wires", wire.id, { planned: e.target.checked || undefined })} />
          <FieldRow label="Line type">
            <SelectField aria-label="Line type" value={wire.line ?? ""} options={[{ value: "", label: "Wire" }, ...LINE_KINDS.map((k) => ({ value: k.id, label: k.label }))]}
              onChange={(e) => set("wires", wire.id, { line: (e.target.value || undefined) as Wire["line"] })} />
          </FieldRow>
          <Checkbox label={`Flow arrow (${describePin(d, wire.from)} → ${describePin(d, wire.to)})`} checked={!!wire.arrow} onChange={(e) => set("wires", wire.id, { arrow: e.target.checked || undefined })} />
        </InspectorSection>
      </Inspector>
    );
  }
  if (frame) return (
    <Inspector><InspectorSection title="Group box">
      <FieldRow label="Label"><TextField aria-label="Group label" value={frame.label} onChange={(e) => set("frames", frame.id, { label: e.target.value })} /></FieldRow>
      <p className="io-wiring-help">Moving the box moves the devices inside it. Drag the corner handle to resize.</p>
    </InspectorSection></Inspector>
  );
  if (note) return (
    <Inspector><InspectorSection title="Text">
      <FieldRow label="Text"><textarea className="io-wiring-textarea" aria-label="Text" rows={4} value={note.text} onChange={(e) => set("notes", note.id, { text: e.target.value })} /></FieldRow>
      <FieldRow label="Size"><NumberField aria-label="Text size" value={note.size} min={6} max={72} unit="pt" onValueChange={(v) => v && set("notes", note.id, { size: v })} /></FieldRow>
    </InspectorSection></Inspector>
  );
  if (ids.length > 1) return <Hint text={`${ids.length} selected. Drag any of them to move together. Delete removes them and their wires.`} />;
  return <Hint text="Select a device, wire, group box or text to edit it here. Sheet settings and the title block have their own tabs." />;
}

const GLYPHS: { value: Glyph | ""; label: string }[] = [
  { value: "", label: "None" }, { value: "board", label: "Board" }, { value: "relay", label: "Relay" },
  { value: "sensor", label: "Sensor" }, { value: "supply", label: "Power supply" }, { value: "stacklight", label: "Stack light" },
];

/** Centre of the Components workspace: the IO list beside live previews of every device view. */
function ComponentEditor({ board, source, theme: t, onChange, onNew }: {
  board?: BoardDef; source: string | null; theme: ReturnType<typeof themeById>; onChange: (b: BoardDef) => void; onNew: () => void;
}) {
  if (!board) return (
    <div className="io-component-empty">
      <AetherIcon name="cpu" />
      <h3>Design a board once, use it everywhere</h3>
      <p>Pick a board from the library to edit it, or start a new one. Boards you save appear in the Boards panel of every wiring diagram.</p>
      <Button primary onClick={onNew}><AetherIcon name="plus" /> New board</Button>
    </div>
  );
  if (board.style !== "block") return <div className="io-component-empty"><h3>{board.name}</h3><p>Standard symbols have fixed terminals and cannot be edited.</p></div>;
  const meta = { id: board.id, name: board.name, category: board.category, partNumber: board.partNumber, width: board.width, glyph: board.glyph };
  return (
    <div className="io-component-editor">
      <section className="io-component-io">
        <header>
          <h2>{board.name}</h2>
          <span className="io-wiring-badge" data-tone={source === "builtin" ? "warn" : "ok"}>{source === "builtin" ? "Built-in · edits save as your copy" : source === "user" ? "My boards · saved" : "This document"}</span>
        </header>
        <PinTable rows={rowsFrom(board)} onChange={(rows) => onChange(layoutBoard(meta, rows))} />
      </section>
      <section className="io-component-views" aria-label="Device views">
        {DEVICE_VIEWS.map((v) => <ViewPreview key={v.id} board={board} view={v.id} label={v.label} hint={v.hint} theme={t} />)}
      </section>
    </div>
  );
}

function ViewPreview({ board, view, label, hint, theme: t }: { board: BoardDef; view: DeviceView; label: string; hint: string; theme: ReturnType<typeof themeById> }) {
  const s = deviceShape(board, view);
  const pad = 14, top = view === "schematic" ? 34 : 8;
  const w = s.w + 2 * (s.reach + pad), h = s.h + top + pad + (view === "schematic" ? 0 : 16);
  const d: Diagram = { ...emptyDiagram("letter"), boards: { [board.id]: board }, devices: [{ id: "v", board: board.id, tag: "A1", x: s.reach + pad, y: top, view }] };
  return (
    <figure className="io-view-card">
      <figcaption><strong>{label}</strong><span>{hint}</span></figcaption>
      <div style={{ background: t.sheet ?? t.bg }}>
        <DiagramSvg diagram={d} theme={t} bare viewBox={`0 0 ${w} ${h}`} width="100%" height={Math.min(420, h)} />
      </div>
    </figure>
  );
}

function ComponentProperties({ pane, board, source, onChange, libraryHome }: { pane: "board" | "part"; board?: BoardDef; source: string | null; onChange: (b: BoardDef) => void; libraryHome: string }) {
  if (!board || board.style !== "block") return <Hint text="Select a board in the library." />;
  const meta = { id: board.id, name: board.name, category: board.category, partNumber: board.partNumber, width: board.width, glyph: board.glyph };
  const relayout = (patch: Partial<typeof meta>) => onChange(layoutBoard({ ...meta, ...patch }, rowsFrom(board)));
  if (pane === "part") return (
    <Inspector>
      <InspectorSection title="Part data">
        {([["manufacturer", "Manufacturer"], ["mpn", "MPN"], ["footprint", "Footprint"], ["datasheet", "Datasheet"], ["description", "Description"]] as const).map(([k, label]) => (
          <FieldRow key={k} label={label}>
            <TextField aria-label={label} placeholder={k === "footprint" ? "Library:Footprint (KiCad)" : k === "datasheet" ? "https://…" : undefined}
              value={board.part?.[k] ?? ""} onChange={(e) => onChange({ ...board, part: { ...board.part, [k]: e.target.value || undefined } })} />
          </FieldRow>
        ))}
        <FieldRow label="Load"><NumberField aria-label="Load current" value={board.part?.loadmA ?? null} min={0} max={100000} step={10} unit="mA" onValueChange={(v) => onChange({ ...board, part: { ...board.part, loadmA: v || undefined } })} /></FieldRow>
        <FieldRow label="Supplies"><NumberField aria-label="Supply rating" value={board.part?.supplymA ?? null} min={0} max={1000000} step={100} unit="mA" onValueChange={(v) => onChange({ ...board, part: { ...board.part, supplymA: v || undefined } })} /></FieldRow>
        <p className="io-wiring-help">Load is what the part draws from its power rail; Supplies is what a power supply or regulator can deliver. The design review totals each rail.</p>
        {board.part?.datasheet && /^https?:\/\//.test(board.part.datasheet) && <InspectorActions><Button onClick={() => window.open(board.part!.datasheet, "_blank", "noopener")}><AetherIcon name="open-external" /> Open datasheet</Button></InspectorActions>}
      </InspectorSection>
    </Inspector>
  );
  return (
    <Inspector>
      <InspectorSection title="Board">
        <FieldRow label="Name"><TextField aria-label="Board name" value={board.name} onChange={(e) => onChange({ ...board, name: e.target.value })} /></FieldRow>
        <FieldRow label="Part number"><TextField aria-label="Part number" value={board.partNumber ?? ""} onChange={(e) => onChange({ ...board, partNumber: e.target.value || undefined })} /></FieldRow>
        <FieldRow label="Category"><TextField aria-label="Category" value={board.category} onChange={(e) => onChange({ ...board, category: e.target.value })} /></FieldRow>
        <FieldRow label="Width"><NumberField aria-label="Board width" value={board.width} min={80} max={600} step={10} unit="px" onValueChange={(v) => v && relayout({ width: v })} /></FieldRow>
        <FieldRow label="Symbol inside"><SelectField aria-label="Symbol inside" value={board.glyph ?? ""} options={GLYPHS} onChange={(e) => relayout({ glyph: (e.target.value || undefined) as Glyph | undefined })} /></FieldRow>
        <p className="io-wiring-help">{source === "user" ? `My boards — ${libraryHome}. Every wiring diagram can place it from the Boards panel; edits update devices already using it in the open document.` : source === "builtin" ? "Built-in library. Your first edit saves a copy to My boards." : "Only in this document. Use Save to My boards to reuse it elsewhere."}</p>
      </InspectorSection>
    </Inspector>
  );
}
/** IO list for the selected device: edit the table and the board re-lays itself out on the sheet. */
function DeviceIO({ d, deviceId, board, onChange, onSaveBoard, onEditBoard }: {
  d: Diagram; deviceId: string; board: BoardDef; onChange: (d: Diagram) => void; onSaveBoard: (b: BoardDef) => void; onEditBoard: (b: BoardDef) => void;
}) {
  const builtIn = BUILT_IN.some((b) => b.id === board.id);
  const users = d.devices.filter((v) => v.board === board.id).length;
  const wired = new Set(d.wires.flatMap((w) => [w.from, w.to]).map(splitKey).filter((k) => k.device === deviceId).map((k) => k.pin));
  const apply = (next: BoardDef) => {
    // A built-in board is never edited in place: this device gets its own copy.
    if (builtIn) {
      const copy = { ...next, id: uid(`${board.id}~`), category: "This document" };
      onChange(applyBoard({ ...d, devices: d.devices.map((v) => (v.id === deviceId ? { ...v, board: copy.id } : v)) }, copy));
    } else onChange(applyBoard(d, next));
  };
  const meta = { id: board.id, name: board.name, category: board.category, partNumber: board.partNumber, width: board.width, glyph: board.glyph };
  return (
    <InspectorSection title={`IO list · ${board.pins.length} pins`}>
      <p className="io-wiring-help">
        {builtIn ? "Built-in board: your first edit makes a copy for this device." : users > 1 ? `Shared by ${users} devices in this document — edits apply to all of them.` : `${board.name}${board.partNumber ? ` · ${board.partNumber}` : ""}`}
      </p>
      <FieldRow label="Board name"><TextField aria-label="Board name" value={board.name} onChange={(e) => apply({ ...board, name: e.target.value })} /></FieldRow>
      <FieldRow label="Width"><NumberField aria-label="Board width" value={board.width} min={80} max={600} step={10} unit="px" onValueChange={(v) => v && apply(layoutBoard({ ...meta, width: v }, rowsFrom(board)))} /></FieldRow>
      <PinTable compact rows={rowsFrom(board)} connected={wired} onChange={(rows) => apply(layoutBoard(meta, rows))} />
      <InspectorActions>
        <Button onClick={() => onSaveBoard({ ...board, category: board.category === "This document" ? "My boards" : board.category })}><AetherIcon name="save" /> Save to My boards</Button>
        <Button onClick={() => onEditBoard(board)}><AetherIcon name="expand-vertical" /> Open full editor</Button>
      </InspectorActions>
    </InspectorSection>
  );
}
