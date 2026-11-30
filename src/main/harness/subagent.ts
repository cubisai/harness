// The "task" tool: the main agent hands a self-contained research question to a
// read-only explore subagent, which runs its own small loop over read, glob and
// grep and reports back. Its events re-enter the thread under one Agent row.

import type { TeamAgent } from "../../shared/experts";
import type { ThreadEvent, RunUsage } from "../../shared/types";
import { runLoop, type LoopTool } from "./loop";
import type { Route, streamLlm } from "./llm/client";
import type { LlmMessage, LlmRequest, LlmUsage } from "./llm/types";
import type { ToolResult } from "./tools/types";

export const TASK_TOOL = "task";
export const SUBAGENT_MAX_STEPS = 30;
export const SUBAGENT_RESULT_CHARS = 20_000;

/** A member's own model as the driver resolves it: the child's route, its wire id, and whether it reasons. */
export interface MemberModelRoute {
  route: Route;
  model: string;
  reasoning: boolean;
}

/** The explore subagent's whole system prompt; it gets one task and reports back. */
export const EXPLORE_PROMPT = `You are a read-only exploration subagent. Another agent hands you one self-contained question; you investigate the code and report what you find.

How to work:
- Use read, glob and grep only. You cannot edit files or run commands, and you cannot ask anyone anything: when something is missing, say so in your report instead of asking.
- Investigate efficiently: make independent read-only calls in the same step, since they run together, and stop as soon as the question is answered.
- Ground every claim in code you actually read, with a path:line reference.

Report:
- Findings first, each one brief and referenced as path:line.
- Then open questions: what you could not determine, and what would resolve it.`;

interface TaskToolOptions {
  route: Route;
  request: Omit<LlmRequest, "messages" | "tools" | "system">;
  /** The caller passes only read-only tools; anything else is filtered out here. */
  tools(): LoopTool[];
  cwd: string;
  emit(e: ThreadEvent): void;
  /** The subagent's live text, reasoning and tool output, streamed under its Agent row (never stored). */
  live?: {
    text(text: string, itemId: string, parentId: string): void;
    reasoning(itemId: string, text: string, parentId: string): void;
    toolOutput(toolUseId: string, text: string, parentId: string): void;
  };
  /** A child's usage, and its cost when costOf could price it (undefined: the caller prices it as the lead's). */
  onUsage(u: LlmUsage, costUsd?: number | null): void;
  /** A child's cost on the model it ran on; null when that model has no price. */
  costOf?(u: LlmUsage, model: string): number | null;
  stream?: typeof streamLlm;
  /** The thread's expert-team members; with any, the tool can run one of them instead of the explore subagent. */
  team?: TeamAgent[];
  /** Extra tools a team member gets besides the read-only ones (the team channel). */
  memberTools?: () => LoopTool[];
  /** A member's own model resolved by the driver; null when the provider doesn't list it (the lead's model runs instead). */
  routeFor?(modelId: string): MemberModelRoute | null;
}

/** The text parts of the last assistant message, trimmed; "" when it has none. */
function lastAssistantText(messages: LlmMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== "assistant") continue;
    return m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("").trim();
  }
  return "";
}

/** The subagent's report, cut to a bounded size so it can't flood the parent. */
function boundReport(text: string): string {
  return text.length > SUBAGENT_RESULT_CHARS ? text.slice(0, SUBAGENT_RESULT_CHARS) + "\n…[report cut]" : text;
}

/**
 * The tool the main agent calls to start an explore subagent. Several calls in
 * one step run together as read-only calls; each runs its own loop and returns
 * one report, with every child event carried on the parent's thread under this
 * call's Agent row. On a team thread it can instead run one member, with the
 * member's own prompt and step budget plus the team channel tools.
 */
export function createTaskTool(opts: TaskToolOptions): LoopTool {
  const team = opts.team ?? [];
  const memberById = new Map(team.map((m) => [m.id, m]));
  const memberLines = team.map((m) => `- ${m.id}: ${m.description}`).join("\n");
  return {
    definition: {
      name: TASK_TOOL,
      description:
        "Delegate a substantial, separate code investigation or independent review. For a quick lookup or a step that depends on your current work, use your own tools first. A child sees only its brief: include the question, paths, relevant constraints and evidence to return. It can read, glob and grep; keep edits, shell, Browser, Design and MCP calls with the lead. Parallel calls work best for non-overlapping questions. Returns a report for you to verify." +
        (team.length ? `\n\nFor a named teammate, set \`agent\` to its id. Members also have the team channel; share any connector evidence they need in the brief. Members:\n${memberLines}` : ""),
      parameters: {
        type: "object",
        properties: {
          description: { type: "string", description: "3-5 word label" },
          prompt: { type: "string", description: "Self-contained brief with the question, relevant paths and constraints, and expected evidence" },
          ...(team.length ? { agent: { type: "string", enum: team.map((m) => m.id), description: "A team member id; omit for the explore subagent" } } : {}),
        },
        required: ["description", "prompt"],
      },
    },
    displayName: "Agent",
    access: "read",
    summarize: (args) => {
      const agent = typeof args.agent === "string" ? args.agent : "";
      if (agent && memberById.has(agent)) {
        const label = typeof args.description === "string" ? args.description.trim() : "";
        return `${label || agent} · ${agent}`;
      }
      return typeof args.description === "string" && args.description.trim() ? args.description : "Explore";
    },
    inputPayload: (args) => ({
      prompt: args.prompt,
      subagent_type: typeof args.agent === "string" && memberById.has(args.agent) ? args.agent : "explore",
    }),
    run: async (args, call): Promise<ToolResult> => {
      const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
      if (!prompt) return { text: "The task tool needs a prompt.", isError: true };

      const agent = typeof args.agent === "string" ? args.agent : "";
      const member = agent ? memberById.get(agent) ?? null : null;
      if (agent && !member) return { text: `Unknown team member "${agent}". Members: ${team.map((m) => m.id).join(", ")}.`, isError: true };

      // One child loop, explore or member: its events stream under the call's
      // Agent row and it finishes the same way whoever ran. A member runs on its
      // own model where the provider lists it, else the lead's, with a notice.
      const runChild = async (system: string[], childTools: LoopTool[], maxSteps: number, member: TeamAgent | null): Promise<ToolResult> => {
        const messages: LlmMessage[] = [{ role: "user", content: [{ type: "text", text: prompt }] }];
        const own = member?.model ? opts.routeFor?.(member.model) ?? null : null;
        const fallback = member?.model && !own ? `(ran on ${opts.request.model}: ${member.model} isn't offered by this provider)` : null;
        const reasoning = own?.reasoning ?? opts.request.reasoning;
        const request: Omit<LlmRequest, "messages" | "tools" | "system"> = {
          ...opts.request,
          ...(own ? { model: own.model, reasoning: own.reasoning } : {}),
          ...(member?.effort && reasoning ? { effort: member.effort } : {}),
        };
        // The child's streamed usage isn't shown live; it's still worth reporting
        // if the loop dies before it returns.
        let seenUsage: LlmUsage | null = null;
        try {
          const result = await runLoop({
            route: own?.route ?? opts.route,
            request: { ...request, system },
            messages,
            tools: childTools,
            signal: call.signal,
            turnId: `${call.id}-sub`,
            maxSteps,
            authorize: async () => ({ ok: true }),
            emit: {
              event: (e) => opts.emit({ ...e, parentId: call.id }),
              textDelta: (text, itemId) => opts.live?.text(text, itemId, call.id),
              reasoningDelta: (itemId, text) => opts.live?.reasoning(itemId, text, call.id),
              // A child's tool input isn't shown live; its tool row lands whole.
              toolInputDelta: () => {},
              toolOutputDelta: (toolUseId, text) => opts.live?.toolOutput(toolUseId, text, call.id),
              usage: (u) => {
                seenUsage = u;
              },
            },
            onMessage: () => {},
            ...(opts.stream ? { stream: opts.stream } : {}),
          });
          const runUsage = report(result.usage, request.model);
          if (result.stop === "stopped") return { text: "Interrupted by the user.", isError: true, runUsage };
          let text = lastAssistantText(messages) || "The subagent finished without a report.";
          if (result.stop === "max-steps") text = `(Stopped at the step limit.) ${text}`;
          const bounded = boundReport(text);
          return { text: fallback ? `${bounded}\n\n${fallback}` : bounded, runUsage };
        } catch (err) {
          const runUsage = seenUsage ? report(seenUsage, request.model) : undefined;
          return { text: `The subagent failed: ${err instanceof Error ? err.message : String(err)}`, isError: true, ...(runUsage ? { runUsage } : {}) };
        }
      };

      // The child's usage goes to the turn's total and onto its own tool-result, priced on the model it ran on.
      const report = (u: LlmUsage, model: string): RunUsage => {
        const costUsd = opts.costOf ? opts.costOf(u, model) : undefined;
        opts.onUsage(u, costUsd);
        return { inputTokens: u.inputTokens, outputTokens: u.outputTokens, costUsd: costUsd ?? null };
      };

      const readOnly = opts.tools().filter((t) => t.access === "read" && t.definition.name !== TASK_TOOL);
      if (!member) return runChild([EXPLORE_PROMPT, `Working folder: ${opts.cwd}`], readOnly, SUBAGENT_MAX_STEPS, null);
      // A member gets the read-only tools plus the team channel, deduped by name.
      const tools = [...readOnly, ...(opts.memberTools?.() ?? [])].filter((t, i, all) => all.findIndex((o) => o.definition.name === t.definition.name) === i);
      return runChild([member.prompt, `Working folder: ${opts.cwd}`], tools, member.maxTurns ?? SUBAGENT_MAX_STEPS, member);
    },
  };
}
