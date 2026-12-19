import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {
  stripHtmlComments,
  extractSlots,
  resolveResourcePaths,
  lintResourcePaths,
  collectLintableSources,
  assertNoLintableSources,
  SHIPPED_SOURCE_ALLOWLIST,
  LINTABLE_EXTENSIONS,
  copyDirRecursive,
  _resetLintCache,
  TRANSFORMERS,
  METADATA,
  buildAgents,
  readMap,
  splitFrontmatter,
  AGENT_DIALECTS,
} = require('../../scripts/build.js');

// ---------------------------------------------------------------------------
// stripHtmlComments
// ---------------------------------------------------------------------------

describe('stripHtmlComments', () => {
  it('removes a single-line comment', () => {
    expect(stripHtmlComments('before <!-- comment --> after'))
      .toBe('before  after');
  });

  it('removes a multi-line comment', () => {
    const input = 'before\n<!-- multi\nline\ncomment -->\nafter';
    expect(stripHtmlComments(input)).toBe('before\n\nafter');
  });

  it('removes multiple comments', () => {
    const input = '<!-- a -->hello<!-- b -->world<!-- c -->';
    expect(stripHtmlComments(input)).toBe('helloworld');
  });

  it('removes AUTO-GENERATED header', () => {
    const input = '<!-- AUTO-GENERATED - DO NOT EDIT. Source: framwork/.codeadd/commands/add.md -->\nContent';
    expect(stripHtmlComments(input)).toBe('Content');
  });

  it('does not let between-marker feature content survive the build', () => {
    const src = ['# Title', '<!-- feature:tdd:step -->', 'injected content', '<!-- /feature:tdd:step -->'].join('\n');
    expect(() => extractSlots(src, 'fixture.md', 'command', () => '')).toThrow(/fixture\.md:\d+/);
    expect(() => extractSlots(src, 'fixture.md', 'command', () => '')).toThrow(/feature:tdd:step/);
    expect(stripHtmlComments('<!-- feature:tdd:step --><!-- /feature:tdd:step -->')).toBe('');
  });

  it('collapses triple+ newlines to double', () => {
    const input = 'a\n\n\n\n\nb';
    expect(stripHtmlComments(input)).toBe('a\n\nb');
  });

  it('trims leading and trailing whitespace', () => {
    expect(stripHtmlComments('  \n\ncontent\n\n  ')).toBe('content');
  });

  it('preserves markdown code blocks with angle brackets', () => {
    const input = 'text\n```html\n<div>not a comment</div>\n```\nmore';
    expect(stripHtmlComments(input)).toBe(input);
  });

  it('returns empty string for comment-only content', () => {
    expect(stripHtmlComments('<!-- only comment -->')).toBe('');
  });

  it('strips feature:, plugin:, and dev-note comments uniformly (no marker survives the build)', () => {
    const input = [
      'a',
      '<!-- feature:tdd:gate -->',
      '<!-- /feature:tdd:gate -->',
      '<!-- plugin:gitnexus:graph-map -->',
      '<!-- /plugin:gitnexus:graph-map -->',
      '<!-- internal dev note -->',
      'b',
    ].join('\n');
    const out = stripHtmlComments(input);
    expect(out).not.toContain('<!--');
    expect(out).not.toContain('feature:tdd:gate');
    expect(out).not.toContain('plugin:gitnexus:graph-map');
    expect(out).not.toContain('internal dev note');
    expect(out).toBe('a\n\nb');
  });

  it('drops an unclosed comment opener so none remains in the output', () => {
    const out = stripHtmlComments('before <!-- unclosed');
    expect(out).not.toContain('<!--');
    expect(out).toBe('before  unclosed');
  });
});

// ---------------------------------------------------------------------------
// METADATA generators
// ---------------------------------------------------------------------------

describe('METADATA', () => {
  describe('mdFrontmatter', () => {
    it('generates command frontmatter (no name)', () => {
      const result = METADATA.mdFrontmatter({ name: 'add', description: 'Gateway', skillFormat: false });
      expect(result).toBe('---\ndescription: Gateway\n---\n\n');
    });

    it('generates skill frontmatter (with name)', () => {
      const result = METADATA.mdFrontmatter({ name: 'add', description: 'Gateway', skillFormat: true });
      expect(result).toBe('---\nname: add\ndescription: Gateway\n---\n\n');
    });

    it('adds disable-model-invocation to a user-only command', () => {
      const result = METADATA.mdFrontmatter({ name: 'add-done', description: 'Merge', skillFormat: false, userOnly: true });
      expect(result).toBe('---\ndescription: Merge\ndisable-model-invocation: true\n---\n\n');
    });

    it('never adds disable-model-invocation to a skill-format command', () => {
      const result = METADATA.mdFrontmatter({ name: 'add-done', description: 'Merge', skillFormat: true, userOnly: true });
      expect(result).toBe('---\nname: add-done\ndescription: Merge\n---\n\n');
    });
  });
});

// ---------------------------------------------------------------------------
// TRANSFORMERS
// ---------------------------------------------------------------------------

describe('TRANSFORMERS', () => {
  describe('md', () => {
    it('adds frontmatter with description', () => {
      const result = TRANSFORMERS.md('# Hello', { name: 'add.example', description: 'Test cmd', skillFormat: false });
      expect(result).toBe('---\ndescription: Test cmd\n---\n\n# Hello');
    });

    it('adds skill frontmatter when skillFormat is true', () => {
      const result = TRANSFORMERS.md('# Hello', { name: 'add.example', description: 'Test cmd', skillFormat: true });
      expect(result).toBe('---\nname: add.example\ndescription: Test cmd\n---\n\n# Hello');
    });
  });
});

// ---------------------------------------------------------------------------
// Integration: full pipeline on a realistic command
// ---------------------------------------------------------------------------

describe('full pipeline', () => {
  it('strips all comments (dev-notes + injection markers), then transforms to MD', () => {
    const source = [
      '<!-- AUTO-GENERATED - DO NOT EDIT -->',
      '# Add Plan',
      '',
      '<!-- feature:tdd:step-list -->',
      '<!-- /feature:tdd:step-list -->',
      '',
      'Plan your features.',
      '',
      '<!-- internal note -->',
    ].join('\n');

    const cleaned = stripHtmlComments(source);
    expect(cleaned).not.toContain('AUTO-GENERATED');
    expect(cleaned).not.toContain('internal note');
    expect(cleaned).not.toContain('<!--'); // no marker survives the build
    expect(cleaned).toContain('# Add Plan');
    expect(cleaned).toContain('Plan your features.');

    const md = TRANSFORMERS.md(cleaned, { name: 'add-plan', description: 'Planning', skillFormat: false });
    expect(md).toContain('---\ndescription: Planning\n---');
    expect(md).toContain('# Add Plan');
    expect(md).not.toContain('<!--');
    expect(md).not.toContain('AUTO-GENERATED');
  });

  it('strips comments then transforms to MD', () => {
    const source = '<!-- AUTO-GENERATED -->\n# Hello\n\n<!-- comment -->\nWorld';
    const cleaned = stripHtmlComments(source);
    const md = TRANSFORMERS.md(cleaned, { name: 'add', description: 'Gateway', skillFormat: false });

    expect(md).toContain('---\ndescription: Gateway\n---');
    expect(md).toContain('# Hello');
    expect(md).toContain('World');
    expect(md).not.toContain('<!--');
  });
});

// ---------------------------------------------------------------------------
// provider-map.json: capabilities field validation
// ---------------------------------------------------------------------------

describe('provider-map.json capabilities', () => {
  const mapPath = path.resolve(import.meta.dirname, '..', '..', 'framwork', 'provider-map.json');
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));

  it('every provider has a capabilities object', () => {
    for (const [key, p] of Object.entries(map.providers)) {
      expect(p, `provider ${key} missing capabilities`).toHaveProperty('capabilities');
    }
  });

  it('capabilities has all required fields', () => {
    const requiredFields = ['hooks', 'agentDispatch', 'mcp', 'nativeFormat', 'slashCommands'];
    for (const [key, p] of Object.entries(map.providers)) {
      for (const field of requiredFields) {
        expect(p.capabilities, `provider ${key} missing capabilities.${field}`).toHaveProperty(field);
      }
    }
  });

  it('nativeFormat is a known transformer key', () => {
    const knownFormats = Object.keys(TRANSFORMERS);
    for (const [key, p] of Object.entries(map.providers)) {
      expect(knownFormats, `provider ${key} has unknown format "${p.capabilities.nativeFormat}"`)
        .toContain(p.capabilities.nativeFormat);
    }
  });

  it('all providers use md nativeFormat', () => {
    for (const [key, p] of Object.entries(map.providers)) {
      expect(p.capabilities.nativeFormat, `provider ${key} should be md`).toBe('md');
    }
  });

  it('reduced to the 6 MCP-capable providers', () => {
    expect(Object.keys(map.providers).sort()).toEqual(['antigrav', 'claude', 'codex', 'cursor', 'opencode', 'zcode']);
  });

  it('claude has all capabilities enabled', () => {
    const caps = map.providers.claude.capabilities;
    expect(caps.hooks).toBe(true);
    expect(caps.agentDispatch).toBe(true);
    expect(caps.mcp).toBe(true);
    expect(caps.slashCommands).toBe(true);
  });

  it('claude provider has agents pattern', () => {
    expect(map.providers.claude).toHaveProperty('agents');
    expect(map.providers.claude.agents).toBe('agents/{name}.md');
  });

  it('every agent-capable provider declares an agents pattern, antigrav included', () => {
    for (const key of ['claude', 'cursor', 'opencode', 'codex', 'zcode', 'antigrav']) {
      expect(map.providers[key].agents, `provider ${key} should have an agents pattern`).toBeDefined();
    }
  });

  it('antigrav runs on codex\'s shared .agents tree and builds agents into .antigravity', () => {
    const a = map.providers.antigrav;
    expect(a.dir).toBe('framwork/.agents');
    expect(a.agentsDir).toBe('framwork/.antigravity');
    expect(a.agents).toBe('agents/{name}.md');
    expect(a.capabilities.hooks).toBe(true);
    expect(a.links).toContain('https://antigravity.google/docs/customization-discovery/');
    expect(a.links).toContain('https://antigravity.google/docs/subagents/');
    expect(a.links).not.toContain('https://antigravity.google/docs/rules-workflows');
  });

  it('only claude declares userOnlyCommands, and only the merge and push commands are userOnly', () => {
    for (const [key, p] of Object.entries(map.providers)) {
      expect(p.capabilities.userOnlyCommands === true, `provider ${key}`).toBe(key === 'claude');
    }
    const userOnly = Object.entries(map.commands).filter(([, c]) => c.userOnly === true).map(([n]) => n).sort();
    expect(userOnly).toEqual(['add-done', 'add-pull-request']);
  });

  it('the built claude add-done and add-pull-request keep their invocation for the user', () => {
    const root = path.resolve(import.meta.dirname, '..', '..', 'framwork');
    const claudeDone = path.join(root, '.claude', 'commands', 'add-done.md');
    if (!fs.existsSync(claudeDone)) return; // product build not run in this checkout
    for (const name of ['add-done', 'add-pull-request']) {
      const head = fs.readFileSync(path.join(root, '.claude', 'commands', `${name}.md`), 'utf8').split('\n---\n')[0];
      expect(head, name).toContain('disable-model-invocation: true');
    }
    const plan = fs.readFileSync(path.join(root, '.claude', 'commands', 'add-plan.md'), 'utf8').split('\n---\n')[0];
    expect(plan).not.toContain('disable-model-invocation');
    const cursorDone = fs.readFileSync(path.join(root, '.cursor', 'commands', 'add-done.md'), 'utf8').split('\n---\n')[0];
    expect(cursorDone).not.toContain('disable-model-invocation');
  });

  it('codex agents are emitted outside its shared skills root', () => {
    expect(map.providers.codex.agentsDir).toBe('framwork/.codex');
    expect(map.providers.codex.agents).toBe('agents/{name}.toml');
  });
});

// ---------------------------------------------------------------------------
// provider-map.json: agents section
// ---------------------------------------------------------------------------

describe('provider-map.json agents section', () => {
  const mapPath = path.resolve(import.meta.dirname, '..', '..', 'framwork', 'provider-map.json');
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));

  const expectedAgents = [
    'ux-agent',
    'ux-flow-agent',
    'ux-layout-agent',
    'backend-agent',
    'frontend-agent',
    'reviewer-agent',
    'discovery-agent',
    'architecture-agent',
    'system-design-agent',
    'database-agent',
    'readback-agent',
    'feature-history-agent',
    'git-history-agent',
    'qa-agent',
    'e2e-agent',
    'security-agent',
    'conformance-agent',
    'failure-analysis-agent',
    // 0074: the product-layer plan reviewer (plan 0069, shipped by T3) and the
    // cross-subfeature consistency judge dispatched by /add-plan and /add-build.
    'plan-reviewer-agent',
    'consistency-agent',
  ];

  it('has agents section', () => {
    expect(map).toHaveProperty('agents');
    expect(typeof map.agents).toBe('object');
  });

  it('contains all 22 expected agents', () => {
    const agentNames = Object.keys(map.agents);
    for (const name of expectedAgents) {
      expect(agentNames, `missing agent: ${name}`).toContain(name);
    }
    expect(agentNames).toHaveLength(22);
  });

  it('every agent has a description', () => {
    for (const [name, entry] of Object.entries(map.agents)) {
      expect(entry, `agent ${name} missing description`).toHaveProperty('description');
      expect(entry.description.length, `agent ${name} description is empty`).toBeGreaterThan(0);
    }
  });

  // THE SHIPPED DESCRIPTION IS THIS REGISTRY'S, NOT THE AGENT FILE'S FRONTMATTER.
  // agentStrategy.meta reads `entry.description` and every dialect renders it, so the
  // source frontmatter reaches no provider. That is how test-agent went on advertising
  // "runs them until green" and fix-agent "ONE area" through a whole delivery that
  // replaced both contracts: the F-blocks edited a field the build discards.
  //
  // NARROW ON PURPOSE. 20 of the 22 agents carry a registry description that differs
  // from their source today — older, shorter wording, harmless while the contract
  // behind it has not moved. Reconciling all 22 is its own sweep. What must never
  // drift again is an agent whose CONTRACT was rewritten, so those are pinned here and
  // a name joins the list when its contract changes.
  const CONTRACT_PINNED = ['test-agent', 'fix-agent'];

  it('an agent whose contract was rewritten ships that contract, not the old one', () => {
    for (const name of CONTRACT_PINNED) {
      const src = fs.readFileSync(
        path.resolve(import.meta.dirname, '..', '..', 'framwork', '.codeadd', 'agents', `${name}.md`),
        'utf8',
      );
      const line = /^description:.*$/m.exec(src)[0];
      const frontmatter = line.slice('description:'.length).trim().replace(/^"|"$/g, '');
      expect(
        map.agents[name].description,
        `${name}: provider-map.json is stale against its own source frontmatter`,
      ).toBe(frontmatter);
    }
  });
});

// ---------------------------------------------------------------------------
// Agent source files: frontmatter validation
// ---------------------------------------------------------------------------

describe('agent source files', () => {
  const agentsDir = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.codeadd', 'agents');

  const expectedAgents = [
    'ux-agent',
    'backend-agent',
    'frontend-agent',
    'reviewer-agent',
    'discovery-agent',
    'architecture-agent',
    'system-design-agent',
    'database-agent',
    'readback-agent',
    'feature-history-agent',
    'git-history-agent',
    'qa-agent',
    'e2e-agent',
    'security-agent',
    'conformance-agent',
    'failure-analysis-agent',
  ];

  it('all agent source files exist', () => {
    for (const name of expectedAgents) {
      const filePath = path.join(agentsDir, `${name}.md`);
      expect(fs.existsSync(filePath), `missing agent source: ${name}.md`).toBe(true);
    }
  });

  for (const name of [
    'backend-agent',
    'frontend-agent',
    'reviewer-agent',
    'discovery-agent',
    'architecture-agent',
    'system-design-agent',
    'database-agent',
  ]) {
    describe(`${name}`, () => {
      const filePath = path.join(agentsDir, `${name}.md`);
      const content = fs.readFileSync(filePath, 'utf8');

      it('has YAML frontmatter', () => {
        expect(content).toMatch(/^---\n/);
        expect(content.indexOf('---', 3)).toBeGreaterThan(3);
      });

      it('has name field matching filename', () => {
        const match = content.match(/^name:\s*(.+)$/m);
        expect(match, 'missing name field').not.toBeNull();
        expect(match[1].trim()).toBe(name);
      });

      it('has description field', () => {
        expect(content).toMatch(/^description:\s*.+$/m);
      });

      it('has model field', () => {
        expect(content).toMatch(/^model:\s*(sonnet|opus|haiku|inherit)/m);
      });

      it('has memory: project', () => {
        expect(content).toMatch(/^memory:\s*project$/m);
      });

      it('has "leaf agent" constraint in body', () => {
        expect(content).toContain('do NOT dispatch other agents');
      });
    });
  }

  // ux-agent is the one role-scoped exception (plan 0057): a critique-mode judge
  // that must NOT recall its own prior rationale between runs, so `memory:` is
  // deliberately absent — see ux-flow-agent/ux-layout-agent for the trio's other members.
  describe('ux-agent', () => {
    const filePath = path.join(agentsDir, 'ux-agent.md');
    const content = fs.readFileSync(filePath, 'utf8');

    it('has YAML frontmatter', () => {
      expect(content).toMatch(/^---\n/);
      expect(content.indexOf('---', 3)).toBeGreaterThan(3);
    });

    it('has name field matching filename', () => {
      const match = content.match(/^name:\s*(.+)$/m);
      expect(match, 'missing name field').not.toBeNull();
      expect(match[1].trim()).toBe('ux-agent');
    });

    it('has description field', () => {
      expect(content).toMatch(/^description:\s*.+$/m);
    });

    it('has model field', () => {
      expect(content).toMatch(/^model:\s*(sonnet|opus|haiku|inherit)/m);
    });

    it('has NO memory: line (critique-mode judge, no cross-run recall)', () => {
      expect(content).not.toMatch(/^memory:/m);
    });

    it('has "leaf agent" constraint in body', () => {
      expect(content).toContain('do NOT dispatch other agents');
    });
  });

  // qa-agent is the other role-scoped exception (plan 0059 task 3): a
  // deterministic/forensic judge that reads persisted evidence and never
  // recalls prior-run rationale between dispatches, so `memory:` is
  // deliberately absent — mirrors ux-agent's 0057 removal.
  describe('qa-agent', () => {
    const filePath = path.join(agentsDir, 'qa-agent.md');
    const content = fs.readFileSync(filePath, 'utf8');

    it('has YAML frontmatter', () => {
      expect(content).toMatch(/^---\n/);
      expect(content.indexOf('---', 3)).toBeGreaterThan(3);
    });

    it('has name field matching filename', () => {
      const match = content.match(/^name:\s*(.+)$/m);
      expect(match, 'missing name field').not.toBeNull();
      expect(match[1].trim()).toBe('qa-agent');
    });

    it('has description field', () => {
      expect(content).toMatch(/^description:\s*.+$/m);
    });

    it('has model field', () => {
      expect(content).toMatch(/^model:\s*(sonnet|opus|haiku|inherit)/m);
    });

    it('has NO memory: line (judge reads evidence, no cross-run recall)', () => {
      expect(content).not.toMatch(/^memory:/m);
    });

    it('has "leaf agent" constraint in body', () => {
      expect(content).toContain('do NOT dispatch other agents');
    });
  });

  it('implementation agents have skills preloaded', () => {
    const agentsWithSkills = {
      'ux-agent': ['add--ux-design'],
      'backend-agent': ['add--backend-development', 'add--database-development'],
      'frontend-agent': ['add--frontend-development'],
      'reviewer-agent': ['add--code-review', 'add--security-audit'],
      'discovery-agent': ['add--feature-discovery', 'add--feature-specification'],
      'architecture-agent': ['add--architecture-discovery', 'add--backend-architecture', 'add--frontend-architecture'],
      'database-agent': ['add--database-development'],
    };

    for (const [name, skills] of Object.entries(agentsWithSkills)) {
      const content = fs.readFileSync(path.join(agentsDir, `${name}.md`), 'utf8');
      for (const skill of skills) {
        expect(content, `${name} should reference skill ${skill}`).toContain(skill);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// buildAgents: passthrough transform
// ---------------------------------------------------------------------------

describe('buildAgents', () => {
  const map = readMap();
  const builtDir = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.claude', 'agents');

  /**
   * A map whose providers emit into a throwaway directory.
   *
   * buildResources() resolves output as `ROOT/<provider.dir>/...`, so rewriting
   * `dir` (and `agentsDir`) is enough to redirect every write — no change to
   * build.js needed.
   *
   * This matters beyond tidiness. Calling buildAgents(map) unredirected writes
   * 88 files into the REAL framwork/.claude, .cursor, .opencode and .codex trees
   * while thirteen other test files are reading them in parallel workers. On
   * Windows a reader holding an open handle blocks the writer, and the suite
   * fails with EBUSY on a different random test each run — which reads exactly
   * like a flaky regression and is impossible to bisect. POSIX CI never sees it.
   */
  function redirected() {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'build-agents-')), 'out');
    const providers = {};
    for (const [key, p] of Object.entries(map.providers)) {
      providers[key] = {
        ...p,
        dir: path.relative(path.resolve(import.meta.dirname, '..', '..'), path.join(out, key)),
        ...(p.agentsDir
          ? { agentsDir: path.relative(path.resolve(import.meta.dirname, '..', '..'), path.join(out, `${key}-agents`)) }
          : {}),
      };
    }
    return { ...map, providers };
  }

  it('builds agent files for every agent-capable provider', () => {
    // One agent per registry key × 6 providers (claude, cursor, opencode, codex, zcode, antigrav).
    const count = buildAgents(redirected());
    expect(count).toBe(Object.keys(map.agents).length * 6);
  });

  it('fails loud when a registered agent has no source file', () => {
    // A silently missing agent degrades every named dispatch to a generic
    // subagent with no signal that it happened.
    const base = redirected();
    const bogus = { ...base, agents: { ...base.agents, 'ghost-agent': { description: 'nope' } } };
    expect(() => buildAgents(bogus)).toThrow(/ghost-agent/);
  });

  it('the claude dialect preserves the source frontmatter', () => {
    const builtPath = path.join(builtDir, 'reviewer-agent.md');

    const built = fs.readFileSync(builtPath, 'utf8');

    expect(built).toContain('name: reviewer-agent');
    expect(built).toContain('model: sonnet');
    expect(built).toContain('memory: project');
    // Should NOT have the md transformer's frontmatter wrapper
    expect(built).not.toMatch(/^---\ndescription:/);
  });

  // `sonnet`, `haiku` and `inherit` are Claude model names. On OpenCode, Cursor
  // or Codex they name nothing, and a subagent pinned to one fails to dispatch
  // on a non-Claude session. Without the key each provider uses the session model.
  it('only the claude dialect carries the source model', () => {
    const { fields, blocks, body } = splitFrontmatter(
      '---\nname: probe-agent\ndescription: probe\nmodel: sonnet\n---\n\nBody.\n',
    );
    const meta = { name: 'probe-agent', description: 'probe', readonly: true };
    const render = (provider) => AGENT_DIALECTS[provider]({ fields, blocks }, body, meta);

    expect(render('claude')).toMatch(/^model: sonnet$/m);
    for (const provider of ['opencode', 'cursor', 'codex', 'zcode']) {
      expect(render(provider), provider).not.toMatch(/^model\s*[:=]/m);
    }
    // The fields that stay must survive the removal.
    expect(render('opencode')).toMatch(/^mode: subagent$/m);
    expect(render('opencode')).toMatch(/^  edit: deny$/m);
    expect(render('cursor')).toMatch(/^readonly: true$/m);
    expect(render('codex')).toMatch(/^developer_instructions = /m);
  });

  // ZCode's documented agent keys match Claude's dialect (name, description,
  // tools, disallowedTools, skills) — the one difference is `model`, covered
  // above. This pins the shape itself rather than just the model's absence.
  it('the zcode dialect matches the claude dialect minus model', () => {
    const { fields, blocks, body } = splitFrontmatter(
      '---\nname: probe-agent\ndescription: probe\nmodel: sonnet\ntools: Read, Grep\n---\n\nBody.\n',
    );
    const meta = { name: 'probe-agent', description: 'probe', readonly: true };
    const zcodeHeader = AGENT_DIALECTS.zcode({ fields, blocks }, body, meta);
    const claudeHeader = AGENT_DIALECTS.claude({ fields, blocks }, body, meta);

    expect(zcodeHeader).toBe(claudeHeader.replace('model: sonnet\n', ''));
    expect(zcodeHeader).toMatch(/^disallowedTools: Write, Edit, NotebookEdit$/m);
    expect(zcodeHeader).toMatch(/^tools: Read, Grep$/m);
  });

  it('AGENT_DIALECTS covers exactly the agent-capable providers', () => {
    expect(Object.keys(AGENT_DIALECTS).sort()).toEqual(['antigrav', 'claude', 'codex', 'cursor', 'opencode', 'zcode']);
  });

  it('the antigrav dialect carries name and description only — no tools, model, skills', () => {
    const { fields, blocks, body } = splitFrontmatter(
      '---\nname: probe-agent\ndescription: probe\nmodel: sonnet\ntools: Read, Grep\nskills:\n  - x\nmemory: project\n---\n\nBody.\n',
    );
    const meta = { name: 'probe-agent', description: 'probe', readonly: true };
    expect(AGENT_DIALECTS.antigrav({ fields, blocks }, body, meta))
      .toBe('---\nname: probe-agent\ndescription: probe\n---\n\nBody.\n');
  });

  it('builds one antigrav agent per registry key into framwork/.antigravity, never into the shared .agents tree', () => {
    const root = path.resolve(import.meta.dirname, '..', '..', 'framwork');
    const dir = path.join(root, '.antigravity', 'agents');
    expect(fs.existsSync(dir), 'framwork/.antigravity/agents missing — run node scripts/build.js').toBe(true);
    expect(fs.readdirSync(dir).sort()).toEqual(Object.keys(map.agents).map((n) => `${n}.md`).sort());
    for (const [name, entry] of Object.entries(map.agents)) {
      const out = fs.readFileSync(path.join(dir, `${name}.md`), 'utf8');
      const claude = fs.readFileSync(path.join(root, '.claude', 'agents', `${name}.md`), 'utf8');
      const head = /^---\nname: ([^\n]+)\ndescription: ([^\n]+)\n---\n\n/.exec(out);
      expect(head, `${name}: header is not name+description only`).not.toBeNull();
      expect(head[1]).toBe(name);
      expect(out).not.toMatch(/^(model|tools|skills|memory):/m);
      // Same body as claude's, except the resource base: resolveResourcePaths points
      // antigrav's skill references at .agents/, where its skills install.
      const claudeBody = claude.slice(claude.indexOf('\n---\n', 4) + 6).replace(/^\n/, '').replaceAll('.claude/', '.agents/');
      expect(out.slice(head[0].length), `${name}: body differs from claude`).toBe(claudeBody);
      expect(entry.description.length).toBeGreaterThan(0);
    }
    expect(fs.existsSync(path.join(root, '.agents', 'agents'))).toBe(false);
  });

  it('zcode reuses codex\'s dir, commands and skills patterns byte for byte', () => {
    // zcode never gets its own commands/skills tree — it reads the exact same
    // files codex already writes to framwork/.agents. Only its agent pattern
    // and agentsDir are its own.
    const { zcode, codex } = map.providers;
    expect(zcode.dir).toBe(codex.dir);
    expect(zcode.commands).toBe(codex.commands);
    expect(zcode.skills).toBe(codex.skills);
    expect(zcode.agentsDir).not.toBe(codex.agentsDir);
    expect(zcode.agents).not.toBe(codex.agents);
  });

  it('handles missing agents section gracefully', () => {
    const mapWithoutAgents = redirected();
    delete mapWithoutAgents.agents;
    const count = buildAgents(mapWithoutAgents);
    expect(count).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// resolveResourcePaths: variable resolution per provider
// ---------------------------------------------------------------------------

describe('resolveResourcePaths', () => {
  const claudeProvider = {
    dir: 'framwork/.claude',
    commands: 'commands/{name}.md',
    skills: 'skills/{name}/SKILL.md',
  };
  const cursorProvider = {
    dir: 'framwork/.cursor',
    commands: 'commands/{name}.md',
    skills: 'skills/{name}/SKILL.md',
  };

  it('resolves {{cmd:NAME}} to provider-specific command path', () => {
    expect(resolveResourcePaths('See {{cmd:add-plan}}', claudeProvider))
      .toBe('See .claude/commands/add-plan.md');
    expect(resolveResourcePaths('See {{cmd:add-plan}}', cursorProvider))
      .toBe('See .cursor/commands/add-plan.md');
  });

  it('resolves {{skill:NAME/FILE}} to provider-specific skill path', () => {
    expect(resolveResourcePaths('Read {{skill:add-foo/SKILL.md}}', claudeProvider))
      .toBe('Read .claude/skills/add-foo/SKILL.md');
  });

  it('resolves {{skill:NAME/SUBFILE}} for non-SKILL.md files', () => {
    expect(resolveResourcePaths('Grep {{skill:add--ux-design/design-contract.md}}', claudeProvider))
      .toBe('Grep .claude/skills/add--ux-design/design-contract.md');
  });

  it('resolves {{addpath:X}} to literal .codeadd/X regardless of provider', () => {
    expect(resolveResourcePaths('{{addpath:wiki/domains/backend.md}}', claudeProvider))
      .toBe('.codeadd/wiki/domains/backend.md');
    expect(resolveResourcePaths('{{addpath:wiki/domains/backend.md}}', cursorProvider))
      .toBe('.codeadd/wiki/domains/backend.md');
    expect(resolveResourcePaths('{{addpath:manifest.json}}', claudeProvider))
      .toBe('.codeadd/manifest.json');
  });

  it('resolves multiple variables in one string', () => {
    const input = '{{cmd:add-plan}} loads {{skill:add-foo/SKILL.md}} writes {{addpath:scripts/x.sh}}';
    expect(resolveResourcePaths(input, claudeProvider))
      .toBe('.claude/commands/add-plan.md loads .claude/skills/add-foo/SKILL.md writes .codeadd/scripts/x.sh');
  });

  it('leaves unknown variables intact', () => {
    expect(resolveResourcePaths('value {{unknown:foo}} stays', claudeProvider))
      .toBe('value {{unknown:foo}} stays');
  });

  it('strips framwork/ prefix from provider.dir', () => {
    // provider.dir starts with framwork/ but resolved paths must not include it
    expect(resolveResourcePaths('{{cmd:x}}', claudeProvider)).not.toContain('framwork/');
  });
});

// ---------------------------------------------------------------------------
// lintResourcePaths: warning emission and dedup
// ---------------------------------------------------------------------------

describe('lintResourcePaths', () => {
  let warnSpy;

  beforeEach(() => {
    _resetLintCache();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('warns on raw .codeadd/commands/ reference', () => {
    lintResourcePaths('see .codeadd/commands/add-plan.md', '/fake/file.md');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/raw \.codeadd\/commands\//);
  });

  it('warns on raw .codeadd/skills/ reference', () => {
    lintResourcePaths('see .codeadd/skills/foo/SKILL.md', '/fake/file.md');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/raw \.codeadd\/skills\//);
  });

  it('ignores raw paths inside fenced code blocks', () => {
    const content = [
      '```',
      '.codeadd/skills/foo/SKILL.md',
      '.codeadd/commands/bar.md',
      '```',
      'plain text after',
    ].join('\n');
    lintResourcePaths(content, '/fake/file.md');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not lint the resource-path-convention skill itself', () => {
    lintResourcePaths(
      '.codeadd/commands/x.md and .codeadd/skills/y/z.md',
      '/path/add--resource-path-convention/SKILL.md',
    );
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('dedups: same source path linted multiple times emits warnings only once', () => {
    const content = '.codeadd/skills/foo/SKILL.md';
    lintResourcePaths(content, '/fake/dupe.md');
    lintResourcePaths(content, '/fake/dupe.md');
    lintResourcePaths(content, '/fake/dupe.md');
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('different source paths produce independent warnings', () => {
    lintResourcePaths('.codeadd/skills/a.md', '/fake/a.md');
    lintResourcePaths('.codeadd/skills/b.md', '/fake/b.md');
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('emits both warnings if a line has both raw patterns', () => {
    lintResourcePaths('.codeadd/commands/x.md and .codeadd/skills/y/z.md', '/fake/multi.md');
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// copyDirRecursive: provider-aware sibling transformation
// ---------------------------------------------------------------------------

describe('copyDirRecursive', () => {
  let tmpRoot;
  let src;
  let dest;

  const provider = {
    dir: 'framwork/.claude',
    commands: 'commands/{name}.md',
    skills: 'skills/{name}/SKILL.md',
  };

  beforeEach(() => {
    _resetLintCache();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'build-test-'));
    src = path.join(tmpRoot, 'src');
    dest = path.join(tmpRoot, 'dest');
    fs.mkdirSync(src, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('without provider: copies markdown verbatim (variables preserved)', () => {
    fs.writeFileSync(path.join(src, 'note.md'), 'Read {{skill:add-foo/SKILL.md}} now');
    copyDirRecursive(src, dest);
    const out = fs.readFileSync(path.join(dest, 'note.md'), 'utf8');
    expect(out).toBe('Read {{skill:add-foo/SKILL.md}} now');
  });

  it('with provider: resolves {{skill:}} in .md files', () => {
    fs.writeFileSync(path.join(src, 'note.md'), 'Read {{skill:add-foo/SKILL.md}}');
    copyDirRecursive(src, dest, provider);
    const out = fs.readFileSync(path.join(dest, 'note.md'), 'utf8');
    expect(out).toBe('Read .claude/skills/add-foo/SKILL.md');
  });

  it('with provider: resolves {{addpath:}} to literal .codeadd/X', () => {
    fs.writeFileSync(path.join(src, 'note.md'), 'Write {{addpath:wiki/domains/backend.md}}');
    copyDirRecursive(src, dest, provider);
    const out = fs.readFileSync(path.join(dest, 'note.md'), 'utf8');
    expect(out).toBe('Write .codeadd/wiki/domains/backend.md');
  });

  it('with provider: copies non-md files verbatim (no transformation)', () => {
    const jsonContent = '{"placeholder": "{{skill:do-not-touch/x.md}}"}';
    fs.writeFileSync(path.join(src, 'data.json'), jsonContent);
    copyDirRecursive(src, dest, provider);
    expect(fs.readFileSync(path.join(dest, 'data.json'), 'utf8')).toBe(jsonContent);
  });

  it('recurses into subdirectories propagating provider', () => {
    const sub = path.join(src, 'sub');
    fs.mkdirSync(sub);
    fs.writeFileSync(path.join(sub, 'nested.md'), '{{cmd:add-plan}}');
    copyDirRecursive(src, dest, provider);
    const out = fs.readFileSync(path.join(dest, 'sub', 'nested.md'), 'utf8');
    expect(out).toBe('.claude/commands/add-plan.md');
  });

  it('returns the count of files copied', () => {
    fs.writeFileSync(path.join(src, 'a.md'), 'a');
    fs.writeFileSync(path.join(src, 'b.txt'), 'b');
    fs.mkdirSync(path.join(src, 'sub'));
    fs.writeFileSync(path.join(src, 'sub', 'c.md'), 'c');
    expect(copyDirRecursive(src, dest, provider)).toBe(3);
  });

  it('strips HTML comments from .md siblings when provider supplied', () => {
    fs.writeFileSync(path.join(src, 'note.md'), 'before <!-- internal --> after');
    copyDirRecursive(src, dest, provider);
    expect(fs.readFileSync(path.join(dest, 'note.md'), 'utf8')).toBe('before  after');
  });
});

// ---------------------------------------------------------------------------
// Integration: real skill with siblings goes through full sibling pipeline
// ---------------------------------------------------------------------------

describe('skill sibling files integration', () => {
  it('add--architecture-discovery analyzer siblings have {{addpath:}} resolved literally', () => {
    const claudePath = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.claude', 'skills', 'add--architecture-discovery', 'backend-analyzer.md');
    const cursorPath = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.cursor', 'skills', 'add--architecture-discovery', 'backend-analyzer.md');

    const claudeOut = fs.readFileSync(claudePath, 'utf8');
    const cursorOut = fs.readFileSync(cursorPath, 'utf8');

    // {{addpath:}} resolves identically across providers
    expect(claudeOut).toContain('.codeadd/wiki/domains/backend.md');
    expect(cursorOut).toContain('.codeadd/wiki/domains/backend.md');

    // No leaked variable placeholders
    expect(claudeOut).not.toContain('{{addpath:');
    expect(cursorOut).not.toContain('{{addpath:');
  });

  it('add--health-check documentation-analyzer has {{skill:}} resolved per provider', () => {
    const claudePath = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.claude', 'skills', 'add--health-check', 'documentation-analyzer.md');
    const cursorPath = path.resolve(import.meta.dirname, '..', '..', 'framwork', '.cursor', 'skills', 'add--health-check', 'documentation-analyzer.md');

    const claudeOut = fs.readFileSync(claudePath, 'utf8');
    const cursorOut = fs.readFileSync(cursorPath, 'utf8');

    expect(claudeOut).toContain('.claude/skills/add--agents-md-style/SKILL.md');
    expect(cursorOut).toContain('.cursor/skills/add--agents-md-style/SKILL.md');

    expect(claudeOut).not.toContain('{{skill:');
    expect(cursorOut).not.toContain('{{skill:');
  });
});

describe('built add-plan baseline is marker-pair-empty', () => {
  for (const provider of ['claude', 'cursor', 'opencode']) {
    it(`${provider} add-plan has zero baked STEP 9 headings`, () => {
      const file = path.resolve(import.meta.dirname, '..', '..', 'framwork', `.${provider}`, 'commands', 'add-plan.md');
      const text = fs.readFileSync(file, 'utf8');
      const hits = text.match(/## STEP 9: Test-Spec Subagent/g) ?? [];
      expect(hits).toHaveLength(0);
    });
  }
});

// ---------------------------------------------------------------------------
// assertNoLintableSources — shipped-surface source guard
// ---------------------------------------------------------------------------

describe('assertNoLintableSources', () => {
  let tmp;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codeadd-guard-'));
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const writeSkill = (name, file, body = '// x') => {
    const dir = path.join(tmp, 'skills', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), body);
  };

  it('passes when a registered skill ships only prose and data', () => {
    writeSkill('add-demo', 'SKILL.md', '# Demo');
    writeSkill('add-demo', 'evals.json', '{}');
    writeSkill('add-demo', 'conventions.dot', 'digraph {}');
    expect(() => assertNoLintableSources({ skills: { 'add-demo': {} } }, tmp)).not.toThrow();
  });

  it('throws when a registered skill ships a .js file', () => {
    writeSkill('add-demo', 'SKILL.md', '# Demo');
    writeSkill('add-demo', 'render-graphs.js', 'const fs = require("fs");');
    expect(() => assertNoLintableSources({ skills: { 'add-demo': {} } }, tmp))
      .toThrow(/render-graphs\.js/);
  });

  it('ignores an unregistered skill dir — it is never built, so it never ships', () => {
    writeSkill('add-dev-workspace', 'helper.ts', 'export const a = 1;');
    expect(() => assertNoLintableSources({ skills: {} }, tmp)).not.toThrow();
  });

  it('walks nested dirs inside a registered skill', () => {
    const nested = path.join(tmp, 'skills', 'add-demo', 'references', 'deep');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, 'widget.tsx'), 'export default null;');
    expect(() => assertNoLintableSources({ skills: { 'add-demo': {} } }, tmp))
      .toThrow(/widget\.tsx/);
  });

  it('guards the scripts tree, not just skills', () => {
    const dir = path.join(tmp, 'scripts');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'status.sh'), '#!/bin/bash');
    fs.writeFileSync(path.join(dir, 'helper.mjs'), 'export const a = 1;');
    expect(() => assertNoLintableSources({ skills: {} }, tmp)).toThrow(/helper\.mjs/);
  });

  it('reports every offender in one message, sorted', () => {
    writeSkill('add-demo', 'b.js');
    writeSkill('add-demo', 'a.css');
    let message = '';
    try {
      assertNoLintableSources({ skills: { 'add-demo': {} } }, tmp);
    } catch (err) {
      message = err.message;
    }
    expect(message).toMatch(/a\.css/);
    expect(message).toMatch(/b\.js/);
    expect(message.indexOf('a.css')).toBeLessThan(message.indexOf('b.js'));
  });

  it('does not flag .json — contracts.json and injection-points.json ship by design', () => {
    expect(LINTABLE_EXTENSIONS.has('.json')).toBe(false);
    expect(LINTABLE_EXTENSIONS.has('.md')).toBe(false);
    expect(LINTABLE_EXTENSIONS.has('.sh')).toBe(false);
  });

  it('collectLintableSources returns [] for a missing dir', () => {
    expect(collectLintableSources(path.join(tmp, 'nope'))).toEqual([]);
  });

  it('the real shipped tree is clean', () => {
    const root = path.resolve(import.meta.dirname, '..', '..');
    expect(() =>
      assertNoLintableSources(readMap(), path.join(root, 'framwork', '.codeadd')),
    ).not.toThrow();
  });

  // L1.4 — the native shipped runtime is admitted by RULE, not by a list of
  // names: a `.cjs` directly under `.codeadd/scripts/` may ship only when it is
  // built-ins-only. Each of the six legacy backlog modules satisfies the rule on
  // its own merits (node: builtins plus ./backlog-*.cjs siblings), and so will
  // every native entry the migration adds — without ever admitting an installed
  // package, a nested file, or a file outside the scripts directory.
  describe('native .cjs admission is built-ins-only and path-exact (L1.4)', () => {
    const writeScript = (relPath, body = '// x') => {
      const full = path.join(tmp, 'scripts', relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, body);
    };

    const guard = () => assertNoLintableSources({ skills: {} }, tmp);

    it('admits a .cjs directly under scripts/ that requires only node: builtins', () => {
      writeScript('delivered.cjs', "const fs = require('node:fs');\nconst path = require('node:path');\n");
      expect(guard).not.toThrow();
    });

    it('admits a .cjs that requires a ./ sibling .cjs — the native closure', () => {
      writeScript('delivery-index-core.cjs', "const fs = require('node:fs');\n");
      writeScript('delivered.cjs', "const core = require('./delivery-index-core.cjs');\n");
      expect(guard).not.toThrow();
    });

    it('admits a no-import .cjs — built-ins-only holds vacuously', () => {
      writeScript('smoke-test.cjs', '#!/usr/bin/env node\nconsole.log("ok");\n');
      expect(guard).not.toThrow();
    });

    it('rejects a .cjs that requires an installed package', () => {
      writeScript('helper.cjs', "const yaml = require('yaml');\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a bare non-builtin specifier reached through import', () => {
      writeScript('helper.cjs', "import chalk from 'chalk';\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a .cjs that reaches OUT of the scripts dir with ../', () => {
      writeScript('helper.cjs', "const x = require('../shared/core.cjs');\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a .cjs that reaches into a nested sibling directory', () => {
      writeScript('helper.cjs', "const x = require('./nested/core.cjs');\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a relative .js sibling — only .cjs is part of the closure', () => {
      writeScript('helper.cjs', "const x = require('./other.js');\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a dynamic require it cannot verify', () => {
      writeScript('helper.cjs', "const name = 'yaml';\nconst y = require(name);\n");
      expect(guard).toThrow(/helper\.cjs/);
    });

    it('rejects a nested same-basename .cjs lookalike — the rule is one level deep', () => {
      writeScript(path.join('nested', 'backlog-core.cjs'), "const fs = require('node:fs');\n");
      expect(guard).toThrow(/nested[/\\]backlog-core\.cjs/);
    });

    it('rejects a .cjs outside the scripts tree, even when built-ins-only', () => {
      const dir = path.join(tmp, 'templates');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'core.cjs'), "const fs = require('node:fs');\n");
      expect(guard).toThrow(/templates[/\\]core\.cjs/);
    });

    it('rejects .js in the scripts tree — the exception is .cjs-only', () => {
      writeScript('helper.js');
      expect(guard).toThrow(/helper\.js/);
    });

    it('rejects .mjs in the scripts tree — the exception is .cjs-only', () => {
      writeScript('helper.mjs', "import fs from 'node:fs';\n");
      expect(guard).toThrow(/helper\.mjs/);
    });

    it('the exact allowlist carries the one playwright probe, admitted by rationale', () => {
      // Exactly one entry, and it is a SCRIPT path the built-ins-only rule
      // cannot admit: qa-preflight.cjs resolves the PROJECT's optional
      // @playwright/test through require.resolve and createRequire, so its
      // specifier is dynamic by nature. That is the recorded rationale for the
      // hole. Every OTHER shipped .cjs is admitted by the built-ins-only rule,
      // which the real-tree case below proves.
      expect([...SHIPPED_SOURCE_ALLOWLIST]).toEqual(['framwork/.codeadd/scripts/qa-preflight.cjs']);

      for (const p of SHIPPED_SOURCE_ALLOWLIST) {
        expect(p, 'the allowlist admits a runtime .cjs under scripts/').toMatch(/\/scripts\/[A-Za-z0-9._-]+\.cjs$/);
        const source = fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', p), 'utf8');
        // The rationale: the probe's playwright specifier is dynamic, so the
        // built-ins-only rule cannot verify it — hence the allowlist.
        expect(source).toMatch(/require\.resolve\(\s*'@playwright\/test'/);
        expect(source).toMatch(/createRequire\([^)]*\)\(/);
      }
    });

    it('the real shipped tree is clean under the rule', () => {
      const root = path.resolve(import.meta.dirname, '..', '..');
      const codeadd = path.join(root, 'framwork', '.codeadd');
      const scriptsDir = path.join(codeadd, 'scripts');
      expect(collectLintableSources(scriptsDir, [], { scriptsDir })).toEqual([]);
      expect(() => assertNoLintableSources(readMap(), codeadd)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Antigravity commandsDir and featureInjection (0140F — L1.1)
  // -------------------------------------------------------------------------

  describe('provider-map antigrav command-skill split', () => {
    it('enables feature injection for antigrav via commandsDir while keeping codex and zcode uninjected', () => {
      const map = readMap();
      const antigrav = map.providers.antigrav;
      expect(antigrav.featureInjection).toBeUndefined();
      expect(antigrav.commandsDir).toBe('framwork/.antigravity');
      expect(antigrav.dir).toBe('framwork/.agents');
      expect(antigrav.agentsDir).toBe('framwork/.antigravity');
      expect(antigrav.commands).toBe('skills/{name}/SKILL.md');
      expect(antigrav.skills).toBe('skills/{name}/SKILL.md');
      expect(antigrav.agents).toBe('agents/{name}.md');
      expect(antigrav.links).toContain('https://antigravity.google/docs/cli/headless/');
      expect(antigrav.links).toContain('https://antigravity.google/docs/cli/reference/');
      expect(map.providers.codex.featureInjection).toBe(false);
      expect(map.providers.zcode.featureInjection).toBe(false);
    });

    it('emits 15 unbaked command-skills to framwork/.antigravity/skills while keeping framwork/.agents baked', () => {
      const root = path.resolve(import.meta.dirname, '..', '..');
      const map = readMap();
      const cmdNames = Object.keys(map.commands);
      expect(cmdNames).toHaveLength(15);

      const agSkillsDir = path.join(root, 'framwork', '.antigravity', 'skills');
      expect(fs.existsSync(agSkillsDir), 'framwork/.antigravity/skills/ must exist').toBe(true);

      for (const cmd of cmdNames) {
        const agFile = path.join(agSkillsDir, cmd, 'SKILL.md');
        expect(fs.existsSync(agFile), `missing ${agFile}`).toBe(true);
        const agContent = fs.readFileSync(agFile, 'utf8');
        expect(agContent).toMatch(new RegExp(`^---\\nname: ${cmd}\\ndescription: .+\\n---\\n`));
        expect(agContent).not.toContain('.antigravity/skills/');
        expect(agContent).not.toContain('<!-- slot:');

        const agentsFile = path.join(root, 'framwork', '.agents', 'skills', cmd, 'SKILL.md');
        expect(fs.existsSync(agentsFile), `missing ${agentsFile}`).toBe(true);
      }

      // Spot-check agent-mode command: unbaked in .antigravity, baked in .agents
      const agPlan = fs.readFileSync(path.join(agSkillsDir, 'add-plan', 'SKILL.md'), 'utf8');
      const agentsPlan = fs.readFileSync(path.join(root, 'framwork', '.agents', 'skills', 'add-plan', 'SKILL.md'), 'utf8');
      expect(agPlan).toContain('.agents/skills/');
      expect(agPlan.length).toBeLessThan(agentsPlan.length);

      // Antigravity agents keep name + description only (model omitted -> inherit)
      const agAgentsDir = path.join(root, 'framwork', '.antigravity', 'agents');
      const agentFiles = fs.readdirSync(agAgentsDir).filter((f) => f.endsWith('.md'));
      expect(agentFiles).toHaveLength(22);
      for (const f of agentFiles) {
        const content = fs.readFileSync(path.join(agAgentsDir, f), 'utf8');
        const { fields } = splitFrontmatter(content);
        expect(fields.name).toBeTruthy();
        expect(fields.description).toBeTruthy();
        expect(fields.model, `${f} must omit model`).toBeUndefined();
      }
    });
  });
});
