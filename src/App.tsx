import {isLocalDocument,isStudioHosted} from '@aether/session/home/runtime';
import { SaveRecoveryPanel } from '@aether/session/SaveRecoveryPanel';
import { IOHistoryPanel } from "./IOHistoryPanel";
import { useContextCommands } from '@aether/ui';
import { useStudioApplications } from "@aether/session/applications";
import { useHostedDocument } from '@aether/session/useHostedDocument';
import { useDocumentConnection } from '@aether/session/useDocumentConnection';
import { WorkflowPanels } from "./WorkflowPanels";
import { IOObjects, IOProperties, IOAgent } from "./Panels";
import { useIOAgent } from "./automation/live";
import { designReview } from "./review";
import { ReviewPanel, reviewCount } from "./ReviewPanel";
import { type AssistantMessage } from "@aether/ui/concept-widgets";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AetherIcon, BottomPanel, DocumentTabBrowser, DriveBrowser, FileIcon, NewFileDialog, IconButton, Popover, MenuButton,
  StandardAppShell, SettingsWindow, SettingsCard, SettingsRow, SelectField,
  type LayoutPreset, type CircuitSymbolKind, type AetherIconName,
} from "@aether/ui";
import { driveRequest, editorURL, fileIcon, fileType, type DriveFile } from "@aether/session/library/drive-api";
import { Hint } from "./wiring/WiringWorkspace";
import { Home } from "./Home";
import { useWiringWorkspace } from "./wiring/WiringWorkspace";
import { usePcbWorkspace } from "./pcb/PcbWorkspace";
import { newSchematic, newSystemSheet } from "./wiring/legacy";
import {
  createProject,
  addPart,
  catalog,
  libraryKey,
  readProjects,
  removePart,
  type Project,
  type Workspace,
} from "./model";
import "./io.css";
const workspaces = [
  { id: "components", label: "Components" },
  { id: "schematic", label: "Schematic" },
  { id: "pcb", label: "PCB Layout" },
  { id: "wiring", label: "Wiring" },
  { id: "system", label: "System" },
  { id: "firmware", label: "Firmware" },
  { id: "simulation", label: "Simulation" },
  { id: "3d", label: "3D View" },
  { id: "manufacture", label: "Manufacture" },
];
function preference<T extends string>(
  key: string,
  options: readonly T[],
  fallback: T,
): T {
  try {
    const value = localStorage.getItem(key);
    return options.find((v) => v === value) ?? fallback;
  } catch {
    return fallback;
  }
}
export default function App() {
  const applications = useStudioApplications(isStudioHosted());
  const [creatingDocument,setCreatingDocument]=useState(false);
  const [projects, setProjects] = useState(readProjects),
    [project, setProject] = useState<Project | null>(null),
    [workspace, setWorkspace] = useState<Workspace>("schematic");
  const [selected, setSelected] = useState("U1"),
    [settings, setSettings] = useState(false),
    [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [preset, setPreset] = useState<LayoutPreset>(() =>
    preference("aether-io.layout.studio-v1", ["docked", "floating", "canvas"], "floating"),
  );
  const [history, setHistory] = useState<Project[]>([]),
    [future, setFuture] = useState<Project[]>([]),
    [notice, setNotice] = useState("Ready"),
    [saved, setSaved] = useState(true);
  const [documentIdentity,setDocumentIdentity]=useState('initial');
  const [ribbonTab, setRibbonTab] = useState("design");

  const hosted=isLocalDocument()||isStudioHosted();
  const persistence=useHostedDocument({app:'io',identity:documentIdentity,text:project?JSON.stringify(project):null,name:`${project?.name??'Untitled circuit'}.aetherio`,onLoad:(text,file)=>{
    const loaded=JSON.parse(text) as Project;
    if(!loaded.id||!Array.isArray(loaded.parts)||!Array.isArray(loaded.wires)||typeof loaded.code!=='string')throw new Error('This is not an Aether IO project.');
    setProject({...loaded,...(file?{hostDocumentID:file.id}:{})});setSelected(loaded.parts[0]?.id??'');setHistory([]);setFuture([]);
  },onSaved:file=>setProject(p=>p&&p.hostDocumentID!==file.id?{...p,hostDocumentID:file.id}:p)});
  const documentConnection=useDocumentConnection({app:'io',id:persistence.file?.id,name:project?.name??'Circuit',writable:persistence.file?.writable,flush:persistence.flush,saveCopy:persistence.saveCopy});
  useEffect(() => {
    const openSettings = (event: Event) => { event.preventDefault(); setSettings(true); };
    document.addEventListener("aether-open-settings", openSettings);
    return () => document.removeEventListener("aether-open-settings", openSettings);
  }, []);
  const isCanvas = ["schematic", "pcb", "wiring", "system"].includes(workspace);
  const part = project?.parts.find((p) => p.id === selected);
  // Schematic and Wiring are two sheets of the same document, drawn by one engine.
  const reviewItems = useMemo(() => (project ? designReview(project) : []), [project]);
  const review = { content: <ReviewPanel items={reviewItems} />, count: reviewCount(reviewItems) };
  const wiringOn = workspace === "wiring" || workspace === "schematic" || workspace === "system";
  const sheetKey = workspace === "schematic" ? "schematic" : workspace === "system" ? "system" : "diagram";
  const wiring = useWiringWorkspace({
    diagram: project?.[sheetKey],
    blank: () => (sheetKey === "schematic" ? newSchematic(project ?? undefined) : sheetKey === "system" ? newSystemSheet() : undefined),
    sheetKey: `${project?.id}:${sheetKey}`,
    name: project?.name ?? "Circuit",
    onChange: (diagram) => project && change({ ...project, [sheetKey]: diagram }),
    notice: setNotice,
    openWorkspace: (id) => { setWorkspace(id); },
    review,
  });
  const componentsOn = workspace === "components";
  // PCB reads nets from the schematic sheet (older files' toy schematic converts on the fly).
  const pcbOn = workspace === "pcb";
  const schematicSheet = useMemo(() => project?.schematic ?? newSchematic(project ?? undefined), [project?.schematic, project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pcbWs = usePcbWorkspace({ pcb: project?.pcb, schematic: schematicSheet, active: pcbOn, name: project?.name ?? "board", onChange: (pcb) => project && change({ ...project, pcb }), notice: setNotice, review });
  const agentInteraction = useIOAgent({
    contextKey: `${documentIdentity}:${project?.id ?? "none"}`, project: project ?? createProject("Untitled", true),
    writable: !!project && persistence.file?.writable !== false, canUndo: history.length > 0, canRedo: future.length > 0,
    commit: (next) => change(next), undo: () => undo(), redo: () => redo(),
  });
  useEffect(() => {
    try {
      localStorage.setItem("aether-io.layout.studio-v1", preset);
    } catch {}
  }, [preset]);
  useEffect(() => {
    if (!project) return;
    try {
      const next = [
        { ...project, updated: new Date().toISOString() },
        ...readProjects().filter((p) => p.id !== project.id),
      ];
      localStorage.setItem(libraryKey, JSON.stringify(next));
      setProjects(next);
      setSaved(true);
    } catch {
      setSaved(false);
      setNotice(
        "Browser storage is unavailable. Download your project to keep changes.",
      );
    }
  }, [project]);
  const change = (next: Project) => {
    if (!project || next === project) return;
    setHistory((h) => [...h.slice(-39), project]);
    setFuture([]);
    setProject(next);
  };
  const open = (p: Project) => { void (async()=>{
    if(hosted&&project)await persistence.flush();
    const q=new URLSearchParams();if(isLocalDocument())q.set('storage','local');q.set('editor','');if(p.hostDocumentID)q.set('document',p.hostDocumentID);
    window.history.replaceState(null,'',`${location.pathname}?${q}`);setDocumentIdentity(crypto.randomUUID());
    setProject(p);
    setHistory([]);
    setFuture([]);
    setWorkspace(p.library ? "components" : p.diagram || p.name === "Hardware bench" ? "wiring" : p.system ? "system" : "schematic");
    setSelected(p.parts[0]?.id ?? "");
  })().catch(e=>setNotice(e.message)); };
  const undo = () => {
    if (!project || !history.length) return;
    setFuture((f) => [project, ...f]);
    setProject(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  };
  const redo = () => {
    if (!project || !future.length) return;
    setHistory((h) => [...h, project]);
    setProject(future[0]);
    setFuture((f) => f.slice(1));
  };
  useContextCommands([
    { id:'undo', label:'Undo', heading:'Edit', shortcut:'Mod+Z', disabled:!(history.length > 0), run:undo },
    { id:'redo', label:'Redo', shortcut:'Mod+Shift+Z', disabled:!(future.length > 0), run:redo },
  ]);
  // The shortcut labels above are display-only; bind the keys here (text fields keep their own undo).
  const historyKeys = useRef({ undo, redo });
  historyKeys.current = { undo, redo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]")) return;
      e.preventDefault();
      if (e.shiftKey) historyKeys.current.redo(); else historyKeys.current.undo();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const place = (kind: CircuitSymbolKind, pos = { x: 550, y: 490 }) => {
    if (!project || !catalog.some((c) => c.kind === kind)) return;
    const next = addPart(project, kind, pos);
    change(next);
    setSelected(next.parts.at(-1)!.id);
    setNotice("Component placed. Drag to arrange; use Wire to connect pins.");
  };
  const download = () => {
    if (!project) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(project, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = project.name + ".aetherio";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const command = (id: string) => {
    if (!project) return;
    if ((wiringOn || componentsOn) && wiring.command(id)) return;
    if (pcbOn && pcbWs.command(id)) return;
    if (id === "delete" && part) {
      change(removePart(project, part.id));
      setSelected("");
    } else if (id === "undo") undo();
    else if (id === "redo") redo();
    else if (id === "export") download();
    else if (catalog.some((c) => c.kind === id))
      place(id as CircuitSymbolKind);
  };
  const tool = (
    id: string,
    label: string,
    icon: AetherIconName,
    disabled = false,
  ) => ({
    id,
    label,
    icon: <AetherIcon name={icon} />,
    disabled,
    active: false,
  });
  const goHome = () => {
    void (async () => {
      if (hosted) {
        await persistence.flush();
        location.assign(new URL('./',location.href).href);
        return;
      }
      window.history.replaceState(null, '', location.pathname);
      setProject(null);
      setDocumentIdentity(crypto.randomUUID());
    })().catch(error => setNotice(error.message));
  };
  const fileActions = <MenuButton label="Document controls" items={[
        { id: "undo", label: "Undo", icon: <AetherIcon name="undo" />, disabled: !history.length },
        { id: "redo", label: "Redo", icon: <AetherIcon name="redo" />, disabled: !future.length },
        { id: "export", label: "Download project", icon: <AetherIcon name="export" />, separatorBefore: true },
        { id: "library", label: "Project library", icon: <AetherIcon name="folder" /> },
        { id: "settings", label: "Settings", icon: <AetherIcon name="settings" />, separatorBefore: true },
        { id: "studio", label: "Aether Studio", icon: <AetherIcon name="aether" /> },
      ]} onSelect={(id) => {
        if (id === "library") goHome();
        else if (id === "settings") setSettings(true);
        else if (id === "studio") location.assign("/");
        else command(id);
      }}><AetherIcon name="menu" /></MenuButton>;
  // Ribbon tabs: each workspace's groups, by the tab they name (Aether CAD's integrated ribbon).
  const groups: { id: string; label: string; tab: string; tools: { id: string; label: string; icon: AetherIconName; disabled?: boolean; active?: boolean }[] }[] =
    componentsOn ? wiring.componentTools : wiringOn ? wiring.tools : pcbOn ? pcbWs.tools
      : [{ id: "project", label: "Project", tab: workspace === "firmware" ? "Develop" : "Prepare", tools: [
          { id: "export", label: "Save project", icon: "export" },
          ...(workspace === "firmware" ? [{ id: "compile", label: "Compile (not connected yet)", icon: "play" as AetherIconName, disabled: true }] : []),
        ] }];
  const ribbonTabs = [...new Set(groups.map((g) => g.tab))].map((tab) => ({
    id: tab.toLowerCase(), label: tab,
    groups: groups.filter((g) => g.tab === tab).map((g) => ({ id: g.id, label: g.label, tools: g.tools.map((x) => ({ ...tool(x.id, x.label, x.icon, !!x.disabled), active: !!x.active })) })),
  }));
  // The board library is a task window opened from the center icon tray, not a properties tab.
  const [libraryAnchor, setLibraryAnchor] = useState<HTMLElement | null>(null);
  const libraryOn = wiringOn || componentsOn;
  // Bottom editors (as Aether Map's timeline): the reports table — wire list, parts, checks, review.
  const hasReports = wiringOn || pcbOn;
  const [reportsOpen, setReportsOpenState] = useState(() => { try { return localStorage.getItem("aether-io.reports-open") !== "false"; } catch { return true; } });
  const setReportsOpen = (open: boolean) => { setReportsOpenState(open); try { localStorage.setItem("aether-io.reports-open", String(open)); } catch { /* per-viewer convenience */ } };
  const environmentTools = wiringOn ? wiring.viewTools : pcbOn ? pcbWs.viewTools : [];
  const pick = (ids: string[]) => groups.flatMap((g) => g.tools).filter((x) => ids.includes(x.id));
  const centerTools = [
    ...(libraryOn ? [{ id: "aux:library", label: "Boards library", icon: "cpu" as AetherIconName, active: !!libraryAnchor }] : []),
    ...(pcbOn ? pick(["pcb:select", "pcb:route", "pcb:via"]) : []),
    ...(!libraryOn && !pcbOn ? [{ id: "export", label: "Download project", icon: "export" as AetherIconName }] : []),
  ];
  const run = (id: string) => {
    if (id === "dock:reports") { setReportsOpen(!reportsOpen); return; }
    if (id === "aux:library") { setLibraryAnchor((a) => (a ? null : document.querySelector<HTMLElement>('[aria-label="Center icon tray"] button[aria-label="Boards library"]'))); return; }
    if (id === "library") { goHome(); return; }
    if (id === "new") { setCreatingDocument(true); return; }
    command(id);
  };
  const saveState = hosted ? (persistence.state.phase === "saved" ? "Saved" : persistence.state.phase === "saving" || persistence.state.phase === "pending" ? "Saving…" : persistence.ready ? "Not saved" : "Opening…") : saved ? "Saved locally" : "Unsaved changes";
  const sheets: { id: Workspace; label: string }[] = [{ id: "schematic", label: "Schematic" }, { id: "wiring", label: "Wiring" }, { id: "system", label: "System" }, { id: "pcb", label: "PCB layout" }];
  const drive = isStudioHosted()
    ? <DriveBrowser documentID={persistence.file?.id ?? null} app="io" documentNoun="circuit" request={driveRequest} flush={persistence.flush}
        describe={(f) => ({ icon: <FileIcon icon={fileIcon(f as DriveFile)} />, type: fileType(f as DriveFile) })} onOpen={(f) => { location.assign(editorURL(f as DriveFile)); }} />
    : <p className="io-wiring-help">Connect to Aether Studio to browse Drive.</p>;
  // Floating ↔ docked moves the side cards; refit the sheet or board to the new canvas area.
  const refit = useRef(() => {});
  refit.current = () => command(pcbOn ? "pcb:fit" : "wiring:fit");
  useEffect(() => { const t = setTimeout(() => refit.current(), 80); return () => clearTimeout(t); }, [preset]);
  const settingsWindow = (
    <SettingsWindow
      open={settings}
      title="Aether IO settings"
      sections={[
        { title: "General", panes: [{ id: "workspace", label: "Workspace" }] },
      ]}
      activePaneID="workspace"
      onSelectPane={() => {}}
      onClose={() => setSettings(false)}
    >
      <SettingsCard title="Workspace">
        <SettingsRow label="Layout">
          <SelectField
            aria-label="Workspace layout"
            value={preset}
            options={["docked", "floating", "canvas"].map((value) => ({
              value,
              label: value,
            }))}
            onChange={(e) => setPreset(e.target.value as LayoutPreset)}
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsWindow>
  );
  if (!project)
    return (
      <div className="io-app aui-studio-app">
        <SaveRecoveryPanel controller={persistence.guard} loading={!persistence.ready} error={persistence.state.message}/>
        <Home
          projects={projects}
          onOpen={open}
          onCreated={created => setProjects(previous => [created, ...previous])}
        />
        {settingsWindow}
      </div>
    );
  const objects = componentsOn ? wiring.componentLibrary : wiringOn ? wiring.objects : pcbOn ? pcbWs.objects
    : <IOObjects project={project} selected={selected} setSelected={setSelected} place={place} command={command} />;
  const none = (title: string, text: string) => <Hint title={title} text={text} />;
  const objectTabs = pcbOn ? {
    inspector: pcbWs.properties, properties: pcbWs.rulesPane, appearance: pcbWs.boardPane, transform: pcbWs.transformPane,
    effects: none("Effects", "PCB layout has no display effects. The copper layer you view and Fit board are in the environment stack beside the center tray."),
  } : componentsOn ? {
    inspector: wiring.componentProperties, properties: wiring.componentPart,
    appearance: none("Appearance", "A board's card follows the sheet's theme; set its category colour in Inspector."),
    transform: none("Transform", "Boards are placed and moved on the Wiring, Schematic and System sheets."),
    effects: none("Effects", "Flow animation and arrows are set per sheet, in the sheet's Effects tab."),
  } : wiringOn ? {
    inspector: wiring.properties, properties: wiring.ioList, appearance: <>{wiring.sheetPane}{wiring.titlePane}</>,
    transform: wiring.transformPane, effects: wiring.effectsPane,
  } : {
    inspector: <IOProperties project={project} selected={selected} change={change} command={command} />,
    properties: none("Properties", "This workspace keeps its settings in the page itself."),
    appearance: none("Appearance", "Nothing to style here."), transform: none("Transform", "Nothing to place here."), effects: none("Effects", "Nothing to animate here."),
  };
  const toolbarTabs = ribbonTabs;
  const searchCommands = [
    ...toolbarTabs.flatMap((t) => t.groups.flatMap((g) => g.tools.map((x) => ({ id: x.id, label: x.label, icon: x.icon, category: `${t.label} · ${g.label}` })))),
    ...environmentTools.map((x) => ({ id: x.id, label: x.label, icon: <AetherIcon name={x.icon} />, category: "View" })),
    ...(hasReports ? [{ id: "dock:reports", label: "Reports", icon: <AetherIcon name="list" />, category: "Panels" }] : []),
  ];
  return (
    <div className="io-app aui-studio-app">
      <SaveRecoveryPanel controller={persistence.guard} loading={!persistence.ready} error={persistence.state.message}/>
      {creatingDocument&&<NewFileDialog title="New circuit" directory="My files" onClose={()=>setCreatingDocument(false)} onCreate={async name=>{
        if(hosted) await persistence.flush();
        open(createProject(name,true));setCreatingDocument(false);
      }}/>}
      <StandardAppShell className="io-shell"
        application={{ apps: applications, id: "io", name: "Aether IO", onHome: event => { if(event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return; event.preventDefault(); goHome(); }, onSettings: () => setSettings(true) }}
        documentName={`${project.name}.aetherio`} documentMenu={fileActions}
        documentState={<span className="io-document-state" role="status" title={persistence.state.message}>{[saveState, notice === "Ready" ? "" : notice].filter(Boolean).join(" · ")}</span>}
        headerTrailing={<div role="group" aria-label="History">
          <IconButton label="Undo" appearance="glyph" disabled={!history.length} onClick={undo}><AetherIcon name="undo" /></IconButton>
          <IconButton label="Redo" appearance="glyph" disabled={!future.length} onClick={redo}><AetherIcon name="redo" /></IconButton>
        </div>}
        commands={searchCommands} onCommand={run} layout={preset} onLayoutChange={setPreset}
        toolbar={{ workspaces, workspaceID: workspace, onWorkspaceSelect: (id) => setWorkspace(id as Workspace),
          tabs: toolbarTabs, activeTabID: toolbarTabs.some((t) => t.id === ribbonTab) ? ribbonTab : toolbarTabs[0].id, onTabSelect: setRibbonTab, onCommand: run }}
        tree={{ title: "Objects", icon: <AetherIcon name="layers" />, content: objects }}
        advisor={<IOAgent project={project} workspace={workspace} messages={messages} setMessages={setMessages} interaction={agentInteraction} />}
        connection={documentConnection} historyTabStorageKey="aether-io.history-tab"
        history={<IOHistoryPanel past={history} present={project} future={future} writable={persistence.file?.writable !== false} onGoTo={index => {
          const states = [...history, project, ...future];
          if (persistence.file?.writable === false || !Number.isInteger(index) || index < 0 || index >= states.length) return;
          setHistory(states.slice(0, index)); setProject(states[index]); setFuture(states.slice(index + 1)); setSelected('');
        }}/>}
        files={{ local: { label: "This circuit", icon: <AetherIcon name="file-circuit" />, content: <DocumentTabBrowser title="Circuit contents" rootLabel={`${project.name}.aetherio`} label="Sheets"
            tabs={sheets.map((sheet) => ({ id: sheet.id, label: sheet.label, detail: `Aether IO · ${sheet.label}`, icon: <AetherIcon name="file-circuit" />, current: workspace === sheet.id, onSelect: () => setWorkspace(sheet.id) }))}
            onAdd={() => setCreatingDocument(true)} onReorder={() => {}} onDetach={() => {}} /> }, drive }}
        objectTabs={objectTabs}
        centerTray={{ onAction: run,
          tools: centerTools.map((x) => ({ id: x.id, label: x.label, icon: <AetherIcon name={x.icon} />, pressed: x.active === undefined ? undefined : !!x.active })),
          toggles: hasReports ? [{ id: "dock:reports", label: "Reports (wire list, parts, checks, review)", icon: <AetherIcon name="list" />, pressed: reportsOpen }] : [],
          windowCommands: [
            { id: "new", label: "New circuit…", icon: <AetherIcon name="plus" /> },
            { id: "library", label: "Project library", icon: <AetherIcon name="folder" /> },
            { id: "export", label: "Download project", icon: <AetherIcon name="export" /> },
          ] }}
        environment={environmentTools.length ? { onSelect: run, actions: environmentTools.map((x) => ({ id: x.id, label: x.label, icon: <AetherIcon name={x.icon} />, pressed: x.active === undefined ? undefined : !!x.active })) } : undefined}
        bottom={hasReports && reportsOpen ? <BottomPanel ariaLabel="Reports" activeID="reports" onSelect={() => {}} onCollapsedChange={(collapsed) => { if (collapsed) setReportsOpen(false); }}
          tabs={[{ id: "reports", label: "Reports", icon: <AetherIcon name="list" />, content: <div className="io-dock-reports">{wiringOn ? wiring.reports : pcbWs.reports}</div> }]} /> : undefined}
      >
        <div className="io-work-area" data-presentation={isCanvas ? "canvas" : "framed"}>
          {componentsOn ? wiring.componentEditor : wiringOn ? wiring.canvas : pcbOn ? pcbWs.canvas : (
            <WorkflowPanels workspace={workspace} project={project} change={change} selected={selected} onSelect={setSelected} />
          )}
        </div>
        <Popover open={!!libraryAnchor && libraryOn} anchor={libraryAnchor} onClose={() => setLibraryAnchor(null)} placement="top-start" ariaLabel="Boards library" className="io-library-popover">
          <div className="io-library-window">
            <header><strong>Boards library</strong><span>{componentsOn ? "Open a board to edit it" : "Click to place, or drag onto the sheet"}</span></header>
            {componentsOn ? wiring.componentLibrary : wiring.library}
          </div>
        </Popover>
      </StandardAppShell>
      {settingsWindow}
    </div>
  );
}
