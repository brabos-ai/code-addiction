# Add — Antigravity headless bot mode (`agy -p`), command-skill injection, and per-harness guides

**Date:** 2026-12-12 · **Type:** add · **Plan:** `2026-12-12T185620-PLAN--agent-mode-antigravity` · **Backlog:** 0140F

## Summary

Antigravity (`antigrav`) now receives full v2 feature and plugin injection — including `agent-mode` across all 12 commands under `.agents/skills/<cmd>/SKILL.md` — while keeping `framwork/.agents/` and all five sibling provider trees byte-identical to `main`. `.codeadd/agent-mode/` is refactored into a shared hub (`README.md`) backed by dedicated harness guides (`harnesses/claude-code.md` and `harnesses/antigravity.md`) reflecting Google's 2026-12-01 terms update for `agy -p`.

## Why

When `0083F` moved Antigravity onto `.agents/`, `featureInjection` stayed off because Google's prior terms restricted automated `agy` execution and `antigrav` shared `framwork/.agents` with `codex` and `zcode`. Once Google's 2026-12-01 terms permitted running unmodified `agy` as a tool or subagent under AI Pro / AI Ultra subscriptions, bots needed the same structured `agent-mode` flow on `agy -p` as on `claude -p` without breaking backward compatibility for `codex`, `zcode`, or existing Claude Code consumers.

## What shipped

- **Build isolation (`commandsDir`):** `framwork/provider-map.json` drops `featureInjection: false` on `antigrav` and sets `commandsDir: "framwork/.antigravity"`. `scripts/build.js` routes `commandStrategy.outRoot` and `pruneStaleOutputs` through `provider.commandsDir || provider.dir`, emitting unbaked Antigravity command-skills into `framwork/.antigravity/skills/` while `framwork/.agents/skills/` stays baked for `codex` and `zcode`.
- **Two-pass copy and skill-layout injection (`cli/src/`):** `providers.js` adds `commandsPattern: 'skills/{name}/SKILL.md'` plus `supportsCommandInjection` and `commandRelPath`. `release-copy.js` runs Pass 1 (`p.src`) before Pass 2 (`p.agentsSrc`) and deduplicates `written`, guaranteeing unbaked Antigravity command-skills overlay `.agents/` regardless of `--providers` order. `modify.js` (`needsRecopyOnRemove`) restores baked `.agents/skills/` files when `antigrav` is removed alongside `codex` or `zcode`.
- **Frontmatter-safe slot rendering & warnings:** `renderSlotRegion` in `cli/src/injection-core.js` adds `skipLeadingFrontmatter` (enabled for `kind === 'command'`) so `---` anchors on `add-wiki` and `add-qa-setup` never inject inside `SKILL.md` YAML frontmatter. `warnUninjectedProviders` in `cli/src/features.js` filters by `!supportsCommandInjection(p)`, silencing Antigravity warnings while still warning for Codex and ZCode.
- **Per-harness guides and shared hub:** Created `framwork/.codeadd/agent-mode/harnesses/claude-code.md` and `framwork/.codeadd/agent-mode/harnesses/antigravity.md` (covering 2026-12-01 terms compliance, AI Pro/Ultra login, `--conversation <conversation_id>`, `--json-schema` file path, `~/.gemini/antigravity-cli/settings.json`, mandatory `stderr` + artefact checks on exit 0, Gemini-only model enforcement, and proposed model maps). Refactored `framwork/.codeadd/agent-mode/README.md` into the shared hub preserving sections `## 1.`–`## 10.`, and updated `roles/chief-engineer.md`, `roles/product-pm.md`, `cli/README.md`, and `AGENTS.md`.
- **Workbench Antigravity support (approved scope addition F10/F10b):** `workbench/provider-map.json` adds `antigrav` so `npm run setup` emits internal workbench subagents to `.agents/agents/` without a `model:` field, verified by `cli/tests/build-workbench.test.js`.

## Decisions worth knowing

- `result.schema.json` and `AGENT_DIALECTS.antigrav` (`name` + `description` only, `inherit`) stay unchanged until dogfooding determines `flash`/`pro` semantics.
- Only Gemini models (`gemini-4-neon-*`, `gemini-4-carbon-*`, `gemini-4-hydrogen-*`, `gemini-pro-orchestrator-*`) are permitted under Google subscriptions; Claude models listed by `agy models` are explicitly barred in `harnesses/antigravity.md`.
- Out of scope: ACP (`agy acp`), `/swarm`, Remote Agents, automatic harness selection, `GEMINI_API_KEY` auth, and `agent-mode` injection for Codex or ZCode.
