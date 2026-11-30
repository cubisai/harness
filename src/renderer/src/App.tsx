import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { ChevronUp, PanelBottom } from "lucide-react";
import { CommandPalette } from "./components/CommandPalette";
import { SearchDialog } from "./components/SearchDialog";
import { Library } from "./components/Library";
import { ComposerDocks, FloatingPlugins, PluginModal, PluginPage, setPluginPageSlot, setPluginTray } from "./components/PluginHost";
import { appIcon } from "./components/AppFrame";
import { Composer } from "./components/Composer";
import { ComposerLip, StudioActions } from "./components/StudioComposer";
import { RequestDock } from "./components/RequestDock";
import { TodoDock } from "./components/TodoDock";
import { ShellDock } from "./components/ShellDock";
import { ThreadMeters } from "./components/Meters";
import { DraftMode, DraftModel, ThreadMode, ThreadModel } from "./components/ThreadControls";
import { DesignFenceChip } from "./components/DesignSettingsMenu";
import { DraftDesignStyle, ThreadDesignStyle } from "./components/DesignSystemMenu";
import { Inspector } from "./components/Inspector";
import { SettingsSheet } from "./components/SettingsSheet";
import { Splash } from "./components/Splash";
import { MessageCenter } from "./components/MessageCenter";
import { Sidebar } from "./components/Sidebar";
import { CollapsedHeaderControls, PaneRail, toggleSidebar } from "./components/PaneRail";
import { TerminalDrawer } from "./components/TerminalDrawer";
import { Splitter } from "./components/Splitter";
import { SwitchDialogHost } from "./components/SwitchDialog";
import { ExpertChip } from "./components/experts/ExpertChip";
import { TeamStrip } from "./components/experts/TeamStrip";
import { AboutSheet } from "./components/AboutSheet";
import { ContextSheet } from "./components/ContextSheet";
import { McpSheet } from "./components/McpSheet";
import { DoctorSheet } from "./components/DoctorSheet";
import { ReferencesSheet } from "./components/ReferencesSheet";
import { ThreadView } from "./components/ThreadView";
import { IconArrowLeft, IconChat, IconDiff, IconFolder, IconGlobe, IconSparkle, IconTerminal } from "./icons";
import { usePaneLayout } from "./hooks/usePaneLayout";
import { BOUNDS, DEFAULT_LAYOUT, DESIGN_FLOOR, designChatWidth, isWideInspector } from "./layout";
import { ESCAPE_OWNERS, ESCAPE_OWNERS_OVER_DRAWER, escapeStopsTurn, type EscapeTarget } from "./escape";
import { lastAgentLine } from "./prompt-bar";
import { inboxModel, nthVisibleThread, sidebarMode, threadKind, waitingThreads } from "./sections";
import { useSelectedThread, useStore } from "./store";
import { api } from "./api";
import { applyTheme } from "./store";
import { AppThemePreviewBar, cancelThemePreview } from "./components/AppThemeControls";
import "./styles/creator.css";

// Its own chunk: Chat never loads the design canvas.
const DesignCanvas = lazy(() => import("./design/DesignCanvas"));


export function App() {
  const projects = useStore((s) => s.projects);
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const inspectorTab = useStore((s) => s.inspectorTab);
  const agents = useStore((s) => s.agents);
  const thread = useSelectedThread();
  const running = useStore((s) => (thread ? Boolean(s.running[thread.id]) : false));
  const { init, newThread, showInspector, updateThread, interrupt, addProject, newChat } = useStore.getState();
  const project = projects.find((p) => p.id === selectedProjectId) ?? null;
  const initError = useStore((s) => s.initError);

  useEffect(() => {
    void init();
  }, [init]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const change = () => applyTheme(useStore.getState().settings?.theme ?? "system");
    const escape = (event: KeyboardEvent) => {
      const preview = useStore.getState().appThemes?.preview;
      if (event.key !== "Escape" || event.defaultPrevented || !preview || document.querySelector(ESCAPE_OWNERS)) return;
      event.preventDefault();
      void cancelThemePreview(preview.token, true).catch(() => {});
    };
    mq.addEventListener("change", change);
    window.addEventListener("keydown", escape);
    return () => { mq.removeEventListener("change", change); window.removeEventListener("keydown", escape); };
  }, []);

  // ⌘K: search (> in it, or ⌘⇧P, for the command palette). ⌘\: sidebar. ⌘N / Ctrl+N: new thread. ⌘⇧D: changes. Esc: stop the running turn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const s = useStore.getState();
        if (s.searchOpen || s.paletteOpen) {
          s.setSearchOpen(false);
          s.setPaletteOpen(false);
        } else s.setSearchOpen(true);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        const s = useStore.getState();
        s.setPaletteOpen(!s.paletteOpen, ">");
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        const s = useStore.getState();
        useStore.setState({ libraryTab: s.libraryTab ? null : "skills" });
      } else if (mod && e.altKey && e.key === ",") {
        // Ctrl/Cmd+Alt+, steps reasoning effort down, wrapping to Default.
        e.preventDefault();
        useStore.getState().cycleEffort(-1);
      } else if (mod && e.altKey && e.key === ".") {
        e.preventDefault();
        useStore.getState().cycleEffort(1);
      } else if (mod && e.key === ",") {
        e.preventDefault();
        useStore.getState().setSettingsOpen(true);
      } else if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        void newThread();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        showInspector("changes");
      } else if (mod && e.key === "\\") {
        e.preventDefault();
        // In the studio this key belongs to the Layers rail (the canvas handles it); the sidebar has its own button there.
        if (useStore.getState().studioFold === null) toggleSidebar();
      } else if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        useStore.getState().toggleTerminal();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        showInspector("browser");
      } else if (mod && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        // ⌘1–9: the nth thread in the sidebar's order. Not over a modal, and not
        // while the browser pane has focus (its page keeps its own shortcuts).
        if (document.querySelector(".palette, .search-dialog, .sheet, .library") || document.activeElement?.tagName === "WEBVIEW") return;
        const s = useStore.getState();
        const model = inboxModel(
          s.projects.map((p) => p.id),
          s.threads,
          { running: s.running, waiting: waitingThreads(s.permissions, s.plans, s.questions), mode: sidebarMode(s.threadKind) },
        );
        const target = nthVisibleThread(model, Number(e.key), { groupByProject: s.settings?.sidebarGroupByProject ?? true, collapsed: s.collapsedProjects });
        if (target) {
          e.preventDefault();
          void s.selectProject(target.projectId);
          void s.selectThread(target.id);
        }
      } else if (escapeStopsTurn({ key: e.key, defaultPrevented: e.defaultPrevented, target: e.target as EscapeTarget | null }, running, document.querySelector(ESCAPE_OWNERS) !== null)) {
        void interrupt();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newThread, showInspector, interrupt, running]);

  // The browser works without a project; Changes and Files need one.
  const inspectorVisible = inspectorOpen && (project || inspectorTab === "browser");
  const layout = useStore((s) => s.paneLayout);
  const designThread = Boolean(thread && threadKind(thread) === "design");
  const pane = usePaneLayout(Boolean(inspectorVisible), designThread ? DESIGN_FLOOR : undefined);
  const setPaneLayout = useStore((s) => s.setPaneLayout);
  // A width that leaves the chat under its normal minimum was dragged there on purpose: keep it wide.
  const inspectorPatch = (v: number, c: boolean) => {
    const inspector = v || layout.inspector;
    return { inspector, inspectorCollapsed: c, inspectorWide: isWideInspector(pane.width, pane.sidebar, inspector) };
  };
  const wide = layout.browserWide && inspectorVisible && inspectorTab === "browser" && pane.inspector !== null;
  // A design thread puts its canvas between the chat and the side panel; browser-wide still wins.
  const design = designThread && !wide;
  // A design thread's chat column: automatic (the CSS default) until the user drags its splitter.
  const designChat = designChatWidth(pane.width - pane.sidebar - (inspectorVisible && pane.inspector !== null ? pane.inspector : 0), layout.designChat);
  const designMode = useStore((s) => s.threadKind) === "design";
  const creatorMode = useStore((s) => s.threadKind) === "creator";
  // Canvas-first: the canvas fills the main area and the chat is a prompt bar over its foot, the transcript a drawer.
  const canvasFirst = design && Boolean(thread) && Boolean(project) && layout.designLayout === "canvas";
  // Design v2's studio: one top bar, one Composer. A design thread gets the window, so the sidebar folds while it's open.
  const studio = canvasFirst;
  useLayoutEffect(() => {
    useStore.setState({ studioFold: studio ? true : null });
  }, [studio]);
  const studioFold = useStore((s) => s.studioFold);
  const page = useStore((s) => s.appPage);
  const appPage = page !== null && !canvasFirst;
  const PageIcon = appIcon(page?.icon);
  const sidebarCollapsed = studioFold ?? layout.sidebarCollapsed;
  // The main header's slot the canvas puts its own header into (canvas-first only): one top bar, not two.
  const [headSlot, setHeadSlot] = useState<HTMLDivElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hasMessages = useStore((s) => (thread ? (s.events[thread.id]?.length ?? 0) > 0 : false));
  const hasOutbox = useStore((s) => Boolean(thread && s.outbox[thread.id]?.length));
  const systemOpen = useStore((s) => Boolean(studio && thread && s.designSystemWhere[thread.id]));
  const drawerHandle = useRef<HTMLButtonElement>(null);
  // Esc closes the open transcript drawer first (ESCAPE_OWNERS keeps it from stopping the turn), unless a menu or
  // sheet over it owns the key. preventDefault tells the turn-stopping handler too, whichever listener runs first.
  useEffect(() => {
    if (!canvasFirst || !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(ESCAPE_OWNERS_OVER_DRAWER)) return;
      e.preventDefault();
      if (document.activeElement?.closest(".design-drawer")) drawerHandle.current?.focus();
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canvasFirst, drawerOpen]);
  // The prompt bar's height, so the single-page stage keeps its frame clear of it (the board stays overlaid).
  const barObserver = useRef<ResizeObserver | null>(null);
  const barRef = useCallback((el: HTMLDivElement | null) => {
    barObserver.current?.disconnect();
    barObserver.current = null;
    const app = el?.closest<HTMLElement>(".app");
    if (!el || !app || typeof ResizeObserver === "undefined") return;
    barObserver.current = new ResizeObserver(() => app.style.setProperty("--design-prompt-h", `${el.offsetHeight}px`));
    barObserver.current.observe(el);
  }, []);

  return (
    <div className={`app${inspectorVisible && pane.inspector !== null ? " with-inspector" : ""}${wide ? " browser-wide" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}${design ? " design-thread" : ""}${canvasFirst ? " canvas-first" : ""}${studio ? " studio" : ""}`}
      style={
        canvasFirst
          ? ({ "--design-rail-w": layout.designRail ? "232px" : "0px" } as CSSProperties)
          : design && layout.designChat !== null
            ? ({ "--design-chat-w": `${designChat.width}px` } as CSSProperties)
            : undefined
      }
    >
      {sidebarCollapsed ? <PaneRail /> : <Sidebar />}
      <main className="main" id="main">
        {wide ? (
          // The browser holds the main area; the conversation is just a rail.
          // The Inspector stays mounted either way, so the page survives.
          <ConversationRail />
        ) : (
          <>
            <header className="main-header drag">
              {sidebarCollapsed && <CollapsedHeaderControls />}
              {!studio && appPage && page ? (
                <div className="main-title" title={page.description}>
                  <PageIcon size={14} strokeWidth={1.75} aria-hidden className="main-title-icon" />
                  {page.title}
                </div>
              ) : !studio && (
                <div className="main-title">
                  {thread ? thread.title : project ? project.name : "CubiQ"}
                  {thread && project && <span className="sub">{project.name}</span>}
                </div>
              )}
              {appPage && <div className="plugin-page-controls" ref={setPluginPageSlot} />}
              {canvasFirst && <div className="main-header-design" ref={setHeadSlot} />}
              {thread?.expertId && <ExpertChip expertId={thread.expertId} />}
              {design && thread && !studio && (
                <button
                  className={`icon-button${canvasFirst ? " active" : ""}`}
                  aria-pressed={canvasFirst}
                  aria-label="Canvas first"
                  title={canvasFirst ? "Canvas first is on: turn it off to put the chat beside the canvas" : "Canvas first: the canvas fills the window, the chat sits under it"}
                  onClick={() => setPaneLayout({ designLayout: canvasFirst ? "split" : "canvas" }, true)}
                >
                  <PanelBottom size={16} strokeWidth={1.75} aria-hidden />
                </button>
              )}
              <div className="plugin-tray" ref={setPluginTray} />
              {project && !studio && (
                <>
                  <button
                    className={`icon-button${inspectorOpen && inspectorTab === "changes" ? " active" : ""}`}
                    title="Changes (⌘⇧D)"
                    aria-expanded={inspectorOpen && inspectorTab === "changes"}
                    aria-controls="inspector"
                    onClick={() => showInspector("changes")}
                  >
                    <IconDiff />
                  </button>
                  <button
                    className={`icon-button${inspectorOpen && inspectorTab === "browser" ? " active" : ""}`}
                    title="Browser (⌘⇧B)"
                    aria-expanded={inspectorOpen && inspectorTab === "browser"}
                    aria-controls="inspector"
                    onClick={() => showInspector("browser")}
                  >
                    <IconGlobe />
                  </button>
                  <button
                    className={`icon-button${layout.terminalOpen ? " active" : ""}`}
                    title="Terminal (⌃`)"
                    aria-expanded={layout.terminalOpen}
                    aria-controls="terminal-drawer"
                    onClick={() => useStore.getState().toggleTerminal()}
                  >
                    <IconTerminal />
                  </button>
                </>
              )}
            </header>
            <AppThemePreviewBar />

            {appPage ? (
              <PluginPage />
            ) : !project ? (
              initError ? (
                <div className="empty" role="alert">
                  <div>
                    <h1>CubiQ couldn't start</h1>
                    <p>{initError}</p>
                    <button className="button primary" onClick={() => void init()}>
                      Try again
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty">
                  <div>
                    <h1>Welcome to CubiQ</h1>
                    <p>Open a project folder to work on its code, or start a chat with no folder needed.</p>
                    <div className="empty-actions">
                      <button className="button primary" onClick={() => void addProject()}>
                        <IconFolder /> Open Project…
                      </button>
                      <button className="button ghost" onClick={() => void newChat()}>
                        <IconChat /> Start a chat
                      </button>
                    </div>
                  </div>
                </div>
              )
            ) : !thread ? (
              <>
                <div className="start-thread">
                  {designMode ? (
                    <>
                      <h1>What should we design in {project.name}?</h1>
                      <p>Describe a page, screen or component. The design opens on a canvas beside this chat.</p>
                    </>
                  ) : creatorMode ? (
                    <CreatorEmptyState key={project.id} />
                  ) : project.builtin ? (
                    <>
                      <h1>What's on your mind?</h1>
                      <p>Ask anything. Each chat has its own scratch folder for any files it makes. Type $ for a skill or / for a command.</p>
                    </>
                  ) : (
                    <>
                      <h1>What should we build in {project.name}?</h1>
                      <p>Describe a change, ask about the code, or type $ for a skill or / for a command.</p>
                    </>
                  )}
                </div>
                {!designMode && <ComposerDocks />}
                <Composer
                  threadId={null}
                  mode={
                    designMode ? (
                      <>
                        <DesignFenceChip />
                        <DraftDesignStyle />
                      </>
                    ) : (
                      <DraftMode />
                    )
                  }
                  model={<DraftModel />}
                />
              </>
            ) : (
              // Always these wrappers (display: contents outside canvas-first), so switching layouts never remounts the
              // transcript or the composer, and a chat thread lays out exactly as before.
              <div className="thread-pane">
                <div
                  id="design-drawer"
                  className={`thread-drawer${canvasFirst ? " design-drawer" : ""}`}
                  hidden={canvasFirst && !drawerOpen}
                  role={canvasFirst ? "region" : undefined}
                  aria-label={canvasFirst ? "Chat" : undefined}
                >
                  {studio && <TodoDock threadId={thread.id} quietWhileRunning />}
                  {thread.preset === "creator" && !hasMessages && !hasOutbox && !running && !thread.expertId ? (
                    <div className="start-thread">
                      <CreatorEmptyState key={thread.id} />
                    </div>
                  ) : (
                    <ThreadView threadId={thread.id} expertId={thread.expertId} />
                  )}
                  {canvasFirst && !hasMessages && (systemOpen ? (
                    <p className="design-drawer-empty system">
                      <strong>New design system chat</strong>
                      Describe a change to the system below. The agent works on a draft of the kit for you to review.
                    </p>
                  ) : (
                    <p className="design-drawer-empty">No messages yet. Describe what to design below.</p>
                  ))}
                </div>
                <div className="thread-bar" ref={barRef}>
                {thread.preset === "creator" && hasMessages && !thread.expertId && (
                  <details className="creator-thread-drafts">
                    <summary>App drafts</summary>
                    <CreatorDraftPicker key={thread.id} />
                  </details>
                )}
                {!studio && <TodoDock threadId={thread.id} />}
                <ShellDock threadId={thread.id} />
                <RequestDock threadId={thread.id} />
                {thread.expertId && <TeamStrip threadId={thread.id} expertId={thread.expertId} agent={thread.agent} leadModel={thread.model} />}
                {canvasFirst && !studio && <DrawerHandle buttonRef={drawerHandle} threadId={thread.id} open={drawerOpen} onToggle={() => setDrawerOpen(!drawerOpen)} />}
                {!designThread && <ComposerDocks />}
                <Composer
                  threadId={thread.id}
                  mode={
                    designThread ? (
                      <>
                        <DesignFenceChip />
                        <ThreadDesignStyle thread={thread} running={running} />
                        {thread.expertId && <ExpertChip expertId={thread.expertId} threadId={thread.id} />}
                      </>
                    ) : (
                      <>
                        <ThreadMode thread={thread} running={running} />
                        {thread.expertId && <ExpertChip expertId={thread.expertId} threadId={thread.id} />}
                      </>
                    )
                  }
                  model={<ThreadModel thread={thread} running={running} />}
                  meters={<ThreadMeters agent={thread.agent} threadId={thread.id} />}
                  lip={studio ? <ComposerLip threadId={thread.id} /> : undefined}
                  beforeModel={studio ? <StudioActions buttonRef={drawerHandle} threadId={thread.id} open={drawerOpen} onToggle={() => setDrawerOpen(!drawerOpen)} /> : undefined}
                  selectionPrompts={studio}
                />
                </div>
              </div>
            )}
          </>
        )}
        {/* Outside the wide branch: the shells stay mounted (hidden) while the browser has the main area. */}
        <TerminalDrawer />
      </main>
      {design && thread && project && (
        <Suspense fallback={<section className="design-canvas" aria-label="Design canvas" />}>
          <DesignCanvas threadId={thread.id} canvasFirst={canvasFirst} headSlot={canvasFirst ? headSlot : null} />
        </Suspense>
      )}
      {design && thread && project && !canvasFirst && (
        <Splitter
          orientation="vertical"
          controls="main"
          label="Resize chat and canvas"
          value={designChat.width}
          min={BOUNDS.designChat.min}
          max={designChat.max}
          defaultValue={designChatWidth(designChat.max + BOUNDS.designCanvas, null).width}
          collapsed={false}
          className="splitter-design"
          // The chat never collapses here (Enter would toggle it): only the width moves.
          onChange={(v, c) => !c && setPaneLayout({ designChat: v }, false)}
          onCommit={(v, c) => !c && setPaneLayout({ designChat: v }, true)}
        />
      )}
      <Splitter
        orientation="vertical"
        controls="sidebar"
        label="Resize sidebar"
        value={layout.sidebar}
        min={BOUNDS.sidebar.min}
        max={BOUNDS.sidebar.max}
        defaultValue={DEFAULT_LAYOUT.sidebar}
        collapsed={sidebarCollapsed}
        className="splitter-sidebar"
        onChange={(v, c) => setPaneLayout({ sidebar: v || layout.sidebar, sidebarCollapsed: c }, false)}
        onCommit={(v, c) => setPaneLayout({ sidebar: v || layout.sidebar, sidebarCollapsed: c }, true)}
      />
      {!wide && inspectorVisible && (
        <Splitter
          orientation="vertical"
          controls="inspector"
          label="Resize side panel"
          // The drawn width (a narrowed panel drags from where it is), capped relative to the window.
          value={pane.inspector ?? layout.inspector}
          min={BOUNDS.inspector.min}
          max={pane.inspectorMax}
          defaultValue={DEFAULT_LAYOUT.inspector}
          collapsed={layout.inspectorCollapsed}
          invert
          className="splitter-inspector"
          onChange={(v, c) => setPaneLayout(inspectorPatch(v, c), false)}
          onCommit={(v, c) => setPaneLayout(inspectorPatch(v, c), true)}
        />
      )}
      {inspectorVisible && pane.inspector !== null && <Inspector projectId={project?.id ?? null} />}
      <SettingsSheet />
      <MessageCenter />
      <Notice />
      <Library />
      <FloatingPlugins />
      <PluginModal />
      <CommandPalette />
      <SearchHost />
      <SwitchDialogHost />
      <AboutSheet />
      <ContextSheet />
      <McpSheet />
      <DoctorSheet />
      <ReferencesSheet />
      <Splash />
    </div>
  );
}

/** Creator starter prompts insert into the Composer without sending. */
function CreatorEmptyState() {
  const { setComposerDraft } = useStore.getState();
  const project = useStore((s) => s.projects.find((p) => p.id === s.selectedProjectId));
  return (
    <>
      <h1>Extend CubiQ</h1>
      <p>Start an extension or resume an app draft.</p>
      <div className="empty-actions" style={{ marginTop: 16 }}>
        <button type="button" className="button ghost" onClick={() => setComposerDraft("Build a sales dashboard with sample orders and revenue by day.")}>
          Build an app
        </button>
        <button type="button" className="button ghost" onClick={() => setComposerDraft("Create a skill that reviews a change against our release checklist.")}>
          Create a skill
        </button>
        <button type="button" className="button ghost" onClick={() => setComposerDraft("Add an MCP connector for our project issue tracker.")}>
          Add a connector
        </button>
        <button type="button" className="button ghost" disabled={!project || project.builtin} onClick={() => setComposerDraft("Design a warm editorial page theme with light and dark variants.")}>Create a page theme</button>
        <button type="button" className="button ghost" disabled={!project || project.builtin} onClick={() => setComposerDraft("Schedule a weekday morning summary of this project's changes.")}>Schedule a prompt</button>
      </div>
      {project?.builtin && <p className="note">Page themes and schedules need a project folder.</p>}
      <CreatorDraftPicker />
    </>
  );
}

function CreatorDraftPicker() {
  const projectId = useStore((s) => s.selectedProjectId);
  const thread = useSelectedThread();
  const tid = thread?.id ?? null;
  const mode = useStore((s) => thread?.permissionMode ?? s.draft.permissionMode ?? s.settings?.defaultPermissionMode);
  const [drafts, setDrafts] = useState<string[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  // A creation that started before the Creator thread existed also refreshes the newly mounted picker.
  const composerRevision = useStore((s) => s.composerDraft?.nonce);
  useEffect(() => {
    if (!projectId) return;
    let current = true;
    void api().listAppDrafts(projectId, tid).then((list) => { if (current) setDrafts(list); })
      .catch((err) => {
        if (current) {
          setDrafts([]);
          setError(String(err));
        }
      });
    return () => { current = false; };
  }, [projectId, tid, reload, composerRevision]);

  const open = async (draft: string, resume: boolean, template?: string) => {
    if (busy || (!resume && mode === "plan")) return;
    setBusy(true);
    setError("");
    const selected = (id: string) => {
      const state = useStore.getState();
      return state.selectedProjectId === projectId && state.selectedThreadId === id;
    };
    let id = tid;
    try {
      id ??= await useStore.getState().newThread();
      if (!id || !selected(id)) return;
      const state = useStore.getState();
      if (resume) {
        const app = await api().resumeAppDraft(id, draft);
        if (!selected(id)) return;
        setName(draft);
        if (app.error) state.showNotice(`${draft} can't preview yet: ${app.error}`);
        else state.openApp(app);
        state.setComposerDraft(`${mode === "plan" ? "Inspect" : "Continue working on"} the existing app draft ${draft} at ${JSON.stringify(app.path)}. `);
      } else {
        await api().openAppDraft(id, draft, template);
        if (selected(id)) state.setComposerDraft(`Continue working on the existing app draft ${draft}. `);
      }
    } catch (err) {
      if (id && selected(id)) useStore.getState().showNotice(String(err));
    } finally {
      setBusy(false);
      setReload((n) => n + 1);
    }
  };

  return <section className="creator-draft-picker" aria-label="App draft picker" aria-busy={busy}>
    <div className="empty-actions">
      <input aria-label="App draft name" placeholder="App draft name" value={name} onChange={(e) => setName(e.target.value)} />
      {([["Blank", undefined], ["Widget", "widget"], ["Dashboard", "dashboard"]] as const).map(([label, template]) => (
        <button type="button" key={label} className="button ghost" disabled={busy || mode === "plan" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)} onClick={() => void open(name, false, template)}>{label}</button>
      ))}
    </div>
    {mode === "plan" && <p className="note">Plan mode can inspect drafts. Switch to Ask or Auto-edit to create one.</p>}
    {error ? <div className="empty-actions" role="status">{error} <button type="button" className="button ghost" onClick={() => { setError(""); setReload((n) => n + 1); }}>Retry</button></div>
      : !drafts ? <p role="status">Loading app drafts…</p>
      : drafts.length === 0 ? <p className="note">No app drafts in this folder.</p>
      : <div className="empty-actions">{drafts.map((draft) => <button type="button" className="button ghost" key={draft} disabled={busy} onClick={() => void open(draft, true)}>Resume {draft}</button>)}</div>}
  </section>;
}

/** ⌘K: search threads, messages and the project's files; ">" hands off to the command palette. */
function SearchHost() {
  const open = useStore((s) => s.searchOpen);
  const projectId = useStore((s) => s.selectedProjectId);
  const projects = useStore((s) => s.projects);
  const agents = useStore((s) => s.agents);
  const running = useStore((s) => s.running);
  if (!open) return null;
  const s = useStore.getState();
  return (
    <SearchDialog
      projectId={projectId}
      projects={projects}
      agents={agents.map((a) => ({ id: a.id, label: a.label }))}
      runningThreadIds={Object.keys(running).filter((id) => running[id])}
      onOpenThread={(threadId) => {
        const thread = Object.values(useStore.getState().threads).flat().find((t) => t.id === threadId);
        if (thread) void s.selectProject(thread.projectId).then(() => s.selectThread(threadId));
      }}
      onOpenFile={(path) => (useStore.getState().selectedThreadId ? s.openArtifact(path) : void s.openInEditor({ path }))}
      onActions={(query) => s.setPaletteOpen(true, query)}
      onClose={() => s.setSearchOpen(false)}
    />
  );
}

/**
 * A canvas-first design thread's handle above the composer: it opens the transcript drawer, with a heartbeat while the
 * agent runs and its latest line, so the chat can stay closed while you watch the canvas.
 */
function DrawerHandle({ buttonRef, threadId, open, onToggle }: { buttonRef: Ref<HTMLButtonElement>; threadId: string; open: boolean; onToggle: () => void }) {
  const running = useStore((s) => Boolean(s.running[threadId]));
  const line = useStore((s) => lastAgentLine(s.events[threadId], s.live[threadId]));
  return (
    <button ref={buttonRef} className="design-drawer-handle" aria-expanded={open} aria-controls="design-drawer" title={open ? "Hide the chat (Esc)" : "Show the chat"} onClick={onToggle}>
      <IconChat />
      <span className="design-drawer-label">Chat</span>
      {running && <span className="thread-dot running" aria-label="Running" />}
      <span className="design-drawer-preview">{line || (running ? "Working…" : "")}</span>
      <ChevronUp size={14} strokeWidth={2} className="design-drawer-chev" aria-hidden />
    </button>
  );
}

/** The conversation while the browser holds the main area: the way back, and a heartbeat. */
function ConversationRail() {
  const thread = useSelectedThread();
  const running = useStore((s) => (thread ? Boolean(s.running[thread.id]) : false));
  return (
    <div className="conversation-rail">
      <button className="icon-button" title="Back to the conversation" aria-controls="inspector" onClick={() => useStore.getState().toggleBrowserWide()}>
        <IconArrowLeft />
      </button>
      {running && <span className="spinner" />}
    </div>
  );
}




function Notice() {
  const text = useStore((s) => s.notice);
  return text ? (
    <div className="toast" role="status">
      {text}
    </div>
  ) : null;
}
