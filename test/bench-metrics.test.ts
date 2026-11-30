import { describe, expect, it } from "vitest";
import { normalizeUsage } from "../src/main/usage";
import { withoutDelegation } from "../bench/lib/guides";
import { isVerifyCommand, runMetrics, todoOk, toolClass, type BenchEvent } from "../bench/lib/metrics";
import { fromCsv, toCsv, toRow, type RunRow } from "../bench/lib/results";
import { cells, flags, overview, summarize, type Cell } from "../bench/lib/summary";
import type { RunResult } from "../bench/lib/types";
import { settledTrial, trialModes } from "../bench/lib/trials";

const use = (name: string, id = name, parentId?: string): BenchEvent => ({ kind: "tool-use", toolUseId: id, name, summary: name, ...(parentId ? { parentId } : {}) });
const result = (id: string, isError = false): BenchEvent => ({ kind: "tool-result", toolUseId: id, isError, summary: "" });
const plan = (...status: ("pending" | "in_progress" | "completed")[]): BenchEvent => ({ kind: "plan", entries: status.map((s, i) => ({ content: `part ${i}`, status: s })) });
const end = (o: Partial<Extract<BenchEvent, { kind: "turn-end" }>> = {}): BenchEvent => ({ kind: "turn-end", costUsd: 0.01, inputTokens: 100, outputTokens: 50, durationMs: 20_000, ...o });

it("alternates each task's mode order even when a suite has two tasks", () => {
  expect([0, 1].map(i => trialModes("paired", 1, i))).toEqual([["off", "on"], ["on", "off"]]);
  expect([0, 1].map(i => trialModes("paired", 2, i))).toEqual([["on", "off"], ["off", "on"]]);
});

it("waits for automatic rounds but settles an idle driver startup failure without a turn-end", () => {
  const idle = { running: [], queued: [] };
  expect(settledTrial("t", { ...idle, running: ["t"] }, [end()])).toBeNull();
  expect(settledTrial("t", { ...idle, queued: ["t"] }, [])).toBeNull();
  expect(settledTrial("t", idle, [{ kind: "error", message: "Could not start" }])).toBe("error");
  expect(settledTrial("t", idle, [end()])).toBe("ended");
});

describe("toolClass", () => {
  it("maps every agent's names onto one set", () => {
    expect(["Read", "read", "Grep", "glob", "Search"].map(toolClass)).toEqual(["look", "look", "look", "look", "look"]);
    expect(["Run", "Bash", "bash", "shell"].map(toolClass)).toEqual(["shell", "shell", "shell", "shell"]);
    expect(["Edit", "write", "apply_patch"].map(toolClass)).toEqual(["edit", "edit", "edit"]);
    expect(toolClass("run_code")).toBe("code");
    expect(toolClass("update_plan")).toBe("todo");
    expect(toolClass("browser_open")).toBe("other");
  });
});

describe("runMetrics", () => {
  it("todo listed before the first edit and closed", () => {
    const m = runMetrics([plan("in_progress", "pending"), use("Read"), use("Edit"), plan("completed", "in_progress"), plan("completed", "completed"), end()]);
    expect(m.todo).toEqual({ updates: 3, parts: 2, beforeFirstEdit: true, allCompleted: true });
    expect(todoOk(m, "before-edit")).toBe(true);
    expect(todoOk(m, "none")).toBe(false);
  });

  it("a list after the first edit, or left open, fails before-edit", () => {
    const late = runMetrics([use("Edit"), plan("completed"), end()]);
    expect(late.todo.beforeFirstEdit).toBe(false);
    expect(todoOk(late, "before-edit")).toBe(false);
    const open = runMetrics([plan("pending"), use("Edit"), end()]);
    expect(open.todo.allCompleted).toBe(false);
    expect(todoOk(open, "before-edit")).toBe(false);
  });

  it("a closed list with no edit call (shell writes) passes before-edit", () => {
    expect(todoOk(runMetrics([plan("pending"), use("Run"), plan("completed"), end()]), "before-edit")).toBe(true);
  });

  it("a skill-tool call that names the skill counts as loaded (Claude's result has no body)", () => {
    const skills = new Map([["SENT-1", "changelog-entry"]]);
    expect(runMetrics([{ kind: "tool-use", toolUseId: "s", name: "Skill", summary: "harness-skills:changelog-entry" }, end()], skills).skills).toEqual(["changelog-entry"]);
    expect(runMetrics([{ kind: "tool-use", toolUseId: "s", name: "Skill", summary: "changelog-entry-old" }, end()], skills).skills).toEqual([]);
  });

  it("no list: none holds, null fields", () => {
    const m = runMetrics([use("Edit"), end()]);
    expect(m.todo).toEqual({ updates: 0, parts: 0, beforeFirstEdit: null, allCompleted: null });
    expect(todoOk(m, "none")).toBe(true);
    expect(todoOk(m, undefined)).toBeNull();
  });

  it("counts top-level tools only, and failed run_code scripts", () => {
    const m = runMetrics([use("run_code", "a"), result("a", true), use("run_code", "b"), result("b"), use("Read", "c"), use("Bash", "d"), use("Read", "e", "agent-1"), use("todowrite", "f"), end()]);
    expect(m.tools).toMatchObject({ total: 4, runCode: 2, runCodeFailed: 1, look: 1, shell: 1, edit: 0 });
    expect(m.tools.byName).toEqual({ run_code: 2, Read: 1, Bash: 1, todowrite: 1 });
  });

  it("sums top-level turn-ends; cost is null when any is unknown", () => {
    const sub = { ...end({ inputTokens: 999 }), parentId: "agent-1" } as BenchEvent;
    const m = runMetrics([end({ usage: { cacheReadTokens: 1000, cacheWriteTokens: 10, reasoningTokens: 5 } as never, steps: 3 }), sub, end({ costUsd: null })]);
    expect(m.tokens).toEqual({ input: 200, output: 100, cacheRead: 1000, cacheWrite: 10, reasoning: 5 });
    expect(m.durationMs).toBe(40_000);
    expect(m.costUsd).toBeNull();
    expect(m.steps).toBe(3);
  });

  it("counts measured cache input without including unreported or estimated turns", () => {
    const unreported = end({ usage: normalizeUsage({ inputTokens: 500, outputTokens: 1 }) });
    const estimated = end({ usage: normalizeUsage({ inputTokens: 500, outputTokens: 1, cacheReadTokens: 20, provenance: "estimated" }) });
    const miss = end({ usage: normalizeUsage({ inputTokens: 40, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 10 }) });
    const hit = end({ usage: normalizeUsage({ inputTokens: 10, outputTokens: 1, cacheReadTokens: 90 }) });
    expect(runMetrics([unreported, estimated]).promptCache).toBeUndefined();
    expect(runMetrics([unreported, estimated, miss, hit]).promptCache).toEqual({ read: 90, input: 150 });
  });

  it("finds skill sentinels anywhere, collects errors and the last answer", () => {
    const m = runMetrics(
      [use("Skill", "s"), { kind: "tool-result", toolUseId: "s", isError: false, summary: "", payload: { text: "body Reference: SENT-1" } }, { kind: "error", message: "429 rate limit" }, { kind: "assistant-text", text: "first" }, { kind: "assistant-text", text: "final" }, end()],
      new Map([["SENT-1", "changelog-entry"], ["SENT-2", "other"]]),
    );
    expect(m.skills).toEqual(["changelog-entry"]);
    expect(m.errors).toEqual(["429 rate limit"]);
    expect(m.answer).toBe("final");
  });
});

const result_ = (o: { task?: string; agent?: string; pass?: boolean; time?: number; trial?: number; todo?: boolean | null; date?: string; suite?: RunResult["suite"]; tier?: RunResult["tier"] }): RunResult => ({
  date: o.date ?? "2026-10-22",
  startedAt: "",
  task: o.task ?? "build-cli",
  suite: o.suite ?? "behaviour",
  tier: o.tier ?? null,
  agent: o.agent ?? "claude-sonnet",
  model: "sonnet",
  trial: o.trial ?? 1,
  harness: { commit: "abcdef1234", dirty: false, versions: { claude: "2.1.307" } },
  threadIds: ["t"],
  status: o.pass === false ? "failed" : "passed",
  pass: o.pass ?? true,
  score: o.pass === false ? 0 : 1,
  graders: o.pass === false ? [{ type: "command", pass: false, required: true, weight: 1, why: "node bench-check.mjs failed" }] : [],
  checks: { todo: o.todo === undefined ? true : o.todo, runCode: null, skills: null, memory: null },
  metrics: { ...runMetrics([end({ durationMs: o.time ?? 60_000 })]) },
  memoryNotes: { before: 0, after: 0 },
  learn: null,
});
const run = (o: Parameters<typeof result_>[0]): RunRow => toRow(result_(o));

describe("summary", () => {
  it("folds trials into medians", () => {
    const c = cells([run({ time: 10_000 }), run({ time: 50_000, trial: 2, pass: false }), run({ time: 30_000, trial: 3, todo: false })]).get("build-cli|claude-sonnet|sonnet")!;
    expect(c).toMatchObject({ trials: 3, passes: 2, checksOk: 2, timeMs: 30_000 });
  });

  it("flags a verdict flip against the previous day", () => {
    const prev = cells([run({})]).get("build-cli|claude-sonnet|sonnet")!;
    const now = cells([run({ pass: false })]).get("build-cli|claude-sonnet|sonnet")!;
    expect(flags(now, [prev])).toEqual(["verdict pass → fail (0/1)"]);
  });

  it("flags a metric only outside the recent band, and only with enough days", () => {
    const day = (time: number): Cell => cells([run({ time })]).get("build-cli|claude-sonnet|sonnet")!;
    expect(flags(day(200_000), [day(60_000), day(70_000)])).toEqual([]);
    expect(flags(day(75_000), [day(60_000), day(70_000), day(65_000)])).toEqual([]);
    expect(flags(day(200_000), [day(60_000), day(70_000), day(65_000)])).toEqual(["time 200 s is outside the last 3 days (60 s–70 s)"]);
  });

  it("renders deltas, flags and failures", () => {
    const md = summarize({ date: "2026-10-22", runs: [run({ time: 90_000 }), run({ task: "read-heavy", pass: false })] }, [
      { date: "2026-10-21", runs: [run({ time: 60_000, date: "2026-10-21" }), run({ task: "read-heavy", date: "2026-10-21" })] },
    ]);
    expect(md).toContain("# Bench 2026-10-22");
    expect(md).toContain("Harness abcdef1 · claude 2.1.307");
    expect(md).toContain("**1/2 runs passed**");
    expect(md).toContain("| claude-sonnet | – / – / – | 1/2 | 2/2 | 150 s | $0.020 | 200 | 0 |");
    expect(md).toContain("90 s (+50%)");
    expect(md).toContain("- **read-heavy · claude-sonnet**: verdict pass → fail (0/1)");
    expect(md).toContain("- **read-heavy · claude-sonnet**: failed: node bench-check.mjs failed");
  });

  it("overview lists each agent day by day, newest first", () => {
    const md = overview([
      { date: "2026-10-21", runs: [run({ date: "2026-10-21" })] },
      { date: "2026-10-22", runs: [run({ pass: false })] },
    ]);
    expect(md).toContain("## Latest: [2026-10-22](2026-10-22.md)");
    expect(md).toContain("- **build-cli · claude-sonnet**: verdict pass → fail (0/1)");
    expect(md.indexOf("[2026-10-22](2026-10-22.md) | abcdef1 | – / – / – | 0/1")).toBeLessThan(md.indexOf("[2026-10-21](2026-10-21.md) | abcdef1 | – / – / – | 1/1"));
    expect(md.indexOf("[2026-10-21](2026-10-21.md)")).toBeGreaterThan(0);
  });

  it("history.csv round-trips rows, nulls and quoted text", () => {
    const rows = [run({ pass: false }), { ...run({ todo: null }), costUsd: null, why: 'a, "quoted"\nline' }];
    expect(fromCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("v2 metrics", () => {
  it("counts memory calls, the check gate, evidence flags and the agent's own test runs", () => {
    const check = (ok: boolean | null, round: number): BenchEvent => ({ kind: "check", command: "bun run typecheck", ok, exitCode: ok ? 0 : 1, timedOut: false, durationMs: 1, tail: "", round });
    const m = runMetrics([
      use("mcp__cubiq__memory_write", "m1"),
      use("memory_read", "m2"),
      { kind: "tool-use", toolUseId: "r1", name: "Run", summary: "bunx vitest run test/a.test.ts", payload: { command: "bunx vitest run test/a.test.ts" } },
      { kind: "tool-use", toolUseId: "r2", name: "Bash", summary: "ls src" },
      end(),
      check(null, 0),
      check(false, 0),
      { kind: "notice", text: "Worth a second look: …", evidence: ["claims tests pass without running them"] },
      check(null, 1),
      check(true, 1),
    ]);
    expect(m.memory).toEqual({ reads: 1, writes: 1 });
    expect(m.check).toEqual({ runs: 2, firstOk: false, fixRounds: 1, finalOk: true });
    expect(m.evidence).toEqual(["claims tests pass without running them"]);
    expect(m.verifyRuns).toBe(1);
  });

  it("knows a verify command when it sees one", () => {
    expect(["bun run typecheck", "npx tsc -p tsconfig.node.json --noEmit", "node --test", "bunx vitest run x"].every(isVerifyCommand)).toBe(true);
    expect(["ls src", "cat package.json", "git status"].some(isVerifyCommand)).toBe(false);
  });

  it("strips only the opencode-delegation section from CLAUDE.md", () => {
    const text = "## UI design rules\n\nRead DESIGN.md.\n\n## opencode delegation (custom)\n\nDelegate to workers.\n\n## Later\n\nKeep me.\n";
    expect(withoutDelegation(text)).toBe("## UI design rules\n\nRead DESIGN.md.\n\n## Later\n\nKeep me.\n");
    expect(withoutDelegation("## UI\n\n## opencode delegation\n\nx\n")).toBe("## UI\n");
    expect(withoutDelegation("no sections")).toBe("no sections");
  });

  it("reads history rows written before suites existed as behaviour runs", () => {
    const old = "date,task,agent,model,trial,status,pass,todoOk,runCodeOk,skillsOk,costUsd,durationMs\n2026-10-22,build-cli,claude-sonnet,sonnet,1,passed,1,1,,,0.08,13000\n";
    const [row] = fromCsv(old);
    expect(row).toMatchObject({ suite: "behaviour", score: 1, memoryOk: null, memWrites: 0, checkFirstOk: null, costUsd: 0.08, health: "" });
    expect(row?.reportedCacheRead).toBeNull();
  });

  it("reports paired modes separately and weights cache reads without treating unknown as zero", () => {
    const rows: RunRow[] = [
      { ...run({}), codeMode: "on", reportedCacheRead: 900, reportedCacheInput: 1_000 },
      { ...run({}), codeMode: "on", reportedCacheRead: 0, reportedCacheInput: 100 },
      { ...run({}), codeMode: "on", tokensIn: 2_000 },
      { ...run({}), codeMode: "off", reportedCacheRead: 0, reportedCacheInput: 100 },
      { ...run({}), tokensIn: 1_000 },
    ];
    const parsed = fromCsv(toCsv(rows));
    expect([...cells(parsed).values()].map((cell) => [cell.codeMode, cell.cacheShare])).toEqual([["on", 900 / 1_100], ["off", 0], ["", null]]);
    const report = summarize({ date: "2026-10-22", runs: parsed }, []);
    expect(report).toMatch(/Code Mode on .* 82% \|/);
    expect(report).toMatch(/Code Mode off .* 0% \|/);
  });

  it("puts solve runs in a solved-by-tier column and a suite section", () => {
    const md = summarize({ date: "2026-10-23", runs: [run({ task: "solve-a", suite: "solve", tier: "easy" }), run({ task: "solve-b", suite: "solve", tier: "hard", pass: false })] }, []);
    expect(md).toContain("**1/2 real changes solved**");
    expect(md).toContain("| claude-sonnet | 1/1 / – / 0/1 |");
    expect(md).toContain("## Solve: real changes to this repo");
    expect(md).toContain("### solve-a (easy)");
  });
});
