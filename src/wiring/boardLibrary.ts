// My boards: one "My boards.aetherio" document (library section) in the person's files —
// Studio Drive when hosted, the chosen local folder otherwise. Browser storage is kept as a
// cache and as the fallback when neither is reachable.
import { useEffect, useRef, useState } from "react";
import { decodeDocument, documentRequest, encodeDocument, type HostedDocument } from "@aether/session/documents";
import { createProject, type Project } from "../model";
import { readUserBoards } from "./library";
import type { BoardDef } from "./model";

export const LIBRARY_FILE = "My boards.aetherio";
const CACHE = "aether-io.boards.v1";
interface LibraryFile { id: string; revision: number }
const isBoard = (b: unknown): b is BoardDef => !!b && typeof (b as BoardDef).id === "string" && Array.isArray((b as BoardDef).pins);

export async function loadLibrary(): Promise<{ boards: BoardDef[]; file: LibraryFile | null }> {
  const { files } = await documentRequest<{ files: (HostedDocument & { kind?: string })[] }>("io", "list", { view: "personal", query: "My boards" });
  const hit = files.find((f) => f.name === LIBRARY_FILE && f.kind !== "folder");
  if (!hit) return { boards: [], file: null };
  const read = await documentRequest<HostedDocument>("io", "read", { id: hit.id });
  const project = JSON.parse(decodeDocument(read.data_base64 ?? "")) as Project;
  return { boards: (project.library ?? []).filter(isBoard), file: { id: read.id, revision: read.revision } };
}

async function saveLibrary(boards: BoardDef[], file: LibraryFile | null): Promise<LibraryFile> {
  // A normal .aetherio document: it opens in IO, and its Components workspace lists these boards.
  const project: Project = { ...createProject("My boards", true), id: "io-board-library", library: boards };
  const data_base64 = encodeDocument(JSON.stringify(project));
  const saved = file
    ? await documentRequest<HostedDocument>("io", "save", { id: file.id, expected_revision: file.revision, data_base64 })
    : await documentRequest<HostedDocument>("io", "create", { name: LIBRARY_FILE, kind: "file", scope: "personal", data_base64 });
  return { id: saved.id, revision: saved.revision };
}

/** Newer copies win; boards only one side has are kept. */
const merge = (base: BoardDef[], mine: BoardDef[]) => [...mine, ...base.filter((b) => !mine.some((m) => m.id === b.id))];

export function useBoardLibrary(notice: (text: string) => void) {
  const [boards, setBoards] = useState<BoardDef[]>(readUserBoards);
  const [where, setWhere] = useState<"loading" | "file" | "browser">("loading");
  const file = useRef<LibraryFile | null>(null);
  const latest = useRef(boards);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const deleted = useRef(new Set<string>());
  const dirty = useRef(false);

  const cache = (list: BoardDef[]) => { try { localStorage.setItem(CACHE, JSON.stringify(list)); } catch { /* storage blocked */ } };

  const flush = async () => {
    try {
      file.current = await saveLibrary(latest.current, file.current);
    } catch {
      // Someone else saved (another tab or device): merge onto theirs and try once more.
      try {
        const fresh = await loadLibrary();
        const next = merge(fresh.boards.filter((b) => !deleted.current.has(b.id)), latest.current);
        latest.current = next; setBoards(next); cache(next);
        file.current = await saveLibrary(next, fresh.file);
      } catch (error) {
        notice(`Couldn't save ${LIBRARY_FILE}: ${error instanceof Error ? error.message : "unknown error"}. Your boards are kept in this browser.`);
      }
    }
  };
  const schedule = () => {
    if (where !== "file" || !dirty.current) return;
    dirty.current = false;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900); // ponytail: one debounced whole-file save; per-board files if libraries get large
  };

  useEffect(() => {
    let live = true;
    loadLibrary().then(({ boards: stored, file: found }) => {
      if (!live) return;
      file.current = found;
      // Boards made before the library file existed move into it.
      const next = merge(stored, readUserBoards().filter((b) => !stored.some((s) => s.id === b.id)));
      dirty.current = next.length !== stored.length;
      latest.current = next; setBoards(next); cache(next); setWhere("file");
    }).catch(() => live && setWhere("browser"));
    return () => { live = false; };
  }, []);

  useEffect(() => { latest.current = boards; cache(boards); }, [boards]);
  useEffect(() => schedule(), [boards]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    boards,
    where,
    put: (b: BoardDef) => { dirty.current = true; setBoards((list) => [b, ...list.filter((x) => x.id !== b.id)]); },
    drop: (id: string) => { dirty.current = true; deleted.current.add(id); setBoards((list) => list.filter((x) => x.id !== id)); },
    putMany: (list: BoardDef[]) => { dirty.current = true; setBoards((prev) => merge(prev, list)); },
  };
}
