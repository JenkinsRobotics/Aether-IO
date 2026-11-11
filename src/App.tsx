import {isLocalDocument,isStudioHosted} from '@aether/session/home/runtime';
import { SaveRecoveryPanel } from '@aether/session/SaveRecoveryPanel';
import { IOHistoryPanel } from "./IOHistoryPanel";
import { useContextCommands } from '@aether/ui';
import { useStudioApplications } from "@aether/session/applications";
import { useHostedDocument } from '@aether/session/useHostedDocument';
import { useDocumentConnection } from '@aether/session/useDocumentConnection';
import { WorkflowPanels } from "./WorkflowPanels";
import { IOObjects, IOComponents, IOProperties, IOAgent } from "./Panels";
import { useIOAgent } from "./automation/live";
import { designReview } from "./review";
import { ReviewPanel, reviewCount } from "./ReviewPanel";
import { type AssistantMessage } from "@aether/ui/concept-widgets";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AetherIcon,
  StudioDocumentBar as DocumentBar,
  WorkspaceFileBar, NewFileDialog, FloatingToolbar, IconButton, Popover, ApplicationStatusBar,
  MenuButton,
  StudioWorkspace as WorkspaceShell,
  standardAuxiliaryPanels,
  standardWorkspacePanels,
  WorkspaceRibbon,
  SidebarDesignMenu,
  StudioModeButton,
  WorkspaceWindowMenu,
  SettingsWindow,
  SettingsCard,
  SettingsRow,
  SelectField,
  CircuitSymbol,
  type SidebarDesign,
  type LayoutPreset,
  type CircuitSymbolKind,
  type AetherIconName,
} from "@aether/ui";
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
  const [sidebar, setSidebar] = useState<SidebarDesign>(() =>
    preference(
      "aether-io.editor-sidebar.v2",
      ["rail", "tabs-top", "tabs-bottom"],
      "rail",
    ),
  );
  const [history, setHistory] = useState<Project[]>([]),
    [future, setFuture] = useState<Project[]>([]),
    [notice, setNotice] = useState("Ready"),
    [saved, setSaved] = useState(true);
  const [documentIdentity,setDocumentIdentity]=useState('initial');
  // As in Aether CAD, one setting: a docked tool bar docks the panels, floating floats both.
  const placement: "floating" | "docked" = preset === "docked" ? "docked" : "floating";
  const setPlacement = (p: "floating" | "docked") => setPreset(p);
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
      localStorage.setItem("aether-io.editor-sidebar.v2", sidebar);
    } catch {}
  }, [preset, sidebar]);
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
  // The board library is a task window opened from the aux tray, not a properties tab.
  const [libraryAnchor, setLibraryAnchor] = useState<HTMLElement | null>(null);
  const libraryOn = wiringOn || componentsOn;
  // The shell's bottom dock shows one widget, as Aether Map's timeline does: the reports table
  // (wire list, parts, checks, review) on drawing and PCB workspaces, or the open-files bar.
  const [bottomWidget, setBottomWidgetState] = useState<"reports" | "files">(() => { try { return localStorage.getItem("aether-io.bottom-widget") === "files" ? "files" : "reports"; } catch { return "reports"; } });
  const setBottomWidget = (w: "reports" | "files") => { setBottomWidgetState(w); try { localStorage.setItem("aether-io.bottom-widget", w); } catch { /* per-viewer convenience */ } };
  const hasReports = wiringOn || pcbOn;
  const viewTools = [
    ...(libraryOn ? [{ id: "aux:library", label: "Boards library", icon: "cpu" as AetherIconName, active: !!libraryAnchor }] : []),
    ...(wiringOn ? wiring.viewTools : pcbOn ? pcbWs.viewTools : []),
    ...(hasReports ? [
      { id: "dock:reports", label: "Reports (wire list, parts, checks, review)", icon: "list" as AetherIconName, active: bottomWidget === "reports" },
      { id: "dock:files", label: "Open files", icon: "folder" as AetherIconName, active: bottomWidget === "files" },
    ] : []),
  ];
  const trayAction = (id: string) => {
    if (id === "dock:reports" || id === "dock:files") { setBottomWidget(id === "dock:reports" ? "reports" : "files"); return; }
    if (id === "aux:library") { setLibraryAnchor((a) => (a ? null : document.querySelector<HTMLElement>('.io-view-tray button[aria-label="Boards library"]'))); return; }
    command(id);
  };
  const header = (
    <DocumentBar className="io-document-bar" defaultHeaderPins={["theme","comments","apps","share"]} application={{ apps: applications, id: "io", name: "Aether IO", onHome: event => { if(event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return; event.preventDefault(); goHome(); }, onSettings: () => setSettings(true) }} documentName={project?.name} trailing={project ? <div role="group" aria-label="History">
      <IconButton label="Undo" appearance="glyph" disabled={!history.length} onClick={undo}><AetherIcon name="undo" /></IconButton>
      <IconButton label="Redo" appearance="glyph" disabled={!future.length} onClick={redo}><AetherIcon name="redo" /></IconButton>
    </div> : undefined} viewControls={<>
      <div className="aui-studio-chrome-group">
        <StudioModeButton preset={preset} onChange={setPreset} />
        <SidebarDesignMenu value={sidebar} onChange={setSidebar} />
        <WorkspaceWindowMenu />
      </div>
    </>} />
  );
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
        <SettingsRow label="Sidebar design">
          <SidebarDesignMenu value={sidebar} onChange={setSidebar} />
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
  const objects = (
    <IOObjects
      project={project}
      selected={selected}
      setSelected={setSelected}
      place={place}
      command={command}
    />
  );
  const library = <IOComponents place={place} />;
  const properties = (
    <IOProperties
      project={project}
      selected={selected}
      change={change}
      command={command}
    />
  );
  const agent = (
    <IOAgent project={project} workspace={workspace} messages={messages} setMessages={setMessages} interaction={agentInteraction} />
  );
  return (
    <div className="io-app aui-studio-app">
      {header}
      <SaveRecoveryPanel controller={persistence.guard} loading={!persistence.ready} error={persistence.state.message}/>
      {creatingDocument&&<NewFileDialog title="New circuit" directory="My files" onClose={()=>setCreatingDocument(false)} onCreate={async name=>{
        if(hosted) await persistence.flush();
        open(createProject(name,true));setCreatingDocument(false);
      }}/>}
      <WorkspaceShell
        toolbarSpan={placement === "docked" ? "window" : "center"} toolPosition={placement === "docked" ? "top" : "bottom"}
        pinnedPanels={["objects"]} defaultOpenLeft={["objects"]}
        bottom={hasReports && bottomWidget === "reports" ? <div className="io-dock-reports">{wiringOn ? wiring.reports : pcbWs.reports}</div> : <WorkspaceFileBar fileActions={fileActions} tabs={[{id:project.id,label:project.name,status:hosted?(persistence.state.phase==='saved'?'Saved':persistence.state.phase==='saving'||persistence.state.phase==='pending'?'Saving…':persistence.ready?'Not saved':'Opening…'):(saved?'Saved locally':'Unsaved changes'),statusTitle:persistence.state.message,icon:<AetherIcon name="file-circuit"/>}]} activeID={project.id} onSelect={()=>{}} onAdd={()=>setCreatingDocument(true)} addLabel="Create new circuit"
          manager={{connection:documentConnection,activeID:selected,documentGroups:[{id:"components",label:"Components",items:project.parts.map(part=>({id:part.id,name:`${part.id} · ${part.name}`,kind:"component",detail:part.kind,icon:<CircuitSymbol kind={part.kind}/>}))}],onOpenItem:item=>setSelected(item.id)}}/>}
        statusBar={<ApplicationStatusBar appName="Aether IO" companyName="Jenkins Robotics" connection={hosted ? "connected" : "local"} message={notice} />}
        contentPresentation={isCanvas ? "canvas" : "framed"}
        preset={preset}
        sidebarVariant={sidebar}
        style={{ flex: 1, minHeight: 0 }}
        defaultPanelState={{
          objects: { placement: "docked" },
          properties: { placement: "docked" },
        }}
        toolbar={
          <WorkspaceRibbon variant={placement} appearance="glass" workspaceLayout="column"
            workspaces={workspaces} workspaceID={workspace} onWorkspaceSelect={(id) => setWorkspace(id as Workspace)}
            tabs={ribbonTabs} activeTabID={ribbonTabs.some((t) => t.id === ribbonTab) ? ribbonTab : ribbonTabs[0].id} onTabSelect={setRibbonTab}
            onCommand={command} onPlacementChange={setPlacement} moreLabel="Tool bar options" />
        }
        sideBottom={{ right: viewTools.length ? (
          <div className="io-view-tray">
            <FloatingToolbar variant="document" ariaLabel="View tools" groups={[{ id: "view", label: "View", actions: viewTools.map((x) => ({ id: x.id, label: x.label, icon: <AetherIcon name={x.icon} />, pressed: !!x.active })) }]}
              onAction={trayAction} />
            <Popover open={!!libraryAnchor && libraryOn} anchor={libraryAnchor} onClose={() => setLibraryAnchor(null)} placement="top-end" ariaLabel="Boards library" className="io-library-popover">
              <div className="io-library-window">
                <header><strong>Boards library</strong><span>{componentsOn ? "Open a board to edit it" : "Click to place, or drag onto the sheet"}</span></header>
                {componentsOn ? wiring.componentLibrary : wiring.library}
              </div>
            </Popover>
          </div>
        ) : null }}
        leftPanels={standardAuxiliaryPanels(standardWorkspacePanels([
          {
            id: "objects",
            title: "Objects",
            icon: <AetherIcon name="layers" />,
            collection: true,
            content: componentsOn ? wiring.componentLibrary : wiringOn ? wiring.objects : pcbOn ? pcbWs.objects : objects,
          },
          {
            id: "agent",
            title: "Aether Agent",
            icon: <AetherIcon name="aether" />,
            content: agent,
          },
        ], { features: "objects", advisor: "agent",  }, documentConnection, { historyTabStorageKey: "aether-io.history-tab", history: <IOHistoryPanel past={history} present={project} future={future} writable={persistence.file?.writable !== false} onGoTo={index => {
          const states = [...history, project, ...future];
          if (persistence.file?.writable === false || !Number.isInteger(index) || index < 0 || index >= states.length) return;
          setHistory(states.slice(0, index)); setProject(states[index]); setFuture(states.slice(index + 1)); setSelected('');
        }}/> }), { advisor: "agent" })}
        rightPanels={pcbOn ? [
          { id: "properties", title: "Selection", icon: <AetherIcon name="settings" />, content: pcbWs.properties },
          { id: "board", title: "Board", icon: <AetherIcon name="rectangle" />, content: pcbWs.boardPane },
          { id: "rules", title: "Design rules", icon: <AetherIcon name="spline" />, content: pcbWs.rulesPane },
        ] : componentsOn ? [
          { id: "properties", title: "Board", icon: <AetherIcon name="settings" />, content: wiring.componentProperties },
          { id: "part", title: "Part data", icon: <AetherIcon name="tag" />, content: wiring.componentPart },
        ] : wiringOn ? [
          { id: "properties", title: "Properties", icon: <AetherIcon name="settings" />, content: wiring.properties },
          { id: "io", title: "IO list", icon: <AetherIcon name="list-numbered" />, content: wiring.ioList },
          { id: "sheet", title: "Sheet", icon: <AetherIcon name="rectangle" />, content: wiring.sheetPane },
          { id: "title", title: "Title block", icon: <AetherIcon name="document-text" />, content: wiring.titlePane },
        ] : [
          { id: "properties", title: "Properties", icon: <AetherIcon name="settings" />, content: properties },
          { id: "library", title: "Components", icon: <AetherIcon name="plus" />, content: library },
        ]}

      >
        <div className="io-work-area">
          {componentsOn ? (
            wiring.componentEditor
          ) : wiringOn ? (
            <>
              {wiring.canvas}
            </>
          ) : pcbOn ? (
            <>
              {pcbWs.canvas}
            </>
          ) : (
            <WorkflowPanels
              workspace={workspace}
              project={project}
              change={change}
              selected={selected}
              onSelect={setSelected}
            />
          )}
        </div>
      </WorkspaceShell>
      {settingsWindow}
    </div>
  );
}
