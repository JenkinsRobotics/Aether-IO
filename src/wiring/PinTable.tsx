// Editable IO list. Each row is one pin; the board on the sheet re-lays itself out from it.
import { useState } from "react";
import { AetherIcon, Button } from "@aether/ui";
import { PIN_DIRS, TAGS, freshPinId, inferType, type PinDir, type PinRow, type PinType, type Side } from "./model";

const SIDES: { id: Side; label: string }[] = [
  { id: "left", label: "Left" }, { id: "right", label: "Right" }, { id: "top", label: "Top" }, { id: "bottom", label: "Bottom" },
];

export function PinTable({ rows, onChange, compact = false, connected }: {
  rows: PinRow[]; onChange: (rows: PinRow[]) => void; compact?: boolean;
  /** Pin ids that have wires: deleting one warns that its wires go too. */
  connected?: ReadonlySet<string>;
}) {
  const [count, setCount] = useState(8);
  const [side, setSide] = useState<Side>("right");
  const [prefix, setPrefix] = useState("IO");
  const set = (i: number, patch: Partial<PinRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const addMany = () => {
    const n = Math.max(1, Math.min(64, count));
    const used = rows.map((r) => Number(r.number)).filter(Number.isFinite);
    const start = (used.length ? Math.max(...used) : 0) + 1;
    onChange([...rows, ...Array.from({ length: n }, (_, k) => ({ id: freshPinId(), number: String(start + k), label: `${prefix.trim() || "IO"} ${k + 1}`, side }))]);
  };
  const pins = rows.filter((r) => r.label.trim()).length;
  return (
    <div className="io-pin-table" data-compact={compact || undefined}>
      <table>
        <thead>
          <tr><th>#</th><th>Label</th><th>Side</th><th>Type</th>{!compact && <><th>Dir</th><th>Volts</th></>}<th aria-label="Row actions" /></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const auto = inferType(r.label);
            const color = TAGS.find((t) => t.id === (r.type ?? auto))?.color;
            return (
              <tr key={r.id} data-spacer={!r.label.trim() || undefined}>
                <td><input aria-label={`Pin ${i + 1} number`} value={r.number ?? ""} placeholder="—" onChange={(e) => set(i, { number: e.target.value || undefined })} /></td>
                <td><input aria-label={`Pin ${i + 1} label`} value={r.label} placeholder="(gap)" onChange={(e) => set(i, { label: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    const n = Number(r.number);
                    const next = [...rows];
                    next.splice(i + 1, 0, { id: freshPinId(), number: Number.isFinite(n) && r.number ? String(n + 1) : undefined, label: "", side: r.side });
                    onChange(next);
                    requestAnimationFrame(() => (document.querySelector(`[aria-label="Pin ${i + 2} label"]`) as HTMLInputElement | null)?.focus());
                  }} /></td>
                <td>
                  <select aria-label={`Pin ${i + 1} side`} value={r.side} onChange={(e) => set(i, { side: e.target.value as Side })}>
                    {SIDES.map((s) => <option key={s.id} value={s.id}>{compact ? s.label[0] : s.label}</option>)}
                  </select>
                </td>
                <td>
                  <span className="io-pin-type">
                    <i style={{ background: color ?? "transparent" }} />
                    <select aria-label={`Pin ${i + 1} type`} value={r.type ?? ""} onChange={(e) => set(i, { type: (e.target.value || undefined) as PinType | undefined })}>
                      <option value="">{compact ? "Auto" : `Auto (${auto ? TAGS.find((t) => t.id === auto)?.label ?? auto : "passive"})`}</option>
                      {TAGS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </span>
                </td>
                {!compact && <td>
                  <select aria-label={`Pin ${i + 1} direction`} value={r.dir ?? ""} onChange={(e) => set(i, { dir: (e.target.value || undefined) as PinDir | undefined })}>
                    <option value="">—</option>
                    {PIN_DIRS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                </td>}
                {!compact && <td><input aria-label={`Pin ${i + 1} voltage`} value={r.voltage ?? ""} placeholder="e.g. 5V" onChange={(e) => set(i, { voltage: e.target.value || undefined })} /></td>}
                <td className="io-pin-actions">
                  {!compact && <>
                    <button type="button" aria-label={`Move pin ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><AetherIcon name="chevron-up" /></button>
                    <button type="button" aria-label={`Move pin ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><AetherIcon name="chevron-down" /></button>
                  </>}
                  <button type="button" aria-label={`Delete pin ${i + 1}`} title={connected?.has(r.id) ? "Wired — deleting removes its wires" : "Delete pin"}
                    data-wired={connected?.has(r.id) || undefined} onClick={() => onChange(rows.filter((_, j) => j !== i))}><AetherIcon name="close" /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="io-pin-add">
        <Button onClick={() => onChange([...rows, { id: freshPinId(), label: `Pin ${pins + 1}`, side: rows.at(-1)?.side ?? "left" }])}><AetherIcon name="plus" /> Pin</Button>
        <span>
          Add <input aria-label="How many pins to add" type="number" min={1} max={64} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          <input aria-label="Label prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          on <select aria-label="Side for new pins" value={side} onChange={(e) => setSide(e.target.value as Side)}>{SIDES.map((s) => <option key={s.id} value={s.id}>{s.label.toLowerCase()}</option>)}</select>
          <Button onClick={addMany}>Add</Button>
        </span>
      </div>
      <p className="io-wiring-help">{pins} pins · Enter adds a row below · an empty label leaves a gap so pins match the real header.</p>
    </div>
  );
}
