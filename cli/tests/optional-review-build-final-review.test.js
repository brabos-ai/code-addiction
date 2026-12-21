import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withChapters } from './helpers/with-chapters.js';

/**
 * Plan 2026-09-19T122048 — optional review, build final review.
 * Validation Matrix, levels L2 (text contract), L3 (build prompt) and L4
 * (wording sweep). L1 lives in the native scripts/tests/converge-gates.test.cjs.
 *
 * Written RED against the pre-plan tree: /add-done blocks on a missing review,
 * /add-build hands every automatic delivery to /add-review, and nothing in the
 * build reviews the whole diff at once.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const read = (p) => withChapters(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
const cmd = (name) => path.join(CODEADD, 'commands', `${name}.md`);
const skill = (name) => path.join(CODEADD, 'skills', name, 'SKILL.md');

const P = {
  reviewer: path.join(CODEADD, 'agents', 'reviewer-agent.md'),
  discipline: skill('add--review-discipline'),
  mode: skill('add--delivery-mode'),
  ecosystem: skill('add--ecosystem'),
  build: cmd('add-build'),
  done: cmd('add-done'),
  review: cmd('add-review'),
  router: cmd('add-help'),
  qaSetup: cmd('add-qa-setup'),
  qaBuild: path.join(CODEADD, 'fragments', 'qa-pipeline', 'add-build.md'),
};

/** The body of the `## <heading>` section, up to the next H2. */
function section(text, heading) {
  const start = text.indexOf(`\n## ${heading}`);
  expect(start, `section "${heading}" exists`).toBeGreaterThan(-1);
  const next = text.indexOf('\n## ', start + 4);
  return text.slice(start, next === -1 ? undefined : next);
}

/** Every .md file under dir, recursively. */
function mdFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) mdFiles(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

// 1609 on main at 34731b0. Slot wrappers around the 15 injection markers added the rest.
// An absolute cap, not a trend: the guard is "no unexamined growth in the build
// prompt", so every delivery that legitimately adds to add-build.md raises this
// by its own measured delta and says which plan did it.
// 1626 was set by plan 2026-09-19T122048 (the two-round review loop came out and
// nothing went in). 1657 is plan 2026-10-04T185331, which added the
// chat-continuation handoff contract — +31, of which 10 were removed again after
// the accept/decline block was pulled back to its owner in add--final-report
// instead of being copied into five commands.
// 1665 is plan 2026-10-09T114527 (lighter product QA): +9 over the 1656 at its branch start — the
// qa-pipeline.next-command slot (+5), the qa-fix slot moved into STEP add-build.correct (+1), and three
// sentences (+3: the e2e build-only source, the e2e ledger row, the e2e batch commit). The e2e dispatch
// itself stays in the fragment, not in this file.
// 1708 is plan 2026-10-11T124512 (light review loop): +43 over the 1665 at its branch start — the CORRECTION row split and the formatter map in STEP add-build.consume, the gates run and the annex columns in STEP add-build.resolution, and the scope check and the no-round verdict in Final Review, and two lines for the board.deferred-minors slot member. The format map has no other home: it is the build that runs the formatter.
// 1713 is plan 2026-10-12T114425 (build gates aligned with done): +5 over the 1708 — Loop End step 1 runs converge-gates on a simple feature, the same call the epic path already makes.
// 1714 is ticket 0009B (scripts-via-file): +1 over the 1713 — the `- command: /add-pull-request` uses entry the publish row needs.
const BUILD_LINE_BUDGET = 1714;

describe('L2 — text contract', () => {
  it('L2.1 reviewer-agent documents MODE: feature and keeps task as the default', () => {
    const t = read(P.reviewer);
    expect(t).toMatch(/\| `feature` \|/);
    expect(t).toMatch(/## Feature Mode/);
    expect(t).toMatch(/`task` is the default whenever the caller omits/);
  });

  it("L2.2 add--review-discipline owns the build's final review, verbatim grammar included", () => {
    const s = section(read(P.discipline), "The Build's Final Review");
    expect(s).toContain('Final review: passed (after review-NNN)');
    expect(s).toContain('Final review: ruled N (after review-NNN)');
    expect(s).toContain('Final review: blocked N (after review-NNN)');
    expect(s).toContain('Blocker suggestion:');
    expect(s).toMatch(/MODE: feature/);
    expect(s).toMatch(/MODE: owasp/);
    expect(s).toMatch(/one `?@fix-agent`? wave/i);
    expect(s).toMatch(/never[^\n]*`Ruling:`|`Ruling:`[^\n]*never/i);
  });

  it('L2.3 add-done parses REVIEW_SOURCE, accepts skipped and asks before closing out without QA', () => {
    const t = read(P.done);
    expect(t).toContain('REVIEW_SOURCE');
    expect(t).toMatch(/GATE_QA_BASELINE[^\n]*skipped|skipped[^\n]*GATE_QA_BASELINE/);
    expect(t).toMatch(/qa-pipeline[\s\S]{0,600}REVIEW_SOURCE=build|REVIEW_SOURCE=build[\s\S]{0,600}qa-pipeline/);
    expect(t).toMatch(/deciding/);
  });

  it('L2.4 add-done prints GATE_REVIEW_DETAIL for the build verdict and never reads the ledger itself', () => {
    const t = read(P.done);
    expect(t).toMatch(/REVIEW_SOURCE=build[\s\S]{0,400}GATE_REVIEW_DETAIL/);
    expect(t).not.toContain('Review not executed. Run /add-review before /add-done.');
  });

  it('L2.5 add-review has no automatic hand-back and no "LAST gate"', () => {
    const t = read(P.review);
    expect(t).not.toMatch(/### 11\.5/);
    expect(t).not.toMatch(/LAST gate/);
    expect(t).not.toMatch(/third review round/i);
  });

  it('L2.6 add--delivery-mode no longer carries the two-round review loop', () => {
    const t = read(P.mode);
    expect(t).not.toMatch(/Two Rounds/);
    expect(t).not.toMatch(/third review round/i);
    expect(t).not.toMatch(/review-round baseline|Count review rounds/i);
  });
});

describe('L3 — the build prompt', () => {
  it('L3.1 add-build.md is no longer than it was at branch start', () => {
    const lines = read(P.build).split('\n').length - 1;
    expect(lines).toBeLessThanOrEqual(BUILD_LINE_BUDGET);
  });

  it('L3.2 the final review points at add--review-discipline; the loop is gone', () => {
    const t = read(P.build);
    const s = section(t, 'Final Review');
    expect(s).toMatch(/add--review-discipline/);
    expect(t).not.toMatch(/review baseline <NNN>/);
    expect(t).not.toMatch(/continuing to \/add\.review/);
  });

  it('L3.3 Loop End is entered after the final review or a correction run, not from /add-review', () => {
    const s = section(read(P.build), 'Loop End');
    expect(s).not.toMatch(/from `\/add\.review` on an automatic delivery/);
    expect(s).toMatch(/final review/i);
    expect(s).toMatch(/correction/i);
  });

  it('L3.4 Checkpoint step 0 reads REVIEW_SOURCE', () => {
    const s = section(read(P.build), 'The Checkpoint Sequence');
    expect(s).toContain('REVIEW_SOURCE');
  });

  it('L3.4b STEP 17 prints the build verdict and its blocker suggestions before asking', () => {
    const s = section(read(P.build), 'STEP add-build.publish: Publish');
    expect(s).toContain('Final review:');
    expect(s).toContain('Blocker suggestion:');
  });

  it('L3.4c the final-review heading is unnumbered and later steps keep stable IDs', () => {
    const t = read(P.build);
    expect(t).toMatch(/\n## Final Review/);
    for (const id of ['comply', 'integrate', 'mutate-docs', 'log', 'publish', 'complete']) {
      expect(t).toMatch(new RegExp(`\\n## STEP add-build\\.${id}:`));
    }
  });
});

describe('L4 — wording sweep', () => {
  it('L4.1 no product artefact still makes /add-review mandatory or runs review rounds', () => {
    const offenders = [];
    for (const f of mdFiles(CODEADD)) {
      const t = read(f);
      if (/Run \/add\.review before \/add\.done|two review rounds|LAST gate|build ⇄ review|≤ 2 rounds/.test(t)) {
        offenders.push(path.relative(ROOT, f));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("L4.2 add--ecosystem's reviewer-agent row names MODE: feature", () => {
    const row = read(P.ecosystem).split('\n').find((l) => l.startsWith('| reviewer-agent'));
    expect(row).toBeDefined();
    expect(row).toMatch(/MODE: feature/);
  });

  it('L4.3 the router sends a built feature to /add-done and calls /add-review optional', () => {
    const t = read(P.router);
    expect(t).not.toMatch(/Feature implemented, no review[^\n]*\/add-review/);
    expect(t).toMatch(/\/add-review[^\n]*optional|optional[^\n]*\/add-review/i);
  });
});

describe('Plan 0049B — build gates aligned with done', () => {
  it('L2.1 a simple feature runs converge-gates un-scoped at Loop End and closes only on 5/5', () => {
    const loopEnd = section(read(P.build), 'Loop End');
    const step1 = loopEnd.split('\n').find((l) => l.startsWith('1. '));
    expect(step1).toBeDefined();
    const block = loopEnd.slice(loopEnd.indexOf(step1), loopEnd.indexOf('\n2. '));
    expect(block).toMatch(/converge-gates\.cjs \\?"\.codeadd\/docs\/features\/\$\{FEATURE_ID\}\\?"/);
    expect(block).not.toMatch(/converge-gates\.cjs[^\n]*SFxx|EPIC_CURRENT_SF/);
    expect(block).toMatch(/5\/5/);
    expect(block).toMatch(/exit BLOCKED naming each gate that is not `ok`/);
    expect(block).not.toMatch(/^1\. \*\*Not an epic\*\* → go to STEP add-build\.publish\. A simple feature has no checkpoint\.$/m);
  });

  it('L2.2 the test-spec coverage table says Status; the requirements table keeps Covered?', () => {
    const frag = read(path.join(CODEADD, 'fragments', 'tdd-pipeline', 'add-plan.md'));
    const spec = read(skill('add--test-specification'));
    for (const t of [frag, spec]) {
      expect(t).not.toContain('| Covered? |');
      expect(t).toContain('| RF/RN | Test Cases | Status |');
    }
    expect(read(cmd('add-plan'))).toContain('| ID | Requirement | Covered? |');
  });
});
