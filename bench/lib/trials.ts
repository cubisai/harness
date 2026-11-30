import type { CodeMode, PendingState, ThreadEvent } from "../../src/shared/types";

/** Counterbalance each task across trials, including suites with an even number of tasks. */
export function trialModes(mode: CodeMode | "paired", trial: number, taskIndex: number): CodeMode[] {
  if (mode !== "paired") return [mode];
  return (trial - 1 + taskIndex) % 2 === 0 ? ["off", "on"] : ["on", "off"];
}

/** Admission already returned. The service keeps the same owner until its last automatic check finishes. */
export function settledTrial(id: string, pending: Pick<PendingState, "running" | "queued">, events: ThreadEvent[]): "ended" | "error" | null {
  if (pending.running.includes(id) || pending.queued?.includes(id)) return null;
  if (events.some((e) => !e.parentId && e.kind === "error")) return "error";
  return events.some((e) => !e.parentId && e.kind === "turn-end") ? "ended" : "error";
}
