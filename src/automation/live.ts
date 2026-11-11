// The open editor as an agent host: catalog commands become provider tools (aether_io_*), each
// call is validated, run against the current document and committed as one ordinary undo step.
import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { AgentInteraction, AgentTool } from "@aether/ui/AgentServices";
import type { Project } from "../model";
import { ioCommands, runDocumentCommand } from "./commands";

export interface IOAgentState {
  contextKey: string; project: Project; writable: boolean;
  canUndo: boolean; canRedo: boolean;
  commit: (next: Project) => void; undo: () => void; redo: () => void;
}

const toolName = (id: string) => "aether_" + id.replaceAll(".", "_");
const empty = { type: "object", properties: {}, required: [], additionalProperties: false };
export const ioAgentTools: AgentTool[] = [
  ...ioCommands.map((c) => ({ name: toolName(c.id), description: c.writes ? `${c.description}` : c.description, inputSchema: c.inputSchema })),
  { name: "aether_io_undo", description: "Undo the most recent change in the open document, including manual edits.", inputSchema: empty },
  { name: "aether_io_redo", description: "Redo the most recently undone change.", inputSchema: empty },
];
/** Ask and Plan modes may only use commands the catalog marks read-only. */
export const ioReadOnlyTools = ioCommands.filter((c) => !c.writes).map((c) => toolName(c.id));

/** Keep replies under the host's receipt limit; never truncate silently. */
function bounded<T>(value: T): T {
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > 28000) throw Error("This reply is too large. Use a smaller limit or a narrower section.");
  return value;
}

export async function executeIOTool(current: () => IOAgentState, contextKey: string, name: string, args: Record<string, unknown>, signal: AbortSignal) {
  signal.throwIfAborted();
  const state = current();
  if (state.contextKey !== contextKey) throw Error("A different document is open now. Inspect it first.");
  if (name === "aether_io_undo" || name === "aether_io_redo") {
    const undo = name === "aether_io_undo";
    if (!state.writable) throw Error("This document is read-only.");
    if (!(undo ? state.canUndo : state.canRedo)) throw Error(`Nothing to ${undo ? "undo" : "redo"}.`);
    (undo ? state.undo : state.redo)();
    return { changed: true };
  }
  const command = ioCommands.find((c) => toolName(c.id) === name);
  if (!command) throw Error("Unknown Aether IO tool.");
  if (command.writes && !state.writable) throw Error("This document is read-only.");
  const r = runDocumentCommand(command.id, state.project, args);
  if (!r.document) return bounded(r.result);
  const reply = bounded(r.result);
  signal.throwIfAborted();
  // Recheck right before committing: a manual edit in between wins, and the agent is told to look again.
  if (current().project !== state.project || current().contextKey !== contextKey) throw Error("The document changed while preparing this edit. Inspect again.");
  state.commit(r.document);
  return reply;
}

export function useIOAgent(state: IOAgentState): AgentInteraction {
  const live = useRef(state);
  useLayoutEffect(() => { live.current = state; }, [state]);
  const current = () => ({ ...live.current,
    commit: (next: Project) => flushSync(() => live.current.commit(next)),
    undo: () => flushSync(() => live.current.undo()), redo: () => flushSync(() => live.current.redo()) });
  return { contextKey: state.contextKey, tools: ioAgentTools, readOnlyTools: ioReadOnlyTools,
    execute: (call, signal) => executeIOTool(current, state.contextKey, call.name, call.arguments, signal) };
}

/** What the agent is told about the open document and workspace. */
export function ioAgentContext(project: Project, workspace: string) {
  return JSON.stringify({
    app: "Aether IO", document: project.name, workspace,
    sheets: { wiring: project.diagram?.devices.length ?? 0, schematic: project.schematic?.devices.length ?? 0, system: project.system?.devices.length ?? 0 },
    pcb_parts: project.pcb?.parts.length ?? 0,
    guidance: "Inspect before editing. Sheets: wiring (panel wire diagrams), schematic (component circuits that feed the PCB), system (P&ID and flow). Every edit is one undo step.",
    tools: ioAgentTools.map((t) => t.name),
  });
}
