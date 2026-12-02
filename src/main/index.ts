import { accessSync, appendFileSync, constants as fsConstants, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash, randomUUID } from "node:crypto";
import { homedir, release, tmpdir, type as osType } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import { BrowserWindow, Menu, app, dialog, ipcMain, nativeImage, nativeTheme, net, powerMonitor, protocol, safeStorage, shell, utilityProcess } from "electron";
import type { AboutInfo, AgentLimits, AppUpdateStatus, ContextPreview, CatalogProvider, DesignDevice, DesignExportFormat, DesignIntent, DesignKitEdit, DesignKitSampleRequest, DesignSystemEdit, DesignSystemOption, DevicePreset, IssueSummary, LinkMeta, LiveUpdate, McpOverview, ModelDiscovery, McpServerEntry, McpServerSpec, McpServerStatus, MemoryScope, MemoryType, OpenResult, PermissionDecision, Project, PlanDecision, ProviderInput, Question, ScreenshotInfo, SearchQuery, SendRequest, Settings, SkillOrigin, SkillsDelivery, SwitchMode, Thread, ThreadKind } from "../shared/types";
import type { HarnessTool } from "./agents/types";
import { CHATS_NAME, chatsRoot, isChatsRoot } from "./chats";
import { stepZoom, trafficLightPosition, zoomKey } from "../shared/zoom";
import type { AutomationInput } from "../shared/automations";
import { DESIGN_SCHEME, designDirName, designUrl, entryFile, serveDesign } from "./design/serve";
import { STYLE_PREVIEW_SCHEME } from "../shared/style-preview";
import { serveStylePreview } from "./design/style-preview";
import { DesignWatcher } from "./design/watch";
import { DesignDocuments, isFromAppWindow, parseDesignMutation, parseHistoryRequest } from "./design/documents";
import { KIT_CATALOG } from "./design/kit-catalog";
import { KitInstallError, KitStore } from "./design/kit-install";
import { ReferenceDownloadError, ReferenceStore } from "./design/references-store";
import { referenceSummary } from "./design/reference-system";
import { parseKitManifest } from "./design/kit-schema";
import type { DesignKitEnsureResult, DesignKitOption, DesignReferenceResult, DesignReferenceStatus } from "../shared/design-mutation";
import { readIssueConfig, readIssueSummary } from "./issues";
import { issueTools } from "./issues-tool";
import { offerPrompt, parseOffer } from "./issue-offer";
import { backgroundShot, pickBackground } from "./learn/background";
import { listDesignFiles, listDesignPages, pageDevice } from "./design/pages";
import { readTier } from "../shared/tiers";
import { readTarget } from "../shared/comments";
import { bridgeScript } from "./design/bridge";
import { buildDesignExport, exportFileName, pageTitleSource, type DesignExportDeps } from "./design/export";
import { lintScript, type LintResult } from "./design/lint";
import { AUTO_LINT_RULES, detectPins, lintWidth, styleAllows, withoutAllowed, type PageLint } from "./design/autolint";
import { kitIndexEntry, kitThemeIndex, type KitIndexEntry } from "./design/systems";
import { electronShotWindow } from "./design/shot-window";
import { Shooter } from "./design/shooter";
import { prepareTheme, readThemeFiles } from "./creator/themes";
import { ThemePreviews } from "./creator/theme-previews";
import { AppThemes } from "./apps/app-themes";
import { appThemeCaption } from "./apps/app-theme-captions";
import { stylePreviewUrl } from "../shared/style-preview";
import { prepareAutomation, checkAutomationAgent } from "./creator/automations";
import { parseTokens } from "./design/tokens";
import { DOC_SCHEME, documentUrl, pdfPageCount, serveDocument } from "./documents/serve";
import { documentTools } from "./documents/tools";
import { designTools, imageBudget } from "./design/tools";
import { selectorFor } from "./browser/picker";
import { execFile, spawnSync } from "node:child_process";
import { createAcpDriver } from "./agents/acp/driver";
import { setBinaryPins, warmBinaries } from "./agents/binaries";
import { createDoctor, pinsByCommand } from "./doctor";
import type { GatherDeps } from "./doctor/gather";
import { claudeOneShot, createClaudeDriver, resolvePackagedClaudeBinary } from "./agents/claude";
import { createCodexDriver } from "./agents/codex";
import { acpCapabilities, CLAUDE_CAPABILITIES, CODEX_CAPABILITIES } from "./agents/capabilities";
import { LimitsTracker } from "./agents/limits";
import { LimitsRefresher } from "./limits-refresher";
import { loadAcpAgents, onPath } from "./agents/registry";
import { BrowserController, isAllowedUrl } from "./browser/controller";
import { browserTools } from "./browser/tools";
import { withBrowserOnDemand } from "./browser/on-demand";
import { DevServers } from "./devserver/registry";
import { devServerTools } from "./devserver/tools";
import { Store } from "./db";
import { stableStringify } from "./cache-policy";
import { creatorTools } from "./creator/tools";
import { assertContained, ExtensionService } from "./extensions/install";
import { ExtensionStore } from "./extensions/store";
import { artifactKind, resolveInside } from "./artifacts";
import { createLinkPreviews, localImage } from "./link-preview";
import { saveAttachments } from "./attachments";
import { headContent } from "./git";
import { PreviewHost, utilityFork } from "./preview/host";
import { migrateLegacyData } from "./migrate-data";
import { startToolServer, type ToolServer } from "./mcp-http";
import { codeModes, createCodeServer } from "./code-mode";
import { configureCodeWorker } from "./harness/tools/code";
import { captureDesign, creatorFilesFromReview, listDesignApprovals, readDesignApproval, writeDesignSnapshot } from "./design/review";
import { REVIEW_VIEWPORTS } from "../shared/design";
import { TerminalManager } from "./terminal";
import { Service } from "./service";
import { startAutomations } from "./automations/app";
import { testConnection } from "./providers";
import { discoverModels, ModelsDev, pickSmallModel } from "./models-catalog";
import { injectionFor } from "./inject";
import { redactSecrets } from "./inject/redact";
import { opencodeVariants, withOpenCodeHiddenSkills, withOpenCodeReadDirs, withOpenCodeTeam, withOpenCodeVariant } from "./inject/opencode";
import { claudeAiSyncedSkills } from "./skills/folders";
import { ensureOpenCodeGuard, ensureOpenCodeGuardV2, withOpenCodeGuard } from "./inject/opencode-guard";
import { withOpenCodeV2 } from "./inject/opencode-v2";
import { BUILT_IN_GUARD, findPython } from "./guard";
import { PROVIDER_AGENT_PREFIX } from "./harness/driver";
import { ProviderAgents } from "./harness/register";
import { SessionStore } from "./harness/session";
import { pruneOutputDir } from "./harness/tools/bound";
import { createGuide, userGuidePath } from "./guide";
import { createExpertCatalog } from "./experts/catalog";
import { importExperts, removeImportedExpert } from "./experts/importer";
import { latestFileBy, readTeamFile, teamTools } from "./experts/team";
import { makeTranslate } from "./experts/translate";
import { EXPERT_ID_RE, teamAgents } from "../shared/experts";
import { buildContextPreview, mcpRow, skillsOf, toolTokens } from "./context-preview";
import { createMemory, memoryOn, memoryPrompt } from "./memory";
import { createMemoryApi } from "./memory/api";
import { createExtractor } from "./memory/extractor";
import { createLearner, type Learner, today } from "./learn";
import { LearnDb } from "./learn/db";
import { createVerifier } from "./learn/verify-app";
import { LEARN_DEFAULTS, type LessonAction } from "../shared/learn";
import { MemorySnapshots, PENDING_SESSION } from "./memory/snapshot";
import { MEMORY_READ_TOOL, MEMORY_WRITE_TOOL, memoryReadTool, memoryWriteTool } from "./memory/tool";
import { askUserTool, questionAnswerOf } from "./questions";
import { SettingsStore, type SecretBox } from "./settings";
import { agentCatalog, skillDetail } from "./library";
import { execCommandSync, fillUserEnvironment } from "./winspawn";
import { referenceEvents } from "./canonical-events";
import { smokeCanonicalEvents, smokeHandoff, smokeMigration, smokeProviders } from "./smoke-checks";
import { Editors, realHost } from "./editors";
import { readExternalMcp, readExternalSpec } from "./mcp/external";
import { gatewayPath, McpGateway } from "./mcp/gateway";
import { ManagedConnectors } from "./mcp/managed-connectors";
import { McpAuth } from "./mcp/oauth";
import { probeMcpUrl } from "./mcp/probe";
import { BUILT_IN_SERVER, isRemote, McpScopes, McpServerStore, McpToolsCache, migrateMcpSecrets, resolveSpec, testServer, viewOf } from "./mcp/servers";
import { cleanName } from "../shared/mcp-add";
import { expandEnvRefs } from "./mcp/vault";
import { McpVault } from "./mcp/vault";
import { callServerTool, MCP_ROUTER_MIN_TOOLS, McpClientPool, routerTools } from "./mcp/router";
import { appBridgeScript } from "./apps/bridge";
import { AppCalls } from "./apps/calls";
import { PluginTools } from "./apps/tools";
import { PluginBundles } from "./apps/bundles";
import { ManagedToolRules, managedCallPermission } from "./apps/tool-rules";
import { isMainMediatedServer } from "./agents/managed-permission";
import { PluginConnectors } from "./apps/connectors";
import { connectorCredentialKey, PluginConnectorCredentials } from "./apps/connector-credentials";
import { PluginConnectorAccounts } from "./apps/connector-accounts";
import { clientTransport } from "./mcp/transport";
import { AppRegistry, decodeAppKey } from "./apps/registry";
import { APP_SCHEME, appUrl, serveApp } from "./apps/serve";
import { AppChecker } from "./apps/check";
import { electronCheckWindow } from "./apps/check-window";
import { appDraftsDir, appEditDraftsDir, projectAppsDir } from "./apps/registry";
import { validateApp, appSize, isSmallPlacement } from "./apps/manifest";
import { SAMPLE_MODES, SAMPLE_VERSION } from "../shared/app-sample";
import { computeProposalDigest } from "./extensions/manifest";
import { DraftWatcher } from "./apps/watch";
import { APP_TEMPLATES, CREATOR_APP_PREVIEW_TOOL, creatorAppTools, listAppDrafts, resumeAppDraft } from "./creator/app-tools";
import { prepareAppEdit } from "./apps/manage";
import { providerWarning } from "../shared/provider-rules";
import { Updater, type UpdaterBackend } from "./updater";
import { MacSwapBackend, bundlePath, isAdHocSigned, spawnSwapHelper, type FoundUpdate } from "./mac-swap-updater";
import { checkFolder, privacyMessage, type PrivacyBlock } from "./mac-privacy";
import { defaultSkillsCandidates, findSkillsRoot } from "./skills/catalog";
import { codexCoveredSkills, withoutCodexCovered } from "./skills/codex-plugins";
import { discoverSkills } from "./skills/discover";
import { ensureModelSkillsDir, ensurePlugin, prunePluginSkillCopies } from "./skills/plugin";
import { SkillCatalogs, forAgent, inScope } from "./skills/sources";
import { skillTool } from "./skills/tool";
import { shellTools } from "./shell-tools";
import { ShellManager } from "./shells";
import { commitThread, draftMessage, folderState, mergeThread, pushThread, removeThreadWorktree, reviewState, type ReviewDeps } from "./worktree-review";

const here = fileURLToPath(new URL(".", import.meta.url));
const smoke = process.argv.includes("--smoke");

/**
 * Apps launched from the Dock get launchd's PATH, not the shell's, so
 * `npm -g` tools (codex, opencode) never resolve. Prepend the
 * usual user bin dirs before any agent detection or spawn.
 */
function augmentPath(env: NodeJS.ProcessEnv = process.env): void {
  const home = homedir();
  const extras = [
    join(home, ".local/bin"),
    join(home, ".bun/bin"),
    join(home, "Library/pnpm"),
    // fnm's stable alias for the active Node: where `npm install -g` puts bins.
    join(home, ".local/share/fnm/aliases/default/bin"),
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin",
  ];
  const current = (env.PATH ?? env.Path ?? "").split(delimiter);
  const prefix = extras.filter((dir) => !current.includes(dir) && existsSync(dir));
  if (!prefix.length) return;
  env.PATH = [...prefix, ...current].join(delimiter);
  env.Path = env.PATH;
}

/**
 * electron-updater, where the app can update itself: packaged builds on
 * macOS and Windows, and the AppImage on Linux. Never in dev or smoke runs.
 */
async function updaterBackend(): Promise<UpdaterBackend | null> {
  if (!app.isPackaged || smoke || process.env.UNSKILLED_NO_UPDATE) return null;
  if (process.platform === "linux" && !process.env.APPIMAGE) return null;
  const { default: updater } = await import("electron-updater");
  const auto = updater.autoUpdater;
  // A local feed for testing an update end to end without publishing a release.
  // Only a loopback URL counts, so the variable can't point the app elsewhere.
  const feed = process.env.CUBIQ_UPDATE_FEED;
  const localFeed = feed && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(feed) ? feed : null;
  if (localFeed) auto.setFeedURL({ provider: "generic", url: localFeed });
  if (process.platform !== "darwin") return auto;
  const appPath = bundlePath(process.execPath);
  if (!appPath) return auto;
  const run = (cmd: string, args: string[]) =>
    new Promise<{ stdout: string; stderr: string }>((done, fail) =>
      execFile(cmd, args, { encoding: "utf8" }, (err, stdout, stderr) => (err ? fail(err) : done({ stdout, stderr }))),
    );
  const signature = await run("/usr/bin/codesign", ["-dv", appPath]).then(
    (r) => r.stderr,
    (err: { stderr?: string }) => err.stderr ?? "not signed at all",
  );
  if (!isAdHocSigned(signature)) return auto; // a Developer ID build: Squirrel.Mac installs it
  // Swapping needs to replace the bundle where it is; a translocated or read-only copy can't update.
  if (appPath.includes("/AppTranslocation/") || !writable(dirname(appPath)) || !writable(appPath)) {
    console.warn(`update: ${appPath} can't be replaced in place, so this copy doesn't update itself`);
    return null;
  }
  auto.autoDownload = false;
  auto.autoInstallOnAppQuit = false;
  auto.logger = null;
  return new MacSwapBackend({
    check: () => auto.checkForUpdates() as Promise<FoundUpdate | null>,
    fileUrl: (info, file) =>
      localFeed
        ? new URL(file, localFeed).toString()
        : `https://github.com/cubisai/harness/releases/download/${info.tag ?? `cubiq-v${info.version}`}/${file}`,
    download: async (url, dest, onProgress) => {
      const res = await net.fetch(url);
      if (!res.ok || !res.body) throw new Error(`update download failed: HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length")) || 0;
      let transferred = 0;
      const progress = new Transform({
        transform(chunk, _enc, cb) {
          transferred += chunk.length;
          onProgress?.(transferred, total);
          cb(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), progress, createWriteStream(dest));
    },
    sha512: (path) =>
      new Promise((done, fail) => {
        const hash = createHash("sha512");
        createReadStream(path)
          .on("data", (chunk) => hash.update(chunk))
          .on("error", fail)
          .on("end", () => done(hash.digest("base64")));
      }),
    run,
    spawnDetached: spawnSwapHelper,
    writeFile: (path, text) => writeFileSync(path, text, { mode: 0o755 }),
    resetDir: (path) => {
      rmSync(path, { recursive: true, force: true });
      mkdirSync(path, { recursive: true });
    },
    exists: existsSync,
    quit: () => app.quit(),
    onWillQuit: (listener) => app.on("will-quit", listener),
    pid: process.pid,
    appPath,
    bundleId: "dev.aiharness.app",
    stagingDir: join(app.getPath("userData"), "pending-update"),
  });
}

function writable(path: string): boolean {
  try {
    accessSync(path, fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** build/icon.png, shipped next to the app's resources in a packaged build. */
function appIcon(): string {
  return app.isPackaged ? join(process.resourcesPath, "icon.png") : join(app.getAppPath(), "build", "icon.png");
}

function createWindow(): BrowserWindow {
  const isMac = process.platform === "darwin";
  const isWin = process.platform === "win32";
  // Mica needs Windows 11 (build 22000+); without it a transparent window shows through as grey.
  const mica = isWin && Number(release().split(".")[2] ?? 0) >= 22000;
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 880,
    minHeight: 560,
    show: false,
    title: "CubiQ",
    // macOS and Windows take the icon from the app bundle; Linux window managers read it from here.
    icon: process.platform === "linux" ? appIcon() : undefined,
    // A frameless-looking window on every OS: traffic lights inset on macOS,
    // native caption buttons overlaid on Windows and Linux.
    titleBarStyle: isMac ? "hiddenInset" : "hidden",
    // 14px lights centred on the 46px header, so they line up with its icons (DESIGN.md §2).
    trafficLightPosition: isMac ? { x: 16, y: 16 } : undefined,
    titleBarOverlay: isMac
      ? undefined
      : { color: "#00000000", symbolColor: nativeTheme.shouldUseDarkColors ? "#f5f5f7" : "#1d1d1f", height: 52 },
    vibrancy: isMac ? "sidebar" : undefined,
    visualEffectState: isMac ? "followWindow" : undefined,
    backgroundMaterial: mica ? "mica" : undefined,
    backgroundColor: isMac || mica ? "#00000000" : nativeTheme.shouldUseDarkColors ? "#1c1c1e" : "#f5f5f7",
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true, // the browser pane
      // Smoke drives real input and paint in a window that is never shown.
      backgroundThrottling: !smoke,
      // No vibrancy or Mica behind the window: the renderer paints the sidebar opaque.
      additionalArguments: [...(isMac || mica ? [] : ["--opaque-sidebar"]), ...(smoke ? ["--unskilled-smoke"] : [])],
    },
  });
  // The browser pane's <webview> gets no preload, no Node, and only web URLs.
  win.webContents.on("will-attach-webview", (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    if (smoke) webPreferences.backgroundThrottling = false;
    if (params.src && !isAllowedUrl(params.src)) event.preventDefault();
  });
  win.once("ready-to-show", () => {
    if (!smoke) win.show();
  });
  // Links open in the user's browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  // A file dropped outside a drop zone would load it in place of the app: the window only ever shows the app.
  const appIndex = pathToFileURL(join(here, "../renderer/index.html")).toString();
  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file:") && url.split(/[?#]/)[0] !== appIndex) event.preventDefault();
  });
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(join(here, "../renderer/index.html"));
  }
  return win;
}

/**
 * What the shared skill tool (`/mcp-skills`) leaves out: folders tool-mode agents
 * read themselves (OpenCode reads .agents and .claude). .cubiq is always served.
 */
const TOOL_SKILL_READS: SkillOrigin[] = ["project", "projectClaude", "shared"];

async function main(): Promise<void> {
  // The app was renamed: adopt a pre-rename data folder (threads, settings,
  // keys, skills) before anything reads userData, and before ready, while
  // Chromium hasn't opened its own files in the new folder. Not for an
  // explicit --user-data-dir (the caller chose the folder) or a smoke run.
  if (!smoke && !app.commandLine.hasSwitch("user-data-dir")) {
    try {
      const migrated = migrateLegacyData({ appData: app.getPath("appData"), target: app.getPath("userData"), legacyNames: ["AI Harness", "UnSkilled"] });
      if (migrated) console.log(`migrated data folder from ${migrated}`);
    } catch (err) {
      console.warn("data folder migration failed", err);
    }
  }

  // Registered before ready: unskilled-shot:// serves saved screenshots to the
  // renderer's <img>. A standard scheme so the file name is the URL host.
  // cubiq-file:// serves a thread's pdf and image files to the artifact panel.
  protocol.registerSchemesAsPrivileged([
    { scheme: "unskilled-shot", privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: "cubiq-file", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
    // cubiq-design:// serves a design thread's folder to the canvas's sandboxed frame (scripts on, no network).
    // corsEnabled: fonts always load in CORS mode, and the frame's origin is opaque, so a kit's fonts fail without it.
    { scheme: DESIGN_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
    // cubiq-style:// serves the style picker's previews: a style's tokens, fonts and the shared specimen (no scripts, no network).
    { scheme: STYLE_PREVIEW_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
    // cubiq-app:// serves an installed Creator app to its sandboxed frame: that app's files only, no network.
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
    // cubiq-doc:// serves a thread's folder to the hidden window that prints its HTML documents (no scripts, no network).
    { scheme: DOC_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
  await app.whenReady();
  configureCodeWorker(join(here, "code-worker.js"));
  // A dev run is the stock Electron binary: give its Dock tile the app's own icon.
  if (process.platform === "darwin" && !app.isPackaged) app.dock?.setIcon(appIcon());

  const userData = app.getPath("userData");
  mkdirSync(userData, { recursive: true });
  // The built-in Chats project's folder: made only when the user starts a chat.
  const chats = chatsRoot(userData);
  const shotsDir = join(userData, "screenshots");
  const shotInfo = (path: string): ScreenshotInfo => ({ path, url: `unskilled-shot://${basename(path).toLowerCase()}` });
  // Only bare .png names inside the screenshots folder: nothing else is reachable.
  protocol.handle("unskilled-shot", (req) => {
    const u = new URL(req.url);
    const name = decodeURIComponent(u.hostname || u.pathname.replace(/^\/+/, "")).toLowerCase();
    if (!/^[\w.-]+\.png$/.test(name)) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(join(shotsDir, name)).toString());
  });
  const store = new Store(join(userData, "unskilled.db"), () => settings.get().codeMode ?? "off");
  const extensions = new ExtensionStore(store.sql);
  // Content left behind by threads deleted before blobs were pruned on delete, off the startup path.
  setImmediate(() => store.pruneBlobs());
  // Saved tool output from old turns, likewise off the startup path.
  setImmediate(() => pruneOutputDir(join(userData, "harness-output")));
  const memory = createMemory({ root: join(userData, "memory", "projects"), home: homedir(), codexHome: process.env.CODEX_HOME || undefined });
  const secretBox: SecretBox = {
    // Smoke uses synthetic credentials; querying safeStorage can open an OS keychain prompt.
    // On Linux, isEncryptionAvailable() is true even with the plain-text fallback backend.
    available: !smoke && safeStorage.isEncryptionAvailable() && (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
    encrypt: (s) => safeStorage.encryptString(s).toString("base64"),
    decrypt: (b) => safeStorage.decryptString(Buffer.from(b, "base64")),
  };
  const settings = new SettingsStore(join(userData, "settings.json"), secretBox);
  // MCP header and env secrets, encrypted the same way, one entry per server.
  const mcpVault = new McpVault(join(userData, "mcp-secrets.json"), secretBox);
  const bundleCredentials = new PluginConnectorCredentials(mcpVault);
  // The Library's memory tab: notes, the enable switches, and a re-run of the import.
  const memoryApi = createMemoryApi({
    memory,
    settings,
    projectPath: (pid) => store.getProject(pid).path,
    home: homedir(),
    codexHome: process.env.CODEX_HOME || undefined,
  });
  // Provider keys reach an agent only through its own injection plan (src/main/inject);
  // this is the list every stored or broadcast event is scrubbed of. Cached, and
  // reset whenever a provider or credential changes.
  let secretsCache: string[] | null = null;
  const knownSecrets = () => [
    ...(secretsCache ??= settings
      .providers()
      .flatMap((p) => [settings.providerSecret(p.id), ...Object.values(settings.providerSecretHeaders(p.id))])
      .filter((s): s is string => Boolean(s))),
    // The vault caches what it decrypts, so this stays cheap per call.
    ...mcpVault.values(),
  ];
  nativeTheme.themeSource = settings.get().theme;
  const realProjectPath = (projectId: string): string | null => {
    try {
      const p = store.getProject(projectId);
      return isChatsRoot(p.path, chats) ? null : p.path;
    } catch { return null; }
  };
  const projectNameOf = (id: string): string => { try { return store.getProject(id).name; } catch { return "Unavailable project"; } };
  let pluginDeliveryReady = false;
  const appRegistry: AppRegistry = new AppRegistry({
    globalDir: join(userData, "apps"), stateFile: join(userData, "app-state.json"), favoritesFile: join(userData, "app-favorites.json"),
    projectPath: realProjectPath, draftsDir: (tid) => creatorDraftsDir(tid),
    installedError: (key) => bundles.runtimeError(key), installedParts: (key) => bundles.parts(key).map((part) => ({ ...part, ...(part.projectId ? { projectName: projectNameOf(part.projectId) } : {}) })),
  });
  const bundles: PluginBundles = new PluginBundles({
    db: store.sql, extensions, registry: appRegistry, dir: join(userData, "apps"),
    projectExists: (id) => { const path = realProjectPath(id); return Boolean(path && existsSync(path)); },
    authoringProject: (tid) => threadRealProject(tid),
    checkAgent: (input) => checkAutomationAgent(input, service.allDrivers().map((d) => ({ id: d.id, models: d.models().map((m) => m.id) }))),
    changed: (key, removed) => appsChanged(key, removed),
    interrupt: (tid) => service.interrupt(tid),
    // Startup admission opens only after every factory, transport and review
    // endpoint below is connected. Recovery alone never activates partial wiring.
    deliveryReady: () => pluginDeliveryReady,
    cleanupConnectorCredentials: (key, keep) => bundleCredentials.cleanup(key, keep),
  });
  // Recover synchronously before any catalog, tool transport or scheduler can admit bundle work.
  bundles.recover();
  let appThemes: AppThemes | null = null;
  const managedRules: ManagedToolRules = new ManagedToolRules({
    policy: bundles,
    thread: (id) => {
      const thread = threadOf(id);
      return thread ? { projectId: thread.projectId, permissionMode: thread.permissionMode, kind: thread.kind ?? "chat", agent: thread.agent, signal: service.turnSignal(id) } : null;
    },
    approve: (id, name, summary, signal) => service.permissionFromTool(id, `Tool · ${name}`, redactSecrets(summary, knownSecrets()), signal),
  });
  const skillCopyRoots = { plugin: join(userData, "harness-plugin"), model: join(userData, "harness-skills"), projects: join(userData, "harness-skills-projects") };
  let skillCopyError: string | null = null;
  const pruneSkillCopies = () => {
    try { prunePluginSkillCopies(skillCopyRoots, bundles.skills()); skillCopyError = null; }
    catch (e) { skillCopyError = `Owned skill delivery needs recovery; its files were kept. ${(e as Error).message}`; }
  };
  const skillCopyOptions = { assertSkill: (entry: import("../shared/types").SkillEntry) => bundles.assertSkill(entry), pluginSkills: () => bundles.skills() };
  const claudeSkillCopies = (entries: import("../shared/types").SkillEntry[], target: string) => {
    if (skillCopyError) throw new Error(skillCopyError);
    return ensurePlugin(entries, target, skillCopyOptions);
  };
  const modelSkillCopies = (entries: import("../shared/types").SkillEntry[], target: string) => {
    if (skillCopyError) throw new Error(skillCopyError);
    return ensureModelSkillsDir(entries, target, skillCopyOptions);
  };
  let bundleRulesRevision = bundles.rulesRevision();
  const root = findSkillsRoot(
    defaultSkillsCandidates({ resourcesPath: app.isPackaged ? process.resourcesPath : undefined, appPath: app.getAppPath() }),
  );
  const harnessDir = join(userData, "skills");
  mkdirSync(harnessDir, { recursive: true });
  const skills = new SkillCatalogs({
    legacyRoot: root,
    bundledDir: app.isPackaged ? join(process.resourcesPath, "skills") : join(app.getAppPath(), "resources", "skills"),
    harnessDir,
    disabled: () => settings.get().skills?.disabled ?? [],
    pluginSkills: () => bundles.skills(true),
  });
  const creatorDir = app.isPackaged ? join(process.resourcesPath, "creator") : join(app.getAppPath(), "resources", "creator");
  /**
   * The skills listing one agent carries for a cwd, priced the same by the
   * Context sheet and the first-turn breakdown. Null when the agent takes no
   * skills. "tool" mode's list is built once, so the tool and the names it
   * lists can't disagree.
   */
  const skillsInputFor = (delivery: SkillsDelivery | undefined, cwd: string | null, design = false, creator = false) => {
    if (!delivery) return null;
    const catalog = skillsFor(cwd);
    const toolSkills = forAgent(catalog, { mode: "tool", reads: TOOL_SKILL_READS }, new Set(), { design, creator });
    return {
      mode: delivery.mode,
      entries: catalog.modelSkills.filter((s) => inScope(s, { design, creator }))
        .map(({ name, description }) => ({ name, description })),
      tool: delivery.mode === "tool" ? managedRules.tool(skillTool(() => toolSkills, skillCopyOptions.assertSkill)) : undefined,
      toolNames: toolSkills.map((s) => s.name),
    };
  };
  const windows = new Set<BrowserWindow>();
  // Built after the service; a turn on a thread makes that thread's open pages read-only.
  let designDocuments: DesignDocuments | null = null;
  let pendingSequence = 0;
  let browserOwner: { threadId: string; turnId: string } | null = null;
  let browserSignal: AbortSignal | undefined;
  const pendingTypes = new Set<LiveUpdate["type"]>(["running", "queued", "permission", "permission-withdrawn", "plan-approval", "plan-approval-done", "question", "question-done", "automation-run"]);
  const broadcast = (update: LiveUpdate) => {
    if (update.type === "running" && !update.running && browserOwner?.threadId === update.threadId) {
      browserOwner = null; browserSignal = undefined; browser.setPaused(false);
      broadcast({ type: "browser-control", owner: null, paused: false });
    }
    if (pendingTypes.has(update.type)) update = { ...update, pendingSequence: ++pendingSequence };
    if (update.type === "running") designDocuments?.setBusy(update.threadId, update.running);
    for (const w of windows) if (!w.isDestroyed()) w.webContents.send("unskilled:update", update);
  };
  const refreshThemeCaptions = () => {
    if (process.platform === "darwin") return;
    const scheme = nativeTheme.shouldUseDarkColors ? "dark" : "light";
    for (const w of windows) if (!w.isDestroyed()) {
      const state = appThemes?.state(w.id);
      const caption = appThemeCaption(process.platform, scheme, state?.preview?.theme ?? state?.active ?? null);
      try { if (caption) w.setTitleBarOverlay(caption); }
      catch (error) { console.warn("app theme caption update unavailable", error); }
    }
  };
  appThemes = new AppThemes({ file: join(userData, "app-theme-state.json"), themes: () => bundles.themes(), proposal: (id) => extensions.get(id), changed: () => { refreshThemeCaptions(); broadcast({ type: "app-themes-changed" }); } });
  nativeTheme.on("updated", refreshThemeCaptions);
  app.on("browser-window-created", (_event, w) => {
    w.webContents.on("did-start-navigation", (_e, _url, inPlace, isMainFrame) => { if (isMainFrame && !inPlace) appThemes?.closeWindow(w.id); });
    w.on("closed", () => appThemes?.closeWindow(w.id));
  });
  // The app owns zoom (Settings › Text size): Chromium's own zoom would drift from the setting and from the
  // traffic lights, which macOS draws unzoomed, so they move to stay centred on the zoomed header.
  const applyZoom = (w: BrowserWindow) => {
    if (w.isDestroyed()) return;
    const zoom = settings.get().zoom ?? 1;
    w.webContents.setZoomFactor(zoom);
    if (process.platform === "darwin") w.setWindowButtonPosition(trafficLightPosition(zoom));
    // Windows and Linux: the caption buttons keep their share of the zoomed header (52px at 100%, see createWindow).
    else w.setTitleBarOverlay({ height: Math.round(52 * zoom) });
  };
  const stepAppZoom = (dir: -1 | 0 | 1) => {
    settings.update({ zoom: stepZoom(settings.get().zoom ?? 1, dir) });
    for (const w of windows) applyZoom(w);
    broadcast({ type: "settings", settings: settings.view() });
  };
  // macOS needs its own app menu for "About CubiQ" to reach the in-app sheet;
  // elsewhere the default menu stands. Built after `broadcast`, which it uses.
  if (process.platform === "darwin") {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: "CubiQ",
          submenu: [
            { label: "About CubiQ", click: () => broadcast({ type: "open-about" }) },
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" },
          ],
        },
        { role: "fileMenu" },
        { role: "editMenu" },
        {
          label: "View",
          submenu: [
            { role: "reload" },
            { role: "forceReload" },
            { role: "toggleDevTools" },
            { type: "separator" },
            // Shown for discovery; the keys themselves are caught in before-input-event (open()), on every OS.
            { label: "Actual Size", accelerator: "CmdOrCtrl+0", registerAccelerator: false, click: () => stepAppZoom(0) },
            { label: "Zoom In", accelerator: "CmdOrCtrl+=", registerAccelerator: false, click: () => stepAppZoom(1) },
            { label: "Zoom Out", accelerator: "CmdOrCtrl+-", registerAccelerator: false, click: () => stepAppZoom(-1) },
            { type: "separator" },
            { role: "togglefullscreen" },
          ],
        },
        { role: "windowMenu" },
      ]),
    );
  }
  // Plan rate limits: pushed by agents during turns and read on demand by the
  // refresher (launch, window focus, and a slow interval) so they survive
  // restarts, stay fresh while idle, and clear once a window resets.
  const limits = new LimitsTracker(
    (l) => broadcast({ type: "limits", limits: l }),
    {
      load: () => {
        try {
          const raw: unknown = JSON.parse(readFileSync(join(userData, "limits.json"), "utf8"));
          return Array.isArray(raw) ? (raw as AgentLimits[]) : [];
        } catch {
          return [];
        }
      },
      save: (all) => {
        try {
          writeFileSync(join(userData, "limits.json"), JSON.stringify(all));
        } catch {
          // A missing folder or full disk isn't worth failing a turn over.
        }
      },
    },
  );
  // The skills library's Python script when there is one; otherwise the same rules built in (guard-rules.ts), so the guard is always on.
  const guardScript = root?.skillsDir ? join(root.skillsDir, "git-guardrails", "scripts", "block-dangerous-git.py") : BUILT_IN_GUARD;
  // One guide for every agent: the app's, the user's, then the project's, stable for the session.
  const guide = createGuide({
    bundled: app.isPackaged ? join(process.resourcesPath, "CUBIQ.md") : join(app.getAppPath(), "resources", "CUBIQ.md"),
    global: userGuidePath(userData),
    designMode: app.isPackaged ? join(process.resourcesPath, "DESIGN-MODE.md") : join(app.getAppPath(), "resources", "DESIGN-MODE.md"),
    uiBlocks: () => settings.get().uiBlocks === true,
    issues: (cwd) => readIssueConfig(cwd) !== null,
  });
  // The expert catalogue: bundled personas shipped with the app, plus the user's imported ones.
  const experts = createExpertCatalog({
    bundledDir: app.isPackaged ? join(process.resourcesPath, "experts") : join(app.getAppPath(), "resources", "experts"),
    userDir: join(userData, "experts"),
  });
  /** The skill catalog for a cwd. An expert's package skills are never in it: they reach its agents as private prompt indexes. */
  function skillsFor(cwd: string | null) {
    return skills.forProject(cwd);
  }
  /** A generated skills folder's key: cwd, design and Creator. */
  const skillsKey = (cwd: string, design: boolean | undefined, creator = false) =>
    createHash("sha256")
      .update([cwd, ...(design ? ["design"] : []), ...(creator ? ["creator"] : [])].join("\0"))
      .digest("hex")
      .slice(0, 12);
  const driver = createClaudeDriver({
    // Lazy: both are made further down, with the tool server.
    codeMode: (threadId) => codeModeOf(threadId),
    codeTool: (threadId) => managedRules.tool(codeServer.tool(threadId), threadId),
    guide: (cwd, design) => guide.forCwd(cwd, design),
    pluginDir: (cwd, design, threadId) => {
      const creator = isCreatorThread(threadId);
      return claudeSkillCopies(
        forAgent(
          skillsFor(cwd),
          CLAUDE_CAPABILITIES.skillsDelivery,
          // Claude Code loads these itself; the plugin would list them twice.
          skills.namesIn([join(homedir(), ".claude", "skills"), join(cwd, ".claude", "skills")]),
          { design, creator },
        ),
        // Design and Creator threads get their own plugin (with their mode-only skills), so a chat thread's never changes.
        join(userData, "harness-plugin", skillsKey(cwd, design, creator)),
      );
    },
    skillDirs: () => [skills.dirs(null).bundled, skills.dirs(null).harness],
    ownSkillDirs: (cwd) => [join(homedir(), ".claude", "skills"), join(cwd, ".claude", "skills")],
    guardScript,
    // Deferred: memoryPromptFor is declared after this driver is created.
    memory: (projectId, threadId, sessionKey) => memoryPromptFor(projectId, threadId, sessionKey),
    onLimits: limits.for("claude"),
    injection: () => injectionFor(settings, "claude", process.env),
  });
  const browser = new BrowserController(
    (url) => broadcast({ type: "browser-open", url }),
    shotsDir,
    (text) => broadcast({ type: "browser-picked", text }),
    {
      onLog: (entry) => broadcast({ type: "browser-log", entry }),
      onScreenshot: (path) => broadcast({ type: "browser-screenshot", shot: shotInfo(path) }),
      onDevice: (device) => broadcast({ type: "browser-device", device }),
      onAction: (action, ref, url) => broadcast({ type: "browser-action", action, ref, url, owner: browserOwner }),
    },
  );
  // The pane is one target: a thread whose turn is running owns it until the turn ends (service is set up below).
  // takeImage is set up below with the design tools; it's only called once a turn runs.
  const tools = browserTools(browser, { takeImage: (threadId) => takeImage(threadId),
    turnSignal: (id) => service.turnSignal(id), onOwner: (threadId, signal) => {
      if (browserSignal === signal) return;
      browserSignal = signal;
      browserOwner = { threadId, turnId: randomUUID() };
      broadcast({ type: "browser-control", owner: browserOwner, paused: false });
    },
  });
  const memoryEnabled = (pid: string) => memoryOn(settings.get(), pid);
  const memoryTools = [memoryReadTool({ store: memory.store, enabled: memoryEnabled }), memoryWriteTool({ store: memory.store, enabled: memoryEnabled })];
  // Dev servers the app starts for the agent (P5.5); only these are ever stopped, all of them on quit.
  const devServers = new DevServers();
  const devTools = devServerTools(devServers, (pid) => {
    try {
      return store.getProject(pid).path;
    } catch {
      return null;
    }
  });
  // A stable array identity: the tool list must not change mid-conversation.
  const allTools = [...tools, ...devTools, ...memoryTools];
  const memorySnapshots = new MemorySnapshots(join(userData, "memory", "projects"));
  // Snapshots of deleted threads (and stale ones), off the startup path.
  setImmediate(() => {
    try {
      memorySnapshots.prune(new Set(store.listProjects().flatMap((p) => store.listThreads(p.id).map((t) => t.id))));
    } catch {
      // Best-effort housekeeping.
    }
  });
  /** The memory block for a project, with notes that name only missing files flagged; every caller uses this, so frozen blocks and their update diffs agree. */
  const memoryBlockFor = (projectId: string) => {
    const root = store.getProject(projectId).path;
    return memory.store.blockIndex(projectId, (rel) => existsSync(join(root, rel)));
  };
  // The learner is created below, after memoryPromptFor needs it: a late-bound reference.
  let learnerRef: Learner | null = null;
  /**
   * The memory block every agent gets, plus the project's active lessons, or
   * null when both are empty. With a thread it's frozen per agent session (null
   * sessionKey = a new session), so a note written mid-session never changes the
   * prompt the cache was built on. Never throws: memory must not block a turn.
   */
  const memoryPromptFor = (projectId: string, threadId?: string, sessionKey?: string | null): string | null => {
    try {
      const compute = (): string => {
        const parts: string[] = [];
        if (memoryOn(settings.get(), projectId)) {
          memory.ensure(projectId, store.getProject(projectId).path);
          const block = memoryPrompt(memoryBlockFor(projectId).text);
          if (block) parts.push(block);
        }
        const lessons = learnerRef?.lessonsBlockFor(projectId, threadId);
        if (lessons) parts.push(lessons);
        return parts.join("\n\n");
      };
      const out = threadId ? memorySnapshots.get(threadId, sessionKey ?? PENDING_SESSION, compute) : compute();
      return out || null;
    } catch {
      return null;
    }
  };
  /**
   * What a live session's frozen memory block is missing, or null when nothing
   * changed. Diffed as raw block lines so it lines up with what get() stored.
   * Never throws: memory must not block a turn.
   */
  const memoryUpdateFor = (projectId: string, threadId: string): string | null => {
    try {
      if (!memoryOn(settings.get(), projectId)) return null;
      memory.ensure(projectId, store.getProject(projectId).path);
      return memorySnapshots.updates(threadId, memoryBlockFor(projectId).text);
    } catch {
      return null;
    }
  };
  // Launched from an older terminal, the app would miss user variables agents read (a provider key in OpenCode's config).
  fillUserEnvironment();
  augmentPath();
  // Claude first (the default for new threads), then any installed ACP agents.
  // Opt-in agents (Antigravity) start only after Settings recorded the acknowledgement; a change applies on restart.
  const { agents: acpAgents, custom: customAgents, problems } = loadAcpAgents(join(userData, "agents.json"), undefined, {
    optedIn: settings.antigravityEnabled(),
  });
  for (const p of problems) console.warn(p);
  const modelSkillsDir = join(userData, "harness-skills");
  // Renders design pages off screen for the design tools and Export; its window exists only while used.
  const shooter = new Shooter(electronShotWindow);
  const designLintJs = lintScript(selectorFor);
  // GradientDeck's design references: downloaded once, on the user's say-so, never bundled.
  const referenceStore = new ReferenceStore(join(userData, "design-references", "gradientdeck"));
  // The picker's adapted previews: a cache keyed by file hash, never a design's pin.
  const referencePreviews = join(userData, "design-references", "previews");
  referenceStore.cleanStaging();
  // Each design thread's own tools (bound to it), made once so its list keeps the same identity.
  const designToolLists = new Map<string, HarnessTool[]>();
  // An agent that resends every image of its session (OpenCode) gets only its declared number back from the design tools.
  const takeImage = imageBudget((id) => {
    try {
      const thread = store.getThread(id);
      return { limit: service.capabilitiesOf(thread.agent)?.sessionImageLimit ?? null, sessionId: thread.sessionId };
    } catch {
      return null;
    }
  });
  const designToolsOf = (threadId: string): HarnessTool[] => {
    let list = designToolLists.get(threadId);
    if (!list) {
      list = designTools(
        {
          root: (id) => service.designRoot(id),
          folder: (id) => designDirName(id),
          url: (id, rel) => designUrl(id, rel),
          screenshot: (url, opts) => shooter.screenshot(url, opts),
          evaluate: (url, width, height, script) => shooter.evaluate(url, width, height, script),
          lintScript: designLintJs,
          saveCritique: (id, markdown) => service.saveCritique(id, markdown),
          // Every argument passes through: dropping one (the reference) silently fell back to Foundation's base theme.
          setDirection: (...args) => service.setDesignDirection(...args),
          kitIndex: () => {
            let kits: KitIndexEntry[] = [];
            try {
              kits = kitIndexEntries();
            } catch {
              // The kit store isn't ready: Foundation's themes still list.
            }
            return kitThemeIndex(kits, referenceSummary(referenceStore));
          },
          kits: {
            inspect: (id, query) => service.kits.inspect(id, query),
            ground: (id, rel) => service.kits.ground(id, rel),
            preview: (id, ui, props) => service.kits.previewForAgent(id, ui, props),
            save: (id) => service.kits.saveForAgent(id),
            applyTokens: (id, rel, tokens) => service.kits.applyTokens(id, rel, tokens),
          },
          // Always given, so the tools are always listed; before a download they say so.
          references: referenceStore,
          takeImage,
        },
        threadId,
      );
      designToolLists.set(threadId, list);
    }
    return list;
  };
  const designThreadTools = new Map<string, HarnessTool[]>();
  /** Where a team thread's members leave results and notes: the app's data folder, never the project. */
  const teamRunDir = (threadId: string) => join(userData, "team-runs", threadId);
  const teamToolLists = new Map<string, { expertId: string; tools: HarnessTool[] }>();
  /** A thread's team channel (team_write/read/post/board) when its expert is a team; none for every other thread. */
  const teamToolsOf = (threadId: string | undefined): HarnessTool[] => {
    if (!threadId) return [];
    let expertId: string | null;
    try {
      expertId = store.getThread(threadId).expertId ?? null;
    } catch {
      return [];
    }
    const members = expertId ? teamAgents(experts.get(expertId) ?? { kind: "agent" }).map((m) => m.id) : [];
    if (!expertId || !members.length) return [];
    const hit = teamToolLists.get(threadId);
    if (hit?.expertId === expertId) return hit.tools;
    const list = teamTools({ dir: teamRunDir(threadId), members, onNote: (note) => service.teamNote(threadId, note) });
    teamToolLists.set(threadId, { expertId, tools: list });
    return list;
  };
  // Always offered: adding them when the tab opens would rewrite the prompt prefix and reload the session.
  // A design thread also gets the design tools (its kind never changes, so its list is stable too); a chat thread's is untouched.
  // A team thread also gets its team channel.
  const harnessTools = (thread?: Thread): HarnessTool[] => {
    const team = teamToolsOf(thread?.id);
    if (thread?.kind !== "design") return managedRules.tools(team.length ? [...allTools, ...team] : allTools, thread?.id);
    let list = designThreadTools.get(thread.id);
    if (!list) designThreadTools.set(thread.id, (list = [...allTools, ...designToolsOf(thread.id)]));
    return managedRules.tools(team.length ? [...list, ...team] : list, thread.id);
  };
  // Background shells (Track G): one manager for the app, killed on quit. Every agent gets
  // shell_start/output/stop/list, bound to its thread (Claude's own background Bash is turned away).
  const shells = new ShellManager({ onChange: (shell) => broadcast({ type: "shell", shell }) });
  const shellToolLists = new Map<string, HarnessTool[]>();
  const shellToolsOf = (threadId: string): HarnessTool[] => {
    let list = shellToolLists.get(threadId);
    if (!list) {
      list = shellTools(threadId, {
        manager: shells,
        cwdOf: (id) => {
          const thread = threadOf(id);
          return thread ? service.cwdOf(thread) : null;
        },
        guardScript,
      });
      shellToolLists.set(threadId, list);
    }
    return list;
  };
  // Browser tools on demand, for agents that load every tool up front; Claude finds deferred tools itself.
  const browserOnDemand = (thread: Thread): boolean => drivers.find((d) => d.id === thread.agent)?.capabilities.toolSearch !== true;
  // Word, PowerPoint, Excel and PDF files built in the app from the model's content: same for every agent and mode.
  const bundledSkills = skills.dirs(null).bundled;
  const documentToolLists = new Map<string, HarnessTool[]>();
  const documentToolsOf = (threadId: string): HarnessTool[] => {
    let list = documentToolLists.get(threadId);
    if (!list) {
      const folder = (id: string): string | null => {
        const thread = threadOf(id);
        return thread ? service.cwdOf(thread) : null;
      };
      list = documentTools(
        {
          folder,
          scriptsDir: bundledSkills,
          packagesRoot: app.getAppPath(),
          pdfTemplate: join(bundledSkills, "pdf", "assets", "report.html"),
          printPdf: async (id, htmlRel, pdfRel) => {
            const root = folder(id);
            if (!root) throw new Error("This thread has no folder.");
            const printed = await shooter.document(documentUrl(id, htmlRel));
            writeFileSync(join(root, pdfRel), printed.pdf);
            return { pages: pdfPageCount(printed.pdf), text: printed.text, png: printed.png };
          },
          takeImage,
        },
        threadId,
      );
      documentToolLists.set(threadId, list);
    }
    return list;
  };
  // A thread's own tools, served over MCP on `?s=`: its background shells and its document tools.
  const threadToolLists = new Map<string, HarnessTool[]>();
  // issue_create, only where the thread's folder has a tracker; fixed with the rest of the thread's list.
  const issueToolsOf = (threadId: string): HarnessTool[] => {
    const thread = threadOf(threadId);
    if (!thread) return [];
    const cwd = service.cwdOf(thread);
    if (!readIssueConfig(cwd)) return [];
    return issueTools(
      {
        folders: () => ({ project: cwd, thread: cwd }),
        screenshotsDir: shotsDir,
        link: (id, issue) => broadcast({ type: "thread", thread: service.setThreadIssue(id, issue) }),
        notice: (id, text) => service.emitFromTool(id, { kind: "notice", text }),
      },
      threadId,
    );
  };
  /** A Creator thread's app drafts folder, inside its own folder (the project, or the chat's folder). */
  const creatorDraftsDir = (threadId: string): string | null => {
    const t = threadOf(threadId);
    if (!t || t.kind === "design" || t.preset !== "creator") return null;
    try {
      const cwd = service.cwdOf(t);
      const editing = appEditDraftsDir(cwd, threadId);
      return existsSync(editing) ? editing : appDraftsDir(cwd);
    } catch {
      return null;
    }
  };
  /** The thread's project when it is a real one (not Chats). */
  const threadRealProject = (threadId: string): string | null => {
    const t = threadOf(threadId);
    return t && realProjectPath(t.projectId) ? t.projectId : null;
  };
  const creatorToolsOf = (threadId: string): HarnessTool[] => {
    const thread = threadOf(threadId);
    if (!thread || thread.kind === "design" || thread.preset !== "creator") return [];
    const appTools = creatorAppTools(
      {
        templatesDir: join(creatorDir, "templates"),
        draftsDir: creatorDraftsDir,
        threadOf,
        appInfo: (key) => appRegistry.info(key),
        openPreview: (tid, info) => broadcast({ type: "app-open", threadId: tid, app: info }),
        watch: (key, tid, dir) => draftWatcher.watch(key, tid, dir),
        check: (key, src, opts) => appChecker.check(key, src, opts),
        takeImage,
        connectorTools: async (tid, server) => {
          const target = effectiveMcp(threadRealProject(tid), tid).find((s) => s.name === server && s.enabled === true);
          if (!target) return { ok: false, error: `No enabled connector named "${server}" for this thread. creator_inspect topic "installed" lists them.` };
          await mcpTools.refresh([target], 20_000);
          const listing = mcpTools.peek(target.spec);
          if (!listing || !listing.ok) return { ok: false, error: `Couldn't list "${server}": ${listing?.error ?? "it didn't answer"}.` };
          return { ok: true, tools: listing.tools };
        },
        callReadOnly: (tid, server, tool, args) =>
          callConnector(
            threadRealProject(tid) ?? undefined,
            server,
            tool,
            args,
            service.turnSignal(tid),
            async (found) => !found.readOnly ? `"${server}.${tool}" isn't marked read-only; the test only runs read-only tools.` : bundles.rules({ kind: "connector", server, tool }, true) === "ask" ? "This connector requires an explicit user approval; the read-only check did not run it." : null,
            tid,
          ),
      },
      threadId,
    );
    return [...creatorTools(
      {
        creatorDir,
        bundledSkillsDir: skills.dirs(null).bundled,
        chatsRoot: chats,
        threadOf,
        projectOf: (id) => {
          try {
            return store.getProject(id);
          } catch {
            return null;
          }
        },
        cwdOf: (t) => service.cwdOf(t),
        skillsForProject: (cwd) => skills.forProject(cwd),
        mcpOverview: (pid) => mcpOverview(pid),
        extensions,
        emitProposal: (id, proposalId) => service.emitFromTool(id, { kind: "extension-proposal", proposalId }),
        draftsDir: creatorDraftsDir,
        apps: (pid) => appRegistry.list(pid),
        appThemes: () => appThemes!.state(0),
        prepareTheme: (name, config, pid) => prepareTheme(name, config, (base) => creatorThemeBase(pid, base)),
        themes: (pid) => service.kits.groups(pid).flatMap((g) => g.themes.map((t) => ({ id: t.id, name: t.name }))),
        themeTokens: (pid, id) => {
          const base = creatorThemeBase(pid, id);
          if (!base?.tokensCss || statSync(base.tokensCss).size > 128 * 1024) throw new Error("No local token file for that base.");
          return parseTokens(readFileSync(base.tokensCss, "utf8")).flatMap((g) => g.tokens).slice(0, 64);
        },
        prepareAutomation: (name, config, t) => prepareAutomation(name, config, t, service.allDrivers().map((d) => ({ id: d.id, models: d.models().map((m) => m.id) }))),
        automations: (pid) => automations.overview(pid).automations.map((a) => ({ id: a.id, name: a.name, enabled: a.enabled, scheduleText: a.scheduleText })),
        previewTheme: async (id, scheme) => {
          const p = extensions.get(id);
          if (!p || p.scope.kind !== "project" || !themePreviews.system(p.scope.projectId, `creator:${id}`)) return { text: "Theme preview is unavailable; its base may have changed. Create a new proposal.", isError: true };
          if (!takeImage(threadId)) return { text: "Theme specimen is available on the review card; image budget reached." };
          const shot = await shooter.screenshot(stylePreviewUrl(p.scope.projectId, `creator:${id}`, scheme), { width: 900, height: 700 });
          return { text: `Isolated ${scheme} page theme at 900×700; no live page changed.`, imagePng: shot.png.toString("base64") };
        },
      },
      threadId,
    ), ...appTools];
  };
  const threadOwnTools = (threadId: string): HarnessTool[] => {
    let list = threadToolLists.get(threadId);
    if (!list) threadToolLists.set(threadId, (list = managedRules.tools([...shellToolsOf(threadId), ...documentToolsOf(threadId), ...issueToolsOf(threadId), ...creatorToolsOf(threadId), ...pluginTools.tools(threadId, threadRealProject(threadId))], threadId)));
    return list;
  };
  // A turn's tools: the app's, plus the thread's shell and document tools (not in a design thread, whose tools are its own).
  const turnTools = (thread?: Thread): HarnessTool[] => {
    if (!thread || thread.kind === "design") return harnessTools(thread);
    const list = [...harnessTools(thread), ...threadOwnTools(thread.id)];
    return managedRules.tools(browserOnDemand(thread) ? withBrowserOnDemand(list) : list, thread.id);
  };
  // Code mode, fixed per thread for this app run (a session's tool list never changes).
  const codeModeOf = codeModes((id) => store.codeMode(id));
  const threadOf = (threadId: string): Thread | null => {
    try {
      return store.getThread(threadId);
    } catch {
      return null;
    }
  };
  // run_code over MCP (Claude in-process, Codex, OpenCode v1, ACP agents): read-only tools CubiQ runs, child rows in the thread.
  const codeServer = createCodeServer({
    cwdOf: (id) => {
      const thread = threadOf(id);
      return thread ? service.cwdOf(thread) : null;
    },
    projectOf: (id) => threadOf(id)?.projectId ?? undefined,
    appTools: (id) => {
      const thread = threadOf(id);
      const pid = thread?.projectId ?? undefined;
      return [...harnessTools(thread ?? undefined), ...(effectiveMcp(pid ?? null, id).length ? routedTools(pid, id) : [])];
    },
    parentOf: (id, code) => service.scriptParent(id, code),
    emit: (id, event) => service.emitFromTool(id, event),
    uiBlocks: () => settings.get().uiBlocks === true,
    turnSignal: (id) => service.turnSignal(id),
    outputDir: join(userData, "harness-output"),
    guardScript,
  });
  /** Drop a deleted thread's cached tool lists and code-mode state. */
  const forgetThread = (id: string): void => {
    for (const map of [designToolLists, designThreadTools, shellToolLists, teamToolLists, documentToolLists, threadToolLists] as Map<string, unknown>[]) map.delete(id);
    codeServer.forget(id);
    codeModeOf.forget(id);
    draftWatcher.forgetThread(id);
    pluginConnectors.forgetThread(id);
    managedConnectors.forgetThread(id);
    managedRules.forgetThread(id);
  };
  // Started on first use, for Codex and ACP agents, which take tools over MCP.
  let toolServer: Promise<ToolServer> | null = null;
  // `/mcp-skills` adds the skill tool for agents in "tool" delivery mode.
  const getToolServer = (): Promise<ToolServer> =>
    (toolServer ??= startToolServer(
      harnessTools,
      // The project's skills too (.cubiq, .claude), which tool-mode agents don't read themselves.
      // A design or Creator thread's (named by `?t=`) list adds its mode-only skills.
      (pid, tid) => [
        skillTool(() => forAgent(skillsFor(projectPathOf(pid ?? null)), { mode: "tool", reads: TOOL_SKILL_READS }, new Set(), { design: isDesignThread(tid), creator: isCreatorThread(tid) }), skillCopyOptions.assertSkill),
      ],
      (pid, tid) => routedTools(pid, tid),
      () => threadTools,
      undefined,
      (req, res, scope, name) => scope === "plugin" ? pluginConnectors.handle(req, res, name) : scope === "managed" ? managedConnectors.handle(req, res, name) : mcpGateway.handle(req, res, scope, name),
      // `?d=` (Codex) or `?t=` (ACP) naming a design thread adds its design tools; a team thread's adds its team channel.
      (tid) => [...(isDesignThread(tid) ? designToolsOf(tid) : []), ...teamToolsOf(tid)],
      // `?c=` (put on by a driver whose thread has code mode on) adds that thread's run_code.
      (tid) => (codeModeOf(tid) !== "off" ? [codeServer.tool(tid)] : []),
      // `?s=` (put on by a driver whose thread's tools carry them) adds that thread's background-shell and document tools.
      (tid) => threadOwnTools(tid),
      (list, tid) => managedRules.tools(list, tid),
    ));
  // Served only on a thread's own URL (`?t=`): ACP agents' question tool, answered in the app's card.
  const threadTools: HarnessTool[] = [askUserTool((threadId: string, questions: Question[], signal?: AbortSignal) => service.askFromTool(threadId, questions, signal))];
  const drivers = [
    driver,
    // Codex when it's installed: the same model-invoked skills as an extra skills root, and the browser tools over MCP.
    ...(onPath("codex")
      ? [
          createCodexDriver({
            command: "codex",
            args: ["app-server"],
            clientVersion: app.getVersion(),
            catalogDir: () => userData,
            rolesDir: join(userData, "codex-roles"),
            guardScript,
            guide: (cwd, design) => guide.forCwd(cwd, design),
            memory: memoryPromptFor,
            extensions: extensionsFor("codex"),
            // Per project: Codex reads .agents/skills itself, but not .cubiq or .claude.
            // A design thread's set adds the design-only skills, in a folder of its own.
            // The bundled Office skills that Codex's own document plugins cover stay out (skills/codex-plugins.ts).
            skillsDir: (cwd, design, threadId) =>
              cwd
                ? modelSkillCopies(
                    withoutCodexCovered(forAgent(skillsFor(cwd), CODEX_CAPABILITIES.skillsDelivery, new Set(), { design, creator: isCreatorThread(threadId) }), codexCoveredSkills()),
                    join(`${modelSkillsDir}-projects`, skillsKey(cwd, design, isCreatorThread(threadId))),
                  )
                : modelSkillCopies(withoutCodexCovered(forAgent(skills.global(), CODEX_CAPABILITIES.skillsDelivery), codexCoveredSkills()), modelSkillsDir),
            toolServer: getToolServer,
            codeMode: codeModeOf,
            // run_code as a dynamic tool (top-level, not deferred behind Codex's tool search); the MCP copy stays as fallback.
            codeTool: (tid) => managedRules.tool(codeServer.tool(tid), tid),
            onLimits: limits.for("codex"),
            injection: () => injectionFor(settings, "codex", process.env),
          }),
        ]
      : []),
    ...acpAgents.map((config) => {
      // OpenCode can't ask before every shell command, so its guard is a plugin
      // injected into its config. The plugin puts every command to the app, which runs
      // the git guardrail (script or built-in rules), so it blocks in every mode.
      // The plugin also runs the Python script itself when there is a real script file.
      const python = config.guardPlugin === "opencode" && guardScript !== BUILT_IN_GUARD ? findPython() : null;
      const driverConfig =
        config.guardPlugin === "opencode"
          ? { ...config, capabilities: { ...config.capabilities, preToolGuard: true, guardEnforcement: { ask: "block" as const, "auto-edit": "block" as const, plan: "block" as const, full: "block" as const } } }
          : config;
      return createAcpDriver(driverConfig, {
        skillsDir: () => modelSkillCopies(forAgent(skills.global(), acpCapabilities(config).skillsDelivery), modelSkillsDir),
        clientVersion: app.getVersion(),
        toolServer: getToolServer,
        codeMode: codeModeOf,
        guardScript,
        guide: (cwd, design) => guide.forCwd(cwd, design),
        memory: memoryPromptFor,
        extensions: extensionsFor(config.id),
        mcpRouting: (_pid, servers) => mcpRoutingFor(servers),
        ...(config.effortVia === "opencode-variants" ? { variants: () => opencodeVariants(config.command) } : {}),
        injection: (ctx) => {
          let plan = injectionFor(settings, config.id, process.env);
          // Always loaded: it asks CubiQ before edits and commands; the git guard inside needs Python.
          // OpenCode v2 (the driver reads the CLI's major version) takes a plugin package and v2-shaped config.
          const v2 = (ctx?.major ?? 1) >= 2;
          if (config.guardPlugin === "opencode") {
            const dir = join(userData, "opencode");
            plan = withOpenCodeGuard(plan, { pluginUrl: v2 ? ensureOpenCodeGuardV2(dir) : ensureOpenCodeGuard(dir), ...(python ? { script: guardScript, python } : {}) });
          }
          // After the guard, so both the plugin and the variant survive.
          if (ctx?.effort) plan = withOpenCodeVariant(plan, ctx.effort);
          // An expert team's members, as this thread's subagents (OpenCode only; other ACP agents run the team as one agent).
          if (ctx?.team?.length && config.injector === "opencode") plan = withOpenCodeTeam(plan, ctx.team, [ctx.teamLead ?? "build", "build"]);
          // The expert's private package skills sit outside the project: let its agents read them without a prompt.
          if (ctx?.expertRoot && config.injector === "opencode") plan = withOpenCodeReadDirs(plan, [ctx.expertRoot]);
          // OpenCode reads ~/.claude/skills all the way down, claude.ai's synced copies too: hide those (they need claude.ai's tools).
          if (config.injector === "opencode") {
            const home = homedir();
            plan = withOpenCodeHiddenSkills(plan, claudeAiSyncedSkills(join(home, ".claude", "skills"), [join(home, ".agents", "skills"), join(home, ".config", "opencode", "skill"), join(home, ".config", "opencode", "skills")]));
          }
          // Last, so every injector above writes the v1 shape and is translated once.
          if (v2 && config.injector === "opencode") plan = withOpenCodeV2(plan);
          return plan;
        },
      });
    }),
  ];
  // Resolve each installed CLI once in the background: the `--version` probes
  // are slow for some installs, so the Library's binary rows fill in without
  // blocking startup. Best-effort: a missing CLI just isn't warmed.
  const warmCommands = [
    "claude",
    "codex",
    ...acpAgents.filter((a) => !a.command.includes("/") && !a.command.includes("\\") && onPath(a.command)).map((a) => a.command),
  ];
  void warmBinaries(warmCommands)
    .then(() => broadcast({ type: "agents" }))
    .catch(() => {});
  // Read limits on demand for whichever drivers can be asked (they expose
  // readLimits; the rest are skipped). The tracker seeds from disk and the
  // first check runs shortly after launch.
  const refresher = new LimitsRefresher({
    drivers: drivers.map((d) => ({ agent: d.id, readLimits: d.readLimits?.bind(d) })),
    tracker: limits,
  });
  const limitsTimer = setInterval(() => void refresher.tick(), 60_000);
  limitsTimer.unref?.();
  const firstLimitsCheck = setTimeout(() => void refresher.tick(), 10_000);
  firstLimitsCheck.unref?.();
  app.on("browser-window-focus", () => {
    refresher.setActive(true);
    void refresher.onFocus();
  });
  app.on("browser-window-blur", () => {
    if (!BrowserWindow.getFocusedWindow()) refresher.setActive(false);
  });
  // Model lists that only appear once an agent has run: ask for them now so
  // the picker isn't empty on first open. Each driver notifies when ready.
  for (const d of drivers) {
    void (d.refreshModels?.() ?? Promise.resolve()).finally(() => broadcast({ type: "agents" }));
  }
  const mcpStore = new McpServerStore(join(userData, "mcp.json"), mcpVault);
  const mcpProjectDir = (projectId: string) => join(userData, "projects", projectId);
  const mcpScopes = new McpScopes(mcpStore, mcpProjectDir, mcpVault);
  // Move any plain-text secrets left in mcp.json files from before the vault into it now, off the startup path.
  setImmediate(() => migrateMcpSecrets(mcpStore, mcpScopes, join(userData, "projects")));
  // The enabled servers' tool schemas, for the Context sheet; listed on demand.
  // Ok listings are also persisted by spec hash, so the next launch's index has them.
  const mcpTools = new McpToolsCache(undefined, undefined, { file: join(userData, "mcp-tools-cache.json") });
  /** A server announced new tools: drop its listing, and the window asks again (debounced there). */
  const mcpToolsChanged = (spec: McpServerSpec | null) => {
    if (spec) mcpTools.invalidate(spec);
    broadcast({ type: "mcp-status" });
  };
  // One connection per routed MCP server, kept warm between calls and closed on quit.
  const mcpPool = new McpClientPool({ onToolsChanged: mcpToolsChanged });
  /** "global" or "project:<id>": the scope part of a server's vault key and gateway path. */
  const mcpScope = (projectId: string | null | undefined) => (projectId ? `project:${projectId}` : "global");
  // Sign-in for URL servers (OAuth). Tokens live in the vault and never leave main.
  const mcpAuth = new McpAuth({ vault: mcpVault, openExternal: (url) => shell.openExternal(url) });
  // URL servers reach agents through the tool server's /mcp-up route, which adds their credentials here.
  const mcpGateway = new McpGateway({
    listingOnly: true,
    target: (scope, name) => {
      const entry = mcpScopes.store(scope)?.list().find((s) => s.name === name && s.enabled);
      const spec = entry && isRemote(entry.spec) ? resolveSpec(entry.spec) : null;
      return spec && isRemote(spec) ? { key: `${scope}:${name}`, spec } : null;
    },
    auth: mcpAuth,
    onState: () => broadcast({ type: "mcp-status" }),
    onToolsChanged: (key) => {
      // The key is "<scope>:<name>", and a project scope has a colon of its own.
      const at = key.indexOf(":", key.startsWith("project:") ? "project:".length : 0);
      mcpToolsChanged(gatewaySpec(key.slice(0, at), key.slice(at + 1)));
    },
  });
  let toolServerUp: ToolServer | null = null;
  /** The spec agents (and main's own listing) get for a URL server: its gateway route; null until the tool server listens. */
  const gatewaySpec = (scope: string, name: string): McpServerSpec | null =>
    toolServerUp ? { type: "http", url: new URL(gatewayPath(scope, name), toolServerUp.url).toString(), headers: { Authorization: `Bearer ${toolServerUp.token}` } } : null;
  mcpScopes.setRemote(gatewaySpec);
  const nativeConnectorAsk = (tid: string, server: string, tool: string, args: Record<string, unknown>) => {
    return managedRules.takeDeferral(`mcp:${server}.${tool}`, args, { threadId: tid, signal: service.turnSignal(tid) });
  };
  const managedConnectors: ManagedConnectors = new ManagedConnectors({
    configured: (pid) => mcpScopes.configured(pid), endpoint: () => toolServerUp,
    resolve: (entry) => resolveSpec(entry.spec),
    pool: (scope, name, changed) => new McpClientPool({
      onToolsChanged: changed,
      transport: (spec) => clientTransport(spec, isRemote(spec) ? mcpGateway.authedFetch(`${scope}:${name}`, spec) : undefined),
    }),
    policy: bundles,
    nativeAsk: nativeConnectorAsk,
    thread: (id) => {
      const thread = threadOf(id);
      return thread ? { projectId: threadRealProject(id) ?? undefined, permissionMode: thread.permissionMode, kind: thread.kind ?? "chat", agent: thread.agent, signal: service.turnSignal(id) } : null;
    },
    approve: (tid, server, tool, args, signal, gate) => service.permissionFromTool(tid, `Connector · ${server}.${tool}`, redactSecrets(stableStringify(args).slice(0, 2000), knownSecrets()), signal, gate && !gate.forced ? { name: `mcp:${server}.${tool}`, summary: stableStringify({ args, identity: gate.identity }) } : undefined),
    changed: () => { mcpTools.invalidate(); broadcast({ type: "mcp-status" }); },
  });
  const pluginConnectors: PluginConnectors = new PluginConnectors({
    bundles, endpoint: () => toolServerUp,
    nativeAsk: nativeConnectorAsk,
    resolve: (part) => bundleCredentials.resolve(part.owner.key, part),
    pool: (part, _spec, changed) => new McpClientPool({
      onToolsChanged: changed,
      transport: (spec) => clientTransport(spec, isRemote(spec) ? mcpGateway.authedFetch(connectorCredentialKey(part.owner.key, part), spec) : undefined),
    }),
    thread: (id) => {
      const thread = threadOf(id);
      return thread ? { projectId: threadRealProject(id) ?? undefined, permissionMode: thread.permissionMode, design: thread.kind === "design", signal: service.turnSignal(id) } : null;
    },
    approve: (tid, server, tool, args, signal, gate) => service.permissionFromTool(tid, `Connector · ${server}.${tool}`, redactSecrets(stableStringify(args).slice(0, 2000), knownSecrets()), signal, gate && !gate.forced ? { name: `mcp:${server}.${tool}`, summary: stableStringify({ args, identity: gate.identity }) } : undefined),
    changed: () => { mcpTools.invalidate(); broadcast({ type: "mcp-status" }); },
  });
  const pluginAccounts = new PluginConnectorAccounts({
    bundles, credentials: bundleCredentials, auth: mcpAuth,
    peek: (part) => pluginConnectors.peek(part), check: (part) => pluginConnectors.check(part),
    changed: (owner) => { pluginConnectors.invalidate(owner); mcpTools.invalidate(); broadcast({ type: "mcp-status" }); },
  });
  const effectiveMcp = (projectId: string | null, threadId?: string): McpServerEntry[] => {
    const external = managedConnectors.entries(threadId ? threadRealProject(threadId) : projectId, threadId);
    const bundled = pluginConnectors.entries(threadId);
    // A runtime-name collision is unavailable, not permission to call an unrelated user connector.
    const conflicts = new Set(external.filter((e) => pluginConnectors.has(e.name)).map((e) => e.name));
    return [...external, ...bundled].filter((e) => !conflicts.has(e.name));
  };
  const connectorRuleCalls = new Set<AbortController>();
  const callConnector = (projectId: string | undefined, server: string, tool: string, args: Record<string, unknown>, signal?: AbortSignal, before?: (found: import("./mcp/servers").McpToolInfo, identity?: string) => Promise<string | null>, threadId?: string): ReturnType<typeof callServerTool> => {
    if (pluginConnectors.has(server, threadId)) {
      if (mcpScopes.effective(projectId ?? null).some((e) => e.name === server)) return Promise.resolve({ text: "This bundled connector's runtime name conflicts with a standalone connector; neither was called.", isError: true });
      return pluginConnectors.call(projectId, server, tool, args, { signal, before, threadId });
    }
    return managedConnectors.call(projectId, server, tool, args, { signal, before, threadId });
  };
  // Started now rather than on first use, so URL servers have their route before the first turn.
  void getToolServer().then((s) => {
    toolServerUp = s;
  });
  /** A server was signed in or out, edited or removed: drop what the gateway and the listing cache hold for it, and tell the window. */
  const mcpChanged = async (scope: string, name: string) => {
    mcpAuth.cancel(`${scope}:${name}`);
    managedConnectors.invalidate(scope, name);
    await mcpGateway.reset(`${scope}:${name}`);
    const spec = gatewaySpec(scope, name);
    if (spec) mcpTools.invalidate(spec);
    broadcast({ type: "mcp-status" });
  };
  /** The scope's own server by name, or an error the window can show. */
  const mcpEntry = (name: string, projectId: string | null | undefined) => {
    const entry = mcpScopes.store(mcpScope(projectId))?.list().find((s) => s.name === name);
    if (!entry) throw new Error(`There's no server named "${name}".`);
    return entry;
  };
  const remoteSpecOf = (name: string, projectId: string | null | undefined) => {
    const spec = resolveSpec(mcpEntry(name, projectId).spec);
    if (!isRemote(spec)) throw new Error(`"${name}" isn't a URL server, so it has no sign-in.`);
    return spec;
  };
  /** Live state of the scope's own servers; URL servers are listed through the gateway, like agents see them. */
  async function mcpStatusOf(projectId: string | null, refresh: boolean): Promise<McpServerStatus[]> {
    const scope = mcpScope(projectId);
    const list = mcpScopes.store(scope)?.list() ?? [];
    const listingSpec = (e: McpServerEntry) => (isRemote(e.spec) ? gatewaySpec(scope, e.name) : resolveSpec(e.spec));
    const live = list.flatMap((e) => {
      const spec = e.enabled && !e.locked ? listingSpec(e) : null;
      return spec ? [{ ...e, spec }] : [];
    });
    if (refresh) for (const e of live) mcpTools.invalidate(e.spec);
    await mcpTools.refresh(live, 15_000);
    return list.map((e): McpServerStatus => {
      const key = `${scope}:${e.name}`;
      const auth = isRemote(e.spec) && (e.spec.oauth || mcpAuth.hasTokens(key)) ? mcpAuth.status(key) : undefined;
      const base = { name: e.name, tools: [], ...(auth && { auth }) };
      if (!e.enabled) return { ...base, state: "disabled" };
      if (e.locked) return { ...base, state: "failed", error: "Its saved secrets can't be opened on this computer. Enter them again." };
      const spec = listingSpec(e);
      const got = spec ? mcpTools.peek(spec) : null;
      if (got?.ok) return { ...base, state: "connected", tools: got.tools.map(({ name, description }) => ({ name, description })) };
      const gw = isRemote(e.spec) ? mcpGateway.state(key) : undefined;
      if (gw?.state === "needs-auth") return { ...base, state: "needs-auth", error: gw.error };
      if (!got) return { ...base, state: "checking" };
      return { ...base, state: "failed", error: got.error ?? "The server didn't answer." };
    });
  }
  /** The two router tools bound to the calling project's servers; only called when a session routes. */
  const routedTools = (projectId?: string, threadId?: string): HarnessTool[] => managedRules.tools(routerTools({
    servers: (pid) => effectiveMcp(pid ?? null, threadId), listings: mcpTools, pool: mcpPool,
    defer: (ctx, args) => managedRules.deferCall("call_mcp_tool", args, ctx),
    call: async (ctx, server, tool, args) => {
      args = JSON.parse(stableStringify(args)) as Record<string, unknown>;
      const tid = ctx?.threadId ?? threadId, thread = tid ? threadOf(tid) : null;
      const pid = thread ? threadRealProject(thread.id) ?? undefined : ctx?.projectId;
      const controller = new AbortController(); connectorRuleCalls.add(controller);
      const turn = tid ? service.turnSignal(tid) : undefined;
      const signal = AbortSignal.any([controller.signal, ...(ctx?.signal ? [ctx.signal] : []), ...(turn ? [turn] : [])]);
      const policy = bundles.rulesRevision();
      const unchanged = () => {
        if (signal.aborted || policy !== bundles.rulesRevision()) return false;
        if (!thread || !tid) return true;
        const current = threadOf(tid);
        return Boolean(current && current.projectId === thread.projectId && current.permissionMode === thread.permissionMode && current.kind === thread.kind && service.turnSignal(tid) === turn && turn && !turn.aborted);
      };
      try {
        const deferred = tid && turn ? managedRules.takeDeferral("call_mcp_tool", { server, tool, arguments: args }, { ...ctx, threadId: tid, projectId: thread!.projectId, signal }) : false;
        const result = await callConnector(pid, server, tool, args, signal, async (found, identity) => {
          if (!unchanged()) return "Plugin rules, the originating turn or permissions changed; retry the call.";
          if (thread && (thread.kind === "design" || thread.permissionMode === "plan") && !found.readOnly) return "Plan/design mode cannot change connector data.";
          const outer = bundles.rules({ kind: "tool", name: "call_mcp_tool" }, found.readOnly === true);
          const inner = bundles.rules({ kind: "connector", server, tool }, found.readOnly === true);
          const permission = managedCallPermission([outer, inner, deferred && deferred.ask ? "ask" : null], found.readOnly === true, Boolean(deferred), thread?.permissionMode ?? "ask");
          if (permission.ask) {
            const forced = permission.forced;
            if (!tid || !turn || !await service.permissionFromTool(tid, `Connector · ${server}.${tool}`, redactSecrets(stableStringify(args).slice(0, 2000), knownSecrets()), signal, forced || !identity ? undefined : { name: "call_mcp_tool", summary: stableStringify({ server, tool, args, identity }) })) return "The user denied this connector call.";
          }
          return !unchanged() ? "Plugin rules, the originating turn or permissions changed; retry the call." : null;
        }, tid);
        return !unchanged() ? { text: "Plugin rules, the originating turn or permissions changed; the late result was discarded.", isError: true } : result;
      } finally { connectorRuleCalls.delete(controller); }
    },
  }, projectId), threadId);
  /** Whether a project's listed MCP tools reach the router threshold, for agents without native tool search. */
  async function mcpRoutingFor(servers: McpServerEntry[]): Promise<boolean> {
    if (settings.get().mcpRouter === "off") return false;
    await mcpTools.refresh(servers);
    const count = servers.reduce((sum, s) => sum + (mcpTools.peek(s.spec)?.ok ? (mcpTools.peek(s.spec)?.tools.length ?? 0) : 0), 0);
    return count >= MCP_ROUTER_MIN_TOOLS;
  }
  const service: Service = new Service(
    store,
    (cwd: string | null) => skillsFor(cwd),
    drivers,
    broadcast,
    turnTools,
    () => {
      const s = settings.get();
      return { agent: s.defaultAgent, permissionMode: s.defaultPermissionMode };
    },
    (projectId, threadId) => effectiveMcp(projectId, threadId),
    knownSecrets,
    join(userData, "worktrees"),
    experts,
    chats,
  );
  service.setPluginDelivery({ command: (invocation) => bundles.command(invocation), assertSkill: skillCopyOptions.assertSkill });
  // Driver-local descriptors are ephemeral; don't retain a per-thread cache for
  // every turn. Their actual transport context still supplies the originating ID.
  service.setManagedTools((_thread, tools) => managedRules.tools(tools));
  service.setManagedRun((thread, tool, args, signal) => managedRules.execute(tool, args, { threadId: thread.id, projectId: thread.projectId, signal }));
  service.setManagedPermission((thread, target, args, signal, requirement) => {
    const ctx = { threadId: thread.id, projectId: thread.projectId, signal, ...(requirement ? { requireApproval: true as const } : {}) };
    if (target.kind === "connector") {
      if (!effectiveMcp(threadRealProject(thread.id), thread.id).some((s) => s.name === target.server && s.enabled && isMainMediatedServer(s))) return false;
      return managedRules.deferCall(`mcp:${target.server}.${target.tool}`, args, { ...ctx, ...(!requirement ? { normalApproval: true as const } : {}) });
    }
    const list = [...turnTools(thread), ...routedTools(threadRealProject(thread.id) ?? undefined, thread.id), managedRules.tool(codeServer.tool(thread.id), thread.id), managedRules.tool(skillTool(() => forAgent(skillsFor(service.cwdOf(thread)), { mode: "tool", reads: TOOL_SKILL_READS }, new Set(), { design: thread.kind === "design", creator: isCreatorThread(thread.id) }), skillCopyOptions.assertSkill), thread.id)];
    const tool = list.find((t) => t.name === target.name);
    if (!tool?.pluginRulesHandled) return false;
    if (!tool.deferPermission) {
      // PluginTools already owns the invocation approval in run(). Defer the
      // outer engine prompt too, not only explicit native Ask requirements.
      const parsed = args === undefined ? undefined : z.object(tool.input).strict().safeParse(args);
      return (!parsed || parsed.success) && managedRules.deferCall(tool.name, parsed?.data, ctx);
    }
    return (!requirement && tool.autoAllow) || (tool.deferPermission?.(args, ctx) ?? false);
  });
  service.setManagedRunCode((thread, args, execute, signal) => managedRules.execute({
    name: "run_code", description: "Native code mode with individually guarded native tools", input: { code: z.string() }, autoAllow: true, effect: "mutate",
    run: (input, ctx) => execute(input, ctx!.signal!),
  }, args, { threadId: thread.id, projectId: thread.projectId, signal }));
  // Each saved provider is its own agent on CubiQ's own harness, kept in step with Settings.
  const providerAgents = new ProviderAgents({
    providers: () => settings.providers(),
    secret: (id) => settings.providerSecret(id),
    secretHeaders: (id) => settings.providerSecretHeaders(id),
    sessions: new SessionStore(join(userData, "harness-sessions")),
    outputDir: join(userData, "harness-output"),
    guardScript,
    guide: (cwd, design) => guide.forCwd(cwd, design),
    memory: memoryPromptFor,
    // The project's MCP servers through the app's router (search_tools / call_mcp_tool).
    mcpTools: (projectId) => (effectiveMcp(projectId ?? null).length ? routedTools(projectId) : []),
    // The project's model-invoked skills as a `skill` tool, when it has any.
    skills: (cwd, design, threadId) => {
      const list = forAgent(skillsFor(cwd), { mode: "tool", reads: [] }, new Set(), { design, creator: isCreatorThread(threadId) });
      return list.length ? managedRules.tool(skillTool(() => list, skillCopyOptions.assertSkill), threadId) : null;
    },
    codeMode: codeModeOf,
    uiBlocks: () => settings.get().uiBlocks === true,
  });
  const syncProviderAgents = () => service.syncDrivers(PROVIDER_AGENT_PREFIX, providerAgents.list());
  syncProviderAgents();
  service.setDesignFontsDir(app.isPackaged ? join(process.resourcesPath, "design-fonts") : join(app.getAppPath(), "resources", "design-fonts"));
  service.setCreatorModePath(app.isPackaged ? join(process.resourcesPath, "CREATOR-MODE.md") : join(app.getAppPath(), "resources", "CREATOR-MODE.md"));
  // Foundation ships with the app, so a kit is always there offline; the others are installed under userData.
  const foundationKit = app.isPackaged ? join(process.resourcesPath, "design-kits", "foundation") : join(app.getAppPath(), "resources", "design-kits", "foundation");
  const kitStore = new KitStore(join(userData, "design-packs"));
  kitStore.cleanStaging();
  service.setDesignReferences(referenceStore, referencePreviews);
  service.setDesignKitLookup((kitId) => (kitId === "foundation" ? foundationKit : kitStore.activeDir(kitId)));
  service.setDesignPatternsDir(app.isPackaged ? join(process.resourcesPath, "design-patterns") : join(app.getAppPath(), "resources", "design-patterns"));
  service.setDesignIconsDir(app.isPackaged ? join(process.resourcesPath, "design-icons") : join(app.getAppPath(), "resources", "design-icons"));
  // After a design turn writes pages, they're linted off screen (one at a time); a page that fails to render is skipped.
  service.setDesignAutoLint(async (threadId, root, rels) => {
    const pages: PageLint[] = [];
    const allows = styleAllows(root);
    for (const rel of rels) {
      try {
        const raw = await shooter.evaluate(designUrl(threadId, rel), lintWidth(root, rel), 900, designLintJs);
        pages.push({ rel, result: withoutAllowed(JSON.parse(String(raw)) as LintResult, allows) });
      } catch {
        // Skipped.
      }
    }
    return pages;
  });
  // The artifact panel: versions in the store's blobs, office files parsed in a utility process.
  const previews = new PreviewHost(utilityFork(utilityProcess, join(here, "preview-worker.js")));
  const fileUrl = (threadId: string, rel: string) => `cubiq-file://f/${encodeURIComponent(threadId)}/${rel.split("/").map(encodeURIComponent).join("/")}`;
  service.setArtifacts({
    addVersion: (threadId, path, sha, bytes, turnSeq) => store.addArtifactVersion(threadId, path, sha, bytes, turnSeq),
    listVersions: (threadId) => store.listArtifactVersions(threadId),
    writeBlob: (sha, content) => store.writeBlobBytes(sha, content),
    readBlob: (sha) => store.readBlobBytes(sha),
    gitHead: headContent,
    preview: (path) => previews.preview(path),
    fileUrl,
  });
  // Only a thread's own pdf and image files, resolved inside its folder: nothing else is reachable.
  protocol.handle("cubiq-file", (req) => {
    try {
      const [threadId, ...rest] = new URL(req.url).pathname.replace(/^\/+/, "").split("/").map(decodeURIComponent);
      if (!threadId || !rest.length) return new Response(null, { status: 404 });
      const root = service.threadFolder(threadId);
      const rel = resolveInside(root, rest.join("/"));
      const kind = rel ? artifactKind(rel) : null;
      if (!rel || (kind !== "pdf" && kind !== "image")) return new Response(null, { status: 404 });
      return net.fetch(pathToFileURL(join(realpathSync(root), rel)).toString());
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  // Design threads: their folder only, with the canvas bridge injected into pages and a no-network CSP on every response.
  const designBridgeJs = bridgeScript(selectorFor);
  protocol.handle(DOC_SCHEME, (req) => serveDocument(req.url, (id) => {
    const thread = threadOf(id);
    return thread ? service.cwdOf(thread) : null;
  }));
  protocol.handle(DESIGN_SCHEME, (req) =>
    serveDesign(req.url, {
      designRoot: (threadId) => reviewRoots.get(threadId) ?? service.designRoot(threadId),
      readVersion: (threadId, rel, version) => service.readDesignVersion(threadId, rel, version),
      bridge: designBridgeJs,
    }),
  );
  const creatorThemeBase = (pid: string, id: string) => {
    const base = service.previewSystem(pid, id);
    if (base?.source === "projectFolder") {
      const project = store.getProject(pid);
      for (const file of [base.designMd, base.tokensCss, ...(base.fontFiles ?? []), base.kit?.dir].filter((p): p is string => Boolean(p))) assertContained(project.path, file, "theme source");
    }
    return base;
  };
  const themePreviews = new ThemePreviews({ dir: join(userData, "creator-theme-previews"), proposal: (id) => extensions.get(id), resolve: creatorThemeBase });
  // Style previews: the shared specimen, a style's tokens and fonts, all read-only and script-free.
  protocol.handle(STYLE_PREVIEW_SCHEME, (req) =>
    serveStylePreview(req.url, {
      system: (projectId, id) => id.startsWith("creator:") ? themePreviews.system(projectId, id) : service.previewSystem(projectId, id),
      specimen: app.isPackaged ? join(process.resourcesPath, "design-preview", "specimen.html") : join(app.getAppPath(), "resources", "design-preview", "specimen.html"),
    }),
  );
  // Construct the scheduler only after managed execution/review wiring is ready.
  // Its recovery must not cancel a valid owned queue merely during initialization.
  let automations: ReturnType<typeof startAutomations>;
  /** Foundation, what the catalog offers, and anything else installed on this machine. */
  const kitOptions = (): DesignKitOption[] => {
    const options: DesignKitOption[] = [];
    const named = (dir: string): { name: string; version: string } | null => {
      try {
        const parsed = parseKitManifest(readFileSync(join(dir, "components.json"), "utf8"));
        return parsed.ok ? { name: parsed.manifest.name, version: parsed.manifest.version } : null;
      } catch {
        return null;
      }
    };
    // A broken install still lists the kits it can download.
    const foundation = named(foundationKit);
    if (foundation) options.push({ id: "foundation", ...foundation, bundled: true, installed: true });
    for (const entry of KIT_CATALOG) options.push({ id: entry.id, name: entry.name, version: entry.version, bundled: false, installed: kitStore.active()[entry.id]?.version === entry.version && kitStore.activeDir(entry.id) !== null });
    for (const id of Object.keys(kitStore.active())) {
      if (options.some((o) => o.id === id)) continue;
      const dir = kitStore.activeDir(id);
      const info = dir ? named(dir) : null;
      if (info) options.push({ id, ...info, bundled: false, installed: true });
    }
    return options;
  };
  /** The installed kits besides Foundation, with their themes, for the direction tool's index. */
  const kitIndexEntries = (): KitIndexEntry[] =>
    kitOptions()
      .filter((k) => k.installed && k.id !== "foundation")
      .flatMap((k) => {
        const dir = kitStore.activeDir(k.id);
        const entry = dir ? kitIndexEntry(dir) : null;
        return entry ? [entry] : [];
      });
  const documents = new DesignDocuments({
    journalDir: join(userData, "design-journal"),
    isBusy: (threadId) => service.isRunning(threadId),
    beforeFirstOpen: (threadId, rel) => service.recordDesignPageVersion(threadId, rel),
    onSaved: (threadId, rel, reload) => {
      service.designPageSaved(threadId, rel);
      if (reload) broadcast({ type: "design-changed", threadId, paths: [rel] });
    },
    onStatus: (threadId, rel, status, conflicts) => broadcast({ type: "design-document", threadId, rel, status, conflicts }),
  });
  designDocuments = documents;
  const designWatcher = new DesignWatcher({
    onChange: (threadId, paths) => {
      const foreign = documents.diskChanged(threadId, paths);
      if (paths && foreign && foreign.length === 0) broadcast({ type: "design-changed", threadId, paths, own: true });
      else broadcast({ type: "design-changed", threadId, ...(foreign ? { paths: foreign } : {}) });
    },
  });
  // Each window's watches, so a window that closes (or reloads) without unmounting its canvas releases them.
  const designWatches = new Map<number, Map<string, number>>();
  const designHooked = new Set<number>();
  const releaseDesignWatches = (senderId: number) => {
    for (const [threadId, n] of designWatches.get(senderId) ?? []) for (let i = 0; i < n; i++) designWatcher.unwatch(threadId);
    designWatches.delete(senderId);
  };
  ipcMain.handle("design:entry", (_e, threadId: string, want?: string | null) => {
    const root = service.designRoot(threadId);
    if (!root) return null;
    const pages = listDesignPages(root);
    // Only a listed page: the canvas edits it through design:history, which refuses anything else ("No such page").
    const first = entryFile(root);
    const rel = typeof want === "string" && pages.includes(want) ? want : first && pages.includes(first) ? first : (pages[0] ?? null);
    if (!rel) return null;
    const inPages = new Set(pages);
    const links: { from: string; to: string }[] = [];
    const seen = new Set<string>();
    const devices = new Map<string, DesignDevice>();
    for (const from of pages) {
      let html: string;
      try {
        const file = join(root, from);
        if (statSync(file).size > 2 * 1024 * 1024) continue;
        html = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const device = pageDevice(html);
      if (device) devices.set(from, device);
      if (links.length >= 200) continue;
      for (const m of html.matchAll(/(?:href|data-goto)\s*=\s*(["'])(.*?)\1/gi)) {
        const raw = m[2] ?? "";
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) continue;
        const to = raw.replace(/[#?].*$/, "").replace(/^\.\//, "");
        if (!to || to.startsWith("../") || !inPages.has(to) || to === from) continue;
        const key = `${from}\n${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ from, to });
        if (links.length >= 200) break;
      }
    }
    return {
      dir: designDirName(threadId),
      rel,
      url: designUrl(threadId, rel),
      pages: pages.map((p) => {
        const device = devices.get(p);
        return { rel: p, url: designUrl(threadId, p), ...(device ? { device } : {}) };
      }),
      links,
      handoff: existsSync(join(root, "handoff.md")),
    };
  });
  ipcMain.handle("design:files", (_e, threadId: string) => {
    const root = service.designRoot(threadId);
    return root ? listDesignFiles(root) : [];
  });
  ipcMain.handle("design:promote", (_e, threadId: string, rel: string) => {
    if (typeof rel !== "string") throw new Error("Not a variant.");
    service.promoteDesignVariant(threadId, rel);
  });
  // More styles: the styles are copied in now; the turn that builds their variants runs like any sent message.
  ipcMain.handle("design:more-styles", (_e, threadId: string) => {
    const { names, text } = service.prepareMoreStyles(threadId);
    service.send({ threadId, text }).catch((err: unknown) => {
      broadcast({ type: "running", threadId, running: false });
      console.error(redactSecrets(err instanceof Error ? (err.stack ?? err.message) : String(err), knownSecrets()));
    });
    return names;
  });
  ipcMain.handle("design:comments", (_e, threadId: string) => service.designComments(threadId));
  ipcMain.handle("design:comment-add", (_e, threadId: string, input: { page?: unknown; target?: unknown; label?: unknown; text?: unknown }) => {
    const target = readTarget(input?.target);
    if (!target || typeof input.page !== "string" || typeof input.label !== "string" || typeof input.text !== "string") throw new Error("Bad comment.");
    return service.addDesignComment(threadId, { page: input.page, target, label: input.label.slice(0, 80), text: input.text });
  });
  ipcMain.handle("design:comment-update", (_e, threadId: string, id: unknown, patch: { resolved?: unknown; sent?: unknown }) => {
    if (typeof id !== "string") throw new Error("No such comment.");
    return service.updateDesignComment(threadId, id, {
      ...(typeof patch?.resolved === "boolean" ? { resolved: patch.resolved } : {}),
      ...(patch?.sent === true ? { sent: true } : {}),
    });
  });
  ipcMain.handle("design:comment-delete", (_e, threadId: string, id: unknown) => {
    if (typeof id !== "string") throw new Error("No such comment.");
    return service.deleteDesignComment(threadId, id);
  });
  const designDocumentFile = (threadId: unknown, rel: unknown): string => {
    if (typeof threadId !== "string" || typeof rel !== "string") throw new Error("No such page.");
    const file = service.designPageFile(threadId, rel);
    if (!file) throw new Error("No such page.");
    return file;
  };
  ipcMain.handle("design:mutate", (e, threadId: string, rel: string, raw: unknown) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    const file = designDocumentFile(threadId, rel);
    const mutation = parseDesignMutation(raw);
    if (!mutation) throw new Error("Bad design edit.");
    return documents.mutate(threadId, rel, file, mutation);
  });
  ipcMain.handle("design:history", (e, threadId: string, rel: string, raw: unknown) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    const file = designDocumentFile(threadId, rel);
    const request = parseHistoryRequest(raw);
    if (!request) throw new Error("Bad design history request.");
    const result = documents.history(threadId, rel, file, request);
    // Undoing a kit move takes the system and the design's other pages with it.
    if ((request.action === "undo" || request.action === "redo") && result.result?.ok) {
      for (const page of service.kits.afterHistory(threadId, rel, result.html, request.action)) {
        const other = service.designPageFile(threadId, page);
        if (other) documents.history(threadId, page, other, request);
      }
    }
    return result;
  });
  service.kits.connect({
    documents,
    pageFile: (threadId, rel) => service.designPageFile(threadId, rel),
    catalog: () => kitOptions(),
  });
  /** A design call from the app's own window: never from a page. */
  const designHandle = <A extends unknown[], R>(channel: string, run: (...args: A) => R): void => {
    ipcMain.handle(channel, (e, ...args: unknown[]) => {
      if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
      return run(...(args as A));
    });
  };
  const idText = (id: unknown): string => {
    if (typeof id !== "string" || !/^[\w:./@-]{1,160}$/.test(id)) throw new Error("Bad design system id.");
    return id;
  };
  const shortText = (text: unknown, max = 120): string => {
    if (typeof text !== "string" || !text.trim() || text.length > max) throw new Error("That text can't be used.");
    return text;
  };
  const tokenMap = (raw: unknown): Record<string, string> => {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Bad tokens.");
    const out: Record<string, string> = {};
    for (const [name, value] of Object.entries(raw)) {
      if (/^--[\w-]+$/.test(name) && typeof value === "string" && value.length <= 200) out[name] = value;
    }
    return out;
  };
  designHandle("design:kit-groups", (projectId: string | null) => service.kits.groups(typeof projectId === "string" ? projectId : null));
  designHandle("design:apply-theme", (threadId: string, id: unknown) => service.kits.applyTheme(threadId, service.designSystemId(idText(id), threadId)));
  designHandle("design:migrate-preview", (threadId: string, rel: string, id: unknown) => service.kits.migrationPreview(threadId, rel, service.designSystemId(idText(id), threadId)));
  designHandle("design:migrate-commit", (threadId: string, rel: string, id: unknown) => service.kits.commitMigration(threadId, rel, service.designSystemId(idText(id), threadId)));
  designHandle("design:migrate-cancel", (threadId: string) => service.kits.cancelMigration(threadId));
  designHandle("design:save-theme", (threadId: string, name: unknown, tokens: unknown, sourceId: unknown) => service.kits.saveTheme(threadId, shortText(name), tokenMap(tokens), typeof sourceId === "string" ? idText(sourceId) : undefined));
  designHandle("design:kit-doc", (threadId: string) => service.kits.doc(threadId));
  designHandle("design:kit-sample", (threadId: string, request: unknown) => service.kits.sample(threadId, readKitSample(request)));
  designHandle("design:kit-gallery", (threadId: string, request: unknown) => service.kits.gallery(threadId, readKitGallery(request)));
  designHandle("design:system-fonts", (threadId: string) => service.kits.fonts(threadId));
  designHandle("design:prop-all", (threadId: string, rel: unknown, ui: unknown, name: unknown, value: unknown, dryRun: unknown) => {
    if (typeof rel !== "string" || typeof ui !== "string" || !/^[a-z0-9-]{1,64}$/.test(ui) || typeof name !== "string" || !/^data-[a-z0-9-]{1,64}$/.test(name)) throw new Error("Bad prop.");
    if (value !== null && (typeof value !== "string" || value.length > 200)) throw new Error("Bad prop value.");
    designDocumentFile(threadId, rel);
    return service.kits.applyPropAll(threadId, rel, ui, name, value, dryRun === true);
  });
  designHandle("design:kit-edit", (threadId: string, edit: unknown) => service.kits.edit(threadId, readKitEdit(edit)));
  designHandle("design:kit-draft-save", (threadId: string) => service.kits.saveForUser(threadId));
  designHandle("design:kit-draft-discard", (threadId: string) => service.kits.discardDraft(threadId));
  designHandle("design:reach", (threadId: string, tokens: unknown) => service.kits.reach(threadId, Array.isArray(tokens) ? tokens.filter((t): t is string => typeof t === "string" && /^--[\w-]+$/.test(t)) : []));
  designHandle("design:system-history", (threadId: string, action: unknown) => {
    const step = service.kits.history(threadId, action === "redo" ? "redo" : "undo");
    return step ? { ...step, doc: service.designSystemDoc(threadId) } : null;
  });
  designHandle("design:save-composition", (threadId: string, name: unknown, html: unknown, force: unknown) => service.kits.saveComposition(threadId, shortText(name), shortText(html, 8192), force === true));
  designHandle("design:set-intent", (threadId: string, intent: unknown) => service.kits.setIntent(threadId, readIntent(intent)));
  // One install per kit at a time, so a double click can't race its own rename.
  const kitInstalls = new Map<string, Promise<DesignKitEnsureResult>>();
  const KIT_DOWNLOAD_MS = 120_000;
  ipcMain.handle("design:systems:catalog", (e): DesignKitOption[] => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    return kitOptions();
  });
  ipcMain.handle("design:systems:ensure", (e, id: unknown): Promise<DesignKitEnsureResult> => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    if (id === "foundation") return Promise.resolve({ ok: true });
    const entry = typeof id === "string" ? KIT_CATALOG.find((k) => k.id === id) : undefined;
    if (!entry) return Promise.resolve({ ok: false, code: "unknown", message: "That kit isn't in this version of the app." });
    const running = kitInstalls.get(entry.id);
    if (running) return running;
    const started: Promise<DesignKitEnsureResult> = kitStore
      .install(entry, { signal: AbortSignal.timeout(KIT_DOWNLOAD_MS) })
      .then((): DesignKitEnsureResult => ({ ok: true }))
      .catch((error: unknown): DesignKitEnsureResult => {
        if (error instanceof KitInstallError) return { ok: false, code: error.code, message: error.message };
        return { ok: false, code: "offline", message: "The download took too long." };
      })
      .finally(() => kitInstalls.delete(entry.id));
    kitInstalls.set(entry.id, started);
    return started;
  });
  // One reference download at a time; a second request joins the first. Cancel aborts it, and so does a run that stalls.
  let referenceRun: { promise: Promise<DesignReferenceResult>; controller: AbortController } | null = null;
  const REFERENCE_DOWNLOAD_MS = 15 * 60_000;
  ipcMain.handle("design:references:status", (e): DesignReferenceStatus => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    return referenceStore.status();
  });
  ipcMain.handle("design:references:download", (e): Promise<DesignReferenceResult> => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    if (referenceRun) return referenceRun.promise;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(REFERENCE_DOWNLOAD_MS);
    const sender = e.sender;
    const promise = referenceStore
      .download({
        signal: AbortSignal.any([controller.signal, timeout]),
        onProgress: (progress) => {
          if (!sender.isDestroyed()) sender.send("design:references:progress", progress);
        },
      })
      .then((status): DesignReferenceResult => (status.state === "installed" ? { ok: true, status } : { ok: false, code: "invalid", message: "The download finished without any references." }))
      .catch((error: unknown): DesignReferenceResult => {
        if (timeout.aborted) return { ok: false, code: "offline", message: "The download took too long." };
        if (error instanceof ReferenceDownloadError) return { ok: false, code: error.code, message: error.message };
        return { ok: false, code: "offline", message: "Could not download the design references. Check your connection and try again." };
      })
      .finally(() => {
        referenceRun = null;
      });
    referenceRun = { promise, controller };
    return promise;
  });
  ipcMain.handle("design:references:cards", (e) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    return service.designReferenceCards();
  });
  ipcMain.handle("design:references:note", (e, threadId: unknown) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    return typeof threadId === "string" ? service.designReferenceNote(threadId) : null;
  });
  ipcMain.handle("design:references:cancel", (e) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    referenceRun?.controller.abort();
  });
  ipcMain.handle("design:references:remove", async (e): Promise<DesignReferenceStatus> => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    if (referenceRun) {
      referenceRun.controller.abort();
      await referenceRun.promise;
    }
    referenceStore.remove();
    rmSync(referencePreviews, { recursive: true, force: true });
    return referenceStore.status();
  });
  ipcMain.handle("design:save-ref", (_e, threadId: string, bytes: Uint8Array) => {
    if (!(bytes instanceof Uint8Array)) throw new Error("Not an image (png, jpg, webp or gif).");
    return service.saveDesignRef(threadId, bytes);
  });
  ipcMain.handle("design:capture", async (e, threadId: string, rect: { x?: unknown; y?: unknown; width?: unknown; height?: unknown }) => {
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : NaN);
    const box = { x: n(rect?.x), y: n(rect?.y), width: n(rect?.width), height: n(rect?.height) };
    if (Object.values(box).some(Number.isNaN) || box.x < 0 || box.y < 0 || box.width < 8 || box.height < 8 || box.width > 8000 || box.height > 8000) throw new Error("Bad capture area.");
    // The rect is in CSS px; capturePage takes window DIPs, which differ by the page's zoom factor.
    const zoom = e.sender.getZoomFactor() || 1;
    const image = await e.sender.capturePage({ x: Math.round(box.x * zoom), y: Math.round(box.y * zoom), width: Math.round(box.width * zoom), height: Math.round(box.height * zoom) });
    const path = service.saveDesignRef(threadId, image.toPNG());
    return { path, thumb: image.resize({ height: 96 }).toDataURL() };
  });
  // The Pages rail's thumbnails: one off-screen render per page and file version (by mtime), kept for the session.
  // The system's tokens count too: a theme switch can rewrite only system/tokens.css, after the page was drawn.
  const designThumbs = new Map<string, string>();
  ipcMain.handle("design:thumb", async (_e, threadId: string, rel: string) => {
    if (typeof threadId !== "string" || typeof rel !== "string") return "";
    const root = service.designRoot(threadId);
    if (!root || !listDesignPages(root).includes(rel)) return "";
    let mtime: number;
    try {
      mtime = statSync(join(root, rel)).mtimeMs;
    } catch {
      return "";
    }
    let tokens = 0;
    try {
      tokens = statSync(join(root, "system", "tokens.css")).mtimeMs;
    } catch {
      // No system yet.
    }
    const key = `${threadId}|${rel}|${mtime}:${tokens}`;
    const hit = designThumbs.get(key);
    if (hit !== undefined) return hit;
    let url = "";
    try {
      const shot = await shooter.screenshot(designUrl(threadId, rel), { width: 1280, height: 832 });
      url = nativeImage.createFromBuffer(shot.png).resize({ width: 160 }).toDataURL();
    } catch {
      // A page that fails to render has no thumbnail.
    }
    // Older versions of the same page are dropped; the map stays small.
    for (const k of designThumbs.keys()) if (k.startsWith(`${threadId}|${rel}|`)) designThumbs.delete(k);
    if (designThumbs.size >= 200) designThumbs.delete(designThumbs.keys().next().value!);
    designThumbs.set(key, url);
    return url;
  });
  ipcMain.handle("design:restore-version", (_e, threadId: string, rel: string, version: number) => {
    if (typeof rel !== "string" || !Number.isInteger(version) || version < 1) throw new Error("Bad version.");
    return service.restoreDesignVersion(threadId, rel, version);
  });
  ipcMain.handle("design:keep-tweaks", (_e, threadId: string, rel: string, values: Record<string, string>) => {
    if (typeof rel !== "string" || !values || typeof values !== "object" || Array.isArray(values)) throw new Error("Bad tweak values.");
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(values).slice(0, 32)) if (typeof v === "string" && v.length <= 64) clean[k] = v;
    return service.keepDesignTweaks(threadId, rel, clean);
  });
  // The element bar's action: only the chosen action's paragraph goes with the message (Freeform has none).
  const designActionsDir = app.isPackaged ? join(process.resourcesPath, "design-actions") : join(app.getAppPath(), "resources", "design-actions");
  ipcMain.handle("design:action-note", (_e, action: unknown) => {
    if (typeof action !== "string" || !/^[a-z]{3,12}$/.test(action) || action === "freeform") return "";
    try {
      return readFileSync(join(designActionsDir, `${action}.md`), "utf8").trim().slice(0, 2000);
    } catch {
      return "";
    }
  });
  // Detect: the saved page linted off screen, as the auto-lint does, for the canvas's clickable pins.
  const reviewRoots = new Map<string, string>();
  ipcMain.handle("design:flows", (e, id: string, save?: import("../shared/types").PrototypeFlow) => {
    assertMainWindow(e);
    const root = service.designRoot(id);
    if (!root) throw new Error("Not a design thread.");
    const file = join(root, ".flows.json");
    if (existsSync(file) && !resolveInside(root, ".flows.json")) throw new Error("Invalid flow file.");
    const flows: import("../shared/types").PrototypeFlow[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
    if (!Array.isArray(flows) || flows.some((f) => !f || typeof f.name !== "string" || !Array.isArray(f.pages) || !f.pages.every((p) => typeof p === "string"))) throw new Error("Could not read saved flows.");
    if (!save) return flows;
    const pages = listDesignPages(root);
    if (!save.name?.trim() || save.name.length > 100 || !Array.isArray(save.pages) || save.pages.length < 2 || save.pages.length > 50 || save.pages.some((p) => !pages.includes(p))) throw new Error("Name the flow and choose an existing page for each step.");
    const name = save.name.trim(), next = [...flows.filter((f) => f.name !== name), { name, pages: save.pages }];
    const tmp = `${file}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(next), { flag: "wx" });
    try { renameSync(tmp, file); } finally { rmSync(tmp, { force: true }); }
    return next;
  });
  const reviewRoot = (threadId: string) => {
    const root = service.designRoot(threadId);
    if (!root) throw new Error("Not a design thread.");
    documents.flushThread(threadId, root);
    return root;
  };
  ipcMain.handle("design:review-sizes", async (e, threadId: string, page: string) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    const captured = await captureDesign(reviewRoot(threadId), page, "sizes");
    const dir = mkdtempSync(join(userData, "size-review-")), key = basename(dir);
    try {
      await writeDesignSnapshot(dir, captured.contents);
      reviewRoots.set(key, dir);
      const results = [], allows = styleAllows(dir);
      for (const { width, height } of Object.values(REVIEW_VIEWPORTS)) {
        const raw = await shooter.evaluate(designUrl(key, page), width, height, designLintJs);
        const result = withoutAllowed(JSON.parse(String(raw)) as LintResult, allows);
        results.push({ width, findings: result.findings.filter((f) => AUTO_LINT_RULES.includes(f.rule)) });
      }
      if ((await captureDesign(reviewRoot(threadId), page, "sizes")).digest !== captured.digest) throw new Error("The design changed. Review sizes again.");
      return results;
    } finally { reviewRoots.delete(key); rmSync(dir, { recursive: true, force: true }); }
  });
  ipcMain.handle("design:review", async (e, id: string, page: string) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    const { files, digest } = await captureDesign(reviewRoot(id), page, "build");
    return { files, digest, page };
  });
  ipcMain.handle("design:approvals", (e, id: string, page: string) => {
    assertMainWindow(e);
    if (!service.designRoot(id)) throw new Error("Not a design thread.");
    return listDesignApprovals(userData, id, page);
  });
  ipcMain.handle("design:validate-approval", async (e, id: string, page: string, path: string) => {
    assertMainWindow(e);
    if (!service.designRoot(id)) throw new Error("Not a design thread.");
    await readDesignApproval(userData, path, id, page);
  });
  ipcMain.handle("design:to-creator", async (e, id: string, dir: string, size: { width: number; height: number }) => {
    assertMainWindow(e);
    if (!service.designRoot(id)) throw new Error("Not a design thread.");
    const review = await readDesignApproval(userData, dir, id);
    const source = store.getThread(id);
    const name = `design-${review.digest.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
    const files = await creatorFilesFromReview(dir, review, name, size);
    const thread = service.createThread(source.projectId, source.agent, "chat", null, null, "creator");
    const base = creatorDraftsDir(thread.id)!;
    mkdirSync(base, { recursive: true });
    const staged = mkdtempSync(join(base, ".design-"));
    try {
      for (const f of files) {
        const path = join(staged, f.path);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, f.content, { flag: "wx" });
      }
      renameSync(staged, join(base, name));
    } catch (err) { await service.deleteThread(thread.id); throw err; }
    finally { rmSync(staged, { recursive: true, force: true }); }
    const app = appRegistry.info(`d~${thread.id}~${name}`)!;
    draftWatcher.watch(app.key, thread.id, join(base, name));
    broadcast({ type: "thread", thread });
    return { thread, app };
  });
  ipcMain.handle("design:approve", async (e, id: string, review: import("../shared/types").DesignReview) => {
    if (!isFromAppWindow(e)) throw new Error("Not allowed from a page.");
    const confirm = async () => {
      const current = await captureDesign(reviewRoot(id), review.page, "build");
      if (current.digest === review.digest) return current;
      const before = new Map(review.files.map(({ path, sha256 }) => [path, sha256]));
      const after = new Map(current.files.map(({ path, sha256 }) => [path, sha256]));
      const changed = [...new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path) !== after.get(path));
      throw new Error(`Review changed inputs: ${changed.join(", ") || review.page}`);
    };
    const captured = await confirm();
    const dir = mkdtempSync(join(userData, "approved-design-"));
    try {
      await writeDesignSnapshot(dir, captured.contents);
      await confirm();
      writeFileSync(join(dir, ".review.json"), JSON.stringify({ threadId: id, page: review.page, digest: captured.digest, files: captured.files }), { mode: 0o444, flag: "wx" });
      return dir;
    } catch (err) { rmSync(dir, { recursive: true, force: true }); throw err; }
  });
  ipcMain.handle("design:detect", async (_e, threadId: string, rel: unknown) => {
    const root = service.designRoot(threadId);
    if (!root || typeof rel !== "string" || !/\.html?$/i.test(rel) || !resolveInside(root, rel)) throw new Error("Not a design page.");
    const raw = await shooter.evaluate(designUrl(threadId, rel), lintWidth(root, rel), 900, designLintJs);
    return detectPins(withoutAllowed(JSON.parse(String(raw)) as LintResult, styleAllows(root)));
  });
  ipcMain.handle("design:variant-resolve", (_e, threadId: string, rel: string, set: unknown, keep: unknown) => {
    if (typeof rel !== "string" || typeof set !== "string" || !(keep === null || (Number.isInteger(keep) && (keep as number) >= 0 && (keep as number) <= 9))) throw new Error("Bad variant choice.");
    service.resolveDesignVariants(threadId, rel, set, keep as number | null);
  });
  ipcMain.handle("design:watch", (e, threadId: string) => {
    const root = service.designRoot(threadId);
    if (!root) return;
    const id = e.sender.id;
    if (!designHooked.has(id)) {
      designHooked.add(id);
      e.sender.once("destroyed", () => {
        releaseDesignWatches(id);
        designHooked.delete(id);
      });
      e.sender.on("did-start-navigation", (_ev, _url, isInPlace, isMainFrame) => {
        if (isMainFrame && !isInPlace) releaseDesignWatches(id);
      });
    }
    let mine = designWatches.get(id);
    if (!mine) {
      mine = new Map();
      designWatches.set(id, mine);
    }
    mine.set(threadId, (mine.get(threadId) ?? 0) + 1);
    designWatcher.watch(threadId, root);
  });
  ipcMain.handle("design:unwatch", (e, threadId: string) => {
    const mine = designWatches.get(e.sender.id);
    const n = mine?.get(threadId) ?? 0;
    if (!mine || n === 0) return;
    if (n === 1) mine.delete(threadId);
    else mine.set(threadId, n - 1);
    designWatcher.unwatch(threadId);
  });
  const designExportDeps: DesignExportDeps = {
    root: (threadId) => service.designRoot(threadId),
    readVersion: (threadId, rel, version) => service.readDesignVersion(threadId, rel, version),
    url: (threadId, rel, version) => designUrl(threadId, rel, version),
    screenshot: (url, opts) => shooter.screenshot(url, opts),
    pdf: (url, width) => shooter.pdf(url, width),
  };
  // Export the page on the canvas (the version on screen) as one html file, a full-page PNG or a PDF.
  ipcMain.handle("design:export", async (event, threadId: string, format: DesignExportFormat, opts: { rel: string; version: number | null; width: number }) => {
    if (format !== "html" && format !== "png" && format !== "pdf") throw new Error("Unknown export format.");
    if (typeof opts?.rel !== "string" || !service.designRoot(threadId)) throw new Error("Not a design thread.");
    const input = { threadId, format, rel: opts.rel, version: typeof opts.version === "number" && opts.version > 0 ? opts.version : null, width: Number(opts.width) || 1440 };
    const owner = BrowserWindow.fromWebContents(event.sender);
    const names: Record<DesignExportFormat, string> = { html: "HTML page", png: "PNG image", pdf: "PDF document" };
    const options: Electron.SaveDialogOptions = {
      title: "Export design",
      defaultPath: join(app.getPath("downloads"), exportFileName(pageTitleSource(designExportDeps, input), threadId, format, input.version)),
      filters: [{ name: names[format], extensions: [format] }],
    };
    const res = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (res.canceled || !res.filePath) return null;
    writeFileSync(res.filePath, await buildDesignExport(designExportDeps, input));
    return res.filePath;
  });
  ipcMain.handle("design:reveal", async (_e, threadId: string) => {
    const root = service.designRoot(threadId);
    if (!root) return;
    mkdirSync(root, { recursive: true });
    await shell.openPath(root);
  });
  // Self-improve: scores turns of opted-in projects (off for every project by default).
  const learnDb = new LearnDb(store.sql);
  // After a Codex/ACP turn, extract memory in the background; Claude keeps its own. Extraction
  // shares self-improve's accounting: an explicit background pick, and the project's memory cap.
  const extractor = createExtractor({
    store: memory.store,
    enabled: (pid) => memoryOn(settings.get(), pid),
    driverFor: (id) => drivers.find((d) => d.id === id),
    account: (r) => learnDb.recordRun({ ...r, purpose: "memory", day: today(Date.now()), at: Date.now() }),
    budgetLeft: (pid) => settings.get().learn!.memoryDailyTokens - learnDb.runTokens(pid, today(Date.now()), "memory"),
    background: (pid) => {
      const learn = settings.get().learn!;
      const chosen = learn.backgroundByProject[pid] ?? learn.background;
      if (!chosen) return null;
      const driver = drivers.find((d) => d.id === chosen.agent);
      return driver ? { driver, model: chosen.model, effort: null } : null;
    },
  });
  settings.onMemoryChange = extractor.cancelDisabled;
  service.setTurnListener((d) => extractor.schedule(d));
  // Settings › Run at once: background sends past it wait for a free slot.
  service.setRunLimit(() => settings.get().background?.maxRunning ?? 0);
  const learner = createLearner({
    db: learnDb,
    settings: () => settings.get().learn,
    broadcast,
    drivers: () => service.allDrivers(),
    busy: () => service.pendingState().running.length > 0,
    casesRoot: (projectId) => join(userData, "learn", projectId, "cases"),
    checkCommand: (projectId) => store.getProject(projectId).checkCommand?.trim() || null,
    existing: (projectId) => memory.store.list(projectId).map((n) => n.description),
    pathExists: (projectId, rel) => existsSync(join(store.getProject(projectId).path, rel)),
    // Names only (never contents), so a drafted lesson points at files that exist.
    projectFiles: (cwd) => {
      try {
        return execCommandSync("git", ["ls-files"], { cwd, timeout: 5000 }).split(/\r?\n/).filter(Boolean).slice(0, 200);
      } catch {
        return [];
      }
    },
    verifyLesson: createVerifier({
      db: learnDb,
      settings: () => settings.get().learn,
      drivers: () => service.allDrivers(),
      casesRoot: (projectId) => join(userData, "learn", projectId, "cases"),
      projectPath: (projectId) => store.getProject(projectId).path,
      appVersion: app.getVersion(),
    }),
  });
  learnerRef = learner;
  service.setLearner(learner);
  // The "File issue?" card: in a project with a tracker, the background model reads a finished reply that names a problem.
  service.setIssueOffer(async ({ thread, cwd, request, answer }) => {
    if (settings.get().issueOffers === false || !readIssueConfig(cwd)) return null;
    const bg = pickBackground({ learn: { ...LEARN_DEFAULTS, ...settings.get().learn }, projectId: thread.projectId, drivers: service.allDrivers(), thread: { agent: thread.agent, model: thread.model } });
    if (!bg) return null;
    const { text, tokens } = await backgroundShot(bg, offerPrompt(request, answer), AbortSignal.timeout(60_000));
    learnDb.recordRun({ purpose: "issue", projectId: thread.projectId, day: today(Date.now()), agent: bg.driver.id, model: bg.model, tokens, estimated: true, ok: true, escalated: false, at: Date.now() });
    return parseOffer(text);
  });
  service.setMemoryUpdates((projectId, threadId) => memoryUpdateFor(projectId, threadId));
  ipcMain.handle("learn:scores", (_e, threadId: string) => learner.scores(threadId));
  ipcMain.handle("learn:overview", (_e, projectId: string) => learner.overview(projectId));
  ipcMain.handle("learn:set-lesson", (_e, id: string, action: LessonAction) => learner.setLesson(id, action));
  ipcMain.handle("learn:verify", (_e, id: string) => learner.verify(id));
  // Lessons verified on another model or app version go back to candidates at startup.
  try {
    learner.revalidate(store.listProjects().map((p) => p.id), app.getVersion());
  } catch {
    // Revalidation is best-effort.
  }

  // The Library: skills, agents, and MCP servers, as the agents will see them.
  const catalogOfAgents = () =>
    agentCatalog({
      installed: (c) => onPath(c),
      custom: customAgents,
      liveCapabilities: (id) => service.listAgents().find((a) => a.id === id)?.capabilities,
    });
  /** Whether a thread is a Creator thread (its skills then include the Creator-only ones). */
  const isCreatorThread = (threadId: string | undefined): boolean => {
    try {
      if (!threadId) return false;
      const t = store.getThread(threadId);
      return t.kind !== "design" && t.preset === "creator";
    } catch {
      return false;
    }
  };
  /** Whether the tool server's `?t=` names a design thread (its skill tool then lists the design-only skills). */
  const isDesignThread = (threadId: string | undefined): boolean => {
    try {
      return !!threadId && store.getThread(threadId).kind === "design";
    } catch {
      return false;
    }
  };
  // A thread's own folder (its worktree, or a chat's folder); null when it works in the project folder.
  const threadFolderOf = (threadId: string | null | undefined) => {
    try {
      return threadId ? (store.getThread(threadId).worktreePath ?? null) : null;
    } catch {
      return null;
    }
  };
  const projectPathOf = (projectId: string | null) => {
    try {
      return projectId ? store.getProject(projectId).path : null;
    } catch {
      return null;
    }
  };
  const mcpOverview = (projectId: string | null): McpOverview => {
    const projectScope = projectId ? mcpScopes.project(projectId) : null;
    return {
      builtIn: {
        name: BUILT_IN_SERVER,
        active: browser.enabled,
        tools: tools.map((t) => ({ name: t.name, description: t.description, autoAllow: t.autoAllow })),
      },
      servers: mcpStore.list().map((e) => viewOf(e, mcpVault, `global:${e.name}`)),
      project: projectScope
        ? { servers: projectScope.list().map((e) => viewOf(e, mcpVault, `${mcpScope(projectId)}:${e.name}`)), offGlobal: projectScope.offGlobal(), file: join(mcpProjectDir(projectId!), "mcp.json") }
        : null,
      external: readExternalMcp({ projectPath: projectPathOf(projectId) }),
      bundled: pluginAccounts.list(),
      file: join(userData, "mcp.json"),
    };
  };
  ipcMain.handle("library:skills", (_e, projectId?: string) => skills.forProject(projectPathOf(projectId ?? null)).all);
  ipcMain.handle("library:skill", (_e, name: string, projectId?: string) => {
    const cwd = projectPathOf(projectId ?? null);
    // Claude Code's own skill folders, the same ones its plugin skips (see pluginDir above); plugin delivery = Claude Code.
    const claudeOwn = skills.namesIn([join(homedir(), ".claude", "skills"), ...(cwd ? [join(cwd, ".claude", "skills")] : [])]);
    const catalog = skills.forProject(cwd);
    // Codex (extra skills roots) skips a bundled skill one of its own enabled plugins covers (its skillsDir above).
    const codexOwn = catalog.byName.get(name)?.origin === "bundled" ? codexCoveredSkills() : new Set<string>();
    return skillDetail(catalog, name, catalogOfAgents(), (a) => {
      const mode = a.capabilities?.skillsDelivery.mode;
      return mode === "plugin" ? claudeOwn : mode === "extraRoots" ? codexOwn : new Set<string>();
    });
  });
  ipcMain.handle("skills:set-enabled", (_e, origin: SkillOrigin, name: string, enabled: boolean) => {
    const key = `${origin}:${name}`;
    const current = settings.get().skills?.disabled ?? [];
    const disabled = enabled ? current.filter((k) => k !== key) : [...new Set([...current, key])];
    settings.update({ skills: { disabled } });
    skills.invalidate();
    return skills.forProject(null).all;
  });
  ipcMain.handle("skills:folders", (_e, projectId?: string) => skills.dirs(projectPathOf(projectId ?? null)));
  const createSkillFile = (input: { scope: "harness" | "project"; projectId?: string | null; name: string; description: string }): string => {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(input.name)) throw new Error("A skill name is lowercase letters, digits and dashes, up to 64 characters.");
    const dirs = skills.dirs(projectPathOf(input.projectId ?? null));
    const base = input.scope === "project" ? dirs.projectCubiq : dirs.harness;
    if (!base) throw new Error("Pick a project before creating a project skill.");
    const folder = join(base, input.name);
    if (existsSync(folder)) throw new Error(`A skill named ${input.name} already exists.`);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, "SKILL.md");
    // JSON string syntax is valid YAML, so a description with ": " or quotes can't break the frontmatter.
    const description = JSON.stringify(input.description.replace(/\s+/g, " ").trim());
    writeFileSync(file, `---\nname: ${input.name}\ndescription: ${description}\n---\n\n# ${input.name}\n\nDescribe what the agent should do.\n`);
    skills.invalidate();
    return file;
  };
  const saveMcpEntry = async (entry: McpServerEntry, previousName?: string, projectId?: string | null): Promise<McpOverview> => {
    (projectId ? mcpScopes.project(projectId) : mcpStore).save(entry, previousName);
    if (previousName && previousName !== entry.name) await mcpChanged(mcpScope(projectId), previousName);
    await mcpChanged(mcpScope(projectId), entry.name);
    return mcpOverview(projectId ?? null);
  };
  const removeMcpEntry = async (name: string, projectId?: string | null): Promise<McpOverview> => {
    const targetStore = projectId ? mcpScopes.project(projectId) : mcpStore;
    const entry = targetStore.list().find((s) => s.name === name);
    const key = `${mcpScope(projectId)}:${name}`;
    // Revoke the sign-in at the server (best effort) before the store drops its tokens from the vault.
    if (entry && isRemote(entry.spec) && mcpAuth.hasTokens(key)) {
      const spec = resolveSpec(entry.spec);
      if (isRemote(spec)) await mcpAuth.disconnect(key, spec).catch(() => {});
    }
    targetStore.remove(name);
    await mcpChanged(mcpScope(projectId), name);
    return mcpOverview(projectId ?? null);
  };
  const assertMainWindow = (event: Electron.IpcMainInvokeEvent): void => {
    if (!isFromAppWindow(event) || event.sender.getType() === "webview") {
      throw new Error("Extensions can only be managed from the main window.");
    }
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || !windows.has(win)) {
      throw new Error("Extensions can only be managed from the main window.");
    }
  };
  const extensionService = new ExtensionService({
    bundles,
    extensions,
    bundleOwned: (key) => bundles.owns(key),
    bundleParts: (key) => bundles.parts(key),
    projectOf: (id) => {
      try {
        return store.getProject(id);
      } catch {
        return null;
      }
    },
    allProjects: () => store.listProjects(),
    threadProjectId: (threadId) => {
      try {
        return store.getThread(threadId).projectId;
      } catch {
        return null;
      }
    },
    chatsRoot: chats,
    skillDirs: (projectPath) => skills.dirs(projectPath),
    bundledSkillNames: () => discoverSkills({ origin: "bundled", dir: skills.dirs(null).bundled }).map((s) => s.name),
    invalidateSkills: () => skills.invalidate(),
    listMcpNames: (projectId) => (projectId ? mcpScopes.project(projectId) : mcpStore).list().map((s) => s.name),
    saveMcp: async (entry, projectId) => {
      await saveMcpEntry(entry, undefined, projectId);
    },
    removeMcp: async (name, projectId) => {
      await removeMcpEntry(name, projectId);
    },
    mcpFile: (projectId) => (projectId ? join(mcpProjectDir(projectId), "mcp.json") : join(userData, "mcp.json")),
    emitNotice: (threadId, text) => service.emitNotice(threadId, text),
    appsDir: (projectPath) => (projectPath ? projectAppsDir(projectPath) : join(userData, "apps")),
    themeFiles: (draft, pid) => readThemeFiles(draft, (base) => creatorThemeBase(pid, base)),
    automation: {
      list: (pid) => automations.overview(pid).automations,
      save: (pid, input, id) => {
        checkAutomationAgent(input, service.allDrivers().map((d) => ({ id: d.id, models: d.models().map((m) => m.id) })));
        const saved = automations.save(pid, input, id);
        broadcast({ type: "automations-changed", projectId: pid });
        return saved;
      },
      remove: (id) => {
        const a = automations.store.get(id);
        automations.remove(id);
        if (a) broadcast({ type: "automations-changed", projectId: a.projectId });
      },
      active: (id) => Boolean(store.sql.prepare("SELECT 1 FROM automation_runs WHERE automation_id = ? AND status IN ('queued', 'running', 'waiting-input') LIMIT 1").get(id)),
    },
    toolAccess: (projectId, server, tool) => {
      const target = mcpScopes.effective(projectId).find((s) => s.name === server);
      const found = target ? mcpTools.peekStale(target.spec)?.tools.find((t) => t.name === tool) : undefined;
      return found ? (found.readOnly ? "read" : "write") : "unknown";
    },
    appsChanged: ({ key, removed }) => appsChanged(key, removed),
  });
  setImmediate(() => extensionService.cleanupStartup());

  ipcMain.handle("skills:create", (_e, input: { scope: "harness" | "project"; projectId?: string | null; name: string; description: string }) => createSkillFile(input));
  ipcMain.handle("library:agents", () => catalogOfAgents());
  ipcMain.handle("mcp:get", (_e, projectId: string | null) => mcpOverview(projectId));
  ipcMain.handle("mcp:save", (_e, entry: McpServerEntry, previousName?: string, projectId?: string | null) => saveMcpEntry(entry, previousName, projectId));
  ipcMain.handle("mcp:remove", (_e, name: string, projectId?: string | null) => removeMcpEntry(name, projectId));
  ipcMain.handle("extensions:get", (_e, id: string) => (typeof id === "string" ? extensionService.getProposalView(id) : null));
  ipcMain.handle("extensions:theme-preview", (e, id: unknown) => {
    assertMainWindow(e);
    if (typeof id !== "string" || id.length > 80) throw new Error("Invalid proposal id.");
    const p = extensions.get(id);
    if (!p || p.scope.kind !== "project" || !themePreviews.system(p.scope.projectId, `creator:${id}`)) throw new Error("Theme preview unavailable; its base may have changed. Create a new proposal.");
    return stylePreviewUrl(p.scope.projectId, `creator:${id}`, "light");
  });
  ipcMain.handle("extensions:install", (e, id: string, scope?: unknown) => {
    assertMainWindow(e);
    if (typeof id !== "string") throw new Error("Invalid proposal id.");
    if (scope !== undefined && scope !== "project" && scope !== "global") throw new Error("Invalid scope.");
    return extensionService.install(id, scope);
  });
  ipcMain.handle("extensions:reject", async (e, id: string) => {
    assertMainWindow(e);
    if (typeof id !== "string") throw new Error("Invalid proposal id.");
    const result = await extensionService.reject(id);
    appThemes?.reconcile();
    return result;
  });
  ipcMain.handle("extensions:installs", (_e, projectId?: string | null) => extensionService.installs(projectId));
  ipcMain.handle("apps:commands", (e) => { assertMainWindow(e); return bundles.commands(); });
  const themeWindow = (e: Electron.IpcMainInvokeEvent) => { assertMainWindow(e); const w = BrowserWindow.fromWebContents(e.sender); if (!w || !appThemes) throw new Error("App theme window unavailable."); appThemes.reconcile(); return { id: w.id, themes: appThemes }; };
  ipcMain.handle("apps:theme-state", (e) => { const t = themeWindow(e); return t.themes.state(t.id); });
  ipcMain.handle("apps:theme-preview", (e, source: import("../shared/app-themes").AppThemeSource) => { const t = themeWindow(e); return t.themes.preview(t.id, source); });
  ipcMain.handle("apps:theme-apply", (e, handle: import("../shared/app-themes").AppThemeHandle, token?: string) => { const t = themeWindow(e); if (token !== undefined && typeof token !== "string") throw new Error("Invalid preview token."); return t.themes.apply(t.id, handle, token); });
  ipcMain.handle("apps:theme-cancel", (e, token: string) => { const t = themeWindow(e); if (typeof token !== "string") throw new Error("Invalid preview token."); return t.themes.cancel(t.id, token); });
  ipcMain.handle("apps:theme-revert", (e) => { const t = themeWindow(e); return t.themes.revert(t.id); });
  ipcMain.handle("apps:connectors", (e) => { assertMainWindow(e); return pluginAccounts.list(); });
  ipcMain.handle("apps:connector-save", (e, handle: import("../shared/plugin-parts").PluginConnectorHandle, values: Record<string, string>, clientSecret?: string) => {
    assertMainWindow(e); pluginAccounts.save(handle, values, clientSecret);
  });
  ipcMain.handle("apps:connector-connect", async (e, handle: import("../shared/plugin-parts").PluginConnectorHandle) => {
    assertMainWindow(e);
    const result = await pluginAccounts.connect(handle);
    return result.ok ? result : { ok: false, error: redactSecrets(result.error ?? "Sign-in failed.", knownSecrets()) };
  });
  ipcMain.handle("apps:connector-cancel", (e, handle: import("../shared/plugin-parts").PluginConnectorHandle) => {
    assertMainWindow(e); pluginAccounts.cancel(handle);
  });
  ipcMain.handle("apps:connector-disconnect", (e, handle: import("../shared/plugin-parts").PluginConnectorHandle) => {
    assertMainWindow(e); return pluginAccounts.disconnect(handle);
  });
  ipcMain.handle("apps:connector-check", async (e, handle: import("../shared/plugin-parts").PluginConnectorHandle) => {
    assertMainWindow(e);
    try { await pluginAccounts.check(handle); }
    catch (err) { throw new Error(redactSecrets(err instanceof Error ? err.message : String(err), knownSecrets())); }
    broadcast({ type: "mcp-status" });
  });

  // Creator apps: installed folders served over cubiq-app://, their bridge calls checked here against app.json grants.
  const appCalls = new AppCalls({
    registry: appRegistry,
    dataDir: join(userData, "app-data"),
    draftProject: threadRealProject,
    rules: { decision: (server, tool, readOnly) => bundles.rules({ kind: "connector", server, tool }, readOnly), revision: () => bundles.rulesRevision() },
    call: (projectId, server, tool, args, before, signal) =>
      callConnector(projectId, server, tool, args, signal, before),
  });
  const pluginTools = new PluginTools({
    registry: appRegistry,
    calls: appCalls,
    createWindow: () => electronCheckWindow(680, 200),
    signal: (tid) => service.turnSignal(tid),
    forceAsk: (name, args, tid) => {
      const ticket = tid && args ? managedRules.takeDeferral(name, args, { threadId: tid, signal: service.turnSignal(tid) }) : false;
      return Boolean(ticket && ticket.ask) || bundles.rules({ kind: "tool", name }, false) === "ask";
    },
    rulesRevision: () => bundles.rulesRevision(),
    approve: async (tid, title, summary, signal, connector, forced) => {
      const thread = threadOf(tid);
      if (!thread || thread.permissionMode === "plan" || signal.aborted) return false;
      // Full access covers the plugin invocation, not a new connector write grant.
      if (!connector && !forced && thread.permissionMode === "full") return true;
      return service.permissionFromTool(tid, `Plugin · ${title}`, summary, signal);
    },
    emit: (tid, event) => service.emitFromTool(tid, event),
  });
  function appsChanged(key: string, removed: boolean): void {
    appThemes?.reconcile();
    pluginAccounts.invalidate(key);
    pluginTools.invalidate(key);
    pluginConnectors.invalidate(key);
    const policy = bundles.rulesRevision();
    if (policy !== bundleRulesRevision) {
      bundleRulesRevision = policy;
      pluginTools.invalidateRules();
      appCalls.invalidateRules();
      pluginConnectors.invalidateRules();
      managedConnectors.invalidateRules();
      managedRules.invalidate();
      for (const controller of connectorRuleCalls) controller.abort();
    }
    const decoded = decodeAppKey(key), dir = decoded ? appRegistry.dirOf(decoded) : null;
    if (dir) appRegistry.forget(dir);
    if (removed) {
      appCalls.forget(key);
      appRegistry.resetEnabled(key);
    } else appCalls.invalidate(key);
    skills.invalidate();
    pruneSkillCopies();
    broadcast({ type: "apps-changed" });
    broadcast({ type: "mcp-status" });
    for (const p of store.listProjects()) if (!isChatsRoot(p.path, chats)) broadcast({ type: "automations-changed", projectId: p.id });
    if (!removed) broadcast({ type: "app-reload", key });
  }
  // A draft's app.json may have changed its title, size or placement: send its fresh listing with the reload.
  const draftWatcher = new DraftWatcher((key) => {
    const app = appRegistry.info(key);
    broadcast({ type: "app-reload", key, ...(app && !app.error ? { app } : {}) });
  });
  const appChecker = new AppChecker({
    createWindow: (size) => electronCheckWindow(size.width, size.height),
    call: (key, server, tool, args) => appCalls.call(key, null, server, tool, args, undefined, { readOnly: true }),
    storeGet: (key, name) => appCalls.storeGet(key, name),
    storeSet: (key, name, value) => appCalls.storeSet(key, name, value),
  });
  const appBridgeJs = appBridgeScript();
  const appBridgeOwnJs = appBridgeScript({ ownStyle: true });
  const checkRoots = new Map<string, { dir: string; own: boolean }>();
  protocol.handle(APP_SCHEME, (req) =>
    serveApp(req.url, { appRoot: (key) => checkRoots.get(key)?.dir ?? appRegistry.root(key), bridge: appBridgeJs, bridgeFor: (key) => ((checkRoots.get(key)?.own ?? (appRegistry.manifest(key)?.style === "own")) ? appBridgeOwnJs : appBridgeJs) }),
  );
  ipcMain.handle("creator:proposal-checks", async (e, id: string, scheme: "light" | "dark", run?: "samples" | "real") => {
    assertMainWindow(e);
    const proposal = extensions.get(id);
    if (proposal?.draft.kind !== "app" || !["light", "dark"].includes(scheme) || (run && !["samples", "real"].includes(run))) throw new Error("Invalid app check.");
    const draft = proposal.draft, validated = validateApp(draft.name, draft.files);
    if (!validated.ok) throw new Error(validated.errors.join("\n"));
    if (computeProposalDigest(proposal.scope, draft) !== proposal.digest) throw new Error("Proposal inputs changed.");
    const m = validated.manifest, size = appSize(m), placement = m.placement ?? "modal";
    const context = JSON.stringify([proposal.digest, SAMPLE_VERSION, placement, size.width, size.height, scheme]);
    if (run) {
      const key = `c~${randomUUID()}`, dir = mkdtempSync(join(userData, "app-check-"));
      try {
        await writeDesignSnapshot(dir, new Map(validated.files.map((f) => [f.path, Buffer.from(f.content)])));
        checkRoots.set(key, { dir, own: m.style === "own" });
        for (const scenario of run === "real" ? ["real"] as const : SAMPLE_MODES) {
          let realConnector = false;
          const report = await appChecker.check(`d~${proposal.threadId}~${draft.name}`, appUrl(key, m.entry), { scheme, size, screenshot: false, disposableStore: true,
            allowedGrants: m.grants, ...(isSmallPlacement(m.placement) ? { minChars: 1 } : {}),
            ...(scenario === "real" ? { connectorCall: (draftKey, server, tool, args) => appCalls.call(draftKey, null, server, tool, args, undefined, {
              review: { manifest: m, onDispatch: () => { realConnector = true; } },
            }) } : { sample: { mode: scenario, grants: m.grants } }) });
          const evidence: import("../shared/types").AppCheckEvidence = { scenario, placement, ...size, scheme, ok: report.ok,
            realConnector,
            detail: report.errors.map((x) => x.message).concat(report.calls.filter((c) => c.status === "error").map((c) => c.error ?? c.call)).join("; ").slice(0, 500) || (report.timedOut ? "Timed out" : report.empty ? "Empty view" : report.text.slice(0, 120)) };
          store.sql.prepare("INSERT OR REPLACE INTO app_check_evidence VALUES (?, ?, ?)").run(context, scenario, JSON.stringify(evidence));
        }
      } finally { checkRoots.delete(key); rmSync(dir, { recursive: true, force: true }); }
    }
    return store.sql.prepare("SELECT report FROM app_check_evidence WHERE context = ? ORDER BY scenario").all(context).map((r) => JSON.parse(String(r.report)));
  });
  const str = (v: unknown, max = 200): string => {
    if (typeof v !== "string" || !v || v.length > max) throw new Error("Invalid argument.");
    return v;
  };
  const projectArg = (v: unknown): string | null => (v === null || v === undefined ? null : realProjectPath(str(v)) ? (v as string) : null);
  const cardContext = (key: string, tid: string): string | null => {
    const thread = threadOf(tid), decoded = decodeAppKey(key);
    if (!thread || !decoded || decoded.scope === "draft" || (decoded.scope === "project" && decoded.projectId !== thread.projectId)) throw new Error("This card is not available in this thread.");
    return threadRealProject(tid);
  };
  ipcMain.handle("apps:card-info", (e, key: unknown, card: unknown, threadId: unknown) => {
    assertMainWindow(e);
    const id = str(key), name = str(card, 32);
    cardContext(id, str(threadId));
    const manifest = appRegistry.manifest(id), surface = manifest?.cards?.find((c) => c.name === name);
    const info = appRegistry.info(id);
    return surface && info && !info.error ? { ...info, url: appUrl(id, surface.entry), height: surface.height } : null;
  });
  ipcMain.handle("apps:card-call", (e, key: unknown, threadId: unknown, server: unknown, tool: unknown, args: unknown) => {
    assertMainWindow(e);
    const id = str(key), pid = cardContext(id, str(threadId));
    if (!appRegistry.manifest(id)?.cards?.length) return { ok: false, error: "This plugin has no transcript cards." };
    return appCalls.call(id, pid, str(server), str(tool, 128), args && typeof args === "object" && !Array.isArray(args) ? args as Record<string, unknown> : {}, undefined, { readOnly: true });
  });
  ipcMain.handle("apps:list", (e, projectId?: string | null) => {
    assertMainWindow(e);
    return appRegistry.list(projectArg(projectId));
  });
  ipcMain.handle("creator:drafts", (e, projectId: string, threadId: string | null) => {
    assertMainWindow(e);
    const root = realProjectPath(projectId);
    if (threadId && store.getThread(threadId).projectId !== projectId) throw new Error("Draft project changed.");
    return listAppDrafts(threadId ? creatorDraftsDir(threadId) : root ? appDraftsDir(root) : null);
  });
  ipcMain.handle("creator:open-draft", async (e, id: string, name: string, template?: string) => {
    assertMainWindow(e);
    if (template && !APP_TEMPLATES.some((t) => t === template)) throw new Error("Unknown template.");
    const tool = creatorToolsOf(id).find((t) => t.name === CREATOR_APP_PREVIEW_TOOL);
    if (!tool) throw new Error("Open a Creator thread first.");
    const result = await tool.run({ name, template });
    if (result.isError) throw new Error(result.text);
  });
  ipcMain.handle("creator:resume-draft", (e, id: string, name: string) => {
    assertMainWindow(e);
    const app = resumeAppDraft(creatorDraftsDir(id), id, name, (key) => appRegistry.info(key));
    if (!app.error) draftWatcher.watch(app.key, id, app.path);
    return app;
  });
  ipcMain.handle("apps:info", (e, key: unknown) => {
    assertMainWindow(e);
    return appRegistry.info(str(key));
  });
  ipcMain.handle("apps:enable", (e, key: unknown, enabled: unknown) => {
    assertMainWindow(e);
    if (typeof enabled !== "boolean") throw new Error("Invalid enabled state.");
    const id = str(key);
    if (bundles.owns(id)) bundles.setEnabled(id, enabled);
    else { appRegistry.setEnabled(id, enabled); appsChanged(id, false); }
  });
  ipcMain.handle("apps:favorite", (e, key: unknown, on: unknown) => {
    assertMainWindow(e);
    if (typeof on !== "boolean") throw new Error("Invalid favourite state.");
    appRegistry.setFavorite(str(key), on);
    broadcast({ type: "apps-changed" });
  });
  ipcMain.handle("apps:edit", (e, key: unknown, threadId: unknown) => {
    assertMainWindow(e);
    const tid = str(threadId);
    const thread = threadOf(tid);
    if (!thread || thread.kind === "design" || thread.preset !== "creator") throw new Error("A Creator thread is required to edit an app.");
    const cwd = service.cwdOf(thread);
    const editing = appEditDraftsDir(cwd, tid);
    assertContained(cwd, editing, "app edit drafts");
    mkdirSync(editing, { recursive: true });
    const result = prepareAppEdit(appRegistry, str(key), tid, cwd);
    draftWatcher.watch(result.app.key, tid, result.app.path);
    return result;
  });
  ipcMain.handle("apps:call", (e, key: unknown, projectId: unknown, server: unknown, tool: unknown, args: unknown, approval: unknown) => {
    assertMainWindow(e);
    const a = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
    const ap = approval && typeof approval === "object" ? (approval as { token?: unknown; remember?: unknown }) : null;
    return appCalls.call(str(key), projectArg(projectId), str(server), str(tool, 128), a, ap && typeof ap.token === "string" ? { token: ap.token, remember: ap.remember === true } : undefined);
  });
  ipcMain.handle("apps:store-get", (e, key: unknown, name: unknown) => {
    assertMainWindow(e);
    return appCalls.storeGet(str(key), str(name));
  });
  ipcMain.handle("apps:store-set", (e, key: unknown, name: unknown, value: unknown) => {
    assertMainWindow(e);
    return appCalls.storeSet(str(key), str(name), value);
  });
  ipcMain.handle("extensions:uninstall", (e, installId: string) => {
    assertMainWindow(e);
    if (typeof installId !== "string") throw new Error("Invalid install id.");
    return extensionService.uninstall(installId);
  });
  ipcMain.handle("mcp:enable", async (_e, name: string, enabled: boolean, projectId?: string | null) => {
    (projectId ? mcpScopes.project(projectId) : mcpStore).setEnabled(name, enabled);
    await mcpChanged(mcpScope(projectId), name);
    return mcpOverview(projectId ?? null);
  });
  ipcMain.handle("mcp:test", async (_e, name: string, projectId?: string | null) => {
    const store = projectId ? mcpScopes.project(projectId) : mcpStore;
    const entry = store.list().find((s) => s.name === name);
    if (!entry) return { ok: false, tools: [], error: "No such server." };
    if (!isRemote(entry.spec)) return testServer(resolveSpec(entry.spec));
    // A URL server is tested the way agents reach it: through the gateway, which serves only enabled servers.
    if (!entry.enabled) return { ok: false, tools: [], error: "Turn the server on to test it." };
    const spec = gatewaySpec(mcpScope(projectId), name);
    return spec ? testServer(spec) : { ok: false, tools: [], error: "The app's tool server isn't up yet. Try again in a moment." };
  });
  ipcMain.handle("mcp:probe", (_e, url: string, headers?: Record<string, string>) =>
    probeMcpUrl(url, { ...(headers && { headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, expandEnvRefs(v)])) }) }),
  );
  ipcMain.handle("mcp:status", (_e, projectId: string | null, refresh?: boolean) => mcpStatusOf(projectId ?? null, refresh === true));
  ipcMain.handle("mcp:connect", async (_e, name: string, projectId?: string | null) => {
    let spec;
    try {
      spec = remoteSpecOf(name, projectId);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    const result = await mcpAuth.connect(`${mcpScope(projectId)}:${name}`, spec);
    await mcpChanged(mcpScope(projectId), name);
    return result.ok ? { ok: true } : { ok: false, error: redactSecrets(result.error, knownSecrets()) };
  });
  ipcMain.handle("mcp:disconnect", async (_e, name: string, projectId?: string | null) => {
    await mcpAuth.disconnect(`${mcpScope(projectId)}:${name}`, remoteSpecOf(name, projectId));
    await mcpChanged(mcpScope(projectId), name);
    return mcpOverview(projectId ?? null);
  });
  ipcMain.handle("mcp:client-secret", (_e, name: string, secret: string | null, projectId?: string | null) => {
    remoteSpecOf(name, projectId);
    if (secret && !mcpVault.available) throw new Error("This computer can't encrypt secrets (no OS keychain), so a client secret can't be saved.");
    mcpAuth.setClientSecret(`${mcpScope(projectId)}:${name}`, secret);
    return mcpOverview(projectId ?? null);
  });
  // Copy a server another agent loads into the app's list; its values are read here and go straight into the vault.
  ipcMain.handle("mcp:import", async (_e, agent: string, source: string, name: string, projectId?: string | null) => {
    const spec = readExternalSpec(agent, source, name, { projectPath: projectPathOf(projectId ?? null) });
    if (!spec) throw new Error(`Couldn't read "${name}" from ${source}.`);
    const own = cleanName(name);
    (projectId ? mcpScopes.project(projectId) : mcpStore).save({ name: own, spec, enabled: true });
    await mcpChanged(mcpScope(projectId), own);
    return mcpOverview(projectId ?? null);
  });
  // A project can switch off an individual global server without editing either file.
  ipcMain.handle("mcp:global-off", (_e, projectId: string, name: string, off: boolean) => {
    mcpScopes.project(projectId).setGlobalOff(name, off);
    managedConnectors.invalidateProject(projectId, name);
    return mcpOverview(projectId);
  });
  // Open in editor. The agents' API keys (set from Settings) stay out of the editor's environment.
  const editors = new Editors(realHost(), () => settings.secretEnvNames());
  ipcMain.handle("editors:list", () => editors.list());
  ipcMain.handle(
    "editors:open",
    async (_e, target: { projectId: string | null; threadId?: string | null; path: string; line?: number; column?: number }, editorId?: string): Promise<OpenResult> => {
      const base = threadFolderOf(target.threadId) ?? projectPathOf(target.projectId);
      const raw = target.path.startsWith("~/") ? join(homedir(), target.path.slice(2)) : target.path;
      const path = isAbsolute(raw) ? raw : base ? resolve(base, raw) : null;
      if (!path || !existsSync(path)) return { ok: false, error: `${target.path} doesn't exist.` };
      const line = Number.isInteger(target.line) && target.line! > 0 ? target.line : undefined;
      const column = line && Number.isInteger(target.column) && target.column! > 0 ? target.column : undefined;
      const res = await editors.open({ path, line, column }, editorId ?? settings.get().editor);
      // Picking an editor makes it the default from then on.
      if (res.ok && editorId && editorId !== settings.get().editor) {
        settings.update({ editor: editorId });
        broadcast({ type: "settings", settings: settings.view() });
      }
      return res;
    },
  );
  ipcMain.handle("app:reveal", (_e, path: string) => {
    if (typeof path === "string" && existsSync(path)) shell.showItemInFolder(path);
  });

  // All contribution factories, main mediation and review/account endpoints are
  // now wired. Open admission before scheduler recovery or the next startup await.
  pluginDeliveryReady = true;
  appThemes.reconcile();
  skills.invalidate();
  pruneSkillCopies();
  bundleRulesRevision = bundles.rulesRevision();
  automations = startAutomations({ store, service, broadcast, owner: (id) => bundles.automationOwner(id) });
  powerMonitor.on("resume", automations.tick);

  // The version that ran before this one, once, so the renderer opens What's new
  // after an update. A first install (no record yet) and dev builds stay quiet.
  let updatedFrom: string | null = null;
  if (app.isPackaged && !smoke) {
    const seenFile = join(userData, "last-version");
    const seen = existsSync(seenFile) ? readFileSync(seenFile, "utf8").trim() : null;
    if (seen !== app.getVersion()) {
      try {
        writeFileSync(seenFile, app.getVersion());
        updatedFrom = seen;
      } catch {
        // Unwritable data folder: skip What's new rather than show it every launch.
      }
    }
  }
  const updateLog = join(app.getPath("userData"), "logs", "update.log");
  const logUpdate = (message: string) => {
    console.warn(message);
    try {
      mkdirSync(dirname(updateLog), { recursive: true });
      if (existsSync(updateLog) && statSync(updateLog).size > 256 * 1024) renameSync(updateLog, `${updateLog}.1`);
      appendFileSync(updateLog, `${new Date().toISOString()} ${message}\n`);
    } catch {
      // Logging must never break an update.
    }
  };
  const updater = new Updater(
    await updaterBackend(),
    app.getVersion(),
    () => settings.get().autoUpdate,
    (status) => broadcast({ type: "app-update", status }),
    logUpdate,
    () => service.anyBusy(),
  );
  updater.start();

  ipcMain.handle("settings:get", () => settings.view());
  ipcMain.handle("settings:update", (_e, patch: Partial<Settings>) => {
    const before = settings.get().autoUpdate;
    const next = settings.update(patch);
    if (patch.theme !== undefined) appThemes?.cancelPreviews();
    nativeTheme.themeSource = next.theme;
    refreshThemeCaptions();
    if (next.autoUpdate !== before) updater.refresh();
    if (patch.zoom !== undefined) for (const w of windows) applyZoom(w);
    const view = settings.view();
    broadcast({ type: "settings", settings: view });
    return view;
  });
  // A changed provider changes what the next agent process inherits; running
  // processes keep the old environment, so stop them and re-broadcast settings.
  const afterProviderChange = () => {
    secretsCache = null;
    service.dispose();
    syncProviderAgents();
    broadcast({ type: "agents" });
    for (const d of drivers) void (d.refreshModels?.({ force: true }) ?? Promise.resolve()).finally(() => broadcast({ type: "agents" }));
    const view = settings.view();
    broadcast({ type: "settings", settings: view });
    return view;
  };
  ipcMain.handle("providers:list", () => settings.providers().map((p) => settings.providerView(p)));
  ipcMain.handle("providers:save", (_e, input: ProviderInput, secret?: string | null, headerValues?: Record<string, string>) => {
    const view = settings.saveProvider(input, secret, headerValues);
    afterProviderChange();
    return view;
  });
  ipcMain.handle("providers:remove", (_e, id: string) => {
    settings.removeProvider(id);
    return afterProviderChange();
  });
  ipcMain.handle("providers:secret", (_e, id: string, value: string | null) => {
    settings.setProviderSecret(id, value);
    return afterProviderChange();
  });
  /** A saved provider by id, or a draft from the editor, with its headers resolved and its key. */
  const probeTarget = (target: string | ProviderInput, secret?: string, headerValues?: Record<string, string>) => {
    if (typeof target !== "string") return settings.draftProvider(target, secret, headerValues);
    const saved = settings.providers().find((p) => p.id === target);
    if (!saved) throw new Error(`unknown provider ${target}`);
    return settings.draftProvider(settings.providerView(saved));
  };
  ipcMain.handle("providers:test", (_e, target: string | ProviderInput, modelId: string, secret?: string, headerValues?: Record<string, string>) => {
    const { provider, key } = probeTarget(target, secret, headerValues);
    return testConnection(provider, modelId, key);
  });
  // models.dev metadata, cached a day in the data folder; discovery still works without it.
  const modelsDev = new ModelsDev({ file: join(userData, "models-dev.json") });
  ipcMain.handle("providers:discover", async (_e, input: ProviderInput, secret?: string, headerValues?: Record<string, string>): Promise<ModelDiscovery> => {
    const { provider, key } = probeTarget(input, secret, headerValues);
    const result = await discoverModels(provider, key, { modelsDev });
    if (!result.ok) return { ok: false, error: redactSecrets(result.error, [...knownSecrets(), ...(key ? [key] : [])]) };
    const smallModel = pickSmallModel(result.models);
    return { ok: true, models: result.models, ...(smallModel && { smallModel }) };
  });
  ipcMain.handle("providers:catalog", async (_e, query: unknown): Promise<CatalogProvider[]> => {
    await modelsDev.load();
    return modelsDev.catalog(typeof query === "string" ? query.slice(0, 100) : "");
  });
  ipcMain.handle("app:open-data-folder", () => shell.openPath(userData));
  ipcMain.handle("app:about", (): AboutInfo => {
    // Read lazily: vitest runs this module without electron-vite's define.
    const build = typeof __CUBIQ_BUILD__ !== "undefined" ? __CUBIQ_BUILD__ : { commit: null, date: null, changelog: [], releases: [] };
    return {
      name: "CubiQ",
      version: app.getVersion(),
      commit: build.commit,
      commitDate: build.date,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      os: process.platform === "darwin" ? `macOS ${process.getSystemVersion()}` : `${osType()} ${release()}`,
      changelog: build.changelog,
      releases: build.releases ?? [],
    };
  });
  // MCP tool search defers schemas to a lookup: still on for Claude's own login
  // and a first-party key (a custom gateway drops it), Codex only on its own login.
  /** The enabled servers' listed tool count from the cache, without listing (0 when nothing is cached). */
  const listedToolCount = (servers: McpServerEntry[]): number =>
    servers.reduce((sum, s) => sum + (mcpTools.peek(s.spec)?.ok ? (mcpTools.peek(s.spec)?.tools.length ?? 0) : 0), 0);
  /** Whether this driver's session reaches the app's MCP router: capability on, setting not off, enough tools listed. */
  const mcpRouted = (driver: (typeof drivers)[number] | undefined, servers: McpServerEntry[]): boolean =>
    driver?.capabilities.mcpRouter === true && settings.get().mcpRouter !== "off" && listedToolCount(servers) >= MCP_ROUTER_MIN_TOOLS;
  const mcpDeferred = (driver: (typeof drivers)[number] | undefined, servers: McpServerEntry[]): boolean => {
    if (mcpRouted(driver, servers)) return true;
    const mode = driver?.capabilities.skillsDelivery.mode;
    if (!driver || (mode !== "plugin" && mode !== "extraRoots")) return false;
    const c = settings.credential(driver.id);
    if (c.kind === "subscription") return true;
    if (mode !== "plugin") return false;
    const p = settings.providers().find((x) => x.id === c.providerId);
    return !!p && providerWarning(p, "claude") === null;
  };
  /**
   * The skills and MCP-tool tokens a driver's fresh session carries, for the
   * estimated first-turn breakdown. Hoisted so the driver configs, built before
   * the mcp declarations below, can reference it; it only runs during a turn,
   * after setup, so those references are safe.
   */
  function extensionsFor(driverId: string): (cwd: string, projectId: string | null) => { skills: number; mcp: number } {
    return (cwd, projectId) => {
      const driver = drivers.find((d) => d.id === driverId);
      const servers = mcpScopes.effective(projectId).filter((s) => s.enabled === true);
      void mcpTools.refresh(servers); // warm the cache; never awaited here
      // A routed session pays only for the two router tools, not every server's schemas.
      const mcp = mcpRouted(driver, servers)
        ? routedTools(projectId ?? undefined).reduce((sum, t) => sum + toolTokens(t), 0)
        : mcpDeferred(driver, servers)
          ? 0
          : servers.reduce((sum, s) => sum + (mcpRow(s.name, mcpTools.peek(s.spec), false).tokens ?? 0), 0);
      const delivery = driver?.capabilities.skillsDelivery;
      const skills = delivery ? skillsOf(skillsInputFor(delivery, cwd))?.tokens ?? 0 : 0;
      return { skills, mcp };
    };
  }
  // Pictures for ui:cards rows: thread-folder images always; the web only with Rich replies "+ link previews" on.
  const linkPreviews = createLinkPreviews();
  ipcMain.handle("ui:image", async (_e, threadId: unknown, src: unknown, kind: unknown): Promise<string | null> => {
    if (typeof src !== "string" || !src || src.length > 2048) return null;
    if (/^https:\/\//i.test(src)) return settings.get().linkPreviews === true ? linkPreviews.image(src, kind === "page" ? "page" : "image") : null;
    if (typeof threadId !== "string") return null;
    try {
      return localImage(service.threadFolder(threadId), src);
    } catch {
      return null;
    }
  });
  // Link chips in replies: a page's name, title, description and favicon, only with Rich replies "+ link previews" on.
  ipcMain.handle("ui:link-meta", async (_e, url: unknown): Promise<LinkMeta | null> => {
    if (typeof url !== "string" || !url || url.length > 2048) return null;
    return settings.get().linkPreviews === true ? linkPreviews.meta(url) : null;
  });
  ipcMain.handle("context:preview", async (_e, threadId: string | null, projectId: string | null): Promise<ContextPreview> => {
    const thread = threadId ? store.getThread(threadId) : null;
    const pid = thread?.projectId ?? projectId;
    const cwd = thread ? service.cwdOf(thread) : pid ? store.getProject(pid).path : null;
    const servers = mcpScopes.effective(pid).filter((s) => s.enabled === true);
    await mcpTools.refresh(servers);
    const driver = thread ? drivers.find((d) => d.id === thread.agent) : undefined;
    const delivery = driver?.capabilities.skillsDelivery;
    const deferred = thread ? mcpDeferred(driver, servers) : false;
    return buildContextPreview({
      guideParts: cwd ? guide.partsForCwd(cwd) : [],
      // An agent that keeps the shared memory itself doesn't need the memory tools.
      tools: turnTools(thread ?? undefined).filter((t) => !(thread && drivers.find((d) => d.id === thread.agent)?.capabilities.nativeMemory && (t.name === MEMORY_READ_TOOL || t.name === MEMORY_WRITE_TOOL))),
      skills: thread && delivery ? skillsInputFor(delivery, cwd, thread.kind === "design", thread.kind !== "design" && thread.preset === "creator") : null,
      mcp: servers.map((s) => ({ name: s.name, listed: mcpTools.peek(s.spec), deferred })),
      memoryIndex: pid && memoryOn(settings.get(), pid) ? (({ lines, tokens }) => ({ lines, tokens }))(memoryBlockFor(pid)) : null,
    });
  });
  ipcMain.handle("memory:overview", (_e, projectId: string) => memoryApi.overview(projectId));
  // Anything but "global" from the renderer is the project's own scope.
  const memoryScope = (scope: unknown): MemoryScope => (scope === "global" ? "global" : "project");
  ipcMain.handle("memory:read", (_e, projectId: string, file: string, scope?: unknown) => memoryApi.read(projectId, file, memoryScope(scope)));
  ipcMain.handle(
    "memory:write",
    (_e, projectId: string, note: { file?: string; name: string; description: string; type: MemoryType; body: string }, scope?: unknown) =>
      memoryApi.write(projectId, note, memoryScope(scope)),
  );
  ipcMain.handle("memory:delete", (_e, projectId: string, file: string, scope?: unknown) => memoryApi.remove(projectId, file, memoryScope(scope)));
  ipcMain.handle("memory:set-enabled", (_e, projectId: string | null, on: boolean) => memoryApi.setEnabled(projectId, on));
  ipcMain.handle("memory:import", (_e, projectId: string) => memoryApi.reimport(projectId));
  ipcMain.handle("automation:overview", (_e, projectId: string) => automations.overview(projectId));
  ipcMain.handle("automation:save", (_e, projectId: string, input: AutomationInput, id?: string) => automations.save(projectId, input, id));
  ipcMain.handle("automation:delete", (_e, id: string) => automations.remove(id));
  ipcMain.handle("automation:run-now", (_e, id: string) => automations.runNow(id));
  ipcMain.handle("automation:runs", (_e, id: string) => automations.runs(id));
  ipcMain.handle("app:update-status", (): AppUpdateStatus => {
    const status = { ...updater.status(), updatedFrom };
    updatedFrom = null; // one window opens What's new, not every new one
    return status;
  });
  ipcMain.handle("limits:list", () => limits.all());
  ipcMain.handle("app:install-update", () => updater.install());
  ipcMain.handle("app:check-update", () => updater.checkNow());
  ipcMain.handle("app:postpone-update", () => updater.postpone());

  // The Chats project shows under its own name; its folder is the app's, so a missing one is made again.
  const projectView = (p: Project): Project => {
    if (!isChatsRoot(p.path, chats)) return { ...p, missing: !existsSync(p.path) };
    mkdirSync(p.path, { recursive: true });
    return { ...p, name: CHATS_NAME, builtin: true, missing: false };
  };
  ipcMain.handle("projects:list", () => store.listProjects().map(projectView));
  ipcMain.handle("projects:chats", () => {
    mkdirSync(chats, { recursive: true });
    return projectView(store.addProject(chats));
  });
  // macOS privacy: a project folder CubiQ was refused (Desktop, Documents, iCloud…) gets one
  // dialog per folder per run that opens the System Settings pane holding the switch.
  const privacyAsked = new Set<string>();
  const checkPrivacy = async (paths: string[], owner?: BrowserWindow | null) => {
    if (process.platform !== "darwin" || smoke) return;
    const blocks = paths
      .filter((p) => !privacyAsked.has(p) && !isChatsRoot(p, chats))
      .map((p) => checkFolder(p, homedir()))
      .filter((b): b is PrivacyBlock => b !== null);
    if (!blocks.length) return;
    for (const b of blocks) privacyAsked.add(b.path);
    const { message, detail } = privacyMessage(blocks);
    const options: Electron.MessageBoxOptions = { type: "warning", message, detail, buttons: ["Open System Settings", "Not Now"], defaultId: 0, cancelId: 1 };
    const res = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
    if (res.response === 0) void shell.openExternal(blocks[0]!.pane);
  };
  ipcMain.handle("projects:add", async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: "Open a project folder",
      properties: ["openDirectory", "createDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    const path = res.filePaths[0];
    if (res.canceled || !path) return null;
    void checkPrivacy([path], owner);
    return projectView(store.addProject(path));
  });
  ipcMain.handle("projects:relocate", async (event, id: string) => {
    if (isChatsRoot(store.getProject(id).path, chats)) throw new Error("Chats live in the app's own folder and can't be moved.");
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: "Locate the project folder",
      properties: ["openDirectory"],
    };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    const path = res.filePaths[0];
    if (res.canceled || !path) return null;
    void checkPrivacy([path], owner);
    return { ...store.setProjectPath(id, path), missing: false };
  });
  ipcMain.handle("projects:delete", async (_e, id: string) => {
    for (const shell of shells.list()) if (threadOf(shell.threadId)?.projectId === id) await shells.stop(shell.id);
    const gone = store.listThreads(id).map((t) => t.id);
    await service.deleteProject(id);
    for (const tid of gone) forgetThread(tid);
  });
  ipcMain.handle("shells:list", (_e, threadId: string) => shells.list(threadId));
  ipcMain.handle("shells:output", (_e, id: string, since?: number) => {
    const out = shells.output(id, typeof since === "number" ? { since } : { tail: 400 });
    return out ? { text: out.text, next: out.next, dropped: out.dropped } : null;
  });
  ipcMain.handle("shells:stop", async (_e, id: string) => {
    await shells.stop(id);
  });
  // A project mutation returns the row, as add/delete do; the renderer store applies it.
  ipcMain.handle("projects:set-check-command", (_e, projectId: string, command: string | null, fixRounds?: number | null) =>
    store.setCheckCommand(projectId, command, fixRounds),
  );
  ipcMain.handle("threads:list", (_e, projectId: string) => store.listThreads(projectId));
  ipcMain.handle("threads:all", () => store.listAllThreads());
  ipcMain.handle("threads:create", (_e, projectId: string, agent?: string, opts?: { worktree?: boolean; kind?: unknown; designSystem?: unknown; expertId?: unknown; preset?: unknown }) => {
    const kind: ThreadKind = opts?.kind === "design" ? "design" : "chat";
    const preset: "creator" | null = opts?.preset === "creator" ? "creator" : null;
    // Only a design thread keeps a system, and only an id the picker could offer (checked again at each turn).
    const designSystem = kind === "design" && typeof opts?.designSystem === "string" && /^[\w:.-]{1,80}$/.test(opts.designSystem) ? opts.designSystem : null;
    // Only an expert the catalogue knows; anything else (unknown id, bad shape) is no expert.
    const expertId = typeof opts?.expertId === "string" && EXPERT_ID_RE.test(opts.expertId) && experts.get(opts.expertId) ? opts.expertId : null;
    return opts?.worktree
      ? service.createWorktreeThread(projectId, agent, kind, designSystem, expertId, preset)
      : service.createThread(projectId, agent, kind, designSystem, expertId, preset);
  });
  ipcMain.handle("threads:set-prototype-tier", (_e, threadId: string, tier: unknown) => service.setPrototypeTier(threadId, readTier(tier)));
  ipcMain.handle("issues:list", (_e, projectId: string) => service.listIssues(projectId));
  ipcMain.handle("issues:remote", (_e, projectId: string) => service.issueRemote(projectId));
  ipcMain.handle("threads:set-issue", (_e, threadId: string, issue: unknown) => {
    if (issue === null) return service.setThreadIssue(threadId, null);
    const picked = readIssueSummary(issue);
    if (!picked) throw new Error("Invalid issue.");
    return service.setThreadIssue(threadId, picked);
  });
  ipcMain.handle("threads:set-design-system", (_e, threadId: string, id: unknown) =>
    service.setDesignSystem(threadId, typeof id === "string" && /^[\w:./@-]{1,160}$/.test(id) ? id : null),
  );
  ipcMain.handle("design:systems", (_e, projectId: string | null): DesignSystemOption[] => service.designSystems(projectId)),
  ipcMain.handle("design:system-doc", (_e, threadId: string) => service.designSystemDoc(threadId));
  ipcMain.handle("design:system-edit", (_e, threadId: string, edit: unknown) => service.editDesignSystem(threadId, readSystemEdit(edit)));
  ipcMain.handle("threads:set-expert", (_e, threadId: string, expertId: unknown) => {
    // Only an expert the catalogue knows; null clears it.
    const id = typeof expertId === "string" && EXPERT_ID_RE.test(expertId) && experts.get(expertId) ? expertId : null;
    if (expertId !== null && !id) throw new Error("Unknown expert.");
    return service.setThreadExpert(threadId, id);
  });
  ipcMain.handle("experts:list", () => experts.list());
  ipcMain.handle("experts:get", (_e, id: unknown) => (typeof id === "string" && EXPERT_ID_RE.test(id) ? experts.get(id) : null));
  // Install from a GitHub link, a folder or a .zip into the user's experts folder (nothing in a package is run).
  ipcMain.handle("experts:import", (event, source: unknown, pick: unknown) => {
    if (typeof source !== "string" || source.length > 2000) throw new Error("Paste a GitHub link, or pick a folder or a .zip.");
    const names = Array.isArray(pick) ? pick.filter((n): n is string => typeof n === "string" && n.length <= 200).slice(0, 100) : undefined;
    // Packages in another language are translated to English once, here, with a small Claude model (nothing non-English is installed).
    const translate = makeTranslate((system, user) => claudeOneShot(system, user, "haiku"));
    // Translation can take a while on a big package: the dialog shows how far it got.
    const onProgress = (done: number, total: number) => {
      if (!event.sender.isDestroyed()) event.sender.send("experts:import-progress", { done, total });
    };
    return importExperts(source.trim(), { userDir: join(userData, "experts"), translate, onProgress, ...(names ? { pick: names } : {}) });
  });
  // The folder or .zip an expert is imported from, through the system picker; null when cancelled.
  ipcMain.handle("experts:pick-source", async (event, kind: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions =
      kind === "zip"
        ? { title: "Import experts from a .zip", properties: ["openFile"], filters: [{ name: "Expert package", extensions: ["zip"] }] }
        : { title: "Import experts from a folder", properties: ["openDirectory"] };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    const path = res.filePaths[0];
    return res.canceled || !path ? null : path;
  });
  ipcMain.handle("experts:remove", (_e, id: unknown) => {
    if (typeof id !== "string") throw new Error("Invalid expert id.");
    removeImportedExpert(join(userData, "experts"), id);
  });
  ipcMain.handle("threads:update", (_e, id: string, patch: Partial<Pick<Thread, "title" | "model" | "effort" | "contextWindow" | "permissionMode" | "agent" | "pinned" | "archived">>) =>
    service.updateThread(id, pick(patch, ["title", "model", "effort", "contextWindow", "permissionMode", "agent", "pinned", "archived"])),
  );
  ipcMain.handle("threads:delete", async (_e, id: string) => {
    await shells.stopThread(id);
    await service.deleteThread(id);
    forgetThread(id);
    // Its team workspace and Codex member roles go with it.
    rmSync(teamRunDir(id), { recursive: true, force: true });
    rmSync(join(userData, "codex-roles", id), { recursive: true, force: true });
  });
  ipcMain.handle("threads:switch", (_e, id: string, agent: string, mode: SwitchMode, model?: string) => service.switchAgent(id, agent, mode, model));
  ipcMain.handle("threads:export", async (event, id: string) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const title = store.getThread(id).title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "thread";
    const options: Electron.SaveDialogOptions = {
      title: "Export thread",
      defaultPath: `${title}.thread.json`,
      filters: [{ name: "Thread export", extensions: ["json"] }],
    };
    const res = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (res.canceled || !res.filePath) return null;
    writeFileSync(res.filePath, JSON.stringify(service.exportThread(id), null, 2), "utf8");
    return res.filePath;
  });
  ipcMain.handle("settings:export", async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.SaveDialogOptions = {
      title: "Export settings",
      defaultPath: "cubiq-settings.json",
      filters: [{ name: "Settings export", extensions: ["json"] }],
    };
    const res = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (res.canceled || !res.filePath) return null;
    writeFileSync(res.filePath, JSON.stringify(settings.exportData(), null, 2), { encoding: "utf8", mode: 0o600 });
    return res.filePath;
  });
  ipcMain.handle("settings:import", async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: "Import settings",
      properties: ["openFile"],
      filters: [{ name: "Settings export", extensions: ["json"] }],
    };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    const path = res.filePaths[0];
    if (res.canceled || !path) return null;
    const view = settings.importData(JSON.parse(readFileSync(path, "utf8")));
    broadcast({ type: "settings", settings: view });
    return view;
  });
  ipcMain.handle("threads:import", async (event, projectId: string) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: "Import thread",
      properties: ["openFile"],
      filters: [{ name: "Thread export", extensions: ["json"] }],
    };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    const path = res.filePaths[0];
    if (res.canceled || !path) return null;
    return service.importThread(projectId, JSON.parse(readFileSync(path, "utf8")));
  });
  ipcMain.handle("events:list", (_e, threadId: string) => store.listEvents(threadId));
  ipcMain.handle("events:page", (_e, threadId: string, opts?: { beforeSeq?: unknown; minEvents?: unknown }) => {
    // Numbers only; minEvents is capped so a window can't ask for the whole thread.
    const page: { beforeSeq?: number; minEvents?: number } = {};
    if (typeof opts?.beforeSeq === "number" && Number.isFinite(opts.beforeSeq)) page.beforeSeq = Math.floor(opts.beforeSeq);
    if (typeof opts?.minEvents === "number" && Number.isFinite(opts.minEvents)) page.minEvents = Math.min(20_000, Math.max(1, Math.floor(opts.minEvents)));
    return store.listEventsPage(threadId, page);
  });
  ipcMain.handle("thread:totals", (_e, threadId: string) => store.threadTotals(threadId));
  ipcMain.handle("skills:list", (_e, projectId?: string) => service.listSkills(projectId));
  ipcMain.handle("agents:list", () => service.listAgents());
  ipcMain.handle("turn:send", (_e, req: SendRequest) => new Promise<import("../shared/types").TurnAdmission>((resolve) => {
    void service.send(req, resolve).catch((err: unknown) => {
      const reason = redactSecrets(err instanceof Error ? err.message : String(err), knownSecrets());
      resolve({ status: "rejected", reason });
    });
  }));
  // Attachments read the user's own files: only the app window may ask, never a page or webview.
  ipcMain.handle("attachments:save", (e, threadId: unknown, sources: unknown) => {
    if (!isFromAppWindow(e) || e.sender.getType() === "webview") throw new Error("Not allowed from a page.");
    return saveAttachments(service.threadFolder(str(threadId)), sources);
  });
  ipcMain.handle("attachments:pick", async (e) => {
    if (!isFromAppWindow(e) || e.sender.getType() === "webview") throw new Error("Not allowed from a page.");
    const owner = BrowserWindow.fromWebContents(e.sender);
    const options: Electron.OpenDialogOptions = { title: "Attach files", properties: ["openFile", "multiSelections"] };
    const res = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (res.canceled) return [];
    return res.filePaths.flatMap((path) => {
      try {
        const stat = statSync(path);
        return stat.isFile() ? [{ name: basename(path), path, size: stat.size }] : [];
      } catch {
        return [];
      }
    });
  });
  ipcMain.handle("turn:interrupt", (_e, threadId: string) => service.interrupt(threadId));
  ipcMain.handle("permission:respond", (_e, requestId: string, decision: PermissionDecision) =>
    service.respondPermission(requestId, decision),
  );
  ipcMain.handle("plan:respond", (_e, requestId: string, decision: PlanDecision) => service.respondPlan(requestId, decision));
  ipcMain.handle("pending:get", () => ({ ...service.pendingState(), automationNotices: automations?.recentNotices(), sequence: pendingSequence }));
  ipcMain.handle("question:respond", (_e, requestId: string, answer: unknown) => service.respondQuestion(requestId, questionAnswerOf(answer)));
  ipcMain.handle("diff:get", (_e, projectId: string, threadId?: string | null) => service.getDiff(projectId, threadId));
  // /doctor: the core CLIs always, plus the other ACP agents found; a fix is looked up in the app's own last report.
  const doctorAgents = (): GatherDeps["agents"] => {
    const core = [
      { id: "claude", label: "Claude Code", command: "claude", installHint: "curl -fsSL https://claude.ai/install.sh | bash" },
      { id: "codex", label: "Codex", command: "codex", installHint: "npm install -g @openai/codex" },
      { id: "opencode", label: "OpenCode", command: "opencode", installHint: "npm install -g opencode-ai" },
    ];
    const ids = new Set(core.map((a) => a.id));
    const extra = acpAgents.filter((a) => !ids.has(a.id) && !a.command.includes("/") && !a.command.includes("\\")).map((a) => ({ id: a.id, label: a.label, command: a.command, installHint: a.install ?? null }));
    return [...core, ...extra];
  };
  const pinned = (): Record<string, string> => settings.get().agentBinary ?? {};
  const doctor = createDoctor({
    agents: doctorAgents,
    pinned,
    savePin: (agent, path) => {
      const { [agent]: _old, ...rest } = pinned();
      settings.update({ agentBinary: path ? { ...rest, [agent]: path } : rest });
    },
    worktreesDir: join(userData, "worktrees"),
    liveWorktreeIds: () => new Set(Object.values(store.listAllThreads()).flat().filter((t) => t.worktreePath).map((t) => t.id)),
  });
  setBinaryPins(pinsByCommand({ agents: doctorAgents, pinned }));
  ipcMain.handle("doctor:run", () => doctor.run());
  ipcMain.handle("doctor:fix", (_e, findingId: unknown, fixIndex: unknown) => doctor.fix(String(findingId), Number(fixIndex)));
  // Review & merge for worktree threads: the app runs git itself (never the agent), and never pushes.
  const reviewDeps: ReviewDeps = { thread: (id) => store.getThread(id), project: (id) => store.getProject(id), drivers: () => drivers, settings: () => settings.get(), recordMerge: (id, sha, into) => void store.setMerged(id, sha, into) };
  const afterGit = (threadId: string) => broadcast({ type: "thread", thread: store.getThread(threadId) });
  ipcMain.handle("git:folder", (_e, threadId: string) => folderState(reviewDeps, threadId));
  ipcMain.handle("worktree:review", (_e, threadId: string) => reviewState(reviewDeps, threadId));
  ipcMain.handle("worktree:message", (_e, threadId: string) => draftMessage(reviewDeps, threadId, AbortSignal.timeout(180_000)));
  ipcMain.handle("worktree:commit", async (_e, threadId: string, message: string) => {
    const sha = await commitThread(reviewDeps, threadId, typeof message === "string" ? message : "");
    afterGit(threadId);
    return sha;
  });
  ipcMain.handle("worktree:merge", async (_e, threadId: string, opts: { mode?: unknown; message?: unknown; target?: unknown }) => {
    const result = await mergeThread(reviewDeps, threadId, {
      mode: opts?.mode === "merge" ? "merge" : "squash",
      message: typeof opts?.message === "string" ? opts.message : "",
      target: typeof opts?.target === "string" ? opts.target : undefined,
    });
    afterGit(threadId);
    return result;
  });
  ipcMain.handle("worktree:push", async (_e, threadId: string) => {
    const result = await pushThread(reviewDeps, threadId);
    afterGit(threadId);
    return result;
  });
  ipcMain.handle("worktree:remove", async (_e, threadId: string) => {
    // A shell running in the worktree would hold the folder open: stop it first.
    const dir = store.getThread(threadId).worktreePath;
    if (dir) await shells.stopUnder(dir);
    const removed = await removeThreadWorktree(reviewDeps, threadId);
    if (removed) {
      store.clearWorktreePath(threadId);
      afterGit(threadId);
    }
    return removed;
  });
  ipcMain.handle("search:query", (_e, query: SearchQuery) =>
    store.search({
      text: typeof query?.text === "string" ? query.text.slice(0, 500) : "",
      projectId: typeof query?.projectId === "string" ? query.projectId : null,
      agent: typeof query?.agent === "string" ? query.agent : null,
      limit: typeof query?.limit === "number" ? Math.min(Math.max(1, Math.floor(query.limit)), 100) : 20,
    }),
  );
  ipcMain.handle("artifacts:list", (_e, threadId: string) => service.listArtifacts(threadId));
  ipcMain.handle("artifacts:read", (_e, threadId: string, path: string, version?: number | null) =>
    service.readArtifact(threadId, String(path), typeof version === "number" ? version : null),
  );
  // A member's newest team result, copied into the version store so the panel opens it like the plan.
  ipcMain.handle("team:member-file", (_e, threadId: string, memberId: string) => {
    const dir = teamRunDir(String(threadId));
    const name = latestFileBy(dir, String(memberId));
    const text = name ? readTeamFile(dir, name) : null;
    return name && text !== null ? service.saveTeamFile(String(threadId), name, text) : null;
  });
  ipcMain.handle("artifacts:diff", (_e, threadId: string, path: string, version?: number | null) =>
    service.artifactDiff(threadId, String(path), typeof version === "number" ? version : null),
  );
  ipcMain.handle("files:list", (_e, projectId: string, threadId?: string | null) => service.listFiles(projectId, threadId));
  ipcMain.handle("project:branch", (_e, projectId: string) => service.projectBranch(projectId));
  ipcMain.handle("browser:attached", (_e, webContentsId: number) => browser.attach(webContentsId));
  ipcMain.handle("browser:pick", () => browser.startPick());
  ipcMain.handle("browser:takeover", (_e, paused: boolean, owner?: { threadId: string; turnId: string }, stop?: boolean) => {
    if (!owner || !browserOwner || owner.turnId !== browserOwner.turnId || owner.threadId !== browserOwner.threadId || service.turnSignal(owner.threadId) !== browserSignal) return;
    if (browserSignal?.aborted) return;
    if (stop === true) { service.interrupt(owner.threadId); return; }
    browser.setPaused(paused === true);
    broadcast({ type: "browser-control", owner: browserOwner, paused: browser.paused });
  });
  ipcMain.handle("browser:device", (_e, preset: DevicePreset) =>
    browser.setDevice(["mobile", "tablet", "desktop"].includes(preset) ? preset : "desktop"),
  );
  ipcMain.handle("browser:state", () => ({
    owner: browserOwner, paused: browser.paused,
    device: browser.device,
    logs: browser.logsView(),
    screenshots: browser.listScreenshots().map(shotInfo),
  }));
  const terminals = new TerminalManager({
    data: (id, data) => broadcast({ type: "terminal-data", id, data }),
    exit: (id, code) => broadcast({ type: "terminal-exit", id, code }),
  });
  ipcMain.handle("terminal:open", (_e, id: string, cwd: string | null, cols: number, rows: number) => terminals.open(id, cwd, cols, rows));
  ipcMain.on("terminal:write", (_e, id: string, data: string) => terminals.write(id, data));
  ipcMain.on("terminal:resize", (_e, id: string, cols: number, rows: number) => terminals.resize(id, cols, rows));
  ipcMain.handle("terminal:close", (_e, id: string) => terminals.close(id));

  // Coming back to the window (after `codex login`, say) re-checks the model lists,
  // which follow the account's plan; at most once every 10 seconds.
  let lastRefresh = 0;
  const refreshAgents = () => {
    if (Date.now() - lastRefresh < 10_000) return;
    lastRefresh = Date.now();
    for (const d of drivers) void (d.refreshModels?.() ?? Promise.resolve()).finally(() => broadcast({ type: "agents" }));
  };
  const open = () => {
    const win = createWindow();
    windows.add(win);
    refreshThemeCaptions();
    win.on("closed", () => windows.delete(win));
    applyZoom(win);
    // Chromium resets zoom per page load, and a reload would otherwise come back at its own remembered level.
    win.webContents.on("did-finish-load", () => applyZoom(win));
    win.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const dir = zoomKey(input, process.platform === "darwin");
      if (dir === null) return;
      event.preventDefault();
      stepAppZoom(dir);
    });
    // Ctrl+wheel / pinch steps the setting too, instead of zooming behind its back.
    win.webContents.on("zoom-changed", (_e, direction) => stepAppZoom(direction === "in" ? 1 : -1));
    win.on("focus", refreshAgents);
    return win;
  };
  const first = open();
  // Projects opened before access was refused: say so once the window is up.
  first.webContents.once("did-finish-load", () => void checkPrivacy(store.listProjects().map((p) => p.path), first));

  const smokeBrowser = () => smokeBrowserWith(tools, browser);
  // A real shell through node-pty: proves the native module loads (packaged too) on every OS.
  const smokeTerminal = () =>
    new Promise<boolean>((resolve) => {
      let out = "";
      let settled = false;
      let exited: () => void = () => {};
      const probe = new TerminalManager({
        data: (_id, d) => {
          out += d;
          if (!settled && out.includes("unskilled-term-ok")) {
            settled = true;
            clearTimeout(timer);
            console.log("smoke: terminal ok");
            // Let the shell exit by itself: killing a Windows pty forks node-pty's
            // console-list helper, which crashes if the app exits under it.
            const fallback = setTimeout(() => {
              probe.dispose();
              resolve(true);
            }, 5_000);
            exited = () => {
              clearTimeout(fallback);
              resolve(true);
            };
            probe.write("smoke", "exit\r");
          }
        },
        exit: () => exited(),
      });
      const timer = setTimeout(() => {
        probe.dispose();
        console.log(`smoke: terminal failed\n${out.slice(-500)}`);
        resolve(false);
      }, 20_000);
      probe
        .open("smoke", null, 80, 24)
        // On POSIX the typed line itself doesn't contain the marker; only the command's output does.
        .then(() => setTimeout(() => probe.write("smoke", process.platform === "win32" ? "echo unskilled-term-ok\r" : "echo unskilled-term-$(echo ok)\r"), 500))
        .catch((err: unknown) => {
          clearTimeout(timer);
          console.error("smoke: terminal failed", err);
          resolve(false);
        });
    });
  if (smoke) {
    // Renderer errors show up in the CI log.
    first.webContents.on("console-message", (details) => {
      if (details.level === "error" || details.level === "warning") console.log(`renderer ${details.level}: ${details.message}`);
    });
    first.webContents.on("did-attach-webview", () => console.log("smoke: webview attached"));
    // CI smoke test: the window loads, the preload bridge is there, and the
    // skills catalog, settings, and Library answer. Exit 0 only if everything holds.
    first.webContents.once("did-finish-load", async () => {
      try {
        const ok = await first.webContents.executeJavaScript(
          "typeof window.unskilled === 'object' && Promise.all([window.unskilled.listSkills(), window.unskilled.getSettings(), window.unskilled.listAllSkills(), window.unskilled.getMcp(null), window.unskilled.listAgentCatalog()]).then(([s, st, all, mcp, agents]) => Array.isArray(s) && typeof st.theme === 'string' && Array.isArray(all) && mcp.builtIn.tools.length > 0 && agents.some((a) => a.kind === 'agent-sdk'))",
        );
        // A packaged build must be able to launch the Claude Code binary the
        // Agent SDK ships, from outside the asar archive.
        let binaryOk = true;
        if (app.isPackaged) {
          const bin = resolvePackagedClaudeBinary();
          const run = bin ? spawnSync(bin, ["--version"], { encoding: "utf-8", timeout: 30_000 }) : null;
          binaryOk = Boolean(run && run.status === 0);
          console.log(`smoke: claude binary ${bin ?? "(not found)"} -> ${run?.stdout.trim() || run?.error?.message || "no output"}`);
        }
        const browserOk = await smokeBrowser();
        const terminalOk = await smokeTerminal();
        const releaseOk = await smokeRelease(first.webContents);
        const shot = process.env.UNSKILLED_SMOKE_SCREENSHOT;
        if (shot) {
          first.showInactive();
          await new Promise((r) => setTimeout(r, 800));
          writeFileSync(shot, (await first.webContents.capturePage()).toPNG());
          console.log(`smoke: screenshot ${shot}`);
        }
        const all = ok && binaryOk && browserOk && terminalOk && releaseOk;
        console.log(`smoke: ${all ? "ok" : "failed"}`);
        app.exit(all ? 0 : 1);
      } catch (err) {
        console.error("smoke: failed", err);
        app.exit(1);
      }
    });
    first.webContents.once("did-fail-load", () => app.exit(1));
  }

  app.on("activate", () => {
    if (windows.size === 0) open();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", () => {
    updater.stop();
    extractor.dispose();
    learner.dispose();
    documents.dispose();
    service.dispose();
    previews.dispose();
    pluginTools.dispose();
    pluginDeliveryReady = false;
    managedRules.dispose();
    designWatcher.closeAll();
    draftWatcher.closeAll();
    shooter.close();
    terminals.dispose();
    devServers.stopAll();
    shells.dispose();
    automations.dispose();
    mcpTools.flush();
    void toolServer?.then((s) => s.close());
    void mcpPool.closeAll();
    mcpAuth.cancelAll();
    void pluginConnectors.closeAll();
    void managedConnectors.closeAll();
    void mcpGateway.closeAll();
    store.close();
  });
}

/**
 * The release checks (Phase 9 T9.10), each in a scratch folder: provider
 * registry, legacy migration, handoff invariants, and render parity (Claude's
 * adapter output renders exactly like the canonical reference rows).
 */
async function smokeRelease(web: Electron.WebContents): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), "unskilled-smoke-"));
  const report = (name: string, r: { ok: boolean; detail?: string }) => {
    console.log(`smoke: ${name} ${r.ok ? "ok" : `failed ${r.detail ?? ""}`}`);
    return r.ok;
  };
  try {
    const providersOk = report("providers", smokeProviders(join(dir, "providers")));
    const migrationOk = report("migration", smokeMigration(join(dir, "migration")));
    const handoffOk = report("handoff", await smokeHandoff(join(dir, "handoff")));
    const canon = smokeCanonicalEvents();
    const render = (events: unknown) =>
      web.executeJavaScript(
        `(async () => { for (let i = 0; i < 100 && !window.__unskilledSmokeRender; i++) await new Promise((r) => setTimeout(r, 50)); return window.__unskilledSmokeRender(${JSON.stringify(events)}); })()`,
      ) as Promise<string>;
    const [got, want] = [await render(canon.events), await render(referenceEvents())];
    const parity = canon.ok && got === want && got.includes("npm test") && got.includes("+1 −1");
    const renderOk = report("render-parity", parity ? { ok: true } : { ok: false, detail: canon.detail ?? `\n${got}\n${want}` });
    return providersOk && migrationOk && handoffOk && renderOk;
  } catch (err) {
    console.error("smoke: release checks failed", err);
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

/**
 * Smoke-test the browser pane through the agent's own tools: open a page,
 * snapshot it, type, click, and read the console. Proves the <webview>, the
 * DevTools bridge, and the snapshot script on every OS CI runs.
 */
async function smokeBrowserWith(tools: ReturnType<typeof browserTools>, browser: BrowserController): Promise<boolean> {
  const byName = (n: string) => tools.find((t) => t.name === n)!;
  const page =
    "data:text/html," +
    encodeURIComponent(`<!doctype html><title>Smoke</title><h1>Sign in</h1>
      <label for=u>Email</label><input id=u>
      <button onclick="document.querySelector('p').textContent = 'Hello ' + document.getElementById('u').value; console.error('smoke-console-check')">Go</button>
      <p>waiting</p>`);
  // The smoke attaches its own webview, as the pane does once it opens.
  browser.enabled = true;
  try {
    const opened = await byName("browser_open").run({ url: page });
    const ref = (label: string) => new RegExp(`\\[(e\\d+)\\] ${label}`).exec(opened.text)?.[1];
    const input = ref('input "Email"');
    const button = ref('button "Go"');
    if (!input || !button) throw new Error(`unexpected snapshot:\n${opened.text}`);
    await byName("browser_type").run({ ref: input, text: "ada@example.com" });
    await byName("browser_click").run({ ref: button });
    const after = await byName("browser_snapshot").run({});
    const logs = await byName("browser_logs").run({});
    // The element picker: start it, click the heading, get a description back.
    // browser_click re-resolves the ref, so take a fresh snapshot first.
    await browser.snapshot();
    const picked = browser.nextPick();
    await browser.startPick();
    await byName("browser_click").run({ ref: button });
    const pick = await Promise.race([picked, new Promise<null>((r) => setTimeout(() => r(null), 10_000))]);
    const pickOk = Boolean(pick?.includes("<button") && pick.includes("Element `"));
    // Device emulation round-trips; the console buffer survives a logsView read.
    await browser.setDevice("mobile");
    await browser.setDevice("desktop");
    const deviceOk = browser.logsView().some((l) => l.text.includes("smoke-console-check"));
    // The pane's sandbox posture, checked on the live page rather than trusted from will-attach-webview.
    // Present at runtime; missing from this Electron version's type declarations.
    const pane = (await browser.page()) as unknown as { getLastWebPreferences(): Electron.WebPreferences | null };
    const prefs = pane.getLastWebPreferences();
    const sandboxOk =
      prefs?.sandbox === true && prefs.nodeIntegration !== true && prefs.contextIsolation === true && !prefs.preload && !isAllowedUrl("javascript:alert(1)");
    console.log(`smoke: browser sandbox ${sandboxOk ? "ok" : `failed ${JSON.stringify({ sandbox: prefs?.sandbox, node: prefs?.nodeIntegration, iso: prefs?.contextIsolation, preload: prefs?.preload })}`}`);
    const ok = after.text.includes("Hello ada@example.com") && logs.text.includes("smoke-console-check") && pickOk && deviceOk && sandboxOk;
    console.log(`smoke: browser ${ok ? "ok" : `failed\n${after.text}\n${logs.text}\npick: ${pick}`}`);
    return ok;
  } catch (err) {
    console.error("smoke: browser failed", err);
    return false;
  }
}

/** A System-tab edit from the renderer, checked for shape (setToken checks the name and value themselves). */
function readSystemEdit(edit: unknown): DesignSystemEdit {
  const e = (edit ?? {}) as { token?: { name?: unknown; scheme?: unknown; value?: unknown }; designMd?: unknown; brand?: unknown };
  if (e.token && typeof e.token.name === "string" && typeof e.token.value === "string" && (e.token.scheme === "light" || e.token.scheme === "dark")) {
    return { token: { name: e.token.name, scheme: e.token.scheme, value: e.token.value } };
  }
  if (typeof e.designMd === "string" && e.designMd.length <= 200_000) return { designMd: e.designMd };
  if (typeof e.brand === "string" && /^#[0-9a-fA-F]{6}$/.test(e.brand)) return { brand: e.brand };
  throw new Error("Invalid design-system edit.");
}

/** A kit edit off the wire, rebuilt so an unexpected key never travels on. */
function readKitEdit(raw: unknown): DesignKitEdit {
  const e = (raw ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max = 80): string => {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error("Invalid kit edit.");
    return v;
  };
  const ui = text(e.ui);
  switch (e.kind) {
    case "addVariant":
      return { kind: "addVariant", ui, name: text(e.name), from: text(e.from) };
    case "removeVariant":
      return { kind: "removeVariant", ui, name: text(e.name) };
    case "removeProp":
      return { kind: "removeProp", ui, name: text(e.name) };
    case "removeComponent":
      return { kind: "removeComponent", ui };
    case "markReviewed":
      return { kind: "markReviewed", ui };
    case "addProp": {
      const p = (e.prop ?? {}) as Record<string, unknown>;
      if (p.type !== "text" && p.type !== "boolean" && p.type !== "choice") throw new Error("Invalid kit edit.");
      const options = p.type === "choice" && Array.isArray(p.options) ? p.options.filter((o): o is string => typeof o === "string" && o.length > 0).slice(0, 32) : undefined;
      if (p.type === "choice" && !options?.length) throw new Error("A choice prop needs options.");
      const hasDefault = typeof p.default === "string" || typeof p.default === "boolean";
      return { kind: "addProp", ui, prop: { name: text(p.name), label: text(p.label ?? p.name), type: p.type, ...(options ? { options } : {}), ...(hasDefault ? { default: p.default as string | boolean } : {}) } };
    }
    default:
      throw new Error("Invalid kit edit.");
  }
}

function readKitGallery(raw: unknown): { uis?: string[]; single?: boolean } {
  const r = (raw ?? {}) as { uis?: unknown; single?: unknown };
  const uis = Array.isArray(r.uis) ? r.uis.filter((v): v is string => typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v)).slice(0, 400) : undefined;
  return { ...(uis ? { uis } : {}), ...(r.single === true ? { single: true } : {}) };
}

function readKitSample(raw: unknown): DesignKitSampleRequest {
  const r = (raw ?? {}) as { ui?: unknown; matrix?: unknown; props?: unknown; states?: unknown; variants?: unknown; size?: unknown };
  if (typeof r.ui !== "string" || !/^[a-z0-9-]{1,64}$/.test(r.ui)) throw new Error("Bad component.");
  const props: Record<string, string> = {};
  if (typeof r.props === "object" && r.props !== null) {
    for (const [name, value] of Object.entries(r.props)) if (/^[a-z0-9-]{1,64}$/.test(name) && typeof value === "string" && value.length <= 200) props[name] = value;
  }
  const name = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v);
  const variants = Array.isArray(r.variants) ? r.variants.filter(name).slice(0, 24) : [];
  return {
    ui: r.ui,
    ...(r.matrix === true ? { matrix: true } : {}),
    ...(r.states === true ? { states: true } : {}),
    ...(variants.length ? { variants } : {}),
    ...(name(r.size) ? { size: r.size } : {}),
    ...(Object.keys(props).length ? { props } : {}),
  };
}

function readIntent(raw: unknown): DesignIntent | null {
  const r = (raw ?? {}) as { kind?: unknown; name?: unknown; selection?: unknown; where?: unknown };
  if (r.kind === "match-screenshot") return { kind: "match-screenshot" };
  if (r.kind === "new-kit") return { kind: "new-kit", ...(typeof r.name === "string" && r.name.length <= 80 ? { name: r.name } : {}) };
  if (r.kind === "new-component") return { kind: "new-component", ...(typeof r.selection === "string" && r.selection.length <= 8192 ? { selection: r.selection } : {}) };
  if (r.kind === "system" && typeof r.where === "string" && r.where.length <= 200) return { kind: "system", where: r.where };
  return null;
}

function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

main().catch((err: unknown) => {
  console.error(err);
  dialog.showErrorBox("CubiQ could not start", err instanceof Error ? err.message : String(err));
  app.exit(1);
});
