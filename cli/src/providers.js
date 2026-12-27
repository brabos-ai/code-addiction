import path from 'node:path';

/**
 * Map of AI provider keys to their source (inside zip) and destination paths.
 * Source is relative to the extracted zip root (e.g. framwork/.claude).
 * Destination is relative to the user's project root (cwd).
 * commandsSubdir is the subdirectory within dest that holds command/workflow files
 * eligible for feature injection (null means feature injection not supported).
 * skillsSubdir is the subdirectory within dest that holds skill files
 * (used by plugin-bound skill activation).
 * agentsSubdir is the subdirectory within dest that holds agent definition files
 * eligible for plugin agent-injection (null means the provider has no agents).
 * agentsSrc/agentsDest override src/dest for agent files only. Codex needs this:
 * its skills install to .agents/ while its agents belong at .codex/agents/, so
 * one src/dest pair cannot express both. Absent means agents follow src/dest.
 * agentInjection gates plugin agent-fragment injection. It is deliberately NOT
 * the same flag as agentsSubdir: four providers now receive agent FILES, but
 * only Claude receives plugin agent INJECTION. Extending injection to the rest
 * is a follow-on (brainstorm 002 scopes it out), and Codex agents are TOML —
 * the markdown-anchored injection engine cannot address them at all.
 * globalDest is the destination root relative to the user home dir for a
 * global/user-level install; null means the provider is not offered in global scope.
 */
export const PROVIDERS = {
  claude: {
    label: 'Claude Code',
    hint: '.claude/commands/',
    src: 'framwork/.claude',
    dest: '.claude',
    commandsSubdir: 'commands',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    agentInjection: true,
    globalDest: '.claude',
  },
  codex: {
    label: 'Codex (OpenAI)',
    hint: '.agents/skills/',
    src: 'framwork/.agents',
    dest: '.agents',
    commandsSubdir: null,
    commandsPattern: 'skills/{name}/SKILL.md',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    agentsSrc: 'framwork/.codex',
    agentsDest: '.codex',
    globalDest: '.agents',
  },
  cursor: {
    label: 'Cursor',
    hint: '.cursor/commands/',
    src: 'framwork/.cursor',
    dest: '.cursor',
    commandsSubdir: 'commands',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    globalDest: null,
  },
  antigrav: {
    label: 'Antigravity (Google)',
    hint: '.agents/skills/',
    // Antigravity's native workspace root is .agents/. Like Codex and ZCode it
    // shares .agents/skills/, so one copy sits on disk. Its agents live in
    // framwork/.antigravity and overlay into .agents/ in pass 2 of copyRelease;
    // `exclusiveFiles` decides ownership by the most specific root.
    src: 'framwork/.agents',
    dest: '.agents',
    commandsSubdir: null,
    commandsPattern: 'skills/{name}/SKILL.md',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    agentsSrc: 'framwork/.antigravity',
    agentsDest: '.agents',
    globalDest: null,
  },
  opencode: {
    label: 'OpenCode',
    hint: '.opencode/commands/',
    src: 'framwork/.opencode',
    dest: '.opencode',
    commandsSubdir: 'commands',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    globalDest: '.config/opencode',
  },
  zcode: {
    label: 'ZCode (Z.ai)',
    hint: '.agents/skills/',
    // Reuses codex's src/dest for commands and skills — ZCode reads skills
    // from BOTH .zcode/skills and .agents/skills (merged), so pointing it at
    // the same tree codex already writes means one file on disk instead of
    // two, and no user ever sees a skill listed twice.
    src: 'framwork/.agents',
    dest: '.agents',
    commandsSubdir: null,
    commandsPattern: 'skills/{name}/SKILL.md',
    skillsSubdir: 'skills',
    agentsSubdir: 'agents',
    agentsSrc: 'framwork/.zcode',
    agentsDest: '.zcode',
    globalDest: '.agents',
  },
};

/**
 * Priority-ordered provider keys shown first in the install prompt.
 * Remaining providers are sorted alphabetically after these.
 */
export const PROVIDER_PRIORITY = ['claude', 'codex', 'cursor', 'antigrav', 'opencode', 'zcode'];

/**
 * Resolve selected provider keys to scope-aware { src, dest, ... } pairs.
 * For scope 'global', `dest` is the provider's globalDest (relative to the
 * user home dir). Providers with globalDest === null are dropped in global
 * scope. Keys not present in PROVIDERS are skipped — an install made before a
 * provider was removed may still list it in its manifest; emitting an entry
 * with an undefined `dest`/`src` would crash path.join during install/update.
 * @param {string[]} keys
 * @param {'project'|'global'} [scope]
 * @returns {{ key: string, label: string, src: string, dest: string, commandsSubdir: string | null, skillsSubdir: string | null, agentsSubdir: string | null }[]}
 */
export function resolveSelected(keys, scope = 'project') {
  return keys
    .filter((key) => PROVIDERS[key])
    .map((key) => {
      const p = PROVIDERS[key];
      const dest = scope === 'global' ? p.globalDest : p.dest;
      return { key, ...p, dest };
    })
    .filter((p) => p.dest != null);
}

/**
 * Agent files for a provider live under agentsDest when it overrides dest.
 * @param {{dest: string, agentsDest?: string}} p  a resolveSelected() entry
 * @returns {string}
 */
export function agentDest(p) {
  return p.agentsDest ?? p.dest;
}

/**
 * The directory roots a provider writes into: its `dest` and, when agents live
 * elsewhere, the agent root. Codex, ZCode and Antigravity all own `.agents`, so
 * a shared root appears in each provider's answer. A provider whose agents sit
 * INSIDE its own dest (Antigravity: `.agents/agents`) also owns that nested
 * root — it is what lets `exclusiveFiles` tell its agents from the skills the
 * other providers share.
 * @param {{dest: string, agentsSrc?: string, agentsSubdir?: string|null, agentsDest?: string}} p  a resolveSelected() entry, so `dest` is already the scope's root
 * @returns {string[]}
 */
export function ownedRoots(p) {
  const roots = [p.dest, agentDest(p)];
  if (p.agentsSrc && p.agentsSubdir && agentDest(p) === p.dest) {
    roots.push(path.posix.join(p.dest, p.agentsSubdir));
  }
  return [...new Set(roots)];
}

/**
 * Whether `file` is `root` itself or sits under it. A bare prefix test would
 * match `.claude-extra/` against `.claude`.
 */
function isUnder(file, root) {
  return file === root || file.startsWith(`${root}/`);
}

/**
 * The manifest files a provider removal may delete.
 *
 * MOST-SPECIFIC-ROOT RULE. For each file, take the longest root — among the
 * removed and the remaining providers' roots — that the file sits under. The
 * file is removable only when a removed provider owns that root and no remaining
 * provider does. Deciding by the shallowest root was not enough: once antigrav
 * owned `.agents` and `.agents/agents`, removing it while codex stayed would
 * have kept every `.agents/agents/*.md` forever, because `.agents` is still a
 * kept root. A file under no root at all is never removable.
 *
 * Computable from the manifest alone, with no zip — which is why removal never
 * needs a download.
 *
 * @param {string[]} files  manifest `files`, paths relative to the install root with `/`
 * @param {object[]} removedProviders    resolveSelected() entries
 * @param {object[]} remainingProviders  resolveSelected() entries
 * @returns {string[]}
 */
export function exclusiveFiles(files, removedProviders, remainingProviders) {
  const removedRoots = new Set(removedProviders.flatMap(ownedRoots));
  const keptRoots = new Set(remainingProviders.flatMap(ownedRoots));
  const all = [...removedRoots, ...keptRoots];
  return files.filter((file) => {
    let owner = null;
    for (const root of all) {
      if (isUnder(file, root) && (owner === null || root.length > owner.length)) owner = root;
    }
    return owner !== null && removedRoots.has(owner) && !keptRoots.has(owner);
  });
}

/**
 * Whether a provider supports command-level feature/plugin injection (either
 * via a flat commandsSubdir or a skill-layout commandsPattern).
 * @param {{commandsSubdir?: string|null, commandsPattern?: string|null}} provider
 * @returns {boolean}
 */
export function supportsCommandInjection(provider) {
  return Boolean(provider?.commandsSubdir || provider?.commandsPattern);
}

/**
 * Relative path (inside provider.dest) for a command file, or null if the
 * provider does not support command injection.
 * @param {{commandsSubdir?: string|null, commandsPattern?: string|null}} provider
 * @param {string} name
 * @returns {string|null}
 */
export function commandRelPath(provider, name) {
  if (provider?.commandsPattern) return provider.commandsPattern.replace('{name}', name);
  if (provider?.commandsSubdir) return `${provider.commandsSubdir}/${name}.md`;
  return null;
}

/**
 * Whether a provider supports a user-level/global install.
 * @param {string} key
 * @returns {boolean}
 */
export function globalCapable(key) {
  return Boolean(PROVIDERS[key] && PROVIDERS[key].globalDest != null);
}
