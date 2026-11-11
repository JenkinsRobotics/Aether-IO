// Built-in Gerber viewer: shows fabrication files the way a board house reads them, layer by
// layer, including clear polarity (pour knockouts) and drill holes.
import { useMemo, useState } from "react";
import { AetherIcon, Button, Checkbox } from "@aether/ui";
import type { GerberLayer, LayerRole } from "./gerber";

const LOOK: Record<LayerRole, { color: string; opacity: number; label: string; order: number }> = {
  "B.Cu": { color: "#4a86d6", opacity: 0.85, label: "Bottom copper", order: 1 },
  "B.Mask": { color: "#2e7d4f", opacity: 0.35, label: "Bottom mask openings", order: 2 },
  "B.Silk": { color: "#c9c4a3", opacity: 0.8, label: "Bottom silkscreen", order: 3 },
  "F.Cu": { color: "#d64545", opacity: 0.85, label: "Top copper", order: 4 },
  "F.Mask": { color: "#3fbf8a", opacity: 0.35, label: "Top mask openings", order: 5 },
  "F.Silk": { color: "#f1eedc", opacity: 0.95, label: "Top silkscreen", order: 6 },
  Edge: { color: "#e2cf5a", opacity: 1, label: "Board outline", order: 7 },
  Drill: { color: "#0c1118", opacity: 1, label: "Drill holes", order: 8 },
  Other: { color: "#b9bec6", opacity: 0.7, label: "Other", order: 0 },
};

/** One layer: dark shapes, each run of clear shapes masking out everything drawn before it. */
function Layer({ layer, id, box }: { layer: GerberLayer; id: string; box: { x: number; y: number; w: number; h: number } }) {
  const look = LOOK[layer.role];
  let content: React.ReactNode[] = [], masks: React.ReactNode[] = [], k = 0;
  const shape = (op: GerberLayer["ops"][number], fill: string, key: number) => op.kind === "fill"
    ? <path key={key} d={op.d} fill={fill} />
    : <path key={key} d={op.d} fill="none" stroke={fill} strokeWidth={op.width} strokeLinecap="round" strokeLinejoin="round" />;
  for (let i = 0; i < layer.ops.length; i++) {
    const op = layer.ops[i];
    if (op.polarity === "dark") { content.push(shape(op, look.color, i)); continue; }
    const clear: React.ReactNode[] = [];
    while (i < layer.ops.length && layer.ops[i].polarity === "clear") clear.push(shape(layer.ops[i], "black", i++));
    i--;
    const mid = `${id}-c${k++}`;
    masks.push(<mask key={mid} id={mid} maskUnits="userSpaceOnUse" x={box.x} y={box.y} width={box.w} height={box.h}><rect x={box.x} y={box.y} width={box.w} height={box.h} fill="white" />{clear}</mask>);
    content = [<g key={mid} mask={`url(#${mid})`}>{content}</g>];
  }
  return (
    <g opacity={look.opacity}>
      <defs>{masks}</defs>
      {content}
      {layer.holes.map((h, i) => <circle key={i} cx={h.x} cy={h.y} r={h.d / 2} fill={look.color} stroke="#e8eef6" strokeWidth={0.05} />)}
    </g>
  );
}

export function GerberViewer({ layers, title, onClose }: { layers: GerberLayer[]; title: string; onClose: () => void }) {
  const sorted = useMemo(() => [...layers].sort((a, b) => LOOK[a.role].order - LOOK[b.role].order), [layers]);
  const [hidden, setHidden] = useState<Set<string>>(new Set(layers.filter((l) => l.role.startsWith("B.")).map((l) => l.name)));
  const box = useMemo(() => {
    const bs = layers.map((l) => l.bounds).filter((b) => Number.isFinite(b.x1));
    const x1 = Math.min(...bs.map((b) => b.x1)), y1 = Math.min(...bs.map((b) => b.y1)), x2 = Math.max(...bs.map((b) => b.x2)), y2 = Math.max(...bs.map((b) => b.y2));
    const m = Math.max(2, (x2 - x1) * 0.04);
    return { x: x1 - m, y: y1 - m, w: x2 - x1 + 2 * m, h: y2 - y1 + 2 * m };
  }, [layers]);
  const warnings = [...new Set(layers.flatMap((l) => l.warnings))];
  return (
    <div className="io-gerber" role="dialog" aria-label="Gerber viewer">
      <div className="io-gerber-side">
        <div className="io-gerber-head"><strong>{title}</strong><Button onClick={onClose}><AetherIcon name="close" /> Close</Button></div>
        <p className="io-wiring-help">What a board house reads from these files: Gerber X2 layers and the Excellon drill file, drawn from the files themselves.</p>
        {sorted.map((l) => (
          <Checkbox key={l.name} label={`${LOOK[l.role].label} · ${l.name}${l.holes.length ? ` (${l.holes.length} holes)` : ""}`} checked={!hidden.has(l.name)}
            onChange={(e) => setHidden((h) => { const n = new Set(h); if (e.target.checked) n.delete(l.name); else n.add(l.name); return n; })} />
        ))}
        {warnings.map((w) => <p key={w} className="io-wiring-help">⚠ {w}</p>)}
        <p className="io-wiring-help">{box.w.toFixed(1)} × {box.h.toFixed(1)} mm drawing area. Bottom layers start hidden; turn them on to check the other side.</p>
      </div>
      <svg className="io-gerber-view" viewBox={`${box.x} ${-(box.y + box.h)} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet">
        <rect x={box.x} y={-(box.y + box.h)} width={box.w} height={box.h} fill="#0c1118" />
        <g transform="scale(1 -1)">
          {sorted.filter((l) => !hidden.has(l.name)).map((l, i) => <Layer key={l.name} id={`gl${i}`} layer={l} box={box} />)}
        </g>
      </svg>
    </div>
  );
}
