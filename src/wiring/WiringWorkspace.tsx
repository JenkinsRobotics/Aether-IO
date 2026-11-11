// Everything the Wiring workspace contributes to the standard IO shell:
// canvas, ribbon tools, Objects tree, Boards library, Properties and Reports.
import { useMemo, useState } from "react";
import {
  AetherIcon, Button, Checkbox, DataTable, Dialog, FieldRow, Inspector, InspectorActions, InspectorSection,
  NumberField, SearchField, SelectField, TextField, TreePanel, type AetherIconName,
} from "@aether/ui";
import { WiringCanvas } from "./WiringCanvas";
import { PinTable } from "./PinTable";
import { DiagramSvg, THEMES, categoryColor, theme as themeById } from "./DiagramSvg";
import { BUILT_IN, boardFromDraft, deleteUserBoard, draftFrom, readUserBoards, saveUserBoard, type BoardDraft } from "./library";
import {
  SHEETS, TAGS, WIRE_COLORS, addDevice, applyBoard, layoutBoard, rowsFrom, splitKey, billOfMaterials, check, describePin, emptyDiagram, removeItems, uid, wireList, wireNumber,
  type BoardDef, type Diagram, type Glyph, type SheetSize,
} from "./model";
import { exportSVG, exportWireList, printPDF } from "./export";

export interface WiringTool { id: string; label: string; icon: AetherIconName; disabled?: boolean; active?: boolean }

export function useWiringWorkspace({ diagram, name, onChange, notice }: {
  diagram: Diagram | undefined; name: string; onChange: (d: Diagram) => void; notice: (text: string) => void;
}) {
  // Built-in boards follow the app's library (pin ids are stable), so fixes reach old documents.
  const d = useMemo(() => {
    const base = diagram ?? emptyDiagram();
    const boards = { ...base.boards };
    for (const b of BUILT_IN) if (boards[b.id]) boards[b.id] = b;
    return { ...base, boards };
  }, [diagram]);
  const t = themeById(d.sheet.theme ?? "grid");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set());
  const [showNumbers, setShowNumbers] = useState(true);
  const [animate, setAnimate] = useState(false);
  const [fitSignal, setFitSignal] = useState(0);
  const [userBoards, setUserBoards] = useState(readUserBoards);
  const [builder, setBuilder] = useState<BoardDraft | null>(null);
  const [report, setReport] = useState("wires");
  const findings = useMemo(() => check(d), [d]);
  const warnings = findings.filter((f) => f.level === "warning").length;
  const boards = useMemo(() => [...userBoards, ...BUILT_IN], [userBoards]);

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

  const tools: { id: string; label: string; tools: WiringTool[] }[] = [
    { id: "add", label: "Add", tools: [
      { id: "wiring:board", label: "New board", icon: "cpu" },
      { id: "wiring:frame", label: "Group box", icon: "rectangle-dashed" },
      { id: "wiring:note", label: "Text", icon: "text" },
    ] },
    { id: "edit", label: "Edit", tools: [
      { id: "wiring:duplicate", label: "Duplicate", icon: "duplicate", disabled: !d.devices.some((v) => selected.has(v.id)) },
      { id: "wiring:delete", label: "Delete", icon: "delete", disabled: !selected.size },
    ] },
    { id: "view", label: "View", tools: [
      { id: "wiring:numbers", label: "Wire numbers", icon: "list-numbered", active: showNumbers },
      { id: "wiring:animate", label: animate ? "Pause flow" : "Show flow", icon: animate ? "pause" : "play", active: animate },
      { id: "wiring:fit", label: "Fit sheet", icon: "fit" },
    ] },
    { id: "output", label: "Output", tools: [
      { id: "wiring:pdf", label: "Print / PDF", icon: "file-pdf" },
      { id: "wiring:svg", label: "Export SVG", icon: "file-vector" },
      { id: "wiring:csv", label: "Wire list CSV", icon: "file-spreadsheet" },
    ] },
  ];
  const command = (id: string) => {
    switch (id) {
      case "wiring:board": setBuilder(draftFrom()); return true;
      case "wiring:frame": addFrame(); return true;
      case "wiring:note": addNote(); return true;
      case "wiring:duplicate": duplicate(); return true;
      case "wiring:delete": remove(); return true;
      case "wiring:numbers": setShowNumbers((v) => !v); return true;
      case "wiring:animate": setAnimate((v) => !v); return true;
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
      onNotice={notice} showNumbers={showNumbers} animate={animate} tagFilter={tagFilter} onTagFilter={setTagFilter}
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
    onNew={() => setBuilder(draftFrom())} onEdit={(b) => setBuilder(draftFrom(b))}
    onDelete={(b) => setUserBoards(deleteUserBoard(b.id))} />;

  const properties = <WiringProperties d={d} selected={selected} onChange={onChange}
    onSaveBoard={(b) => { setUserBoards(saveUserBoard(b)); notice(`${b.name} saved to My boards — reuse it from the Boards panel.`); }}
    onEditBoard={(b) => setBuilder({ ...draftFrom(b), id: userBoards.some((u) => u.id === b.id) ? b.id : undefined, name: userBoards.some((u) => u.id === b.id) ? b.name : `${b.name} (copy)` })} />;

  const reports = (
    <div className="io-wiring-reports">
      <div className="io-bottom-tabs">
        {[["wires", `Wire list (${d.wires.length})`], ["bom", "Parts"], ["checks", `Checks${warnings ? ` (${warnings})` : ""}`]].map(([id, label]) => (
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
        ) : report === "bom" ? (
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

  const dialogs = builder && (
    <BoardBuilder draft={builder} onChange={setBuilder} onClose={() => setBuilder(null)}
      onSave={(draft, placeIt) => {
        const board = boardFromDraft(draft, draft.id ?? uid("user-"));
        setUserBoards(saveUserBoard(board));
        // Devices already using this board pick up the edit.
        if (d.boards[board.id]) onChange({ ...d, boards: { ...d.boards, [board.id]: board } });
        if (placeIt) place(board);
        setBuilder(null);
        notice(`${board.name} saved to My boards.`);
      }} />
  );

  return { canvas, objects, library, properties, reports, dialogs, tools, command, selected };
}

function BoardLibrary({ boards, userIDs, onPlace, onNew, onEdit, onDelete }: {
  boards: BoardDef[]; userIDs: Set<string>; onPlace: (b: BoardDef) => void; onNew: () => void; onEdit: (b: BoardDef) => void; onDelete: (b: BoardDef) => void;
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
            <div key={b.id} className="io-board-item" draggable
              onDragStart={(e) => { e.dataTransfer.setData("application/x-aether-board", b.id); e.dataTransfer.effectAllowed = "copy"; }}>
              <button type="button" className="io-board-place" onClick={() => onPlace(b)} title="Place on the sheet, or drag it there">
                <BoardThumb b={b} />
                <span><strong>{b.name}</strong><small>{b.partNumber ? `${b.partNumber} · ` : ""}{b.pins.length} pins</small></span>
              </button>
              <button type="button" className="io-board-icon" aria-label={`Edit ${b.name}`} title={userIDs.has(b.id) ? "Edit board" : "Copy to My boards and edit"} onClick={() => onEdit(b)}><AetherIcon name="pencil" /></button>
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

function WiringProperties({ d, selected, onChange, onEditBoard, onSaveBoard }: {
  d: Diagram; selected: ReadonlySet<string>; onChange: (d: Diagram) => void; onEditBoard: (b: BoardDef) => void; onSaveBoard: (b: BoardDef) => void;
}) {
  const ids = [...selected];
  const device = ids.length === 1 ? d.devices.find((v) => v.id === ids[0]) : undefined;
  const wire = ids.length === 1 ? d.wires.find((w) => w.id === ids[0]) : undefined;
  const frame = ids.length === 1 ? d.frames.find((f) => f.id === ids[0]) : undefined;
  const note = ids.length === 1 ? d.notes.find((n) => n.id === ids[0]) : undefined;
  const set = <K extends "devices" | "wires" | "frames" | "notes">(key: K, id: string, patch: Partial<Diagram[K][number]>) =>
    onChange({ ...d, [key]: (d[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) });

  if (device) {
    const b = d.boards[device.board];
    return (
      <Inspector>
        <InspectorSection title={`${device.tag} · ${b?.name ?? "Missing board"}`}>
          <FieldRow label="Designator"><TextField aria-label="Designator" value={device.tag} onChange={(e) => set("devices", device.id, { tag: e.target.value })} /></FieldRow>
          <FieldRow label="Title"><TextField aria-label="Title" placeholder={b?.name} value={device.title ?? ""} onChange={(e) => set("devices", device.id, { title: e.target.value || undefined })} /></FieldRow>
          <FieldRow label="Note"><TextField aria-label="Note" placeholder="Shown under the device" value={device.note ?? ""} onChange={(e) => set("devices", device.id, { note: e.target.value || undefined })} /></FieldRow>
        </InspectorSection>
        {b && b.style === "block" && <DeviceIO d={d} deviceId={device.id} board={b} onChange={onChange} onSaveBoard={onSaveBoard} onEditBoard={onEditBoard} />}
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
          <FieldRow label="Gauge"><TextField aria-label="Gauge" placeholder="e.g. 18 AWG" value={wire.gauge ?? ""} onChange={(e) => set("wires", wire.id, { gauge: e.target.value || undefined })} /></FieldRow>
          <Checkbox label="Draw as reference (labelled break instead of a full run)" checked={!!wire.reference} onChange={(e) => set("wires", wire.id, { reference: e.target.checked || undefined })} />
          <Checkbox label="Planned — dotted until wired and verified" checked={!!wire.planned} onChange={(e) => set("wires", wire.id, { planned: e.target.checked || undefined })} />
          {wire.mid !== undefined && <InspectorActions><Button onClick={() => set("wires", wire.id, { mid: undefined })}>Reset route</Button></InspectorActions>}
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
  const tb = d.sheet.title;
  const setTitle = (patch: Partial<typeof tb>) => onChange({ ...d, sheet: { ...d.sheet, title: { ...tb, ...patch } } });
  return (
    <Inspector>
      {ids.length > 1 && <InspectorSection title={`${ids.length} selected`}><p className="io-wiring-help">Drag any of them to move together. Delete removes them and their wires.</p></InspectorSection>}
      <InspectorSection title="Sheet">
        <FieldRow label="Background">
          <SelectField aria-label="Background theme" value={d.sheet.theme ?? "grid"} options={THEMES.map((x) => ({ value: x.id, label: x.label }))}
            onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, theme: e.target.value } })} />
        </FieldRow>
        <FieldRow label="Size">
          <SelectField aria-label="Sheet size" value={d.sheet.size} options={Object.entries(SHEETS).map(([value, s]) => ({ value, label: s.label }))}
            onChange={(e) => onChange({ ...d, sheet: { ...d.sheet, size: e.target.value as SheetSize } })} />
        </FieldRow>
        <p className="io-wiring-help">Exports and prints always use Paper so they stay clean vector line work.</p>
      </InspectorSection>
      <InspectorSection title="Title block">
        {([["company", "Company"], ["title", "Title"], ["drawing", "Drawing no."], ["revision", "Revision"], ["designedBy", "Designed by"], ["approvedBy", "Approved by"], ["date", "Date"], ["sheet", "Sheet"]] as const).map(([k, label]) => (
          <FieldRow key={k} label={label}><TextField aria-label={label} value={tb[k]} onChange={(e) => setTitle({ [k]: e.target.value })} /></FieldRow>
        ))}
      </InspectorSection>
    </Inspector>
  );
}

const GLYPHS: { value: Glyph | ""; label: string }[] = [
  { value: "", label: "None" }, { value: "board", label: "Board" }, { value: "relay", label: "Relay" },
  { value: "sensor", label: "Sensor" }, { value: "supply", label: "Power supply" }, { value: "stacklight", label: "Stack light" },
];
function BoardBuilder({ draft, onChange, onClose, onSave }: {
  draft: BoardDraft; onChange: (d: BoardDraft) => void; onClose: () => void; onSave: (d: BoardDraft, place: boolean) => void;
}) {
  const board = boardFromDraft(draft, draft.id ?? "preview");
  const preview: Diagram = { ...emptyDiagram("letter"), boards: { [board.id]: board }, devices: [{ id: "p", board: board.id, tag: "A1", x: 70, y: 30 }] };
  return (
    <Dialog open title={draft.id ? `Edit ${draft.name}` : "New board"} onClose={onClose}
      actions={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={() => onSave(draft, false)} disabled={!board.pins.length}>Save to My boards</Button>
        <Button primary onClick={() => onSave(draft, true)} disabled={!board.pins.length}>Save and place</Button>
      </>}>
      <div className="io-board-builder">
        <div className="io-board-builder-form">
          <FieldRow label="Name"><TextField aria-label="Board name" value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} /></FieldRow>
          <FieldRow label="Part number"><TextField aria-label="Part number" value={draft.partNumber} onChange={(e) => onChange({ ...draft, partNumber: e.target.value })} /></FieldRow>
          <FieldRow label="Category"><TextField aria-label="Category" value={draft.category} onChange={(e) => onChange({ ...draft, category: e.target.value })} /></FieldRow>
          <FieldRow label="Width"><NumberField aria-label="Board width" value={draft.width} min={80} max={600} step={10} unit="px" onValueChange={(v) => v && onChange({ ...draft, width: v })} /></FieldRow>
          <FieldRow label="Symbol inside"><SelectField aria-label="Symbol inside" value={draft.glyph} options={GLYPHS} onChange={(e) => onChange({ ...draft, glyph: e.target.value as Glyph | "" })} /></FieldRow>
          <h4 className="io-board-builder-heading">IO list</h4>
          <PinTable rows={draft.rows} onChange={(rows) => onChange({ ...draft, rows })} />
        </div>
        <div className="io-board-builder-preview" aria-label="Board preview">
          <DiagramSvg diagram={preview} theme={themeById("grid")} bare viewBox={`0 0 ${board.width + 140} ${board.height + 60}`} width="100%" height="100%" />
        </div>
      </div>
    </Dialog>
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
