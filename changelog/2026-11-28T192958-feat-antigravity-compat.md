# Feature — Antigravity installs on its native `.agents/` root with all subagents

**Date:** 2026-11-28 · **Type:** feature · **Plan:** `2026-11-28T192958-PLAN--antigravity-compat` · **Backlog:** 0083F

## Summary
The `antigrav` provider now installs skills and commands-as-skills to `.agents/`, the 22 subagents to `.agents/agents/`, and registers the docs MCP in `.agents/mcp_config.json`. `codeadd update` moves an old `.agent/` install across (migration `0009-antigrav-native-root`). Other providers' built output is byte-identical to `main`.

## What changed
- Registry: antigrav shares codex's `framwork/.agents` tree, builds agents to `framwork/.antigravity` with a name+description-only dialect, `hooks: true`.
- CLI: most-specific-root ownership in `exclusiveFiles`; `ownedRoots` adds `.agents/agents`; `unregisterLegacy`; gitnexus hint names the Antigravity route.
- Release workflow packages `.antigravity`, drops `.agent`.
- Docs: README, `cli/README.md`, agent-mode README, AGENTS.md, web EN/PT-BR; pt-BR note pending the smoke test.

## Decisions worth knowing
- Agent bodies carry `.agents/` skill paths, not `.claude/` ones.
- Migration deletes only manifest-listed files, catalog plugin skills and the one MCP key, and only real paths inside `.agent/`.
- Out of scope: bot-driven `agy`, agent-mode injection, global scope.
