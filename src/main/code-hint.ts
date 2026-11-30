/** Code mode on: one fixed line (the same every session, so cache-safe) on when run_code beats the shell. */
export const CODE_HINT = "Batch related reads or filter a large result in one run_code script with read, glob and grep. For one lookup, use a direct read if available, otherwise one read inside run_code. Use file tools for edits and the shell for builds, tests and other commands.";

/** Codex 0.159+ always defers MCP tools behind its own tool search, so the hint says how to load run_code. */
export const CODE_HINT_DEFERRED = `${CODE_HINT} run_code is one of CubiQ's MCP tools behind your tool search: search for "run_code" once to load it, then use it.`;

/** OpenCode v2 reaches MCP tools only through its own Code Mode `execute`, so the line gives the exact call and the inner script's calls. */
export const OWN_CODE_MODE_HINT = `${CODE_HINT} In execute, call \`return await tools.cubiq.run_code({ code: "return await tools.read({ path: 'README.md' });" })\` (search the catalog for run_code if that path is missing).`;

/** Codex with its own `code_mode` on: its MCP tools are inside `exec`, not deferred, so the line gives the exact call. */
export const CODE_HINT_CODEX_EXEC = `${CODE_HINT} In exec, call it as \`return await tools.mcp__cubiq__run_code({ code: "<script>" })\`.`;
