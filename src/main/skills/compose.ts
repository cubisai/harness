import { join } from "node:path";
import type { SkillsDelivery } from "../../shared/types";
import type { Catalog } from "./catalog";
import { bodyOf } from "./catalog";
import { qualifySkillCalls } from "./plugin";
import { parseSkillMd } from "./discover";

function skillBlock(name: string, base: string, body: string): string {
  return [
    `<skill name="${name}" base="${base}">`,
    `The user ran /${name}. Follow these instructions. Relative links in them resolve against the base directory above.`,
    "", body.trimEnd(), "</skill>",
  ].join("\n");
}

function withArguments(blocks: string[], text: string): string {
  const args = text.trim();
  return [blocks.join("\n\n"), "", args ? `Arguments: ${args}` : "(no arguments)"].join("\n");
}

/** Example for a staged skill. Its installation folder and agent-specific tool prefixes aren't known yet. */
export function previewSkillInvocation(name: string, markdown: string): string | null {
  const skill = parseSkillMd(markdown);
  return skill.userInvocable ? withArguments([skillBlock(name, `…/skills/${name}`, skill.body)], "") : null;
}

/**
 * The prompt for a turn. With one or more skills picked from the / menu --
 * user- or model-invoked -- each skill's body goes in first, the harness does
 * what Claude Code does for a typed /command, followed by whatever the user
 * typed after them. The body's own relative links resolve against `base`.
 * `delivery` picks the Skill-call prefix: a bare string is treated as one, for
 * older callers.
 */
export function composePrompt(
  catalog: Catalog,
  text: string,
  skillNames?: string | readonly string[],
  delivery: SkillsDelivery | string = { mode: "plugin", prefix: "harness-skills:" },
  command?: { name: string; prompt: string },
): string {
  const names = typeof skillNames === "string" ? [skillNames] : [...new Set(skillNames ?? [])];
  if (names.length === 0 && !command) return text;
  // Every name must resolve before anything is built; an unknown one is fatal.
  const skills = names.map((name) => {
    const skill = catalog.byName.get(name);
    if (!skill) throw new Error(`unknown skill: ${name}`);
    return { name, skill };
  });
  const d: SkillsDelivery = typeof delivery === "string" ? { mode: "plugin", prefix: delivery } : delivery;
  const prefix = d.mode === "none" ? "" : d.prefix ?? "";
  const known = new Set(catalog.modelSkills.map((s) => s.name));
  const blocks = skills.map(({ name, skill }) => {
    const body = qualifySkillCalls(bodyOf(catalog, name), known, prefix);
    const base = skill.dir ?? join(catalog.root.skillsDir, name);
    return skillBlock(name, base, body);
  });
  if (command) blocks.unshift([
    `<skill name="${command.name}">`,
    `The user ran /${command.name}. Follow these saved instructions.`,
    "",
    command.prompt.trimEnd(),
    "</skill>",
  ].join("\n"));
  return withArguments(blocks, text);
}
