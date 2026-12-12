import { describe, it, expect } from 'vitest';
import { PROVIDERS, PROVIDER_PRIORITY, resolveSelected, globalCapable, agentDest, ownedRoots, exclusiveFiles, supportsCommandInjection, commandRelPath } from '../src/providers.js';

describe('PROVIDERS', () => {
  it('contains exactly the 6 MCP-capable provider keys', () => {
    for (const k of ['claude', 'codex', 'cursor', 'antigrav', 'opencode', 'zcode']) {
      expect(PROVIDERS, `missing provider: ${k}`).toHaveProperty(k);
    }
    expect(Object.keys(PROVIDERS).sort()).toEqual(['antigrav', 'claude', 'codex', 'cursor', 'opencode', 'zcode']);
  });

  it('each provider has src, dest, label, hint', () => {
    for (const [key, p] of Object.entries(PROVIDERS)) {
      expect(p, `provider ${key}`).toMatchObject({
        label: expect.any(String),
        hint: expect.any(String),
        src: expect.stringContaining('framwork/'),
        dest: expect.stringMatching(/^\./),
      });
    }
  });
});

describe('PROVIDER_PRIORITY', () => {
  it('lists claude, codex, cursor, antigrav, opencode, zcode in that order', () => {
    expect(PROVIDER_PRIORITY).toEqual(['claude', 'codex', 'cursor', 'antigrav', 'opencode', 'zcode']);
  });

  it('all priority keys exist in PROVIDERS', () => {
    for (const k of PROVIDER_PRIORITY) {
      expect(PROVIDERS).toHaveProperty(k);
    }
  });
});

describe('resolveSelected', () => {
  it('returns empty array for empty input', () => {
    expect(resolveSelected([])).toEqual([]);
  });

  it('maps claude key correctly', () => {
    const result = resolveSelected(['claude']);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      key: 'claude',
      src: 'framwork/.claude',
      dest: '.claude',
    });
  });

  it('maps multiple keys', () => {
    const result = resolveSelected(['claude', 'cursor']);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.key)).toEqual(['claude', 'cursor']);
  });

  it('skips keys not in PROVIDERS (removed providers in an old manifest)', () => {
    // An install made before provider reduction may list dropped providers.
    // resolveSelected MUST drop them, not emit entries with undefined dest/src
    // (which would crash path.join during update/install).
    const result = resolveSelected(['claude', 'kilocode', 'gemini', 'cursor']);
    expect(result.map((r) => r.key)).toEqual(['claude', 'cursor']);
    for (const r of result) {
      expect(typeof r.dest).toBe('string');
      expect(typeof r.src).toBe('string');
    }
  });
});

describe('globalDest', () => {
  it('maps each provider to its documented global destination root', () => {
    expect(PROVIDERS.claude.globalDest).toBe('.claude');
    expect(PROVIDERS.codex.globalDest).toBe('.agents');
    expect(PROVIDERS.cursor.globalDest).toBeNull();
    expect(PROVIDERS.antigrav.globalDest).toBeNull();
    expect(PROVIDERS.opencode.globalDest).toBe('.config/opencode');
    expect(PROVIDERS.zcode.globalDest).toBe('.agents');
  });
});

describe('zcode', () => {
  it('reuses codex\'s src/dest for commands and skills, and has its own agents dest', () => {
    expect(PROVIDERS.zcode.src).toBe(PROVIDERS.codex.src);
    expect(PROVIDERS.zcode.dest).toBe(PROVIDERS.codex.dest);
    expect(PROVIDERS.zcode.commandsSubdir).toBeNull();
    expect(PROVIDERS.zcode.skillsSubdir).toBe('skills');
    expect(PROVIDERS.zcode.agentsSrc).toBe('framwork/.zcode');
    expect(PROVIDERS.zcode.agentsDest).toBe('.zcode');
    expect(agentDest(resolveSelected(['zcode'])[0])).toBe('.zcode');
  });

  it('installing codex and zcode together writes to exactly one commands/skills destination', () => {
    const result = resolveSelected(['codex', 'zcode']);
    expect(result.map((r) => r.dest)).toEqual(['.agents', '.agents']);
    expect(result.map((r) => r.src)).toEqual(['framwork/.agents', 'framwork/.agents']);
  });
});

describe('resolveSelected (scope-aware)', () => {
  it('defaults to project scope (unchanged behavior)', () => {
    const result = resolveSelected(['claude', 'opencode']);
    expect(result.map((r) => r.dest)).toEqual(['.claude', '.opencode']);
  });

  it('returns global dests for scope "global"', () => {
    const result = resolveSelected(['claude', 'opencode'], 'global');
    expect(result.map((r) => r.key)).toEqual(['claude', 'opencode']);
    expect(result.map((r) => r.dest)).toEqual(['.claude', '.config/opencode']);
  });

  it('drops providers without a global dest in global scope', () => {
    expect(resolveSelected(['cursor'], 'global')).toEqual([]);
    expect(resolveSelected(['antigrav'], 'global')).toEqual([]);
    const mixed = resolveSelected(['claude', 'cursor', 'antigrav', 'codex'], 'global');
    expect(mixed.map((r) => r.key)).toEqual(['claude', 'codex']);
  });
});

describe('globalCapable', () => {
  it('is true only for providers with a global dest', () => {
    expect(globalCapable('claude')).toBe(true);
    expect(globalCapable('codex')).toBe(true);
    expect(globalCapable('opencode')).toBe(true);
    expect(globalCapable('zcode')).toBe(true);
    expect(globalCapable('cursor')).toBe(false);
    expect(globalCapable('antigrav')).toBe(false);
  });

  it('is false for unknown keys', () => {
    expect(globalCapable('nope')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ownedRoots / exclusiveFiles — which files a provider removal may delete (L1.1)
// ---------------------------------------------------------------------------
describe('ownedRoots', () => {
  it('returns dest and the agent root, without repeating a shared one', () => {
    expect(ownedRoots(resolveSelected(['claude'])[0])).toEqual(['.claude']);
    expect(ownedRoots(resolveSelected(['codex'])[0])).toEqual(['.agents', '.codex']);
    expect(ownedRoots(resolveSelected(['zcode'])[0])).toEqual(['.agents', '.zcode']);
  });

  it('uses the scope-resolved dest in global scope', () => {
    expect(ownedRoots(resolveSelected(['opencode'], 'global')[0])).toEqual(['.config/opencode']);
  });

  it('antigrav owns .agents and, inside it, .agents/agents — its agents share the root', () => {
    expect(ownedRoots(resolveSelected(['antigrav'])[0])).toEqual(['.agents', '.agents/agents']);
  });
});

describe('antigrav on the native .agents root (L2.1)', () => {
  it('resolves to the shared skills tree and its own agents source', () => {
    const [a] = resolveSelected(['antigrav']);
    expect(a.hint).toBe('.agents/skills/');
    expect(a.src).toBe('framwork/.agents');
    expect(a.dest).toBe('.agents');
    expect(a.agentsSubdir).toBe('agents');
    expect(a.agentsSrc).toBe('framwork/.antigravity');
    expect(a.agentsDest).toBe('.agents');
    expect(a.commandsSubdir).toBeNull();
    expect(a.commandsPattern).toBe('skills/{name}/SKILL.md');
    expect(a.globalDest).toBeNull();
    expect(a.agentInjection).toBeUndefined();
  });

  it('supportsCommandInjection and commandRelPath cover all 6 providers (0140F — L2.1)', () => {
    for (const k of ['claude', 'cursor', 'antigrav', 'opencode']) {
      expect(supportsCommandInjection(PROVIDERS[k]), `${k} should support command injection`).toBe(true);
    }
    for (const k of ['codex', 'zcode']) {
      expect(supportsCommandInjection(PROVIDERS[k]), `${k} should not support command injection`).toBe(false);
    }
    expect(commandRelPath(PROVIDERS.claude, 'add-plan')).toBe('commands/add-plan.md');
    expect(commandRelPath(PROVIDERS.cursor, 'add-plan')).toBe('commands/add-plan.md');
    expect(commandRelPath(PROVIDERS.opencode, 'add-plan')).toBe('commands/add-plan.md');
    expect(commandRelPath(PROVIDERS.antigrav, 'add-plan')).toBe('skills/add-plan/SKILL.md');
    expect(commandRelPath(PROVIDERS.codex, 'add-plan')).toBeNull();
    expect(commandRelPath(PROVIDERS.zcode, 'add-plan')).toBeNull();
  });

  // Snapshot of `main` — a change here is a change to another provider's install.
  it('leaves every other provider entry exactly as it was on main', () => {
    const { antigrav: _a, ...others } = PROVIDERS;
    expect(others).toEqual({
      claude: { label: 'Claude Code', hint: '.claude/commands/', src: 'framwork/.claude', dest: '.claude', commandsSubdir: 'commands', skillsSubdir: 'skills', agentsSubdir: 'agents', agentInjection: true, globalDest: '.claude' },
      codex: { label: 'Codex (OpenAI)', hint: '.agents/skills/', src: 'framwork/.agents', dest: '.agents', commandsSubdir: null, skillsSubdir: 'skills', agentsSubdir: 'agents', agentsSrc: 'framwork/.codex', agentsDest: '.codex', globalDest: '.agents' },
      cursor: { label: 'Cursor', hint: '.cursor/commands/', src: 'framwork/.cursor', dest: '.cursor', commandsSubdir: 'commands', skillsSubdir: 'skills', agentsSubdir: 'agents', globalDest: null },
      opencode: { label: 'OpenCode', hint: '.opencode/commands/', src: 'framwork/.opencode', dest: '.opencode', commandsSubdir: 'commands', skillsSubdir: 'skills', agentsSubdir: 'agents', globalDest: '.config/opencode' },
      zcode: { label: 'ZCode (Z.ai)', hint: '.agents/skills/', src: 'framwork/.agents', dest: '.agents', commandsSubdir: null, skillsSubdir: 'skills', agentsSubdir: 'agents', agentsSrc: 'framwork/.zcode', agentsDest: '.zcode', globalDest: '.agents' },
    });
  });
});

describe('exclusiveFiles (L1.1)', () => {
  const files = [
    '.codeadd/core.md',
    '.claude/commands/a.md',
    '.agents/skills/x/SKILL.md',
    '.codex/agents/a.toml',
    '.zcode/agents/a.md',
    '.cursor/commands/a.md',
    '.cursor/skills/x/SKILL.md',
    '.opencode/commands/a.md',
    '.config/opencode/commands/a.md',
  ];
  const sel = (keys, scope) => resolveSelected(keys, scope);

  it('removing codex with zcode remaining returns .codex/** and not the shared .agents/**', () => {
    expect(exclusiveFiles(files, sel(['codex']), sel(['claude', 'zcode']))).toEqual(['.codex/agents/a.toml']);
  });

  it('removing zcode with codex remaining returns .zcode/** only', () => {
    expect(exclusiveFiles(files, sel(['zcode']), sel(['claude', 'codex']))).toEqual(['.zcode/agents/a.md']);
  });

  it('removing codex with nobody sharing .agents returns .agents/** too', () => {
    expect(exclusiveFiles(files, sel(['codex']), sel(['claude'])).sort()).toEqual([
      '.agents/skills/x/SKILL.md',
      '.codex/agents/a.toml',
    ]);
  });

  it('removing cursor returns every .cursor/** file and nothing else', () => {
    expect(exclusiveFiles(files, sel(['cursor']), sel(['claude']))).toEqual([
      '.cursor/commands/a.md',
      '.cursor/skills/x/SKILL.md',
    ]);
  });

  it('does not match a sibling directory that only shares a name prefix', () => {
    expect(exclusiveFiles(['.claude-extra/a.md', '.claude/a.md'], sel(['claude']), [])).toEqual(['.claude/a.md']);
  });

  it('in global scope removing opencode returns .config/opencode/**, not .opencode/**', () => {
    expect(exclusiveFiles(files, sel(['opencode'], 'global'), sel(['claude'], 'global'))).toEqual([
      '.config/opencode/commands/a.md',
    ]);
  });
});

describe('exclusiveFiles — the most-specific-root rule (L2.4)', () => {
  // codex, zcode and antigrav all own `.agents`; antigrav's agents sit inside it.
  const files = ['.agents/skills/s/SKILL.md', '.agents/agents/a.md', '.codex/agents/c.toml', '.zcode/agents/z.md'];
  const run = (removed, kept) => exclusiveFiles(files, resolveSelected(removed), resolveSelected(kept)).sort();

  it('remove antigrav, keep codex -> only the agents', () => {
    expect(run(['antigrav'], ['codex'])).toEqual(['.agents/agents/a.md']);
  });
  it('remove antigrav, keep zcode -> only the agents', () => {
    expect(run(['antigrav'], ['zcode'])).toEqual(['.agents/agents/a.md']);
  });
  it('remove codex, keep antigrav -> only .codex', () => {
    expect(run(['codex'], ['antigrav'])).toEqual(['.codex/agents/c.toml']);
  });
  it('remove codex and zcode, keep antigrav -> both agent roots, not .agents', () => {
    expect(run(['codex', 'zcode'], ['antigrav'])).toEqual(['.codex/agents/c.toml', '.zcode/agents/z.md']);
  });
  it('remove antigrav, codex and zcode -> all four', () => {
    expect(run(['antigrav', 'codex', 'zcode'], [])).toEqual([...files].sort());
  });
  it('remove codex, keep zcode (no antigrav) -> identical to main', () => {
    expect(run(['codex'], ['zcode'])).toEqual(['.codex/agents/c.toml']);
  });
  it('remove antigrav alone -> everything under .agents', () => {
    expect(run(['antigrav'], [])).toEqual(['.agents/agents/a.md', '.agents/skills/s/SKILL.md']);
  });
});
