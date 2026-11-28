# Plan: antigravity-compat (0083F) — Antigravity becomes a first-class provider on its native `.agents/` root

> **Status:** implemented
> **Layers:** both
> **Type:** product
> **Created:** 2026-11-28
> **Delivery:** confirm
> **ID:** 0083F
> **Card:** https://app.notion.com/p/426e0000aeae81548877d5915328e862

---

## Objective

[from conversation, no design document — copied from the card's `## Objetivo`, the intent file's only objective]

> Quem instala o Code Addiction com o provider Antigravity consegue rodar, no `agy` interativo (no PC ou na VPS, com a assinatura AI Pro), o mesmo fluxo de comando que já usa nos outros providers: `/add-plan`, `/add-build` e `/add-review`, com os subagentes especializados trabalhando, o MCP de docs respondendo e o plugin GitNexus registrável no caminho certo. O caminho instalado é o nativo `.agents/`. O modo de agente acionado por bots (um agente de terceiros chamando o `agy`) fica de fora, pelos termos do Google nos planos de consumidor.

**When this build is done:** a fresh install with the `antigrav` provider writes skills, commands-as-skills
and every registered subagent under `.agents/` and nothing under `.agent/`; the docs MCP is registered in
`.agents/mcp_config.json`; `codeadd update` moves an existing `.agent/` install to `.agents/`, removing only
what the installer owned; removing any one of codex / zcode / antigrav never deletes a file another
remaining provider still needs, and never leaves antigrav's agents behind; the output for claude, codex,
cursor, opencode and zcode is byte-identical to `main`.

## Context

The provider exists today but cannot run the full flow: it installs to the legacy-compatible
`.agent/skills/`, receives no subagents (the deferral recorded in `AGENTS.md` and `scripts/build.js`), and
registers MCP in `.agent/mcp_config.json`. Google's docs (checked 2026-11-28 by the engineer, recorded in
the intent) make `.agents/` the native workspace root for `skills/`, `agents/`, `hooks.json` and
`mcp_config.json`.

**Every decision here was taken in the document below. This plan does not re-derive them.**

| Document | Carries |
|---|---|
| `.codeadd/docs/brainstorming/antigravity-compat-intent.md` (copy of `/home/codeaddiction/terminals/intents/antigravity-compat-intent.md`) | The card body: problem, objective, decisions 1–7, acceptance criteria, engineer notes on Antigravity's formats, and the engineer guidance used to settle every leftover choice below. It carries no `path:`/`delivery:` frontmatter, so this plan is a full plan and `Delivery` falls to `confirm` |

**Prior art this builds on:** `2026-09-24T004540-PLAN--zcode-sixth-provider` (live, `changed` 2026-11-17) —
ZCode reuses codex's `framwork/.agents` tree and owns its agents through `agentsSrc`/`agentsDest`. This plan
applies the same pattern to Antigravity, with one difference that forces new ownership logic: Antigravity's
agents land **inside** the shared root (`.agents/agents/`), where ZCode's land outside it (`.zcode/`).

## Global Constraints

- Backward compatibility is a hard requirement: "no change to command names, artifact paths or defaults for claude, codex, cursor, opencode, zcode. Their built output must stay byte-identical except where unavoidable and justified." (intent, Engineer guidance)
- "Existing antigrav installs (manifest lists `antigrav` with files under `.agent/`): `codeadd update` must move them to `.agents/` and remove only the files the installer previously wrote under `.agent/` (manifest-owned), never user files; leave `.agent/` itself if anything non-managed remains." (intent, Engineer guidance)
- "Depois da instalação, o projeto tem skills, comandos (como skills) e os 22 subagentes em `.agents/`. Não aparece pasta `.agent/` escrita pelo instalador." (intent, Critério de pronto)
- "O modo de agente via `agy` (bots embrulhando a CLI) fica fora do escopo. A injeção da feature agent-mode no Antigravity também fica de fora." (intent, Decisão 5)
- "Tests: TDD red-green for new tested behavior" (intent, Engineer guidance) — every L1/L2 item below is written and seen RED before its F-block lands.
- "Never write a raw `.codeadd/` path. Use `{{cmd:NAME}}` / `{{skill:NAME/FILE}}`" (AGENTS.md, Pipeline)
- `framwork/provider-map.json` is the single registry; `scripts/build.js` reads it (AGENTS.md, Key files)

## Problem

1. **Wrong root** — skills and commands install to `.agent/skills/`, which Antigravity accepts only for compatibility (`cli/src/providers.js:56-64`, `framwork/provider-map.json:30-40`).
2. **No subagents** — `agentsSubdir: null` and no `agents` pattern, so `/add-build`, `/add-review`, `/add-wiki` dispatch to a generic agent (`AGENTS.md` Providers paragraph; `scripts/build.js:2203-2206`).
3. **MCP on the legacy path** — `MCP_CONFIG.antigrav.file = '.agent/mcp_config.json'` (`cli/src/mcp-registration.js:42`).
4. **GitNexus hint silent on Antigravity** — `postEnableHint` names Claude Code only (`cli/src/plugins.json:22`).
5. **Registry inaccurate** — `capabilities.hooks: false` though Antigravity reads `.agents/hooks.json`.
6. **Shared-root ownership cannot express it** — `exclusiveFiles`/`ownedRoots` (`cli/src/providers.js:139-169`) decide by root. With antigrav owning `.agents` and codex also owning `.agents`, removing antigrav while codex stays would keep `.agents/agents/*.md` forever, because `.agents` is still a kept root.

## Proposal

Point antigrav at codex's already-built `framwork/.agents` tree (verified byte-identical — see Validated
Decisions), give it a new agents output dir `framwork/.antigravity` built with a new Antigravity agent
dialect, install those agents to `.agents/agents/`, move the MCP file, and replace root-based removal
ownership with a **most-specific-root** rule so a file under `.agents/agents/` belongs to antigrav alone.
A one-time migration cleans what `update`'s manifest diff cannot reach (the legacy MCP entry, plugin
skills, emptied `.agent/` dirs). Docs follow.

Sequencing: registry + build first (they produce the payload), then the CLI (consumes the new paths),
then the migration (consumes both), then docs.

## Current State

| Artefact | Today | Direct dependants (graph, depth 1) |
|---|---|---|
| `framwork/provider-map.json` → `antigrav` | `dir: framwork/.agent`, no `agents`, `hooks: false` | Not a node — read by `scripts/build.js`, `cli/tests/build.test.js`, `cli/tests/loop-consolidation-0070.test.js` (grep, labelled as such) |
| `scripts/build.js` `AGENT_DIALECTS` | claude, opencode, cursor, codex, zcode | Not a node (graph cannot see top-level `scripts/`) |
| `cli/src/providers.js` | antigrav → `.agent`, no agents; `exclusiveFiles` by root | Not a node — imported by `installer`, `updater`, `modify`, `gitignore`, `injection-core`, `release-copy`, `plugins`, `features`, `migrations`, `docs-migrate` |
| `cli/src/mcp-registration.js` | antigrav → `.agent/mcp_config.json` | Not a node — imported by `installer`, `updater`, `modify` |
| `cli/src/plugins.json` → `gitnexus` | hint names Claude only | plugin node `product/plugin/gitnexus`: **0** dependants |
| `framwork/.codeadd/agent-mode/README.md` | "flag changes nothing" on Antigravity | feature node `product/feature/agent-mode`: **0** dependants |
| 22 agent sources `framwork/.codeadd/agents/*.md` | **not edited** — only a new provider output | e.g. `backend-agent`: 6 (add-build, add-plan, qa-pipeline fragment, gitnexus agent fragment, add--cross-sf-consistency, add--subagent-driven-development) |

## Scope

### Includes

#### T1 — Registry and build payload

- **F1** [product] — `framwork/provider-map.json`, `framwork/.gitignore`: `providers.antigrav` gets `dir: "framwork/.agents"`, `agentsDir: "framwork/.antigravity"`, `agents: "agents/{name}.md"`; `capabilities.hooks: true`; `links` keep the MCP and skills links, replace `rules-workflows` with `https://antigravity.google/docs/customization-discovery/` (the source for `hooks.json`, `mcp_config.json` and the native dir) and add `https://antigravity.google/docs/subagents/`. `commands`, `skills`, `featureInjection: false`, `slashCommands`, `structuredQuestions`, `agentDispatch`, `mcp`, `nativeFormat` unchanged. `framwork/.gitignore` adds `.antigravity/`. Must NOT touch any other provider's entry.
  - **Produces:** `providers.antigrav.agentsDir = "framwork/.antigravity"`
- **F2** [internal] — `scripts/build.js`: add `AGENT_DIALECTS.antigrav` — frontmatter `name` + `description` only, body verbatim (same as the other dialects). Omit `tools` (Antigravity known issue: an unmapped tool name can hang the subagent), omit `model` (source pins Claude names; Antigravity's default is `inherit`), omit `skills`/`memory`/`mainAgent`/`subagent` (defaults are correct; unknown semantics are not guessed). `readonly: true` ships as the body's existing prose — Antigravity has no read-only field. Replace the "antigrav is deliberately absent" comment block with a dialect-table row `antigrav .antigravity/agents/<name>.md (installed to .agents/agents/) name, description`. Must NOT change any other dialect's output.
  - **Consumes:** `providers.antigrav.agentsDir = "framwork/.antigravity"` (F1)
  - **Produces:** `framwork/.antigravity/agents/<name>.md` for every key of `map.agents`; `framwork/.antigravity/` existing after the build
- **F3** [internal] — `.github/workflows/release.yml`: the `DIRS` loop of "Package framework zip" adds `.antigravity` and drops `.agent` (nothing builds it any more; a stale local copy must not be packaged). Order of the other entries unchanged.
  - **Consumes:** `framwork/.antigravity/` existing after the build (F2) — the loop only tests directory existence

#### T2 — CLI install, ownership, MCP

- **F4** [product] — `cli/src/providers.js`: `PROVIDERS.antigrav` → `hint: '.agents/skills/'`, `src: 'framwork/.agents'`, `dest: '.agents'`, `agentsSubdir: 'agents'`, `agentsSrc: 'framwork/.antigravity'`, `agentsDest: '.agents'`, `globalDest: null` kept, no `agentInjection`. Ownership: `ownedRoots(p)` additionally returns `path.posix.join(agentDest(p), p.agentsSubdir)` when `p.agentsSrc` is set and `agentDest(p) === p.dest` (antigrav only today → `['.agents', '.agents/agents']`); `exclusiveFiles` switches to the **most-specific-root rule** — for each manifest file take the longest root, among removed ∪ remaining providers' roots, that the file is under; the file is removable iff no remaining provider owns that root. Header comment documents the rule and why root-level was insufficient. `pruneRemovedRoots` in `cli/src/modify.js` needs no change (it already compares root strings, and `.agents/agents` is now one). `PROVIDER_PRIORITY`, labels and every other provider entry unchanged.
  - **Consumes:** `framwork/.antigravity/agents/<name>.md` for every key of `map.agents` (F2)
  - **Produces:** `PROVIDERS.antigrav.agentsDest = '.agents'`
- **F5** [product] — `cli/src/mcp-registration.js`: `MCP_CONFIG.antigrav.file = '.agents/mcp_config.json'` (format `mcpServers` unchanged). Export `LEGACY_MCP_CONFIG = { antigrav: { file: '.agent/mcp_config.json', format: 'mcpServers' } }` and an `unregisterLegacy(cwd, providerKey)` that removes only `SERVER_NAME` from that file, reusing `unregisterProvider`'s mcpServers branch (no second copy of the shape logic). Other providers' entries unchanged.
  - **Produces:** `LEGACY_MCP_CONFIG.antigrav`
- **F6** [product] — `cli/src/migrations.js`: append migration `0009-antigrav-native-root` to `MIGRATIONS`. Runs only when `antigrav` is in `ctx.providers` (otherwise a no-op that is recorded). Order of work:
  1. **Guard** — the native tree must be installed (`.agents/agents/` holds at least one `.md`); if not, throw (`runMigrations` reports it, does not record it, the next update retries). This stops `codeadd migrate` on an un-updated project from deleting `.agent/` with nothing in its place.
  2. Read the manifest with `readManifest(ctx.cwd)` (`injection-core.js`, already imported by `migrations.js`) — on the update path the OLD manifest is still on disk, because `runMigrations` runs before `writeManifest` (`updater.js:141-145`). Delete manifest-listed files under `.agent/` still on disk, skipping `shouldPreserve` matches (idempotent with `update`'s `pruneObsolete`, which already removed them on the update path — this covers the `migrate` path).
  3. Delete `.agent/skills/<skill>` dirs for every plugin skill name in `loadCatalog()` entries' `skills` ∪ `LEGACY_PLUGIN_SKILLS[name]` (both from `cli/src/plugins.js`, the same union `removePluginSkillsFor` reads at `plugins.js:235`; never a hard-coded name) (plugin skills are copied outside the manifest, so no diff reaches them; `applyEnabledPluginsDetailed` re-activates them under `.agents/skills/` later in the same update).
  4. `unregisterLegacy(cwd, 'antigrav')`; if the file is then exactly `{ "mcpServers": {} }` with no other key, delete it (the installer created it and it now holds nothing); otherwise leave it.
  5. Remove empty dirs under `.agent/`, then `.agent/` itself only if empty. Anything non-managed keeps `.agent/` alive.
  Each action reports one `changes` line with its verb. Never deletes a path outside `.agent/`.
  - **Consumes:** `PROVIDERS.antigrav.agentsDest = '.agents'` (F4), `LEGACY_MCP_CONFIG.antigrav` (F5)
- **F7** [product] — `cli/src/plugins.json`: `gitnexus.postEnableHint` step 1 adds the Antigravity route: register the same server in `.agents/mcp_config.json` under `mcpServers`. Nothing else in the catalog changes (the `design` plugin's `detect` keeps `.agent` — it detects a third-party skill a user may have placed there).

#### T3 — Documentation

- **F8** [product] — `framwork/.codeadd/agent-mode/README.md` §7 and `cli/README.md`: README keeps Antigravity under "no feature injection" and adds that Antigravity receives the commands as skills and the subagents, while the headless/bot path (`agy -p`) is out of scope under Google's consumer terms; no headless invocation is documented for it. `cli/README.md` provider list → `Google Antigravity -> .agents/ (skills, commands as skills, agents in .agents/agents/, MCP in .agents/mcp_config.json)`, plus one line that an existing `.agent/` install moves on `codeadd update`. The existing assertion in `cli/tests/agent-mode-feature.test.js` ("the guide says the flag changes nothing on codex, antigravity and zcode…") must still pass.
- **F9** [internal] — `README.md`, `AGENTS.md`, `web/src/data/providers.ts`, `web/src/i18n/en.ts`, `web/src/i18n/pt-br.ts`: README provider list → `.agents/`; the subagent sentence names all six providers; add the pt-BR note: prompts in pt-BR may be limited per Google's help (https://support.google.com/googleone/answer/16286513?hl=pt-BR), to be confirmed or adjusted by the smoke test. `AGENTS.md` Providers paragraph drops "Antigravity agents are deliberately deferred…" and states: Antigravity reuses codex's `.agents/skills/` tree like ZCode, its agents build to `framwork/.antigravity` and install to `.agents/agents/`, its MCP file is `.agents/mcp_config.json`, and shared-root removal uses the most-specific-root rule. `providers.ts` antigrav `dir: ".agents/"`. `en.ts:471` / `pt-br.ts:472` caveat: agents ship to all six; EN and PT-BR edited as a pair. Do NOT hand-edit the inventory block or add a count.

### Does NOT Include (important!)

- Bot-driven `agy` / headless runner, quota measurement, plan changes (Decision 5; Google consumer terms).
- agent-mode feature injection for Antigravity — `commandsSubdir` stays `null` (Decision 5).
- Plugin **agent** injection for Antigravity — `agentInjection` stays Claude-only, as for every non-Claude provider today.
- Global scope for Antigravity — `globalDest` stays `null` (not in the card).
- Migrating other providers to `.agents/skills/` (separate card 417e0000aeae812db2f4efce5626399a).
- `.agents/hooks.json` content — the card asks the registry to describe hooks correctly, not to ship hooks.
- Correcting README's codex/zcode lines (`-> .codex/`) — pre-existing inaccuracy, not this card; flagged in the closing report only.
- `status.cjs`, `qa-preflight.cjs`, `docs-guard.cjs`, `uninstaller.js` `ADD_DIRS`: they already list `.agents`; `.agent` stays for legacy installs. No change.
- Migrating on `codeadd install`: `installer.js` does not run migrations, so re-running `install` over an existing `.agent/` project leaves the legacy MCP entry and `.agent/skills/` plugin skills in place. `codeadd update` (or `codeadd migrate` after an update) is the supported path; the closing report and `cli/README.md` (F8) say so.
- The interactive smoke test itself — Maicon runs it (Decision 6); the build cannot.

## Validated Decisions

| Question | Decision | Rationale / Ref |
|----------|----------|-----------------|
| Share codex's `.agents/skills/` tree or build a separate copy? | **Share** — antigrav `dir: framwork/.agents` | Verified on this tree after `node scripts/build.js`: `framwork/.agent` and `framwork/.agents` hold the identical file set, and with `.agent/`/`.agents/` normalised every file hashes equal (aggregate md5 `a5b0967b…` both sides). The only difference is the `resolveResourcePaths` base, which becomes identical once both use `framwork/.agents`. Engineer guidance: reuse "ONLY if the content is identical/compatible" — it is. One copy on disk, no duplicate listing |
| Where do agents build? | `framwork/.antigravity/agents/<name>.md`, installed to `.agents/agents/` | Building into `framwork/.agents/agents/` would put antigrav agents into every codex and zcode install (they copy all of `framwork/.agents`) — breaks byte-identity. A separate `agentsDir` mirrors codex/zcode (engineer guidance) |
| Antigravity agent frontmatter | `name`, `description` only | Required fields per Antigravity docs; `tools` omitted for the hang known issue; `model` omitted because source values are Claude names; optional keys left to defaults rather than guessed (engineer notes) |
| Read-only agents | Prose in body only | Antigravity has no read-only field; same as codex. A `tools` allowlist could enforce it but risks the hang |
| Ownership of the shared `.agents/` root | Most-specific-root rule in `exclusiveFiles` | Root-level ownership keeps `.agents/agents/*.md` when antigrav is removed and codex stays (Problem 6). The rule leaves every existing codex/zcode combination's result unchanged (L2.4 asserts) |
| How does an existing install move? | `update`'s existing `pruneObsolete` removes manifest-owned `.agent/` files; migration `0009` covers what the manifest cannot reach | `pruneObsolete` already deletes prior-manifest files not in the new write set and only walks up emptied dirs (`release-copy.js:126-143`), which satisfies "leave `.agent/` if non-managed remains". The legacy MCP key and plugin skills sit outside the manifest |
| Legacy `.agent/mcp_config.json` | Remove only `codeadd-docs`; delete the file only if it is left exactly `{"mcpServers":{}}` | Mirrors `unregisterProvider` (one key, never tidy user content); an emptied installer-made file deleted so `.agent/` can disappear when nothing else is there |
| MCP file path in provider-map? | Not added as a key; `capabilities.mcp: true` + the customization-discovery link describe it, path lives in `MCP_CONFIG` and `AGENTS.md` | No other provider carries a path key in the registry; one source for the path avoids a second one drifting. Satisfies "o mapa descreve… MCP" via the link and AGENTS.md row |
| `release.yml` `.agent` entry | Replaced by `.antigravity` | Nothing builds `.agent` after F1; a stale local dir must not reach a release |
| `codeadd migrate` before `update` | Migration throws until the native tree exists | Prevents deleting the only working Antigravity install; failure is reported and retried (`runMigrations` contract) |

## Accepted Trade-offs

| We gain | We give up |
|---------|------------|
| One skills copy shared by codex/zcode/antigrav | Antigravity can never diverge its skill text from codex without un-sharing (same constraint ZCode accepted) |
| No subagent hang risk | No engine-enforced read-only on Antigravity; prose only |
| Precise removal ownership | `exclusiveFiles` is slightly more complex; covered by an explicit combination matrix |

## Risks and Mitigations

| Risk | Probability | Mitigation |
|------|-------------|------------|
| Other providers' output changes | Low | L3.1 byte-identity gate against `main` (F1, F2) |
| Removing antigrav deletes codex/zcode skills, or leaves its agents | Medium | Most-specific-root rule (F4) + L2.4 combination matrix |
| Migration deletes user files under `.agent/` | Medium | F6 deletes only manifest-listed files, catalog plugin-skill names and one MCP key; L2.6 seeds a user file and asserts it and `.agent/` survive |
| `migrate` run before `update` strips Antigravity | Low | F6 guard + L2.7 |
| Antigravity does not dispatch the agents in practice | Medium | Format from Google docs; L5 smoke test by Maicon is the acceptance; findings come back as a follow-up |
| pt-BR note wrong | Medium | Worded as "may be limited", confirmed or adjusted after L5 (F9) |
| Renamed/removed tests trip `scripts/test-loss-guard.cjs` | High (certain for deferral tests) | Each commit that drops or renames a test name carries a `Test-Removed:` trailer naming it (see Execution Order) |

## Impact

| Artefact | Layer | Action | Reason |
|----------|-------|--------|--------|
| `framwork/provider-map.json` | product | modify | F1 |
| `framwork/.gitignore` | product | modify | F1 |
| `scripts/build.js` | internal | modify | F2 |
| `.github/workflows/release.yml` | internal | modify | F3 |
| `cli/src/providers.js` | product | modify | F4 |
| `cli/src/mcp-registration.js` | product | modify | F5 |
| `cli/src/migrations.js` | product | modify | F6 |
| `cli/src/plugins.json` | product | modify | F7 |
| `framwork/.codeadd/agent-mode/README.md` | product | modify | F8 |
| `cli/README.md` | product | modify | F8 |
| `README.md` | internal | modify | F9 |
| `AGENTS.md` | internal | modify | F9 — **yes, this change edits AGENTS.md** (Providers paragraph only) |
| `web/src/data/providers.ts`, `web/src/i18n/en.ts`, `web/src/i18n/pt-br.ts` | internal | modify | F9 |
| `cli/tests/build.test.js` | product | modify | L1.1–L1.3 replace "antigrav is deferred" / "does not build agents for antigrav" |
| `cli/tests/loop-consolidation-0070.test.js` | product | modify | L1.4 replaces "L1.3 antigrav is deliberately deferred" |
| `cli/tests/providers.test.js` | product | modify | L2.1, L2.4 |
| `cli/tests/mcp-registration.test.js` | product | modify | L2.2 |
| `cli/tests/gitignore.test.js` | product | modify | L2.3 (`.agent/` → `.agents/` expectations) |
| `cli/tests/modify.test.js` | product | modify | L2.5 |
| `cli/tests/migrations.test.js` | product | modify | L2.6–L2.8 |
| `cli/tests/release-packaging.test.js` | product | modify | L1.5 |
| `cli/tests/gitnexus-plugin.test.js` | product | modify | L2.9 |
| `cli/tests/docs-no-legacy.test.js` | product | modify | add `framwork/.antigravity` to the scanned provider dirs |
| `cli/tests/release-copy.test.js` | product | modify | L2.1b fresh install writes no `.agent/` |

---

## Validation Matrix (spec for the build phase)

**Discipline: RED first.** Write every L1/L2 item BEFORE its F-block lands and see it fail on the current tree.

### L1 — Build side (RED → GREEN)

1. `provider-map.json` → `antigrav.dir === "framwork/.agents"`, `agentsDir === "framwork/.antigravity"`, `agents === "agents/{name}.md"`, `capabilities.hooks === true`, links include customization-discovery and subagents. *RED: dir is `framwork/.agent`, no agents, hooks false.* (F1)
2. After `node scripts/build.js`: the file set of `framwork/.antigravity/agents/` equals `Object.keys(map.agents)` from `provider-map.json` (asserted against the registry, never a literal count — 22 today), each `---\nname: <name>\ndescription: <registry description>\n---\n\n<body>` with no `model:`, `tools:`, `skills:` key; body equals the claude output's body. *RED: dir absent.* (F2)
3. `AGENT_DIALECTS` keys are exactly `antigrav, claude, codex, cursor, opencode, zcode`. *RED: antigrav missing.* (F2)
4. `loop-consolidation-0070` L1.3 now asserts antigrav **has** an agents pattern. *RED.* (F1)
5. `release.yml` DIRS loop includes every provider `dir` and `agentsDir` basename from `provider-map.json` (so includes `.antigravity`) and does not include `.agent`. *RED.* (F3)

### L2 — CLI integration (RED → GREEN)

1. `resolveSelected(['antigrav'])` → `dest '.agents'`, `agentsSrc 'framwork/.antigravity'`, `agentsDest '.agents'`, `agentsSubdir 'agents'`; `ownedRoots` → `['.agents', '.agents/agents']`. Every other provider's `PROVIDERS` entry deep-equals its `main` value (snapshot). *RED.* (F4)
   - **1b.** `copyRelease` from a fixture zip with `framwork/.agents/skills/x/SKILL.md` and `framwork/.antigravity/agents/y.md`, providers `['antigrav']` → writes `.agents/skills/x/SKILL.md` and `.agents/agents/y.md`, nothing under `.agent/`. *RED.* (F4)
2. `MCP_CONFIG.antigrav.file === '.agents/mcp_config.json'`; registering writes there and creates no `.agent/`. `unregisterLegacy` removes only `codeadd-docs` from `.agent/mcp_config.json`, keeps a second server. *RED.* (F5)
3. `getInstalledDirs(['antigrav'])` → `['.agents/']`, no `.agent/`. *RED.* (F4)
4. **Combination matrix — `exclusiveFiles`**, manifest holding `.agents/skills/s/SKILL.md`, `.agents/agents/a.md`, `.codex/agents/c.toml`, `.zcode/agents/z.md`; end state asserted for each case:
   - remove antigrav, keep codex → `['.agents/agents/a.md']`
   - remove antigrav, keep zcode → `['.agents/agents/a.md']`
   - remove codex, keep antigrav → `['.codex/agents/c.toml']`
   - remove codex+zcode, keep antigrav → `['.codex/agents/c.toml', '.zcode/agents/z.md']`
   - remove antigrav+codex+zcode → all four
   - remove codex, keep zcode (no antigrav) → `['.codex/agents/c.toml']` — **identical to `main`**
   *RED: first two return `[]` under root-level ownership once F4's entry exists; written against the new entry.* (F4)
5. `applyDesiredState` removing antigrav from `['codex','antigrav']` deletes `.agents/agents/*.md`, prunes the empty `.agents/agents/`, keeps `.agents/skills/**`. (F4)
6. Migration `0009`, project with `providers: ['antigrav']`, native tree present, `.agent/skills/add-plan/SKILL.md` (manifest-listed), `.agent/skills/add--gitnexus/` (plugin skill), `.agent/mcp_config.json` with `codeadd-docs` + `other`, and an unmanaged `.agent/rules/mine.md` → after: managed file and plugin dir gone, MCP file keeps only `other`, `.agent/rules/mine.md` and `.agent/` survive. Second scenario without the user file and with MCP holding only `codeadd-docs` → `.agent/` no longer exists. *RED: migration absent.* (F6)
7. Migration `0009` with antigrav selected and no `.agents/agents/*.md` → throws; nothing under `.agent/` deleted; `runMigrations` lists it in `failed`, not `applied`. (F6)
8. Migration `0009` with providers `['claude','codex']` and a `.agent/` dir present → no file touched, recorded as applied. (F6)
9. `plugins.json` `gitnexus.postEnableHint` contains `.agents/mcp_config.json`. *RED.* (F7)

### L3 — Backward compatibility gate

1. Build on `main` and on the branch; sha256 of every file under `framwork/.claude`, `framwork/.agents`, `framwork/.codex`, `framwork/.cursor`, `framwork/.opencode`, `framwork/.zcode`, plus the three shipped sidecars `framwork/.codeadd/{artefact-graph,injection-points,contracts}.json`, is identical, file sets identical. A sidecar difference is allowed only if the ledger names the exact keys that changed and shows they come from the antigrav registry entry alone. The only new output is `framwork/.antigravity/`; `framwork/.agent/` is no longer produced (delete stale local copy before comparing). (F1, F2)
2. `node scripts/build.js` exits 0 with no new warning; `npm test` (via `scripts/run-tests.js` default) green; `node scripts/test-loss-guard.cjs` passes with the trailers below. (all)

### L4 — Documentation checks

1. `grep -rn "\.agent/" README.md cli/README.md web/src/data/providers.ts` → no Antigravity install path left; `grep -n "deferred" AGENTS.md scripts/build.js web/src/i18n/*.ts` → no Antigravity-agents deferral text. (F2, F8, F9)
2. README contains the pt-BR note with the Google help link. EN and PT-BR caveats changed in the same commit. (F9)
3. `cli/tests/agent-mode-feature.test.js` "the guide says the flag changes nothing on codex, antigravity and zcode…" still passes after F8's README edit. (F8)
4. `node scripts/inventory.js` leaves the AGENTS.md inventory block unchanged (no artefact was added). (F9)

### L5 — Behavioural acceptance (manual, Maicon, Decision 6)

1. Test project, only provider `antigrav`, fresh install from a build of this branch → `.agents/skills/` and `.agents/agents/` (22 files) present; no `.agent/`.
2. In interactive `agy` with AI Pro: `/add-plan`, `/add-build`, `/add-review` complete; build and review dispatch named specialists (not only a generic agent).
3. The docs MCP answers a discovery query with title, path and snippet.
4. With gitnexus enabled, the hint names `.agents/mcp_config.json`.
5. pt-BR prompting observed; the README note is kept or adjusted in a follow-up commit.

**RED expectations against the current tree:** L1.1–L1.5 and L2.1–L2.9 fail today (old paths, no dialect, no agents for antigrav, no migration). Only L3 is a regression guard.
**GREEN = L1–L4 pass after F1–F9; L5 is the human acceptance recorded at close-out.**

---

## Execution Order

1. **F1 [product]** → **F2 [internal]** → **F3 [internal]** — the payload must exist before the CLI points at it. After F2, run L3.1 immediately; a byte diff on another provider stops the build here.
2. **F4 [product]** → **F5 [product]** → **F6 [product]** — F6 consumes both. Repo is coherent after F4+F5 (fresh installs correct); F6 completes the upgrade path.
3. **F7 [product]** — independent; any time after F5.
4. **F8 [product]** → **F9 [internal]** — docs last, describing what is built.

Every boundary after F3, F5, F6 and F9 leaves the repo green. Tests whose names change — `build.test.js` "agent-capable providers declare an agents pattern; antigrav is deferred", "does not build agents for antigrav (no agents pattern)", and `loop-consolidation-0070.test.js` "L1.3 antigrav is deliberately deferred — no agents pattern" — are renamed in the F1/F2 commits with a `Test-Removed:` trailer per name.

## Reviewer Handoff

For each F-block the build leaves in the ledger: files touched, the validation levels covering it with their RED and GREEN state, and any departure from this plan with its reason.

Gaps a reviewer must hunt:

1. An F-block marked done whose validation level was never RED.
2. L3.1 run against a stale local `framwork/.agent` or without rebuilding `main` — a byte-identity claim that compared nothing.
3. `exclusiveFiles` changed for the codex/zcode-only case (L2.4 last row must equal `main`).
4. Migration `0009` deleting anything outside `.agent/`, or anything under it that is neither manifest-listed, a catalog plugin skill, nor the one MCP key.
5. Antigravity agent frontmatter carrying `tools:` or `model:`.

## References

- Intent: `.codeadd/docs/brainstorming/antigravity-compat-intent.md`
- Prior art: `2026-09-24T004540-PLAN--zcode-sixth-provider` — shared `framwork/.agents` tree, `agentsSrc`/`agentsDest`
- Google: customization-discovery, subagents, skills, mcp docs (links in F1)

---

## Next Steps

/add-framework--build .codeadd/docs/plans/2026-11-28T192958-PLAN--antigravity-compat.md

## Plan Changelog

| Date | Change |
|------|--------|
| 2026-11-28 | Review fix-then-ok applied: L2.5 moved to the RED list; F6 names its manifest and plugin-skill sources; L3.1 adds the three sidecars; install-path migration boundary recorded; agent count asserted against the registry; F3 Consumes reworded; F8 test given an L4 line |
| 2026-11-28 | Initial creation. Unattended run: no questionnaire; every leftover choice decided by the intent's engineer guidance and recorded in Validated Decisions |
| 2026-11-28 | Built: F1-F9 plus review fixes on feat/antigravity-compat (see ledger) |
