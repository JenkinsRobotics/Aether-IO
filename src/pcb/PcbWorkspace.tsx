// PCB workspace: everything it contributes to the standard IO shell.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AetherIcon, Button, Checkbox, FieldRow, Inspector, InspectorActions, InspectorSection, NumberField, SegmentedControl, SelectField, TextField, TreePanel, type AetherIconName } from "@aether/ui";
import type { Diagram } from "../wiring/model";
import { drc, type Violation } from "./drc";
import { fabFiles, zip } from "./fab";
import {
  GRID, newPcb, padOn, partBody, pcbId, placedPads, ratsnest, snapMM, syncFromSchematic, zoneNetAt,
  type CopperLayer, type Pcb, type PlacedPad, type SilkText, type Track, type Zone,
} from "./model";
import { zoneFill, type Knockout } from "./pour";
import { parseFabFile, unzip, type GerberLayer } from "./gerber";
import { GerberViewer } from "./GerberViewer";
import { silkItems, silkWidth, textStrokes } from "./silk";

const PX = 10; // svg units per mm before zoom
const COLORS = { bg: "#0c1118", board: "#0f2a20", edge: "#e2cf5a", fcu: "#d64545", bcu: "#4a86d6", pad: "#c9a646", silk: "#e9e6cf", via: "#b9bec6", rats: "#e8eef6", drc: "#ff4d6d", select: "#5ab0ff" };

type Mode = "select" | "route" | "via" | "pour" | "text";
interface Route { net?: string; layer: CopperLayer; points: [number, number][]; vias: { x: number; y: number }[]; cursor?: [number, number] }

export interface PcbTool { id: string; label: string; icon: AetherIconName; disabled?: boolean; active?: boolean }

export function usePcbWorkspace({ pcb: stored, schematic, active, name, onChange, notice, review }: {
  pcb: Pcb | undefined; schematic: Diagram; active: boolean; name: string; onChange: (p: Pcb) => void; notice: (t: string) => void;
  review?: { content: ReactNode; count: number };
}) {
  const pcb = stored ?? newPcb();
  const [mode, setMode] = useState<Mode>("select");
  const [layer, setLayer] = useState<CopperLayer>("F.Cu");
  const [selected, setSelected] = useState<string | null>(null);
  const [fit, setFit] = useState(0);
  const [report, setReport] = useState("drc");
  const [viewer, setViewer] = useState<{ title: string; layers: GerberLayer[] } | null>(null);
  const showFiles = (title: string, files: Record<string, string>) => {
    const layers = Object.entries(files).filter(([n]) => !/\.(csv|txt|json|md)$/i.test(n)).map(([n, t]) => parseFabFile(n.split("/").pop()!, t)).filter((l) => l.ops.length || l.holes.length);
    if (!layers.length) { notice("No Gerber or drill layers found in those files."); return; }
    setViewer({ title, layers });
  };
  const openGerbers = () => {
    const input = document.createElement("input");
    input.type = "file"; input.multiple = true; input.accept = ".zip,.gbr,.ger,.gtl,.gbl,.gts,.gbs,.gto,.gbo,.gm1,.gko,.drl,.xln";
    input.onchange = async () => {
      try {
        const files: Record<string, string> = {};
        for (const file of [...input.files ?? []]) {
          if (/\.zip$/i.test(file.name)) Object.assign(files, await unzip(new Uint8Array(await file.arrayBuffer())));
          else files[file.name] = await file.text();
        }
        showFiles(input.files!.length === 1 ? input.files![0].name : `${input.files!.length} files`, files);
      } catch (e) { notice((e as Error).message); }
    };
    input.click();
  };
  const pads = useMemo(() => placedPads(pcb, schematic), [pcb, schematic]);
  const rats = useMemo(() => ratsnest(pcb, pads), [pcb, pads]);
  const violations = useMemo(() => drc(pcb, schematic), [pcb, schematic]);
  const errors = violations.filter((v) => v.level === "error");
  const nets = [...new Set(pads.map((p) => p.net).filter(Boolean) as string[])].sort();
  const zones = pcb.zones ?? [], texts = pcb.texts ?? [];
  const zone = zones.find((z) => z.id === selected), text = texts.find((t) => t.id === selected);

  const sync = () => {
    const r = syncFromSchematic(pcb, schematic);
    onChange(r.pcb);
    notice(schematic.devices.length ? `Updated from the schematic: ${r.added} added, ${r.removed} removed. New parts wait below the board.` : "The schematic is empty. Draw it in the Schematic workspace first.");
    setFit((n) => n + 1);
  };
  // Opening PCB for the first time places the schematic's parts.
  useEffect(() => { if (active && !stored && schematic.devices.length) sync(); }, [active, stored === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  const rotateSelected = () => {
    if (!selected) return;
    const turn = <T extends { id: string; rot: 0 | 90 | 180 | 270 }>(p: T) => (p.id === selected ? { ...p, rot: ((p.rot + 90) % 360) as T["rot"] } : p);
    onChange({ ...pcb, parts: pcb.parts.map(turn), texts: pcb.texts?.map(turn) });
  };
  const flipSelected = () => {
    if (!pcb.parts.some((p) => p.id === selected)) return;
    onChange({ ...pcb, parts: pcb.parts.map((p) => (p.id === selected ? { ...p, side: p.side === "bottom" ? undefined : "bottom" } : p)) });
  };
  const removeSelected = () => {
    if (!selected) return;
    onChange({ ...pcb, tracks: pcb.tracks.filter((t) => t.id !== selected), vias: pcb.vias.filter((v) => v.id !== selected),
      zones: pcb.zones?.filter((z) => z.id !== selected), texts: pcb.texts?.filter((t) => t.id !== selected) });
    setSelected(null);
  };
  const exportFab = () => {
    const files = fabFiles(pcb, schematic, name);
    const url = URL.createObjectURL(new Blob([zip(files) as BlobPart], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${name.replace(/[^A-Za-z0-9_-]+/g, "_")}-fab.zip`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice(errors.length ? `Fabrication files saved, but DRC reports ${errors.length} error${errors.length === 1 ? "" : "s"}. Fix them before ordering.` : `Fabrication files saved: Gerber X2 (7 layers), Excellon drill, pick-and-place and BOM.`);
  };

  const tools: { id: string; label: string; tab: string; tools: PcbTool[] }[] = [
    { id: "board", label: "Board", tab: "Layout", tools: [{ id: "pcb:sync", label: "Update from schematic", icon: "refresh" }] },
    { id: "mode", label: "Edit", tab: "Layout", tools: [
      { id: "pcb:select", label: "Select", icon: "cursor", active: mode === "select" },
      { id: "pcb:route", label: "Route", icon: "spline", active: mode === "route" },
      { id: "pcb:via", label: "Via", icon: "dot-circle", active: mode === "via" },
      { id: "pcb:pour", label: "Pour", icon: "rectangle-inset", active: mode === "pour" },
      { id: "pcb:text", label: "Text", icon: "text", active: mode === "text" },
      { id: "pcb:rotate", label: "Rotate", icon: "rotate", disabled: !pcb.parts.some((p) => p.id === selected) && !text },
      { id: "pcb:flip", label: "Flip to other side", icon: "flip-horizontal", disabled: !pcb.parts.some((p) => p.id === selected) },
      { id: "pcb:delete", label: "Delete", icon: "delete", disabled: !selected || pcb.parts.some((p) => p.id === selected) },
    ] },
    { id: "out", label: "Output", tab: "Output", tools: [
      { id: "pcb:fab", label: "Fabrication files", icon: "package" },
      { id: "pcb:preview", label: "Preview fabrication files", icon: "view" },
      { id: "pcb:open-gerbers", label: "Open Gerber files", icon: "open" },
    ] },
  ];
  const viewTools: PcbTool[] = [
    { id: "pcb:fit", label: "Fit board", icon: "fit" },
    { id: "pcb:layer", label: layer === "F.Cu" ? "Viewing top layer" : "Viewing bottom layer", icon: "stack", active: layer === "B.Cu" },
  ];
  const command = (id: string) => {
    switch (id) {
      case "pcb:sync": sync(); return true;
      case "pcb:fit": setFit((n) => n + 1); return true;
      case "pcb:select": setMode("select"); return true;
      case "pcb:route": setMode("route"); notice("Click a pad to start a track, click to add bends, click a pad to finish. V adds a via and changes layer; Esc ends."); return true;
      case "pcb:via": setMode("via"); return true;
      case "pcb:pour": setMode("pour"); notice(`Drag a rectangle to pour copper on the ${layer === "F.Cu" ? "top" : "bottom"} layer, or click once to flood the whole board.`); return true;
      case "pcb:text": setMode("text"); notice("Click where the silkscreen text goes, then type it in Properties."); return true;
      case "pcb:layer": setLayer((l) => (l === "F.Cu" ? "B.Cu" : "F.Cu")); return true;
      case "pcb:rotate": rotateSelected(); return true;
      case "pcb:flip": flipSelected(); return true;
      case "pcb:delete": removeSelected(); return true;
      case "pcb:fab": exportFab(); return true;
      case "pcb:preview": showFiles(`${name} (as exported)`, fabFiles(pcb, schematic, name)); return true;
      case "pcb:open-gerbers": openGerbers(); return true;
    }
    return false;
  };

  const addZone = (a: [number, number], b: [number, number]) => {
    const whole = Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1;
    const [x0, x1] = whole ? [0, pcb.board.w] : [snapMM(Math.min(a[0], b[0])), snapMM(Math.max(a[0], b[0]))];
    const [y0, y1] = whole ? [0, pcb.board.h] : [snapMM(Math.min(a[1], b[1])), snapMM(Math.max(a[1], b[1]))];
    const z: Zone = { id: pcbId("z"), net: nets.includes("GND") ? "GND" : nets[0], layer, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] };
    onChange({ ...pcb, zones: [...zones, z] });
    setSelected(z.id); setMode("select");
  };
  const addText = (at: [number, number]) => {
    const t: SilkText = { id: pcbId("s"), text: "TEXT", x: snapMM(at[0]), y: snapMM(at[1]), size: 1.5, layer: layer === "F.Cu" ? "F.SilkS" : "B.SilkS", rot: 0 };
    onChange({ ...pcb, texts: [...texts, t] });
    setSelected(t.id); setMode("select");
  };

  const board = <PcbCanvas pcb={pcb} schematic={schematic} pads={pads} rats={rats} violations={errors} mode={mode} layer={layer}
    selected={selected} onSelect={setSelected} onChange={onChange} onLayer={setLayer} onRotate={rotateSelected} onFlip={flipSelected} onDelete={removeSelected} fitSignal={fit}
    onPour={addZone} onText={addText} />;
  const canvas = <>{board}{viewer && <GerberViewer title={viewer.title} layers={viewer.layers} onClose={() => setViewer(null)} />}</>;

  const objects = (
    <TreePanel title="Objects" ariaLabel="Board objects"
      nodes={[
        { id: "parts", label: `Footprints (${pcb.parts.length})`, icon: <AetherIcon name="cpu" />, children: pcb.parts.map((p) => ({ id: p.id, label: `${p.ref} · ${partBody(schematic, p)?.footprint.name.split(":").pop() ?? "?"}`, icon: <AetherIcon name="hardware" /> })) },
        { id: "nets", label: `Nets (${nets.length})`, icon: <AetherIcon name="link" />, children: nets.map((n) => ({ id: `net:${n}`, label: n, icon: <AetherIcon name="link" /> })) },
        { id: "tracks", label: `Tracks (${pcb.tracks.length}) · vias (${pcb.vias.length})`, icon: <AetherIcon name="spline" />, children: pcb.tracks.map((t) => ({ id: t.id, label: `${t.layer} · ${t.net ?? "no net"} · ${t.width} mm`, icon: <AetherIcon name="spline" /> })) },
        { id: "zones", label: `Pours (${zones.length})`, icon: <AetherIcon name="rectangle-inset" />, children: zones.map((z) => ({ id: z.id, label: `${z.net ?? "no net"} · ${z.layer}`, icon: <AetherIcon name="rectangle-inset" /> })) },
        { id: "texts", label: `Silkscreen text (${texts.length})`, icon: <AetherIcon name="text" />, children: texts.map((t) => ({ id: t.id, label: `${t.text} · ${t.layer === "F.SilkS" ? "top" : "bottom"}`, icon: <AetherIcon name="text" /> })) },
      ]}
      selectedIDs={new Set(selected ? [selected] : [])}
      onSelect={(ids) => setSelected(ids.find((i) => !["parts", "nets", "tracks", "zones", "texts"].includes(i) && !i.startsWith("net:")) ?? null)}
      secondary={<div className="io-tree-summary"><span>{rats.length} unrouted</span><span>{errors.length} DRC errors</span></div>}
    />
  );

  const set = (patch: Partial<Pcb>) => onChange({ ...pcb, ...patch });
  const setZone = (patch: Partial<Zone>) => set({ zones: zones.map((z) => (z.id === selected ? { ...z, ...patch } : z)) });
  const setText = (patch: Partial<SilkText>) => set({ texts: texts.map((t) => (t.id === selected ? { ...t, ...patch } : t)) });
  // Transform: where the selected footprint or silkscreen text sits, and which way it faces.
  const partSel = pcb.parts.find((p) => p.id === selected), placedSel = partSel ?? text;
  const place = (patch: { x?: number; y?: number }) => partSel ? set({ parts: pcb.parts.map((p) => (p.id === selected ? { ...p, ...patch } : p)) }) : setText(patch);
  const transformPane = placedSel ? (
    <Inspector><InspectorSection title={partSel ? `${partSel.ref} placement` : "Text placement"}>
      <FieldRow label="X"><NumberField aria-label="Position X" value={placedSel.x} step={GRID} unit="mm" onValueChange={(v) => v != null && place({ x: v })} /></FieldRow>
      <FieldRow label="Y"><NumberField aria-label="Position Y" value={placedSel.y} step={GRID} unit="mm" onValueChange={(v) => v != null && place({ y: v })} /></FieldRow>
      <FieldRow label="Rotation"><span>{placedSel.rot}°</span></FieldRow>
      {partSel && <FieldRow label="Side"><span>{partSel.side === "bottom" ? "Bottom (mirrored)" : "Top"}</span></FieldRow>}
      <InspectorActions>
        <Button onClick={rotateSelected}><AetherIcon name="rotate" /> Rotate 90°</Button>
        {partSel && <Button onClick={flipSelected}><AetherIcon name="flip-horizontal" /> Flip side</Button>}
      </InspectorActions>
    </InspectorSection></Inspector>
  ) : <Inspector><InspectorSection title="Transform"><p className="io-wiring-help">Select a footprint or silkscreen text to set its position, rotation and side. R rotates and F flips on the board too.</p></InspectorSection></Inspector>;
  // Short tabs instead of one long scroll: the selection, the board, the rules.
  const properties = (
    <Inspector>
      {!zone && !text && (
        <InspectorSection title={selected && pcb.parts.some((p) => p.id === selected) ? pcb.parts.find((p) => p.id === selected)!.ref : "Nothing selected"}>
          <p className="io-wiring-help">{selected && pcb.parts.some((p) => p.id === selected)
            ? `${partBody(schematic, pcb.parts.find((p) => p.id === selected)!)?.footprint.name ?? ""} · ${pcb.parts.find((p) => p.id === selected)!.side === "bottom" ? "bottom side" : "top side"}. Drag to move, R rotates, F flips to the other side.`
            : "Select a footprint, pour or silkscreen text to edit it here. The board and design rules have their own tabs."}</p>
        </InspectorSection>
      )}
      {zone && (
        <InspectorSection title="Copper pour">
          <FieldRow label="Net">
            <SelectField aria-label="Pour net" value={zone.net ?? ""} options={[{ value: "", label: "No net" }, ...nets.map((n) => ({ value: n, label: n }))]}
              onChange={(e) => setZone({ net: e.target.value || undefined })} />
          </FieldRow>
          <SegmentedControl ariaLabel="Pour layer" value={zone.layer} options={[{ id: "F.Cu", label: "Top (F.Cu)" }, { id: "B.Cu", label: "Bottom (B.Cu)" }]} onChange={(id) => setZone({ layer: id as CopperLayer })} />
          <FieldRow label="Clearance"><NumberField aria-label="Pour clearance" value={zone.clearance ?? pcb.rules.clearance} min={pcb.rules.clearance} max={3} step={0.05} unit="mm" onValueChange={(v) => v && setZone({ clearance: v })} /></FieldRow>
          <Checkbox label="Thermal reliefs on through-hole pads" checked={zone.thermals !== false} onChange={(e) => setZone({ thermals: e.target.checked })} />
          <p className="io-wiring-help">Fills its area with {zone.net ?? "no net"}, keeping other nets' copper {zone.clearance ?? pcb.rules.clearance} mm away. Same-net SMD pads join solidly; vias you drop in the pour take its net (stitching).</p>
          <InspectorActions>
            <Button onClick={() => setZone({ points: [[0, 0], [pcb.board.w, 0], [pcb.board.w, pcb.board.h], [0, pcb.board.h]] })}><AetherIcon name="fit" /> Fill whole board</Button>
            <Button onClick={removeSelected}><AetherIcon name="delete" /> Delete pour</Button>
          </InspectorActions>
        </InspectorSection>
      )}
      {text && (
        <InspectorSection title="Silkscreen text">
          <FieldRow label="Text"><TextField aria-label="Silkscreen text" value={text.text} onChange={(e) => setText({ text: e.target.value })} /></FieldRow>
          <FieldRow label="Height"><NumberField aria-label="Text height" value={text.size} min={0.8} max={20} step={0.1} unit="mm" onValueChange={(v) => v && setText({ size: v })} /></FieldRow>
          <SegmentedControl ariaLabel="Text side" value={text.layer} options={[{ id: "F.SilkS", label: "Top" }, { id: "B.SilkS", label: "Bottom (mirrored)" }]} onChange={(id) => setText({ layer: id as SilkText["layer"] })} />
          <p className="io-wiring-help">Drag it on the board; R rotates. Prints in a vector stroke font ({silkWidth(text.size).toFixed(2)} mm lines), capitals only.</p>
          <InspectorActions><Button onClick={removeSelected}><AetherIcon name="delete" /> Delete text</Button></InspectorActions>
        </InspectorSection>
      )}
    </Inspector>
  );
  const boardPane = (
    <Inspector>
      <InspectorSection title="Board">
        <FieldRow label="Width"><NumberField aria-label="Board width" value={pcb.board.w} min={5} max={500} step={1} unit="mm" onValueChange={(v) => v && set({ board: { ...pcb.board, w: v } })} /></FieldRow>
        <FieldRow label="Height"><NumberField aria-label="Board height" value={pcb.board.h} min={5} max={500} step={1} unit="mm" onValueChange={(v) => v && set({ board: { ...pcb.board, h: v } })} /></FieldRow>
        <FieldRow label="Corner radius"><NumberField aria-label="Corner radius" value={pcb.board.radius} min={0} max={20} step={0.5} unit="mm" onValueChange={(v) => v != null && set({ board: { ...pcb.board, radius: v } })} /></FieldRow>
        <p className="io-wiring-help">Two copper layers (top and bottom), 1.6 mm FR-4 assumed. Outline import from Aether CAD is planned.</p>
      </InspectorSection>
      <InspectorSection title="Silkscreen">
        <Checkbox label="Print reference designators" checked={pcb.showRefs !== false} onChange={(e) => set({ showRefs: e.target.checked })} />
        <p className="io-wiring-help">Footprint outlines and designators print on the top silkscreen. Add your own text, logos-as-text or revision marks with Text.</p>
      </InspectorSection>
    </Inspector>
  );
  const rulesPane = (
    <Inspector>
      <InspectorSection title="Design rules">
        <FieldRow label="Track width"><NumberField aria-label="Track width" value={pcb.rules.track} min={0.1} max={5} step={0.05} unit="mm" onValueChange={(v) => v && set({ rules: { ...pcb.rules, track: v } })} /></FieldRow>
        <FieldRow label="Clearance"><NumberField aria-label="Clearance" value={pcb.rules.clearance} min={0.1} max={2} step={0.05} unit="mm" onValueChange={(v) => v && set({ rules: { ...pcb.rules, clearance: v } })} /></FieldRow>
        <FieldRow label="Via size"><NumberField aria-label="Via size" value={pcb.rules.viaSize} min={0.4} max={2} step={0.05} unit="mm" onValueChange={(v) => v && set({ rules: { ...pcb.rules, viaSize: v } })} /></FieldRow>
        <FieldRow label="Via drill"><NumberField aria-label="Via drill" value={pcb.rules.viaDrill} min={0.2} max={1.5} step={0.05} unit="mm" onValueChange={(v) => v && set({ rules: { ...pcb.rules, viaDrill: v } })} /></FieldRow>
      </InspectorSection>
      <InspectorSection title="Routing">
        <SegmentedControl ariaLabel="Active copper layer" value={layer} options={[{ id: "F.Cu", label: "Top (F.Cu)" }, { id: "B.Cu", label: "Bottom (B.Cu)" }]} onChange={(id) => setLayer(id as CopperLayer)} />
        <p className="io-wiring-help">Footprints come from each board's KiCad footprint name (set it in Components → Part data); boards without one get 0805 passives or header columns that follow their pinout.</p>
        <InspectorActions><Button onClick={sync}><AetherIcon name="refresh" /> Update from schematic</Button></InspectorActions>
      </InspectorSection>
    </Inspector>
  );

  const reports = (
    <div className="io-wiring-reports">
      <div className="io-bottom-tabs">
        {[["drc", `DRC (${violations.length})`], ["nets", `Unrouted (${rats.length})`], ...(review ? [["review", `Design review${review.count ? ` (${review.count})` : ""}`]] : [])].map(([id, label]) => (
          <Button key={id} aria-pressed={report === id} onClick={() => setReport(id)}>{label}</Button>
        ))}
        <span>Checked live as you place and route</span>
      </div>
      <div className="io-bottom-scroll">
        {report === "review" && review ? review.content : <ul className="io-wiring-findings">
          {report === "drc"
            ? (violations.length ? violations.map((v, i) => <Finding key={i} v={v} onSelect={() => setSelected(v.items[0] ?? null)} />)
              : <li data-level="ok"><AetherIcon name="status-ok" /><span>No DRC issues: clearances, board edge, track widths and connections all pass.</span></li>)
            : (rats.length ? rats.map((r, i) => <li key={i} data-level="info"><AetherIcon name="link" /><span>{r.net}: {r.a.ref}.{r.a.id} → {r.b.ref}.{r.b.id} ({Math.hypot(r.a.ax - r.b.ax, r.a.ay - r.b.ay).toFixed(1)} mm)</span></li>)
              : <li data-level="ok"><AetherIcon name="status-ok" /><span>Every net is routed.</span></li>)}
        </ul>}
      </div>
    </div>
  );
  return { canvas, objects, properties, boardPane, rulesPane, transformPane, reports, tools, viewTools, command };
}

function Finding({ v, onSelect }: { v: Violation; onSelect: () => void }) {
  return <li data-level={v.level === "error" ? "warning" : "info"}><AetherIcon name={v.level === "error" ? "status-error" : "info"} /><span>{v.message}</span>{v.items.length > 0 && <Button onClick={onSelect}>Select</Button>}</li>;
}

/** 0°, 45° or 90° from the last point, like a PCB router's default. */
function constrain(from: [number, number], to: [number, number]): [number, number] {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(dx, dy);
  const diag = Math.abs(Math.cos(angle)) > 0.1 && Math.abs(Math.sin(angle)) > 0.1;
  const step = diag ? len * Math.SQRT1_2 : len;
  return diag ? [from[0] + Math.sign(dx) * snapMM(step), from[1] + Math.sign(dy) * snapMM(step)] : [from[0] + snapMM(len * Math.cos(angle)), from[1] + snapMM(len * Math.sin(angle))];
}

function KnockoutShape({ k }: { k: Knockout }) {
  if (k.kind === "circle") return <circle cx={k.x} cy={k.y} r={k.d / 2} fill="black" />;
  if (k.kind === "path") return <polyline points={k.points.map((p) => p.join(",")).join(" ")} fill="none" stroke="black" strokeWidth={k.width} />;
  const p = k.pad, w = p.aw + 2 * k.grow, h = p.ah + 2 * k.grow;
  return p.shape === "circle" ? <circle cx={p.ax} cy={p.ay} r={w / 2} fill="black" />
    : <rect x={p.ax - w / 2} y={p.ay - h / 2} width={w} height={h} rx={p.shape === "oval" ? Math.min(w, h) / 2 : 0} fill="black" />;
}

/** A pour drawn exactly as the Gerber will be: fill, knockouts, spokes, other nets cleared again. */
function PourShape({ z, pcb, pads, ext, color, selected }: { z: Zone; pcb: Pcb; pads: PlacedPad[]; ext: { x: number; y: number; w: number; h: number }; color: string; selected: boolean }) {
  const f = zoneFill(pcb, pads, z);
  if (!f.outline.length) return null;
  const pts = f.outline.map((p) => p.join(",")).join(" ");
  const mask = (id: string, ks: Knockout[]) => (
    <mask id={id} maskUnits="userSpaceOnUse" x={ext.x} y={ext.y} width={ext.w} height={ext.h}>
      <rect x={ext.x} y={ext.y} width={ext.w} height={ext.h} fill="white" />
      {ks.map((k, i) => <KnockoutShape key={i} k={k} />)}
    </mask>
  );
  return (
    <g data-zone={z.id} style={{ cursor: "pointer" }}>
      <defs>{mask(`pour-all-${z.id}`, f.knockouts)}{mask(`pour-other-${z.id}`, f.knockouts.filter((k) => !k.mine))}</defs>
      <g mask={`url(#pour-other-${z.id})`} opacity={0.42}>
        <polygon points={pts} fill={color} mask={`url(#pour-all-${z.id})`} />
        {f.spokes.map((sp, i) => <polyline key={i} points={sp.points.map((p) => p.join(",")).join(" ")} stroke={color} strokeWidth={sp.width} strokeLinecap="butt" />)}
      </g>
      <polygon points={pts} fill="none" stroke={selected ? COLORS.select : color} strokeWidth={selected ? 0.25 : 0.1} strokeDasharray={selected ? undefined : "0.6 0.4"} />
    </g>
  );
}

function PcbCanvas({ pcb, schematic, pads, rats, violations, mode, layer, selected, onSelect, onChange, onLayer, onRotate, onFlip, onDelete, fitSignal, onPour, onText }: {
  pcb: Pcb; schematic: Diagram; pads: PlacedPad[]; rats: ReturnType<typeof ratsnest>; violations: Violation[]; mode: Mode; layer: CopperLayer;
  selected: string | null; onSelect: (id: string | null) => void; onChange: (p: Pcb) => void; onLayer: (l: CopperLayer) => void; onRotate: () => void; onFlip: () => void; onDelete: () => void; fitSignal: number;
  onPour: (a: [number, number], b: [number, number]) => void; onText: (at: [number, number]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 40, y: 40, zoom: 1 });
  const [drag, setDrag] = useState<{ kind: "pan"; sx: number; sy: number; ox: number; oy: number }
    | { kind: "part" | "text"; id: string; start: [number, number]; ox: number; oy: number; dx: number; dy: number }
    | { kind: "pour"; start: [number, number]; end: [number, number] } | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const bodies = pcb.parts.map((p) => ({ p, b: partBody(schematic, p) }));
  // The drawing covers the board and anything waiting beside it.
  const ext = useMemo(() => {
    let x1 = -5, y1 = -5, x2 = pcb.board.w + 5, y2 = pcb.board.h + 5;
    for (const { b } of bodies) if (b) { x1 = Math.min(x1, b.x - 3); y1 = Math.min(y1, b.y - 3); x2 = Math.max(x2, b.x + b.w + 3); y2 = Math.max(y2, b.y + b.h + 6); }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }, [pcb, schematic]); // eslint-disable-line react-hooks/exhaustive-deps

  const doFit = () => {
    const el = host.current;
    if (!el) return;
    const css = getComputedStyle(el);
    const inset = (s: string) => parseFloat(css.getPropertyValue(`--aui-workspace-inset-${s}`)) || 0;
    const l = inset("left"), r = inset("right"), t = Math.max(inset("top"), parseFloat(css.getPropertyValue("--aui-studio-header-height")) || 0) + 30, b = 30;
    const w = Math.max(200, el.clientWidth - l - r), h = Math.max(150, el.clientHeight - t - b);
    const zoom = Math.min(w / (ext.w * PX), h / (ext.h * PX)) * 0.95;
    setView({ zoom, x: l + (w - ext.w * PX * zoom) / 2 - ext.x * PX * zoom, y: t + (h - ext.h * PX * zoom) / 2 - ext.y * PX * zoom });
  };
  useEffect(() => { doFit(); const id = requestAnimationFrame(() => requestAnimationFrame(doFit)); return () => cancelAnimationFrame(id); }, [fitSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        if (!(e.ctrlKey || e.metaKey)) return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        const zoom = Math.min(20, Math.max(0.1, v.zoom * Math.exp(-e.deltaY * 0.0022)));
        const px = e.clientX - r.left, py = e.clientY - r.top;
        return { zoom, x: px - ((px - v.x) / v.zoom) * zoom, y: py - ((py - v.y) / v.zoom) * zoom };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const mm = (cx: number, cy: number): [number, number] => {
    const r = host.current!.getBoundingClientRect();
    return [(cx - r.left - view.x) / view.zoom / PX, (cy - r.top - view.y) / view.zoom / PX];
  };
  const hit = (t: EventTarget | null) => {
    const el = t as Element;
    const pad = el.closest?.("[data-pad]")?.getAttribute("data-pad");
    if (pad) return { kind: "pad" as const, i: Number(pad) };
    const part = el.closest?.("[data-part]")?.getAttribute("data-part");
    if (part) return { kind: "part" as const, id: part };
    const text = el.closest?.("[data-text]")?.getAttribute("data-text");
    if (text) return { kind: "text" as const, id: text };
    const track = el.closest?.("[data-track]")?.getAttribute("data-track");
    if (track) return { kind: "track" as const, id: track };
    const via = el.closest?.("[data-via]")?.getAttribute("data-via");
    if (via) return { kind: "via" as const, id: via };
    const zone = el.closest?.("[data-zone]")?.getAttribute("data-zone");
    if (zone) return { kind: "zone" as const, id: zone };
    return null;
  };

  const finishRoute = (r: Route | null, end?: [number, number]) => {
    if (!r) return;
    const pts = [...r.points];
    if (end) {
      // Square the last bend onto the pad so the final run stays straight.
      const prev = pts.at(-1)!, before = pts.at(-2);
      if (before && !r.vias.some((v) => v.x === prev[0] && v.y === prev[1])) {
        if (before[1] === prev[1]) pts[pts.length - 1] = [end[0], prev[1]]; // horizontal run: bend under the pad
        else if (before[0] === prev[0]) pts[pts.length - 1] = [prev[0], end[1]]; // vertical run: bend level with it
      }
      pts.push(end);
    }
    // Split at vias: each run sits on the layer it was drawn on.
    const tracks: Track[] = [];
    let run: [number, number][] = [pts[0]], runLayer: CopperLayer = r.layer; // the layer the route started on; each via flips it
    for (let i = 1; i < pts.length; i++) {
      run.push(pts[i]);
      if (r.vias.some((v) => v.x === pts[i][0] && v.y === pts[i][1])) {
        if (run.length > 1) tracks.push({ id: pcbId("t"), net: r.net, layer: runLayer, width: pcb.rules.track, points: run });
        run = [pts[i]]; runLayer = runLayer === "F.Cu" ? "B.Cu" : "F.Cu";
      }
    }
    if (run.length > 1) tracks.push({ id: pcbId("t"), net: r.net, layer: runLayer, width: pcb.rules.track, points: run });
    const vias = r.vias.map((v) => ({ id: pcbId("v"), net: r.net, x: v.x, y: v.y, size: pcb.rules.viaSize, drill: pcb.rules.viaDrill }));
    if (tracks.length || vias.length) onChange({ ...pcb, tracks: [...pcb.tracks, ...tracks], vias: [...pcb.vias, ...vias] });
    setRoute(null);
  };

  const down = (e: ReactPointerEvent) => {
    host.current!.focus();
    const at = mm(e.clientX, e.clientY);
    const h = e.button === 1 ? null : hit(e.target);
    if (mode === "route") {
      if (h?.kind === "pad") {
        const p = pads[h.i];
        // A route starts on the pad's own layer (SMD pads exist on one side only).
        if (!route) { const start = p.tht ? layer : p.layer; if (start !== layer) onLayer(start); setRoute({ net: p.net, layer: start, points: [[p.ax, p.ay]], vias: [] }); return; }
        finishRoute(route, [p.ax, p.ay]); return;
      }
      if (route) { const next = constrain(route.points.at(-1)!, at); setRoute({ ...route, points: [...route.points, next] }); return; }
    }
    if (mode === "via" && (!h || h.kind === "zone")) {
      const [x, y] = [snapMM(at[0]), snapMM(at[1])];
      onChange({ ...pcb, vias: [...pcb.vias, { id: pcbId("v"), net: zoneNetAt(pcb, x, y), x, y, size: pcb.rules.viaSize, drill: pcb.rules.viaDrill }] });
      return;
    }
    if (mode === "pour" && e.button === 0) { (e.currentTarget as Element).setPointerCapture(e.pointerId); setDrag({ kind: "pour", start: at, end: at }); return; }
    if (mode === "text" && e.button === 0) { onText(at); return; }
    if (h?.kind === "text") {
      const t = pcb.texts!.find((x) => x.id === h.id)!;
      onSelect(h.id);
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      setDrag({ kind: "text", id: h.id, start: at, ox: t.x, oy: t.y, dx: 0, dy: 0 });
      return;
    }
    if (h?.kind === "part" || (h?.kind === "pad" && mode === "select")) {
      const id = h.kind === "part" ? h.id : pads[h.i].part;
      const p = pcb.parts.find((x) => x.id === id)!;
      onSelect(id);
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      setDrag({ kind: "part", id, start: at, ox: p.x, oy: p.y, dx: 0, dy: 0 });
      return;
    }
    if (h?.kind === "track" || h?.kind === "via" || h?.kind === "zone") { onSelect(h.id); return; }
    onSelect(null);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({ kind: "pan", sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y });
  };
  const move = (e: ReactPointerEvent) => {
    if (route) { setRoute({ ...route, cursor: constrain(route.points.at(-1)!, mm(e.clientX, e.clientY)) }); return; }
    if (!drag) return;
    if (drag.kind === "pan") { setView((v) => ({ ...v, x: drag.ox + e.clientX - drag.sx, y: drag.oy + e.clientY - drag.sy })); return; }
    const at = mm(e.clientX, e.clientY);
    if (drag.kind === "pour") { setDrag({ ...drag, end: at }); return; }
    setDrag({ ...drag, dx: at[0] - drag.start[0], dy: at[1] - drag.start[1] });
  };
  const up = () => {
    if (drag?.kind === "pour") onPour(drag.start, drag.end);
    else if ((drag?.kind === "part" || drag?.kind === "text") && Math.hypot(drag.dx, drag.dy) > 0.2) {
      const moved = <T extends { id: string; x: number; y: number }>(p: T) => (p.id === drag.id ? { ...p, x: snapMM(drag.ox + drag.dx), y: snapMM(drag.oy + drag.dy) } : p);
      onChange(drag.kind === "part" ? { ...pcb, parts: pcb.parts.map(moved) } : { ...pcb, texts: pcb.texts?.map(moved) });
    }
    setDrag(null);
  };
  const key = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if (e.key === "Escape") { if (route && route.points.length > 1) finishRoute(route); else setRoute(null); }
    else if ((e.key === "v" || e.key === "V") && route) {
      const last = route.cursor ?? route.points.at(-1)!;
      setRoute({ ...route, points: route.cursor ? [...route.points, last] : route.points, vias: [...route.vias, { x: last[0], y: last[1] }], layer: route.layer, cursor: undefined });
      onLayer(layer === "F.Cu" ? "B.Cu" : "F.Cu");
    }
    else if (e.key === "l" || e.key === "L") onLayer(layer === "F.Cu" ? "B.Cu" : "F.Cu");
    else if (e.key === "r" || e.key === "R") onRotate();
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); onDelete(); }
    else if (e.key === "f" || e.key === "F") onFlip(); // KiCad's flip key; Fit is in the view tray
  };

  // Parts being dragged draw at their preview position.
  const moved = <T extends { id: string; x: number; y: number }>(p: T) => (drag && (drag.kind === "part" || drag.kind === "text") && p.id === drag.id ? { ...p, x: snapMM(drag.ox + drag.dx), y: snapMM(drag.oy + drag.dy) } : p);
  const shown = drag?.kind === "part" ? { ...pcb, parts: pcb.parts.map(moved) } : drag?.kind === "text" ? { ...pcb, texts: pcb.texts?.map(moved) } : pcb;
  const shownPads = drag?.kind === "part" ? placedPads(shown, schematic) : pads;
  const dim = (l: CopperLayer) => (l === layer ? 1 : 0.45);
  const { w, h, radius } = pcb.board;
  return (
    <div className="io-pcb" style={{ background: COLORS.bg }}>
      <div ref={host} className="io-wiring-host" tabIndex={0} aria-label="PCB layout. Drag footprints to place them; choose Route to draw tracks."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onKeyDown={key} onDoubleClick={() => route && finishRoute(route)}
        data-dragging={drag?.kind} style={{ cursor: mode === "route" || mode === "pour" ? "crosshair" : mode === "via" ? "cell" : mode === "text" ? "text" : undefined }}>
        <div className="io-wiring-sheet" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          <svg width={(ext.x + ext.w) * PX} height={(ext.y + ext.h) * PX} viewBox={`0 0 ${(ext.x + ext.w) * PX} ${(ext.y + ext.h) * PX}`} style={{ overflow: "visible", display: "block" }}>
            <g transform={`scale(${PX})`} strokeLinecap="round" strokeLinejoin="round">
              <rect x={0} y={0} width={w} height={h} rx={radius} fill={COLORS.board} stroke={COLORS.edge} strokeWidth={0.15} />
              {(["B.Cu", "F.Cu"] as CopperLayer[]).map((l) => (
                <g key={l} opacity={dim(l)}>
                  {(shown.zones ?? []).filter((z) => z.layer === l).map((z) => <PourShape key={z.id} z={z} pcb={shown} pads={shownPads} ext={ext} color={l === "F.Cu" ? COLORS.fcu : COLORS.bcu} selected={selected === z.id} />)}
                </g>
              ))}
              {/* Bodies and silkscreen sit under the copper so pads stay clickable. */}
              {shown.parts.map((p) => {
                const b = partBody(schematic, p);
                if (!b) return null;
                return (
                  <g key={p.id} data-part={p.id} style={{ cursor: "move" }}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" stroke={selected === p.id ? COLORS.select : COLORS.silk} strokeWidth={selected === p.id ? 0.25 : 0.15}
                      strokeDasharray={p.side === "bottom" ? "0.6 0.4" : undefined} opacity={p.side === "bottom" ? 0.6 : 1} />
                  </g>
                );
              })}
              {(["B.Cu", "F.Cu"] as CopperLayer[]).map((l) => (
                <g key={l} opacity={dim(l)}>
                  {shown.tracks.filter((t) => t.layer === l).map((t) => (
                    <polyline key={t.id} data-track={t.id} points={t.points.map((p) => p.join(",")).join(" ")} fill="none"
                      stroke={selected === t.id ? COLORS.select : l === "F.Cu" ? COLORS.fcu : COLORS.bcu} strokeWidth={t.width} style={{ cursor: "pointer" }} />
                  ))}
                </g>
              ))}
              {shownPads.map((p, i) => (
                <g key={i} data-pad={i} style={{ cursor: mode === "route" ? "crosshair" : "move" }}>
                  {p.shape === "circle"
                    ? <circle cx={p.ax} cy={p.ay} r={p.aw / 2} fill={COLORS.pad} opacity={padOn(p, layer) ? 1 : 0.5} />
                    : <rect x={p.ax - p.aw / 2} y={p.ay - p.ah / 2} width={p.aw} height={p.ah} rx={p.shape === "oval" ? Math.min(p.aw, p.ah) / 2 : 0.05} fill={COLORS.pad} opacity={padOn(p, layer) ? 1 : 0.5} />}
                  {p.drill && <circle cx={p.ax} cy={p.ay} r={p.drill / 2} fill={COLORS.bg} />}
                  <title>{`${p.ref} pad ${p.id}${p.net ? ` · ${p.net}` : ""}`}</title>
                </g>
              ))}
              {shown.vias.map((v) => (
                <g key={v.id} data-via={v.id} style={{ cursor: "pointer" }}>
                  <circle cx={v.x} cy={v.y} r={v.size / 2} fill={selected === v.id ? COLORS.select : COLORS.via} />
                  <circle cx={v.x} cy={v.y} r={v.drill / 2} fill={COLORS.bg} />
                </g>
              ))}
              {silkItems(shown, schematic).map((t) => {
                const strokes = textStrokes(t), xs = strokes.flat().map((p) => p[0]), ys = strokes.flat().map((p) => p[1]);
                const on = selected === t.id, bottom = t.layer === "B.SilkS";
                return (
                  <g key={t.id} data-text={t.ref ? undefined : t.id} pointerEvents={t.ref ? "none" : undefined} style={{ cursor: "move" }} opacity={bottom ? 0.55 : 1}>
                    {!t.ref && xs.length > 0 && <rect x={Math.min(...xs) - 0.3} y={Math.min(...ys) - 0.3} width={Math.max(...xs) - Math.min(...xs) + 0.6} height={Math.max(...ys) - Math.min(...ys) + 0.6} fill="transparent" stroke={on ? COLORS.select : "none"} strokeWidth={0.1} />}
                    {strokes.map((st, i) => <polyline key={i} points={st.map((p) => p.join(",")).join(" ")} fill="none" stroke={COLORS.silk} strokeWidth={silkWidth(t.size)} />)}
                  </g>
                );
              })}
              <g pointerEvents="none">
              {drag?.kind === "pour" && (
                <rect x={Math.min(drag.start[0], drag.end[0])} y={Math.min(drag.start[1], drag.end[1])} width={Math.abs(drag.end[0] - drag.start[0])} height={Math.abs(drag.end[1] - drag.start[1])}
                  fill={layer === "F.Cu" ? COLORS.fcu : COLORS.bcu} fillOpacity={0.2} stroke={COLORS.select} strokeWidth={0.12} strokeDasharray="0.5 0.3" />
              )}
              {rats.map((r, i) => <line key={i} x1={r.a.ax} y1={r.a.ay} x2={r.b.ax} y2={r.b.ay} stroke={COLORS.rats} strokeWidth={0.06} opacity={0.75} />)}
              {violations.filter((v) => v.at).map((v, i) => <circle key={i} cx={v.at![0]} cy={v.at![1]} r={0.9} fill="none" stroke={COLORS.drc} strokeWidth={0.12}><title>{v.message}</title></circle>)}
              {route && (
                <polyline points={[...route.points, ...(route.cursor ? [route.cursor] : [])].map((p) => p.join(",")).join(" ")} fill="none"
                  stroke={layer === "F.Cu" ? COLORS.fcu : COLORS.bcu} strokeWidth={pcb.rules.track} strokeDasharray="0.4 0.25" />
              )}
              {route?.vias.map((v, i) => <circle key={i} cx={v.x} cy={v.y} r={pcb.rules.viaSize / 2} fill={COLORS.via} />)}
              </g>
            </g>
          </svg>
        </div>
      </div>
      <div className="io-wiring-hud io-wiring-hud-top">
        <span className="io-wiring-badge">{w} × {h} mm · 2 layers · active {layer === "F.Cu" ? "top" : "bottom"}</span>
        <span className="io-wiring-legend" aria-hidden>
          <span><i style={{ background: COLORS.fcu }} />Top copper</span><span><i style={{ background: COLORS.bcu }} />Bottom copper</span>
          <span><i style={{ background: COLORS.pad }} />Pads</span><span><i style={{ background: COLORS.rats }} />Ratsnest</span>
          <span className="io-wiring-legend-note">grid {GRID} mm</span>
        </span>
        <span className="io-wiring-badge" data-tone={violations.length ? "warn" : "ok"}>{violations.length ? `${violations.length} DRC error${violations.length === 1 ? "" : "s"}` : `${rats.length} unrouted`}</span>
      </div>
    </div>
  );
}
