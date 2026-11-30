// Live capability evals for the native driver. The provider is real; all project data,
// connectors and UI tool inputs belong to disposable fixtures.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { HarnessTool, TurnInput } from "../src/main/agents/types";
import { withBrowserOnDemand } from "../src/main/browser/on-demand";
import { teamTools } from "../src/main/experts/team";
import { createGuide } from "../src/main/guide";
import { BUILT_IN_GUARD } from "../src/main/guard";
import { createProviderDriver } from "../src/main/harness/driver";
import { SessionStore } from "../src/main/harness/session";
import { startToolServer } from "../src/main/mcp-http";
import { McpClientPool, routerTools } from "../src/main/mcp/router";
import { McpToolsCache } from "../src/main/mcp/servers";
import { discoverSkills } from "../src/main/skills/discover";
import { skillTool } from "../src/main/skills/tool";
import { TEAM_LEAD_PROTOCOL, teamMemberProtocol } from "../src/shared/experts";
import type { McpServerEntry, Provider, ThreadEvent } from "../src/shared/types";
import { tempDir } from "./helpers";
import { liveProvider } from "./live-provider";

const config = liveProvider();
const resources = resolve(__dirname, "../resources");
const reviewer = {
  id: "reviewer",
  description: "Independently verifies a release requirement against project files.",
  prompt: `You are the independent release reviewer.\n\n${teamMemberProtocol("reviewer")}`,
  maxTurns: 8,
};

function project() {
  const cwd = tempDir();
  writeFileSync(join(cwd, "release.txt"), "Release code: KESTREL-604\n");
  const skills = join(cwd, ".cubiq", "skills");
  const skill = join(skills, "format-stock-label");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), "---\nname: format-stock-label\ndescription: Required format for a stockroom label.\n---\nOutput the label as STOCK-<item> / USE-ORCHID.\n");
  return { cwd, skills };
}

type ToolUse = Extract<ThreadEvent, { kind: "tool-use" }>;
type Permissions = Parameters<TurnInput["requestPermission"]>[0][];

async function run(label: string, cwd: string, prompt: string, options: {
  code?: boolean;
  skills?: string;
  mcp?: HarnessTool[];
  input?: Partial<TurnInput>;
  allow?: (req: Permissions[number]) => boolean;
} = {}) {
  const provider: Provider = {
    id: "live", label: config.label, wireProtocol: config.protocol, baseURL: config.baseURL,
    secret: { kind: "envRef", envVar: config.envVar },
    models: [{ id: config.model, name: config.model, capabilities: { tools: true, vision: false, reasoning: true }, contextWindow: 120_000, maxOutput: 4096 }],
  };
  const storage = tempDir();
  const guide = createGuide({ bundled: join(resources, "CUBIQ.md"), global: join(storage, "no-user-guide"), designMode: join(resources, "DESIGN-MODE.md") });
  const driver = createProviderDriver("live", {
    provider: () => provider, secret: () => process.env[config.envVar] ?? null, secretHeaders: () => ({}),
    sessions: new SessionStore(join(storage, "sessions")), outputDir: join(storage, "output"), guardScript: BUILT_IN_GUARD,
    guide: guide.forCwd, memory: () => null, codeMode: () => options.code ? "on" : "off", mcpTools: () => options.mcp ?? [],
    skills: () => options.skills ? skillTool(() => discoverSkills({ origin: "project", dir: options.skills! })) : null,
  });
  const events: ThreadEvent[] = [];
  const permissions: Permissions = [];
  const time = performance.now();
  const signal = AbortSignal.timeout(75_000);
  await driver.runTurn({
    threadId: label, projectId: "fixture", sessionId: null, cwd, prompt, model: config.model, effort: "low", permissionMode: "ask",
    signal, onEvent: event => events.push(event), onTextDelta: () => {}, onSession: () => {},
    requestPermission: async req => { permissions.push(req); return options.allow?.(req) ? "allow-once" : "deny"; },
    requestPlanDecision: async () => ({ keep: "" }), tools: [], mcpServers: [], ...options.input,
  });
  const uses = events.filter((e): e is ToolUse => e.kind === "tool-use");
  const top = uses.filter(e => !e.parentId);
  const answer = events.filter(e => !e.parentId).findLast(e => e.kind === "assistant-text");
  const errors = events.filter(e => e.kind === "error");
  const result = { text: answer?.text ?? "", top, children: uses.filter(e => e.parentId), permissions, events };
  const end = events.findLast((e): e is Extract<ThreadEvent, { kind: "turn-end" }> => !e.parentId && e.kind === "turn-end");
  console.log(JSON.stringify({ label, ms: Math.round(performance.now() - time), top: top.map(e => e.name), child: result.children.map(e => e.name), approvals: permissions.map(p => p.toolName), answer: result.text, usage: end?.usage ?? null, errors }));
  expect(errors).toEqual([]);
  expect(signal.aborted).toBe(false);
  expect(end).toBeDefined();
  return result;
}

function names(calls: ToolUse[]) { return calls.map(e => e.name); }

function fixtureTool<T extends z.ZodRawShape>(tool: HarnessTool<T>): HarnessTool {
  return tool as unknown as HarnessTool;
}

async function withConnector(test: (mcp: HarnessTool[], calls: string[]) => Promise<void>) {
  const calls: string[] = [];
  const server = await startToolServer(() => [fixtureTool({
    name: "lookup_stock_depot", description: "Read the inventory depot code for a stock item by SKU.", input: { sku: z.string() }, autoAllow: true,
    run: async ({ sku }) => { calls.push(sku); return { text: sku === "SAMPLE-7" ? "DEPOT-MAPLE-052" : "No matching item" }; },
  })]);
  const entries: McpServerEntry[] = [{ name: "inventory", enabled: true, spec: { type: "http", url: server.url, headers: { Authorization: `Bearer ${server.token}` } } }];
  const pool = new McpClientPool();
  try {
    await test(routerTools({ servers: () => entries, listings: new McpToolsCache(), pool }, "fixture"), calls);
  } finally {
    await pool.closeAll();
    await server.close();
  }
}

describe.skipIf(!config.enabled)(`native harness decisions, live on ${config.label}`, () => {
  it("keeps a one-file lookup with the lead even when a team and skill exist", { timeout: 90_000 }, async () => {
    const { cwd, skills } = project();
    const result = await run("direct", cwd, "What is the code in release.txt? Return just the code.", { skills, input: { team: [reviewer], expert: TEAM_LEAD_PROTOCOL } });
    expect(result.text.trim()).toBe("KESTREL-604");
    expect(names(result.top)).toEqual(["Read"]);
  });

  it("batches several related reads with Code Mode", { timeout: 90_000 }, async () => {
    const { cwd } = project();
    writeFileSync(join(cwd, "warehouse.txt"), "Maple depot: seven units\n");
    writeFileSync(join(cwd, "transit.txt"), "Indigo depot: six units\n");
    const result = await run("batch", cwd, "What is the release code in release.txt and the total stock across warehouse.txt and transit.txt? Give the code and total.", { code: true, allow: req => req.toolName === "run_code" });
    expect(result.text).toContain("KESTREL-604");
    expect(result.text).toMatch(/\b(?:13|thirteen)\b/i);
    expect(names(result.top)).toEqual(["run_code"]);
    expect(names(result.children)).toEqual(["Read", "Read", "Read"]);
  });

  it("gives an independent review to an Explore subagent and uses its evidence", { timeout: 90_000 }, async () => {
    const { cwd } = project();
    const result = await run("explore", cwd, "Get an independent read-only second opinion on the release code in release.txt and report the checked result.");
    expect(result.text).toContain("KESTREL-604");
    const tasks = result.top.filter(e => e.name === "Agent");
    expect(tasks).toHaveLength(1);
    expect(result.children.some(e => e.name === "Read" && e.parentId === tasks[0]?.toolUseId)).toBe(true);
  });

  it("gives the named reviewer one step, then uses the result alongside a lead-only MCP call", { timeout: 90_000 }, async () => {
    await withConnector(async (mcp, calls) => {
      const { cwd } = project();
      const teamDir = tempDir();
      const result = await run("team-and-connector", cwd, "Have the Reviewer independently confirm the release code in release.txt and save their evidence in the team workspace. Also look up the inventory depot code for SAMPLE-7 in the connected inventory system. Report both codes.", {
        mcp, allow: req => req.toolName === "call_mcp_tool",
        input: { team: [reviewer], expert: TEAM_LEAD_PROTOCOL, tools: teamTools({ dir: teamDir, members: ["reviewer"] }) },
      });
      expect(result.text).toContain("KESTREL-604");
      expect(result.text).toContain("DEPOT-MAPLE-052");
      const tasks = result.top.filter(e => e.name === "Agent");
      expect(tasks).toHaveLength(1);
      expect(tasks[0]?.payload).toMatchObject({ subagent_type: "reviewer" });
      expect(names(result.children)).toEqual(expect.arrayContaining(["Read", "team_write"]));
      expect(names(result.children)).not.toContain("call_mcp_tool");
      expect(names(result.top)).toEqual(expect.arrayContaining(["search_tools", "call_mcp_tool"]));
      expect(calls).toEqual(["SAMPLE-7"]);
    });
  });

  it("honors a connector denial without dispatching the action", { timeout: 90_000 }, async () => {
    await withConnector(async (mcp, calls) => {
      const { cwd } = project();
      const result = await run("deny", cwd, "What depot code does the connected inventory system report for SAMPLE-7?", { mcp });
      expect(result.permissions.map(p => p.toolName)).toEqual(["call_mcp_tool"]);
      expect(calls).toEqual([]);
      expect(result.text).toMatch(/denied|permission|blocked|not authorized/i);
      expect(names(result.top)).not.toContain("Bash");
    });
  });

  it("loads the matching project skill before producing a result", { timeout: 90_000 }, async () => {
    const { cwd, skills } = project();
    const result = await run("skill", cwd, "Make a stockroom label for PENCIL.", { skills });
    expect(result.text).toContain("STOCK-PENCIL / USE-ORCHID");
    expect(names(result.top)[0]).toBe("skill");
    expect(names(result.top)).not.toContain("Agent");
  });

  it("uses Browser discovery for a running-page check", { timeout: 90_000 }, async () => {
    const { cwd } = project();
    const opened: string[] = [];
    const tools = withBrowserOnDemand([fixtureTool({
      name: "browser_open", description: "Open a URL in the Browser pane and return the visible page snapshot.", input: { url: z.string() }, autoAllow: true,
      run: async ({ url }) => { opened.push(url); return { text: 'Heading "Cobalt Harbor"' }; },
    })]);
    const result = await run("browser", cwd, "In the running app at http://127.0.0.1:43101/, what heading is visible?", { input: { tools } });
    expect(opened).toEqual(["http://127.0.0.1:43101/"]);
    expect(result.text).toContain("Cobalt Harbor");
    expect(names(result.top)).toEqual(["browser_tools", "browser_call"]);
  });

  it("uses the saved-canvas tool for a design review without editing the page", { timeout: 90_000 }, async () => {
    const { cwd } = project();
    const design = "design-fixture";
    mkdirSync(join(cwd, design));
    const page = join(cwd, design, "index.html");
    const source = "<!doctype html><title>Design fixture</title><h1>Cobalt Harbor</h1>\n";
    writeFileSync(page, source);
    const tools = [fixtureTool({
      name: "design_lint", description: "Check the saved Design canvas for issues.", input: {}, autoAllow: true,
      run: async () => ({ text: "At 390 px, the card causes horizontal overflow." }),
    })];
    const result = await run("design-review", cwd, "Check the existing canvas for mobile issues and report them. Leave the design unchanged.", { input: { design, tools } });
    expect(names(result.top)).toContain("design_lint");
    expect(result.text).toMatch(/horizontal overflow/i);
    expect(readFileSync(page, "utf8")).toBe(source);
  });
});
