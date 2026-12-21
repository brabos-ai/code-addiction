import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { withSchemas } from './helpers/with-chapters.js';

/**
 * Plan 2026-09-12T104012 — Docs Knowledge Graph MCP.
 * The Validation Matrix's document-format half: L1.2, L1.3, and the schema-text
 * levels of L2 and L4 that assert what `add--doc-schemas` and the two authoring
 * commands must say.
 *
 * Every level here was written RED against the pre-plan tree and confirmed
 * failing before its F-block landed. Levels that run a command rather than read
 * a file (the build, the cli suite, the migration over a fixture) live in their
 * own suites or in the ledger — spawning a full build from inside a text suite
 * would make every other level wait on it.
 */

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const SKILLS = path.join(CODEADD, 'skills');

const read = (p) => fs.readFileSync(p, 'utf8');

const DOC_SCHEMAS = read(path.join(SKILLS, 'add--doc-schemas', 'SKILL.md'));
const NEW_FEATURE = withSchemas(read(path.join(SKILLS, 'add--doc-schemas', 'references', 'new-feature.md')));
const HISTORY = read(path.join(SKILLS, 'add--doc-schemas', 'references', 'history.md'));
const FIX = read(path.join(SKILLS, 'add--doc-schemas', 'references', 'fix.md'));

const COMMANDS = path.join(CODEADD, 'commands');
const ADD_NEW = read(path.join(COMMANDS, 'add-new.md'));
// add-new carried the Relations/tags authoring rules inline until
// add--feature-specification became the single writer of about.md, reached from
// both /add-new and /add-brainstorm's offer to continue. A rule left in the
// command would have applied on one entry point and not the other.
const FEATURE_SPEC = read(
  path.join(COMMANDS, '..', 'skills', 'add--feature-specification', 'SKILL.md'),
);
const ADD_HOTFIX = read(path.join(COMMANDS, 'add-hotfix.md'));

/**
 * The closed vocabulary, per design decision 10. `links_to` is the honest label
 * for an edge the migration recovered without knowing its intent; the other
 * three are authored.
 */
const RELATION_TYPES = ['caused_by', 'depends_on', 'part_of', 'links_to'];

describe('F1 — the document format lands in add--doc-schemas', () => {
  it('defines the ## Relations line grammar', () => {
    expect(DOC_SCHEMAS).toMatch(/^## Relations & Observations/m);
    expect(DOC_SCHEMAS).toContain('- <type> [[<id>]]');
  });

  it('declares the closed vocabulary, and nothing outside it', () => {
    const section = DOC_SCHEMAS.slice(
      DOC_SCHEMAS.indexOf('### Relation Types'),
      DOC_SCHEMAS.indexOf('### Observation Lines'),
    );
    expect(section).not.toBe('');
    for (const type of RELATION_TYPES) {
      expect(section).toContain(`\`${type}\``);
    }
    expect(section).toMatch(/closed/i);
  });

  it('defines the ## Observations line grammar', () => {
    expect(DOC_SCHEMAS).toContain('- [<category>] <text>');
    expect(DOC_SCHEMAS).toMatch(/^### Observation Lines/m);
  });

  it('adds tags: to the universal frontmatter and leaves related: alone', () => {
    expect(DOC_SCHEMAS).toMatch(/tags:\s*\[\]/);
    // `related:` stays readable as migration input — design Supersession row 13.
    expect(DOC_SCHEMAS).toContain('related: []');
    expect(read(path.join(SKILLS, 'add--doc-schemas', 'references', 'maintaining.md'))).toMatch(/migration input/i);
  });

  it('introduces no permalink key — id and slug already exist (decision 11)', () => {
    expect(DOC_SCHEMAS).not.toMatch(/permalink/i);
    expect(NEW_FEATURE).not.toMatch(/permalink/i);
    expect(HISTORY).not.toMatch(/permalink/i);
  });

  it('L1.2 — an unresolved ## Relations target FAILS the gate, unlike a {{doc:}} ref', () => {
    const gate = DOC_SCHEMAS.slice(DOC_SCHEMAS.indexOf('## Validation Gate Block'));
    expect(gate).toMatch(/## Relations/);
    // The existing {{doc:}} rule is a WARNING and must stay one.
    expect(gate).toMatch(/Unresolved refs = WARNING/);
    // The new rule is a FAIL, and says so next to the ids it governs.
    expect(gate).toMatch(/Relations[\s\S]{0,400}?FAIL/);
  });

  it('feature carries Relations and Observations in its section list', () => {
    const schema = NEW_FEATURE.slice(
      NEW_FEATURE.indexOf('### feature'),
      NEW_FEATURE.indexOf('### feature-plan'),
    );
    expect(schema).toContain('Relations');
    expect(schema).toContain('Observations');
    expect(schema).toMatch(/tags:/);
  });

  it('the changelog schema carries its relation to the work item it delivered', () => {
    const schema = HISTORY.slice(HISTORY.indexOf('### changelog'));
    expect(schema).toContain('## Relations');
    expect(schema).toContain('part_of');
  });
});

describe('F2 — the hotfix-related schema retires into the about.md', () => {
  it('is no longer an active schema in the category', () => {
    const header = FIX.slice(0, FIX.indexOf('## Shared Notation'));
    expect(header).toMatch(/\*\*Schemas in this category:\*\* `hotfix`\.$/m);
  });

  it('the Schema Index no longer offers it to a command', () => {
    const row = DOC_SCHEMAS.split('\n').find((l) => l.startsWith('| `fix` |'));
    expect(row).toBeTruthy();
    expect(row).toContain('hotfix');
    expect(row).not.toContain('hotfix-related');
  });

  it('the retired schema section is gone from fix.md', () => {
    // It was kept to say where each filled section went. Plan
    // 2026-09-14T145149 deleted it: its claim that `## Impacted Files` "lives
    // now" in the graph index was only ever true while a legacy `related.md`
    // stayed on disk, and that reader is now deleted too. A section describing
    // a mechanism that no longer exists is worse than no section.
    //
    // The measured baseline it carried — 15 of 19 hotfixes with an explained
    // relationship, 18 of 19 with a real file list — moved to that delivery's
    // changelog, so the evidence outlived the section.
    expect(FIX).not.toMatch(/hotfix-related/);
  });

  it('stops any command writing a new related.md', () => {
    // The prohibition moved WITH the section's deletion, and it had to: the
    // retired section carried one, and removing it silently would leave nothing
    // stopping a command from writing `related.md` again.
    //
    // It is asserted where it is load-bearing — in the command that would
    // otherwise write the file — rather than in a schema reference nothing
    // reads at write time. Verified before the section was deleted: add-hotfix
    // already carried both halves.
    const hotfix = fs.readFileSync(path.join(COMMANDS, 'add-hotfix.md'), 'utf8');
    expect(hotfix).toMatch(/DO NOT[\s\S]{0,200}?related\.md/);
    expect(hotfix).toMatch(/never deleted|left on disk|not deleted/i);
  });

  it('hotfix carries Relations, Observations and tags:', () => {
    const about = FIX.slice(FIX.indexOf('### hotfix'));
    expect(about).toContain('Relations');
    expect(about).toContain('Observations');
    expect(about).toMatch(/tags:/);
    expect(about).toContain('caused_by');
  });
});

describe('F3 — the single writer writes relations from what discovery handed over', () => {
  it('L4.8 names the section, the source and the vocabulary it may use', () => {
    expect(FEATURE_SPEC).toContain('## Relations');
    expect(FEATURE_SPEC).toContain('tags:');
    expect(FEATURE_SPEC).toContain('depends_on');
    expect(FEATURE_SPEC).toContain('part_of');
    // The source is the discovery output the CALLER holds and hands over.
    expect(FEATURE_SPEC).toMatch(/past-features\.md|Prior art|RELATED_WORK/);
  });

  it('L4.8 forbids putting the question to the user', () => {
    expect(FEATURE_SPEC).toMatch(/⛔ DO NOT[\s\S]{0,200}?[Aa]sk/);
  });

  it('an epic subfeature about.md is part_of its parent', () => {
    expect(FEATURE_SPEC).toMatch(/part_of \[\[/);
  });

  it('(guard) add-new no longer restates those rules', () => {
    // Two copies would drift, and the drift shows up as two different documents
    // produced from one schema depending on which entry point ran.
    expect(ADD_NEW).not.toMatch(/depends_on \[\[/);
  });
});

describe('F4 — /add-hotfix routes its confirmed set into the about.md', () => {
  it('L4.2 the confirmed set reaches BOTH destinations, and neither loses it', () => {
    const start = ADD_HOTFIX.indexOf('### STEP add-hotfix.confirm-history Present to user');
    const end = ADD_HOTFIX.indexOf('### STEP add-hotfix.escalate-add-investigation');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const synth = ADD_HOTFIX.slice(start, end);
    // Destination one: the about.md's Relations, typed caused_by.
    expect(synth).toContain('## Relations');
    expect(synth).toContain('caused_by');
    // Destination two: the blast radius STEP 9's failure judge reads. Unchanged.
    expect(synth).toMatch(/blast radius/);
    expect(synth).toMatch(/STEP add-hotfix.review/);
  });

  it('the about.md step writes the section from that set', () => {
    const step = ADD_HOTFIX.slice(
      ADD_HOTFIX.indexOf('## STEP add-hotfix.receipt: Write Hotfix about.md'),
      ADD_HOTFIX.indexOf('## STEP add-hotfix.validate:'),
    );
    expect(step).toContain('## Relations');
    expect(step).toContain('caused_by');
    expect(step).toContain('tags:');
  });

  it('nothing writes related.md any more, anywhere in the command', () => {
    // The only surviving mention may be the prohibition itself.
    const writes = ADD_HOTFIX.split('\n').filter(
      (l) => /related\.md/.test(l) && !/DO NOT|never|no longer|retired/i.test(l),
    );
    expect(writes).toEqual([]);
    expect(ADD_HOTFIX).not.toContain('hotfix-related');
  });

  it('the step list and the bodies agree after the removal', () => {
    const listBlock = ADD_HOTFIX.slice(
      ADD_HOTFIX.indexOf('**STEPS IN ORDER:**'),
      ADD_HOTFIX.indexOf('**⛔ ABSOLUTE PROHIBITIONS'),
    );
    const listed = [...listBlock.matchAll(/^STEP ([a-z0-9.-]+):/gm)].map((m) => m[1]);
    const bodies = [...ADD_HOTFIX.matchAll(/^## STEP ([a-z0-9.-]+):/gm)].map((m) => m[1]);
    expect(listed).toEqual(bodies);
    expect(new Set(bodies).size).toBe(bodies.length);
    expect(bodies[0]).toBe('add-hotfix.context');
    expect(bodies.at(-1)).toBe('add-hotfix.complete');
  });
});

describe('F5 — templates/related.md is gone', () => {
  it('L1.3 absent from the source tree', () => {
    expect(fs.existsSync(path.join(CODEADD, 'templates', 'related.md'))).toBe(false);
  });

  it('L1.3 absent from every provider output directory', () => {
    const framwork = path.join(ROOT, 'framwork');
    const strays = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === 'related.md') strays.push(path.relative(ROOT, full));
      }
    };
    walk(framwork);
    expect(strays).toEqual([]);
  });

  it('nothing in the shipped tree references the template', () => {
    const hits = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.md') || entry.name.endsWith('.sh') || entry.name.endsWith('.cjs')) {
          if (read(full).includes('templates/related.md')) hits.push(path.relative(ROOT, full));
        }
      }
    };
    walk(CODEADD);
    expect(hits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// F20 — the discovery step gains a graph step, with a destination in all six
// ---------------------------------------------------------------------------

describe('F20 — add--knowledge-discovery gains the GRAPH step', () => {
  const SKILL = read(path.join(SKILLS, 'add--knowledge-discovery', 'SKILL.md'));

  it('the procedure carries a GRAPH step, right after INDEX', () => {
    expect(SKILL).toMatch(/^### 2\. GRAPH$/m);
    expect(SKILL.indexOf('### 1. INDEX')).toBeLessThan(SKILL.indexOf('### 2. GRAPH'));
    expect(SKILL.indexOf('### 2. GRAPH')).toBeLessThan(SKILL.indexOf('### 3. PRESENCE'));
  });

  it('its step numbering stays contiguous after the insertion', () => {
    const nums = [...SKILL.matchAll(/^### (\d+)\. /gm)].map((m) => Number(m[1]));
    expect(nums).toEqual(Array.from({ length: nums.length }, (_, i) => i + 1));
    expect(SKILL).toMatch(/The 9-Step Procedure/);
  });

  it('every internal step reference points at the renumbered step', () => {
    // FRESHNESS moved from 5 to 6 when GRAPH went in at 2. A pointer left at
    // the old number resolves to the wrong step and nothing would catch it.
    const freshness = [...SKILL.matchAll(/^### (\d+)\. FRESHNESS$/gm)][0][1];
    expect(SKILL).toContain(`STEP ${freshness} (FRESHNESS)`);
    expect(SKILL).not.toContain('STEP 5 (FRESHNESS)');
  });

  it('names the command it runs, and says what comes back', () => {
    const step = SKILL.slice(SKILL.indexOf('### 2. GRAPH'), SKILL.indexOf('### 3. PRESENCE'));
    expect(step).toContain('codeadd mcp --corpus=docs');
    expect(step).toContain('RELATED_WORK');
    expect(step).toMatch(/touched_by/);
    expect(step).toMatch(/search/);
  });

  it('no-ops when the graph is unavailable, like INDEX and PRESENCE do', () => {
    const step = SKILL.slice(SKILL.indexOf('### 2. GRAPH'), SKILL.indexOf('### 3. PRESENCE'));
    expect(step).toMatch(/no-op|absent|unavailable/i);
  });

  it('the uses block declares what the step now names', () => {
    expect(SKILL).toMatch(/- mention: \/add-done/);
  });
});

describe('F20 — all six commands name a destination for the result', () => {
  const SIX = ['add-new', 'add-plan', 'add-hotfix', 'add-brainstorm', 'add-diagnose', 'add-review'];

  it('each loads the skill and names RELATED_WORK', () => {
    for (const name of SIX) {
      const src = read(path.join(COMMANDS, `${name}.md`));
      expect(src, name).toContain('add--knowledge-discovery/SKILL.md');
      expect(src, name).toContain('RELATED_WORK');
    }
  });

  it('the destination each one names is a REAL SLOT in that same file', () => {
    // THE LEVEL THIS REPLACES TESTED THE SENTENCE, NOT THE WIRING.
    // It asked whether a command's prose names a destination. Five of the six
    // named one whose slot did not exist: add-review's dispatch payload,
    // add-plan's bootstrap template, add-diagnose's payload list, add-hotfix's
    // touched_by over files that had not changed yet, and add-new, which never
    // ran the step that produces the value at all. A prose-only level cannot
    // see any of that, so this one reads the destination instead.
    // Plain substrings, deliberately: a regex literal built through a
    // generator is one escaping mistake away from matching nothing at all.
    const SLOTS = {
      // The value must be PRODUCED before it can be routed, which is the one
      // add-new was missing entirely.
      'add-new': ['run its **INDEX step, its GRAPH step', '`RELATED_WORK` destination'],
      // add-plan is checked separately below: its slot must sit INSIDE the
      // bootstrap template, and a file-wide search finds the paragraph that
      // merely explains the slot. That is the same prose-not-wiring mistake
      // this whole level exists to stop making.
      'add-plan': ['travels the same two routes'],
      // The 9.1 anchor named `touched_by`. Plan 2026-09-14T102848 removed every
      // action name from a command, so the anchor now quotes the SLOT — the
      // paths the step runs over — which is what this level is checking anyway.
      'add-hotfix': ['`RELATED_WORK` destination', "over this branch's changed paths"],
      'add-brainstorm': ['## Discovery'],
      'add-diagnose': ['**`RELATED_WORK` (STEP add-diagnose.context)**'],
      'add-review': ['**`RELATED_WORK` from STEP add-review.baseline**'],
    };
    // add-review's wiring SPANS TWO FILES since the QA judgement moved under
    // the qa-pipeline feature. STEP 2.2 produces RELATED_WORK in the base
    // command; STEP 10.1, the slot that consumes it, is in the fragment. The
    // destination is real and reachable with the feature on, which is what the
    // base command's STEP 2.2 now states. Reading the command alone would
    // report this wiring broken — the opposite of what this level is for.
    const EXTRA_SOURCES = {
      'add-review': [path.join(CODEADD, 'fragments', 'qa-pipeline', 'add-review.md')],
    };
    for (const [name, slots] of Object.entries(SLOTS)) {
      const src = [path.join(COMMANDS, `${name}.md`), ...(EXTRA_SOURCES[name] || [])]
        .map((f) => read(f))
        .join('\n');
      for (const slot of slots) {
        expect(src.includes(slot), `${name}: no slot carrying ${slot}`).toBe(true);
      }
    }
  });

  it('add-plan carries the slot INSIDE the bootstrap template, not merely near it', () => {
    // Checked against the fenced block a subagent actually receives. Asserting
    // on the whole file passes on the paragraph that describes the slot, which
    // is how the first draft of this level let the slot be deleted and stayed
    // green.
    const src = read(path.join(COMMANDS, 'add-plan.md'));
    const section = src.slice(src.indexOf('### Subagent Bootstrap'));
    const FENCE = String.fromCharCode(96, 96, 96);
    const open = section.indexOf(FENCE);
    const template = section.slice(open + FENCE.length, section.indexOf(FENCE, open + FENCE.length));
    expect(template).toContain('${TASK_DOCUMENTS}');
    expect(template).toContain('${WIKI_PAGES}');
    expect(template).toContain('${RELATED_WORK}');
  });

  it('add-plan fills its two carry-forwards independently of each other', () => {
    // The GRAPH step is standalone and reads no wiki page, so a WIKI:absent run
    // must still carry RELATED_WORK. Gating one on the other loses it.
    const src = read(path.join(COMMANDS, 'add-plan.md'));
    expect(src).toContain('travels whether or not a wiki exists');
    expect(src).toContain('Filled independently of `${WIKI_PAGES}`');
  });

  it('add-new runs INDEX and GRAPH even when the wiki is absent', () => {
    const src = read(path.join(COMMANDS, 'add-new.md'));
    const gate = src.slice(src.indexOf('IF THE WIKI IS ABSENT:'), src.indexOf('IF THE WIKI IS ABSENT:') + 400);
    expect(gate).toContain('⛔ DO NOT: Skip the INDEX and GRAPH steps');
  });

  it('add-hotfix asks the path-shaped question only where a file list exists', () => {
    const src = read(path.join(COMMANDS, 'add-hotfix.md'));
    const step4 = src.slice(src.indexOf('## STEP add-hotfix.history:'), src.indexOf('## STEP add-hotfix.synthesize:'));
    const step9 = src.slice(src.indexOf('## STEP add-hotfix.review:'), src.indexOf('## STEP add-hotfix.correct:'));
    // THE CONSTRAINT IS REAL; THE ACTION NAME WAS NEVER THE POINT.
    // This asserted "`search` ONLY at this step" and "STEP 9 contains
    // touched_by", which pinned two calls to prove a fact about TIMING. Plan
    // 2026-09-14T102848 removed the pins: a command states its question and
    // add--knowledge-discovery resolves it. The fact under test is unchanged and
    // is now asserted where it lives — in how each step PHRASES its question.
    // STEP 4 runs before the investigation and before the fix, so there is no
    // file list for a path-shaped question to take.
    expect(step4).toMatch(/over WORDS, never over paths/);
    // STEP 9 has the diff in hand, so its question is the path-shaped one.
    expect(step9).toMatch(/phrased over PATHS/);
  });

  it('add-hotfix runs GRAPH at its index step, where the wiki is out of bounds', () => {
    const src = read(path.join(COMMANDS, 'add-hotfix.md'));
    const step4 = src.slice(src.indexOf('## STEP add-hotfix.history:'), src.indexOf('## STEP add-hotfix.synthesize:'));
    expect(step4).toContain('RELATED_WORK');
    expect(step4).toMatch(/INDEX/);
  });

  it('the skill records why the hotfix exemption covers GRAPH too', () => {
    const skill = read(path.join(SKILLS, 'add--knowledge-discovery', 'SKILL.md'));
    const whenNot = skill.slice(skill.indexOf('## When NOT to Use'), skill.indexOf('## The 9-Step'));
    expect(whenNot).toContain('GRAPH');
  });
});

describe('review fixes — the schema says one thing about tags: and part_of', () => {
  it('a field declared mandatory is checked by the gate that enforces mandatory fields', () => {
    const gate = DOC_SCHEMAS.slice(DOC_SCHEMAS.indexOf('## Validation Gate Block'));
    const check1 = gate.slice(gate.indexOf('1. **Frontmatter presence.**'), gate.indexOf('2. **TL;DR'));
    expect(check1).toContain('`tags:`');
  });

  it('part_of names both of the changelog writers, not one', () => {
    const row = DOC_SCHEMAS.split('\n').find((l) => l.startsWith('| `part_of` |'));
    expect(row).toContain('/add-pull-request');
    expect(row).toContain('/add-done');
  });

  it('the Schema Index offers no category file that does not exist', () => {
    const index = DOC_SCHEMAS.slice(
      DOC_SCHEMAS.indexOf('| Category | File | Schemas |'),
      DOC_SCHEMAS.indexOf('**Loading discipline.**'),
    );
    for (const row of index.split('\n')) {
      const match = row.match(/`(references\/[a-z-]+\.md)`/);
      if (!match) continue;
      const target = path.join(SKILLS, 'add--doc-schemas', match[1]);
      expect(fs.existsSync(target), `Schema Index row points at a missing ${match[1]}`).toBe(true);
    }
  });

  it('the tags: pointer names the section that carries the rule', () => {
    const line = NEW_FEATURE.split('\n').find((l) => l.includes('**`tags:`**'));
    expect(line).toContain('Universal Document Requirements');
  });
});
