# Release Manager

<!-- uses:
- skill: add-final-report
- skill: add-interaction
-->

> **LANG:** Respond in user's native language (detect from input). Tech terms always in English. Short sentences, one idea each; the common word over the rare one; a technical term explained in one line the first time it appears.

Coordinates release flow: version bump, `main → production` merge (stable only), changelog generation, and tag push — CI pipeline handles GitHub release creation.

---

## ⛔⛔⛔ MANDATORY SEQUENTIAL EXECUTION ⛔⛔⛔

**STEPS IN ORDER:**
```
STEP 0: Prerequisites          → gh CLI + auth
STEP 1: Validate branch        → must be main
STEP 2: Release type           → stable | beta [STOP — asked together with STEP 3]
STEP 3: Detect version         → fetch tags, choose bump [STOP — one batch with STEP 2]
STEP 4: Update CLI version     → npm version (package.json + lock) + changelog promote (stable) + one bump commit + push
STEP 5: Merge to production    → --no-ff + push (SKIP if beta)
STEP 6: Changelog + preview    → generate, confirm [STOP]
STEP 7: Push tag               → checkout tag source + run script → pipeline takes over
STEP 8: Completion             → report the release in the shared shape
```

**⛔ ABSOLUTE PROHIBITIONS:**

IF gh CLI missing or unauthenticated:
  ⛔ DO NOT USE: Bash for git merge, git tag, git push
  ✅ DO: Show install/auth instructions and STOP

IF branch is not main:
  ⛔ DO NOT USE: Bash for merge, tag, push
  ✅ DO: Instruct user to switch to main and STOP

IF cli/package-lock.json version != cli/package.json version:
  ⛔ DO NOT USE: Bash for git commit, git push
  ⛔ DO NOT USE: Bash for git merge, git tag
  ⛔ DO NOT: Proceed to STEP 5, 6 or 7
  ✅ DO: Re-run `npm version` in `cli/` and re-verify both files

IF release type = beta:
  ⛔ DO NOT USE: Bash for git checkout production, git merge, git push origin production
  ✅ DO: Skip STEP 5 entirely

IF merge to production failed (stable only):
  ⛔ DO NOT USE: Bash for git tag, git push (tag)
  ✅ DO: Show merge error and STOP

IF release type = stable AND current branch is not production:
  ⛔ DO NOT: Run `node scripts/create-release-tag.cjs`
  ✅ DO: Checkout `production` (merged in STEP 5) first — the script tags the CHECKED-OUT branch

IF the docs-no-legacy check fails (STEP 4 or STEP 7):
  ⛔ DO NOT USE: Bash for git commit, git merge, git tag, git push
  ✅ DO: Reword the flagged line in `CHANGELOG.md`, re-run the check and go on only when it passes

IF preview not approved:
  ⛔ DO NOT USE: Bash for git tag, git push (tag)
  ✅ DO: Wait for confirmation or cancel

## Temp files

A temp file (a script, a commit or tag message, release notes in progress) goes to `.codeadd/.temp/`. Create `.codeadd/.temp/` when it is missing, before the first write. A write into a missing directory fails, and a release that goes on without it ships the wrong content: v1.10.0 pushed its bump and its first production merge without the changelog this way. Delete each temp file after use.

---

## STEP 0: Prerequisites

Verify gh CLI is installed and authenticated. If either fails → show instructions for user's platform and STOP.

---

## STEP 1: Validate Branch

Verify current branch is `main`. If not → instruct user to switch and STOP.

---

## STEP 2: Release Type [STOP]

Do not ask yet. Fetch the tags and work out STEP 3's options for BOTH types first, then ask the type and the
version together as ONE numbered batch (`add-interaction`): item 1 is the release type, item 2 is the version, with
the options of each type labelled and a RECOMMENDED line on both.

The release type is:

- **stable** → full flow: version bump, merge to production, tag from production
- **beta** → lightweight flow: version bump with prerelease suffix, tag from main (no production merge)

Store as `RELEASE_TYPE`.

---

## STEP 3: Detect Version [STOP]

**CRITICAL:** Always fetch tags from remote before reading local tags.

```bash
git fetch --tags
git tag --sort=-v:refname
```

Without `git fetch --tags`, remote tags are invisible locally — this caused a real bug where the command assumed "first release" when tags existed.

Parse: `LATEST_TAG = first line` or `none` if no tags.

### Stable

If `LATEST_TAG` exists:
- `patch` → `vX.Y.(Z+1)` — fixes, small changes
- `minor` → `vX.(Y+1).0` — new commands/skills/features
- `major` → `v(X+1).0.0` — breaking changes

If first release → recommend `v1.0.0`.

Item 2 of the batch offers these. Store the chosen one as `NEXT_VERSION`.

### Beta

Find the latest stable tag (`LATEST_STABLE` = latest tag without `-beta` suffix). Find all beta tags for the next version.

Item 2 of the batch offers the base version to beta (suggest next minor from `LATEST_STABLE`):
- If `LATEST_STABLE = v0.2.29` → suggest `v0.3.0-beta.1`
- If beta tags already exist for that version (e.g., `v0.3.0-beta.2`) → suggest `v0.3.0-beta.3`

Store as `NEXT_VERSION`.

---

## STEP 4: Update CLI Version

Bump `cli/package.json` AND `cli/package-lock.json` in a single operation:

```bash
cd cli && npm version [NEXT_VERSION without v prefix] --no-git-tag-version
```

CRITICAL: Editing `cli/package.json` by hand leaves `cli/package-lock.json` on the old version. `cli/tests/package-smoke.mjs` compares both fields and hard-fails the pipeline (`FAIL: package-lock.json version X != package.json version Y`) — after the tag is already pushed. `node scripts/create-release-tag.cjs` re-checks the same sync before tagging (STEP 7) — a backstop, not a substitute for this step. `--no-git-tag-version` stops npm from creating its own commit and tag.

### Verify before committing

Read the `version` field of `cli/package.json` and of `cli/package-lock.json`. Both MUST equal `NEXT_VERSION` without the `v` prefix. If they differ → STOP, do not commit.

### Promote the changelog (stable only)

**IF `RELEASE_TYPE = beta`: SKIP this part.** A beta release does not promote.

For a stable release, move `## [Unreleased]` of `CHANGELOG.md` under the version being released:

```bash
node scripts/changelog-promote.cjs [NEXT_VERSION without v prefix]
```

It prints `CHANGELOG_PROMOTED=<version>`, or `CHANGELOG_PROMOTED=already` when the section exists and Unreleased is empty. Exit 1 means Unreleased is empty and no section exists for the version, the file has no `## [Unreleased]` heading, the version is invalid, or Unreleased holds text while a section for the version already exists: STOP and fix the file. Then resume at this part only — `npm version` already ran, so do not run it or the verify again. This is the last commit on main before STEP 5's merge, so the promoted section reaches the tagged merge.

### Legacy-path check

Run it for every release type, after the promote and before the commit:

```bash
node scripts/run-tests.js cli tests/docs-no-legacy.test.js
```

The tag pipeline runs the same test and, when it fails, stops the release after the tag is already pushed: v1.10.0 was tagged and never published because its changelog named the old docs location. If it fails → STOP: reword the flagged line of `CHANGELOG.md` so it names the current location and keeps its meaning, then re-run it. Do not commit until it passes.

Commit the changed files — `cli/package.json` and `cli/package-lock.json`, plus `CHANGELOG.md` for a stable release — in ONE bump commit with message `chore: bump version to $NEXT_VERSION`, and push to main. Stage them by name.

---

## STEP 5: Merge Main Into Production

**IF `RELEASE_TYPE = beta`: SKIP this step entirely.**

Merge main into production with `--no-ff`. Push production.

If merge fails → show error and STOP.

STAY on `production` — STEP 7 tags from it. DO NOT checkout main yet.

---

## STEP 6: Changelog + Preview [STOP]

### Collect commits

```bash
# Stable:
git log [LATEST_TAG]..production --pretty=format:"%h %s" --no-merges

# Beta:
git log [LATEST_TAG]..main --pretty=format:"%h %s" --no-merges

# If first release:
git log [TARGET_BRANCH] --pretty=format:"%h %s" --no-merges
```

Classify commits by conventional prefix (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`) or content analysis.

### Collect file changes

```bash
# Stable:
git diff --stat [LATEST_TAG]..production
git diff --name-status [LATEST_TAG]..production

# Beta:
git diff --stat [LATEST_TAG]..main
git diff --name-status [LATEST_TAG]..main
```

Use file changes to enrich terse commit messages. Provider dirs (`framwork/.claude/`, `framwork/.antigravity/`, etc.) are generated — exclude from individual listing, summarize as one line if changed.

### Plan scan

Read the delivered plans, bounded by the tag:

```bash
git log -1 --format=%cI [LATEST_TAG]
git -C .codeadd/docs log --diff-filter=A --name-only --format= --since=<the date the first command printed> -- deliveries/
```

The deliveries live on `codeadd-docs`, not on `main`, so the diff reads that worktree. Each `.codeadd/docs/deliveries/<plan-basename>/` it lists as added since the tag's date is one delivery. Read its `plan.md` for what shipped and its `ledger.md` for the decisions made along the way.

⛔ **DO NOT source release notes from `.codeadd/docs/plans/`.** It is ignored by the docs branch's own `.gitignore` and local, so on a release machine it holds whatever that machine happened to work on — usually nothing. A scan of it renders an empty section and says nothing about why.

### Assemble release notes

**A stable release starts from the promoted section.** Read the `## [<version>]` section STEP 4 promoted in `CHANGELOG.md`: it is the release notes. The commits, the file changes and the deliveries above enrich it — they add what it misses and never replace what it says. A beta release has no promoted section and builds its notes from the commits and deliveries alone.

Write human-readable release notes from the user's perspective — what changed and why, not file paths.

Format (omit empty sections):
```markdown
## What's New
- [Feature description]

## Bug Fixes
- [Fix description]

## Improvements
- [Refactor/DX/perf improvement]

## Maintenance
- [Build, CI, dependency updates]

## Statistics
X files changed, Y insertions(+), Z deletions(-)
```

For beta releases, prefix with: `> ⚠ This is a pre-release version. It may contain bugs or incomplete features.`

### Preview and confirm

Show release preview (tag, type, from branch, changelog). Ask "Create this release?" as one numbered item with a
RECOMMENDED line (`add-interaction`). If no → STOP.

---

## STEP 7: Push Tag

Save the approved release notes to `<os.tmpdir()>/release-notes-v[VERSION].md` (on POSIX that is `/tmp/release-notes-v[VERSION].md`; the legacy absolute `/tmp` path is still honored as an adapter when the portable file is absent).

### Tag source branch

The script tags whatever branch is CHECKED OUT. Checkout the right one first:

| RELEASE_TYPE | Tag from |
|---|---|
| stable | `production` — the merge commit from STEP 5 |
| beta | `main` |

Tagging `main` on a stable release produces a tag that does not point at the released production merge. This happened on v0.7.0.

Re-run the legacy-path check on the checked-out tag source, so the tagged tree is the one checked:

```bash
node scripts/run-tests.js cli tests/docs-no-legacy.test.js
```

If it fails → STOP. Do not tag.

Run:
```bash
node scripts/create-release-tag.cjs
```

After the tag is pushed, checkout `main` to restore the working branch.

The script is the ONLY way the tag gets created. It reads the version from `cli/package.json`, hard-fails while `cli/package-lock.json` is out of sync (the v0.8.0 lesson: the CI smoke gate fires only after the tag is pushed), hard-fails a stable version whose `## [<version>]` heading is missing from `CHANGELOG.md` (the changelog gate — it names `scripts/changelog-promote.cjs`; a beta is exempt), fetches remote tags, deletes a stale tag of the same name locally and on origin, creates the annotated tag carrying the release notes, and pushes it.

### Division of Labor

`.github/workflows/release.yml` triggers on `push: tags: v*` — the pipeline is **started by** the tag, it does not create it. Nothing runs until the tag is pushed.

| Local (this command) | CI pipeline |
|---|---|
| Version bump (`package.json` + lock) | Build framework (`node scripts/build.js`) |
| Merge to production (stable only) | Run tests + package smoke gate |
| Annotated tag + push | Package the ZIP asset |
| — | Create the GitHub Release (`gh release create`) |
| — | Publish to npm |

DO NOT run `git tag` / `git push origin <tag>` by hand — the script handles stale-tag cleanup that a bare `git tag` does not. DO NOT create the GitHub Release — the pipeline reads the annotated tag's message and creates it.

Monitor at: `https://github.com/brabos-ai/code-addiction/actions`

---

## STEP 8: Completion

**LOAD `add-final-report`.** It owns the seven blocks, the banned phrasings and the self-check. Emit
the report FIRST — the version, the tag and the pipeline URL come after it.

The release itself is the delivery, so fill `What was delivered` with what this version gives users
that the last one did not, and `How it works` with what the pipeline now does on its own: it reads
the annotated tag's message, creates the GitHub Release, and publishes to npm.

`⚠️ Needs your attention` is never empty here. The tag is pushed and the pipeline is running, which is
outside this working tree and cannot be undone by a local command.

Then, after the seven blocks, state:

- The release type, `stable` or `beta`, and the version.
- The tag, and which branch it points at — `production` for stable, `main` for beta.
- Whether STEP 5 merged to production, or was skipped because the release is beta.
- The pipeline URL, and that nothing is released until it goes green.

---

## Rules

ALWAYS:
- Fetch tags from remote before reading (`git fetch --tags`) — without this, remote tags are invisible
- Bump the version with `npm version` in `cli/` so `package-lock.json` stays in sync
- Use annotated tags with release notes as tag message — pipeline extracts them for the GitHub Release
- Generate the notes from the promoted `CHANGELOG.md` section for a stable release and from the commits for a beta; the file diff and the deliveries enrich both
- Write release notes from the user's perspective (what changed, not which files)
- Treat provider dirs as generated — exclude from individual listing

NEVER:
- Tag a stable release from `main` — the tag must point at the production merge
- Hand-edit the version field in `cli/package.json` — leaves `package-lock.json` stale
- Create or push the tag with `git tag` — use `node scripts/create-release-tag.cjs`
- Run `node scripts/build.js` — pipeline's job
- Commit generated provider files (`framwork/.claude/`, `.antigravity/`, etc.)
- Merge to production for beta releases — beta tags come from main
- Create a second changelog file — `CHANGELOG.md` is the one, and STEP 4 promotes it
- Call `gh release create` — pipeline handles release creation
