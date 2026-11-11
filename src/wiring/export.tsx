import { renderToStaticMarkup } from "react-dom/server";
import { DiagramSvg, theme as themeById } from "./DiagramSvg";
import { SHEETS, wireListCSV, type Diagram } from "./model";

/** Exports always draw on paper unless asked otherwise, so prints stay clean black-on-white vectors. */
export function diagramSVG(d: Diagram, themeId = "paper") {
  const s = SHEETS[d.sheet.size];
  const markup = renderToStaticMarkup(<DiagramSvg diagram={d} theme={themeById(themeId)} width={s.w} height={s.h} />);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`;
}

export function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const base = (d: Diagram, fallback: string) => (d.sheet.title.drawing || d.sheet.title.title || fallback).replace(/[\\/:*?"<>|]+/g, "-");

export const exportSVG = (d: Diagram, name: string, themeId?: string) => save(`${base(d, name)}.svg`, "image/svg+xml", diagramSVG(d, themeId));
export const exportWireList = (d: Diagram, name: string) => save(`${base(d, name)} wire list.csv`, "text/csv", wireListCSV(d));

/** Print through the browser's own dialog: "Save as PDF" keeps every line as a vector. */
export function printPDF(d: Diagram, name: string) {
  const s = SHEETS[d.sheet.size];
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><title>${escapeHTML(base(d, name))}</title><style>@page{size:${s.w / 96}in ${s.h / 96}in;margin:0}html,body{margin:0}svg{width:${s.w / 96}in;height:${s.h / 96}in;display:block}</style>${diagramSVG(d).replace(/^<\?xml[^>]*>\n/, "")}`);
  doc.close();
  const go = () => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 60_000); };
  if (doc.readyState === "complete") setTimeout(go, 50); else frame.onload = go;
}
const escapeHTML = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
