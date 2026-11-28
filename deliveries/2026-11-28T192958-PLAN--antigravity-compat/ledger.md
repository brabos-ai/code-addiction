# Build ledger — plan: .codeadd/docs/plans/2026-11-28T192958-PLAN--antigravity-compat.md

Ruling: docs root is a real dir in this worktree (docs-branch prepare says DOCS=missing) — user ordered plan/ledger kept here — changelog cannot be committed via docs-branch.cjs; costs a manual changelog commit later if wrong
Ruling: readback gaps (commit granularity, RED test placement) — RED tests are written per F-block group and committed with their green block, RED evidence recorded in this ledger; F1+F2 share one commit boundary only if F1 alone breaks tests — costs a squash/split of commits if wrong
F2: Ruling: committed F2 before F1 — F1's registry entry makes build.js throw without the dialect, so F1 cannot validate alone; the dialect is inert until F1 — costs nothing, only commit order differs from the plan
F2: complete (commits f0473182..1d8a6311, build.js clean with ADD_GRAPH_WARNINGS=1, framwork/ untouched; RED recorded: build.test.js 5 + loop-0070 1 + release-packaging 1 failed before F1/F2/F3)
F1: Ruling: antigrav agent body is claude's body with the resource base rewritten (.claude/ -> .agents/), not literally verbatim — plan L1.2 said 'body equals the claude output's body' but resolveResourcePaths rewrites skill paths per provider and .agents/ is where antigrav's skills install — costs a wrong skill path in 22 agents if the other reading were right
F1: Ruling: build.test.js agent-count assertion changed from literal 110 to registry length x 6 — a sixth agent provider exists now — none
F1: complete (commits 1d8a6311..1f143cde, build.js clean, L3.1 byte-identical for claude/agents/codex/cursor/opencode/zcode + injection-points + contracts; artefact-graph.json differs only by 'antigrav' in providers of the 22 agent nodes, edges equal; build/loop-0070 tests 100% green; RED: see F2 line)
F3: complete (commits 1f143cde..4928a660, release-packaging 8/8 green; RED seen: 'ships every provider dir' and 'does not package legacy .agent' failed on the pre-F1/F3 tree)
F4: Ruling: F4 commit holds providers/gitignore/release-copy/modify tests; the RED run (15 failed) preceded both F4 and F5 code — F5's mcp tests are in the F5 commit — none
F4: complete (commits 4928a660..9b39e17b, providers/gitignore/release-copy/modify/installer/plugins tests green; full cli suite 4 failures identical on main: L3.6 bootstrap sweep, mcp history x2, generated-copy gitignore; RED: 15 failed before F4+F5)
F5: complete (commits 9b39e17b..752790da, mcp-registration 37/37 green, build.js clean)
F6: complete (commits 752790da..5b6cb3df, migrations+plugins+gitnexus tests green, build.js clean; RED: 7 failed before F6/F7)
F7: complete (commits 5b6cb3df..2f5e3e8e, gitnexus-plugin tests green)
F8: complete (commits 2f5e3e8e..fc369c4f, agent-mode-feature tests green, build.js clean, L4.1/L4.3)
F9: Ruling: README codex/zcode lines (-> .codex/) left as is — plan excludes them — reported only
F9: complete (commits fc369c4f..49ca0ef6, inventory.js 'already current', docs-no-legacy+inventory green, L4.1-L4.4 greps clean)
GRAPH: framwork/.codeadd/agent-mode/README.md (product/feature/agent-mode) — none at depth 1; no history entry checked beyond the plan's own prior-art
GRAPH: cli/src/plugins.json gitnexus hint (product/plugin/gitnexus) — none at depth 1; the file edited is the CLI catalog, not a node
GRAPH: scripts/build.js, release.yml, cli/src/*, README.md, AGENTS.md, web/ — NOT VERIFIED: none of these is a graph node (graph cannot see top-level scripts, workflows, cli, AGENTS.md)
F6: Ruling: review findings (traversal, non-string manifest entry, directory entry, symlinked .agent/skills) applied as a fix commit 1f5b476c — a delete outside .agent/ breaks the plan's stated invariant — costs nothing if wrong, extra checks only skip deletions
F9: Ruling: rejected side-effects finding 'plugin activation count and overwrite prompt run once per provider over the shared .agents root' — identical behaviour already exists for codex+zcode and only the count/prompt are affected, not files; plan excludes it — costs a doubled prompt for codex+antigrav users
F9: Ruling: rejected completeness findings 4-8 (EISDIR now skipped; empty-MCP-file deletion accepted by plan Decision 147; unregisterProvider third-arg null; build tests need a prior build, same as existing ones; extra symlink tests covered by the new review tests) — none changes the delivered contract — costs a follow-up if a reviewer wants them
F9: Ruling: unverified risk that Codex or ZCode scans .agents/agents/ and loads Antigravity's agent files cannot be checked from the repo — left to the L5 smoke test — costs an agents-dir relocation follow-up if real
F9: complete (commits review fix 2ddfa3cc, workbench build and build.js clean, framwork/ untouched)
REVIEW: complete (13 findings, 5 applied, 8 rejected)
Ruling: Test-Removed trailers in the F1/F6 commits were split from the trailer block by a blank line and git ignored them — fixed with one empty commit 36dd2cda carrying all five, no history rewrite — none
F9: Ruling: web-site.test.cjs exempts antigrav from the 'agentsDir mirrors the registry' check — its registry agentsDir is build output, agents install into dir (.agents/agents/), so the site must not list .antigravity/ as an install dir — costs a wrong-looking install table if the other reading were right
