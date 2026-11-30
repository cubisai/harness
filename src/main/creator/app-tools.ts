// The Creator build loop for apps: write the draft with your own file tools, preview it where it will open (it hot
// reloads), check it off screen, look at a connector's real data first. Installing goes through creator_propose.

import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { SAMPLE_MODES } from "../../shared/app-sample";
import type { HarnessTool, ToolOutput } from "../agents/types";
import type { AppCheckReport, CheckOptions } from "../apps/check";
import { CHECK_THEME_URL } from "../apps/check";
import { APP_MANIFEST, appSize, isSmallPlacement, validateApp } from "../apps/manifest";
import { readAppFiles } from "../apps/registry";
import { appUrl } from "../apps/serve";
import type { McpToolInfo } from "../mcp/servers";
import type { AppInfo, Thread } from "../../shared/types";

export const CREATOR_APP_PREVIEW_TOOL = "creator_app_preview";
export const CREATOR_APP_CHECK_TOOL = "creator_app_check";
export const CREATOR_CONNECTOR_TEST_TOOL = "creator_connector_test";

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SHOWN_AS: Record<string, string> = { modal: "in a modal", floating: "as a floating widget", page: "as a page in the main area", dock: "docked above the composer", panel: "in the sidebar" };

export const APP_TEMPLATES = ["dashboard", "widget", "page", "dock", "tool", "bundle", "app-theme"] as const;
const SAMPLE_BYTES = 3000;

export interface CreatorAppToolsDeps {
  /** `resources/creator/templates`. */
  templatesDir: string;
  /** The thread's drafts folder (`<thread folder>/.cubiq/app-drafts`), or null. */
  draftsDir(threadId: string): string | null;
  threadOf(threadId: string): Thread | null;
  /** The listing entry for a frame key (drafts included). */
  appInfo(key: string): AppInfo | null;
  /** Show the draft (modal or floating) in the window showing this thread. */
  openPreview(threadId: string, app: AppInfo): void;
  /** Reload the previewed frame when the draft folder changes. */
  watch(key: string, threadId: string, dir: string): void;
  check(key: string, src: string, opts: CheckOptions): Promise<AppCheckReport>;
  /** Whether this thread's model can take one more image now. */
  takeImage(threadId: string): boolean;
  /** The tools a connector lists, for this thread's project (or global ones). */
  connectorTools(threadId: string, server: string): Promise<{ ok: true; tools: McpToolInfo[] } | { ok: false; error: string }>;
  /** Run one connector tool, refused before the call unless the server marks it read-only. */
  callReadOnly(threadId: string, server: string, tool: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean; data?: unknown }>;
}

function define<S extends z.ZodRawShape>(t: HarnessTool<S>): HarnessTool {
  return t as unknown as HarnessTool;
}

const error = (text: string): ToolOutput => ({ text, isError: true });

export const draftKey = (threadId: string, name: string): string => `d~${threadId}~${name}`;

export function listAppDrafts(root: string | null): string[] {
  if (!root || !existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && NAME_RE.test(e.name)).map((e) => e.name).sort();
}

function inspectDraft(dir: string, name: string) {
  const { files, errors } = readAppFiles(dir);
  const check = validateApp(name, files);
  return { files, errors: check.ok ? errors : [...errors, ...check.errors] };
}

/** Reopen existing files, including incomplete drafts, without creating or seeding anything. */
export function resumeAppDraft(root: string | null, threadId: string, name: string, appInfo: CreatorAppToolsDeps["appInfo"]): AppInfo {
  if (!root || typeof name !== "string" || !NAME_RE.test(name)) throw new Error("Invalid app draft.");
  const dir = join(root, name);
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`No draft named "${name}" in this thread's draft folder.`);
  const info = appInfo(draftKey(threadId, name));
  if (!info || info.path !== dir) throw new Error("The draft folder changed. Open it again.");
  const { errors } = inspectDraft(dir, name);
  return errors.length ? { ...info, error: errors.join(" ") } : info;
}

/** Keys, types and lengths of a value, a few levels deep: enough to write an app against, small enough to read. */
export function shapeOf(v: unknown, depth = 0): unknown {
  if (v === null) return "null";
  if (Array.isArray(v)) return depth > 3 ? `array(${v.length})` : { array: v.length, ...(v.length ? { of: shapeOf(v[0], depth + 1) } : {}) };
  if (typeof v === "object") {
    if (depth > 3) return "object";
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 40)) out[k] = shapeOf(val, depth + 1);
    return out;
  }
  return typeof v;
}

function parseJson(text: string): unknown {
  const t = text.trim();
  if (!t || (t[0] !== "{" && t[0] !== "[")) return undefined;
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

function inputKeys(schema: unknown): { name: string; type?: string; required?: true }[] {
  if (!schema || typeof schema !== "object") return [];
  const props = (schema as { properties?: Record<string, { type?: unknown }> }).properties ?? {};
  const required = new Set(Array.isArray((schema as { required?: unknown }).required) ? ((schema as { required: string[] }).required) : []);
  return Object.entries(props)
    .slice(0, 20)
    .map(([name, p]) => ({ name, ...(typeof p?.type === "string" ? { type: p.type } : {}), ...(required.has(name) ? { required: true as const } : {}) }));
}

/** Creator-only app tools, bound to one thread. */
export function creatorAppTools(deps: CreatorAppToolsDeps, threadId: string): HarnessTool[] {
  const draftDir = (name: string): string | null => {
    const base = deps.draftsDir(threadId);
    return base ? join(base, name) : null;
  };

  return [
    define({
      name: CREATOR_APP_PREVIEW_TOOL,
      description:
        "Open your draft app for the user the way it will show once installed, by its app.json placement: a modal, a floating widget, a page in the main area, a strip docked above the composer, or a sidebar panel (it reloads by itself on every file change). The draft lives in the folder this returns; write it with your file tools. Pass template to start a new draft from one (dashboard: a data modal; widget: a small floating widget; page: a full-page workspace; dock: a composer strip; tool: agent tools and a chat card; bundle: owned command and skill).",
      input: {
        name: z.string().describe("The app's name: lowercase letters, digits and dashes"),
        template: z.enum(APP_TEMPLATES).optional().describe("Seed a new or still-empty draft from this template"),
      },
      autoAllow: true,
      effect: "mutate",
      summarize: (a) => String(a.name ?? ""),
      run: async (args) => {
        if (!NAME_RE.test(args.name)) return error('App names are lowercase letters, digits and "-" (up to 64), starting with a letter or digit.');
        const thread = deps.threadOf(threadId);
        if (!thread) return error("Thread not found.");
        const dir = draftDir(args.name);
        if (!dir) return error("This thread has no folder for drafts.");
        const existing = lstatSync(dir, { throwIfNoEntry: false });
        if (existing && !existing.isDirectory()) return error("The draft must be a folder, not a link or file.");
        let seeded = false;
        if (!existing || (args.template && readdirSync(dir).length === 0)) {
          if (thread.permissionMode === "plan") return error("Plan mode can't create files. Switch to Ask or Auto-edit first.");
          // A first call without a template makes the empty draft folder and says where to write: a normal step, not a failure.
          if (!args.template) {
            mkdirSync(dir, { recursive: true });
            return {
              text: JSON.stringify({
                path: dir,
                files: [],
                shown: false,
                next: 'Empty draft created. Write app.json and its entry page here with your file tools (or call again with template: "dashboard" or "widget"), then call creator_app_preview again to show it.',
              }),
            };
          }
          const from = join(deps.templatesDir, args.template);
          if (!existsSync(from)) return error(`Template "${args.template}" is missing.`);
          mkdirSync(dirname(dir), { recursive: true });
          const staged = mkdtempSync(join(dirname(dir), ".seed-"));
          try {
            cpSync(from, staged, { recursive: true });
            const manifestPath = join(staged, APP_MANIFEST);
            const m = JSON.parse(readFileSync(manifestPath, "utf-8")) as Record<string, unknown>;
            m.name = args.name;
            writeFileSync(manifestPath, `${JSON.stringify(m, null, 2)}\n`, "utf-8");
            // Windows cannot rename over an empty directory. rmdir is non-recursive:
            // a concurrent writer that populated the folder wins on either platform.
            if (process.platform === "win32" && existsSync(dir)) rmdirSync(dir);
            renameSync(staged, dir);
            seeded = true;
          } catch (err) {
            return error(`Couldn't seed ${args.name}: ${err instanceof Error ? err.message : String(err)}`);
          } finally {
            rmSync(staged, { recursive: true, force: true });
          }
        }
        const { files, errors } = inspectDraft(dir, args.name);
        const key = draftKey(threadId, args.name);
        const info = deps.appInfo(key);
        if (info && !info.error && !errors.length) {
          deps.openPreview(threadId, info);
          deps.watch(key, threadId, dir);
        }
        const shown = !!info && !info.error && !errors.length;
        return {
          text: JSON.stringify({
            path: dir,
            ...(seeded ? { seeded: args.template } : {}),
            files: files.map((f) => f.path),
            shown,
            ...(errors.length ? { errors } : {}),
            next: errors.length
              ? "Fix these in the draft folder, then call creator_app_preview again."
              : shown ? `Shown ${SHOWN_AS[info?.placement ?? "modal"]}; it reloads when you save. Run creator_app_check before proposing.` : "The draft files were saved, but the preview could not be opened.",
          }),
          ...(errors.length ? { isError: true } : {}),
        };
      },
    }),
    define({
      name: CREATOR_APP_CHECK_TOOL,
      description:
        "Check the draft at its placement size with sample data, an empty or offline scenario and disposable storage. Choose real explicitly for a real read-only connector check. Returns errors, calls, displayed text and a screenshot.",
      input: {
        name: z.string(),
        scenario: z.enum([...SAMPLE_MODES, "real"]).optional(),
        scheme: z.enum(["light", "dark"]).optional().describe("Theme to render in (default light)"),
        screenshot: z.boolean().optional().describe("Include a screenshot at the app's size (default true)"),
        card: z.string().optional().describe("Check this declared chat card instead of the main UI"),
        cardData: z.string().optional().describe("JSON data for the card specimen (up to 64 KB); never executes the tool"),
      },
      autoAllow: true,
      effect: "read",
      summarize: (a) => String(a.name ?? ""),
      run: async (args) => {
        if (!NAME_RE.test(args.name)) return error("Invalid app name.");
        const dir = draftDir(args.name);
        if (!dir || !existsSync(dir)) return error(`No draft named "${args.name}". Create it and call creator_app_preview first.`);
        const { files, errors: readErrors } = readAppFiles(dir);
        const valid = validateApp(args.name, files);
        if (readErrors.length || !valid.ok) return error([...readErrors, ...(valid.ok ? [] : valid.errors)].join("\n"));
        const key = draftKey(threadId, args.name);
        const info = deps.appInfo(key);
        if (!info) return error("The draft can't be opened.");
        const wantImage = args.screenshot !== false;
        const image = wantImage && deps.takeImage(threadId);
        const card = args.card ? valid.manifest.cards?.find((c) => c.name === args.card) : null;
        if (args.card && !card) return error("No declared card with that name.");
        let cardData: unknown = null;
        if (args.cardData !== undefined) {
          if (!card || Buffer.byteLength(args.cardData) > 64 * 1024) return error("cardData needs a declared card and at most 64 KB of JSON.");
          try { cardData = JSON.parse(args.cardData); } catch { return error("cardData is not valid JSON."); }
        }
        const scenario = args.scenario ?? "data";
        const sample = scenario === "real" ? {} : { sample: { mode: scenario, grants: valid.manifest.grants } };
        const r = await deps.check(key, card ? appUrl(key, card.entry) : info.url, { ...sample, disposableStore: true, scheme: args.scheme ?? "light", screenshot: image, size: card ? { width: 680, height: card.height } : appSize(valid.manifest), ...(card ? { cardData } : isSmallPlacement(valid.manifest.placement) ? { minChars: 1 } : {}) });
        if (!card && valid.manifest.tools?.length) {
          const registered = await deps.check(key, appUrl(key, valid.manifest.toolEntry ?? valid.manifest.entry), { scheme: args.scheme ?? "light", screenshot: false, minChars: 0, expectedTools: valid.manifest.tools.map((t) => t.name) });
          r.errors.push(...registered.errors);
          r.calls.push(...registered.calls);
          r.ok = r.ok && registered.ok;
          r.timedOut = r.timedOut || registered.timedOut;
        }
        const { png, ...report } = r;
        const appTheme = valid.manifest.contributes?.appTheme;
        const specimen = appTheme && !card ? await deps.check(key, CHECK_THEME_URL, { scheme: args.scheme ?? "light", screenshot: false, appTheme, size: { width: 900, height: 700 } }) : null;
        const paletteSpecimen = specimen ? (({ png: _png, ...rest }) => rest)(specimen) : undefined;
        const next = r.ok
           ? "Looks fine. Propose it with creator_propose kind: \"app\" when the user's ask is met."
          : "Fix what's listed, then check again.";
        const note = wantImage && !image ? " No screenshot: this conversation already carries as many images as its model takes; rely on the text above." : "";
        return { text: JSON.stringify({ ...report, ...(paletteSpecimen ? { paletteSpecimen, hostUiReviewed: false } : {}), next: paletteSpecimen && !paletteSpecimen.ok ? "Fix the palette specimen before proposing." : next }) + note, ...(png ? { imagePng: png.toString("base64") } : {}) };
      },
    }),
    define({
      name: CREATOR_CONNECTOR_TEST_TOOL,
      description:
        "Look at a connector before writing an app against it: without tool, list its tools (read-only or not, inputs); with tool, run that one read-only tool once and get the result's shape and a sample.",
      input: {
        server: z.string(),
        tool: z.string().optional(),
        args: z.object({}).catchall(z.unknown()).optional().describe("Arguments for tool, matching its inputs"),
      },
      autoAllow: true,
      effect: "read",
      summarize: (a) => [a.server, a.tool].filter(Boolean).join("."),
      run: async (args) => {
        const listed = await deps.connectorTools(threadId, args.server);
        if (!listed.ok) return error(listed.error);
        if (!args.tool) {
          return {
            text: JSON.stringify({
              server: args.server,
              tools: listed.tools.slice(0, 80).map((t) => ({
                name: t.name,
                readOnly: t.readOnly === true,
                description: (t.description ?? "").replace(/\s+/g, " ").slice(0, 200),
                inputs: inputKeys(t.inputSchema),
              })),
              note: "Apps run read-only tools at once; any other tool asks the user on every call (or once with \"Always for this app\").",
            }),
          };
        }
        const found = listed.tools.find((t) => t.name === args.tool);
        if (!found) return error(`"${args.server}" has no tool "${args.tool}". Call without tool to list them.`);
        if (!found.readOnly) return error(`"${args.server}.${args.tool}" isn't marked read-only, so the test doesn't run it. Its inputs: ${JSON.stringify(inputKeys(found.inputSchema))}.`);
        const r = await deps.callReadOnly(threadId, args.server, args.tool, (args.args ?? {}) as Record<string, unknown>);
        if (r.isError) return error(r.text.slice(0, 4000));
        const value = r.data !== undefined ? r.data : parseJson(r.text);
        const json = value !== undefined ? JSON.stringify(value) : r.text;
        return {
          text: JSON.stringify({
            call: `${args.server}.${args.tool}`,
            appGets: r.data !== undefined ? "structured data (an object)" : value !== undefined ? "parsed JSON" : "text",
            shape: value !== undefined ? shapeOf(value) : "text",
            bytes: Buffer.byteLength(json, "utf-8"),
            sample: json.length > SAMPLE_BYTES ? `${json.slice(0, SAMPLE_BYTES)}…` : json,
          }),
        };
      },
    }),
  ];
}
