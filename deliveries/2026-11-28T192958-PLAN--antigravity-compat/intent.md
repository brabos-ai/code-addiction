# antigravity-compat (0083F)

Card: https://app.notion.com/p/426e0000aeae81548877d5915328e862
Priority: Alta
Type: Feature
Refined by: Code Addiction PM. Approved for implementation by Maicon (2026-11-28): "Pega o card, faz essa implementação".
The intent is the card body below. Do not invent extra scope. Open items: none.

## Problema

O Antigravity já aparece como um dos 6 providers do framework, mas a instalação que chega hoje não dá para o Maicon usar o fluxo completo no `agy` com o AI Pro que ele já tem. As skills e os comandos vão para `.agent/skills/` (`cli/src/providers.js:56-64`; `framwork/provider-map.json:30`), um caminho que o Antigravity só aceita por compatibilidade: o caminho nativo é `.agents/`. Os 22 subagentes não são instalados (`agentsSubdir` é nulo em `cli/src/providers.js:62`; `AGENTS.md:168` registra o adiamento). Sem eles, `/add-build`, `/add-review` e `/add-wiki` não têm os especialistas (backend, frontend, reviewer, QA e os demais). A flag de agent-mode "não muda nada" no Antigravity (`framwork/.codeadd/agent-mode/README.md:197`). O MCP de docs é registrado em `.agent/mcp_config.json` (`cli/src/mcp-registration.js:42`), e a dica do GitNexus (`cli/src/plugins.json:22`) não aponta o caminho do Antigravity. O mapa de providers ainda descreve hooks como ausentes, embora o Antigravity já os suporte.

## Objetivo

Quem instala o Code Addiction com o provider Antigravity consegue rodar, no `agy` interativo (no PC ou na VPS, com a assinatura AI Pro), o mesmo fluxo de comando que já usa nos outros providers: `/add-plan`, `/add-build` e `/add-review`, com os subagentes especializados trabalhando, o MCP de docs respondendo e o plugin GitNexus registrável no caminho certo. O caminho instalado é o nativo `.agents/`. O modo de agente acionado por bots (um agente de terceiros chamando o `agy`) fica de fora, pelos termos do Google nos planos de consumidor.

## O que esperamos (visão de produto)

Momento de uso. O Maicon, na VPS ou no PC, abre o `agy` num projeto com o Code Addiction instalado e o provider Antigravity selecionado. Ele dispara `/add-plan`, depois `/add-build` e `/add-review`. Os especialistas (backend, frontend, reviewer, QA e os demais) entram no trabalho, como já acontece no Claude Code, no Cursor e no OpenCode.

Exemplo da saída (dado fictício):

    agy › /add-build 0083F dark-mode-toggle
    Despachados em paralelo:
      • backend-agent  — endpoint PATCH /settings/theme
      • frontend-agent — toggle no header e persistência no store
      • test-agent     — casos do critério de aceite
    Pronto para /add-review

Critério de pronto (verificável).
- Num projeto de teste com o Code Addiction instalado só com o provider Antigravity, o Maicon roda no `agy` interativo, com o AI Pro, um fluxo real de `/add-plan`, `/add-build` e `/add-review`. Os subagentes especializados entram no build e no review. O MCP de docs responde a uma consulta típica de discovery. Se o plugin GitNexus estiver habilitado, a dica de registro aponta o caminho do Antigravity.
- Depois da instalação, o projeto tem skills, comandos (como skills) e os 22 subagentes em `.agents/`. Não aparece pasta `.agent/` escrita pelo instalador.
- O mapa de providers descreve o Antigravity com o caminho nativo, inclusive hooks e o arquivo de MCP.
- O README avisa que prompts em pt-BR podem ter limitação, segundo a ajuda do Google; o aviso fica confirmado ou ajustado no teste de fumaça.

Fora do escopo. O modo de agente via `agy` acionado por bots (Grok Bot ou outro agente de terceiros chamando a CLI). Os termos de consumidor do Google não permitem embrulhar o `agy` com a cota do Pro ou do Ultra (https://antigravity.google/docs/faq/). A injeção da feature agent-mode no Antigravity também fica de fora. A migração geral das skills para `.agents/skills/` nos outros providers fica no card "Skills no padrão Agent Skills (.agents/skills/) + Copilot CLI como provider" (https://app.notion.com/p/417e0000aeae812db2f4efce5626399a). Troca de plano, medição de cota do AI Pro ou do Ultra e o runner headless dos bots também ficam de fora.

## Decisões

1. O Antigravity passa a ser um provider de primeira linha: skills, comandos (instalados como skills) e os 22 subagentes chegam no formato nativo dele.
2. O caminho nativo é `.agents/` (skills, agents, `mcp_config.json`). O instalador deixa de escrever em `.agent/`. Este card cobre só o Antigravity. A migração geral de `.agents/skills/` para os outros providers permanece no outro card.
3. O mapa de providers descreve o Antigravity com precisão (hooks, caminho do MCP e o diretório nativo).
4. O MCP de docs funciona no Antigravity, e a dica de registro do GitNexus aponta o caminho do Antigravity.
5. O modo de agente via `agy` (bots embrulhando a CLI) fica fora do escopo. A injeção da feature agent-mode no Antigravity também fica de fora.
6. A validação é do Maicon, numa sessão interativa com o AI Pro: um teste de fumaça de um fluxo real (plan, build, review) num projeto de teste.
7. O README traz uma nota de que prompts em pt-BR podem ser limitados, segundo a ajuda do Google (https://support.google.com/googleone/answer/16286513?hl=pt-BR). O teste de fumaça confirma ou ajusta essa nota.

## Critérios de aceite

WHEN o Maicon instala o Code Addiction num projeto de teste escolhendo o provider Antigravity,
THEN as skills, os comandos (como skills) e os 22 subagentes aparecem em `.agents/`, e o instalador não escreve a pasta `.agent/`.

WHEN ele abre o `agy` nesse projeto, com a assinatura AI Pro, e roda `/add-plan`, depois `/add-build` e `/add-review`,
THEN cada comando completa o fluxo interativo, e no build e no review entram os subagentes especializados (não só um genérico), produzindo o artefato esperado de cada etapa.

WHEN, no mesmo fluxo, o agente consulta o MCP de docs,
THEN a consulta devolve resultados utilizáveis (título, caminho e trecho), no mesmo espírito dos outros providers.

WHEN o plugin GitNexus está habilitado,
THEN a dica de registro aponta o arquivo de MCP do Antigravity.

WHEN alguém lê o mapa de providers e o README depois da entrega,
THEN o mapa descreve o Antigravity com o caminho nativo, hooks e MCP corretos, e o README menciona a possível limitação de prompts em pt-BR, confirmada ou ajustada no teste de fumaça.

WHEN um bot ou um agente de terceiros precisaria chamar o `agy` com a cota do Pro ou do Ultra,
THEN essa necessidade permanece fora desta entrega.

## Engineer notes (facts checked 2026-11-28 in Google's docs; use them, re-verify if you can)

- Customization discovery (https://antigravity.google/docs/customization-discovery/): workspace `.agents/` holds `rules/*.md`, `skills/<name>/SKILL.md`, `agents/<name>.md` or `agents/<name>/agent.md`, `plugins/<name>/`, `hooks.json`, `mcp_config.json`; plus `AGENTS.md`/`GEMINI.md` at repo root. Legacy `.agent/`, `_agents/`, `_agent/` are still recognized; "Use `.agents/` for new projects". Discovery walks parent folders up to the repo root; skills/agents only one level deep.
- Custom subagents (https://antigravity.google/docs/subagents/): Markdown with YAML frontmatter. Required `name`, `description`. Optional `tools` (string[]; KNOWN ISSUE: an unmapped/misspelled tool name can hang the subagent, so prefer omitting `tools` unless names are certain), `mainAgent` (default true), `subagent` (default true; invoked by the main agent via `invoke_subagent`), `model` (`inherit`|`flash`|`pro`, default inherit), `commandExecutionPolicy`, `mcpServers`, `skills`. Body = system prompt. Global location `~/.gemini/config/agents/`.
- Skills (https://antigravity.google/docs/skills/): `.agents/skills/<name>/SKILL.md`, frontmatter `description` required, `name` optional.
- Headless (https://antigravity.google/docs/cli/headless/): `agy -p "..." --output-format json|stream-json --model <slug> --effort low..max --dangerously-skip-permissions --print-timeout`. Out of scope for this card (bots wrapping agy), mention only if a doc already lists headless per provider.

## Engineer guidance on the main design risk (decide by recommendation, no questions)

- `.agents/` is a SHARED root: codex and zcode already install commands/skills to `.agents/skills/` from `framwork/.agents` (zcode reuses codex's tree on purpose, see the zcode comment in `cli/src/providers.js`, `ownedRoots`/`exclusiveFiles`). Codex agents go to `.codex/agents/` (TOML) and zcode agents to `.zcode/agents/`, so `.agents/agents/` is currently free. Recommended direction: Antigravity reuses the shared `.agents/skills/` tree the same way zcode does (one copy on disk, no duplicated skill listing) ONLY if the content is identical/compatible; otherwise justify a distinct approach. Antigravity agents go to `.agents/agents/` in Antigravity's markdown format (built as its own `agentsDir` source, e.g. `framwork/.antigravity`), and uninstall/update ownership must keep working when codex/zcode/antigrav share `.agents/`.
- Backward compatibility is a hard requirement (consumers: Estanka, My Shopify, TRUNKT, MEET, MAILWARDEN): no change to command names, artifact paths or defaults for claude, codex, cursor, opencode, zcode. Their built output must stay byte-identical except where unavoidable and justified.
- Existing antigrav installs (manifest lists `antigrav` with files under `.agent/`): `codeadd update` must move them to `.agents/` and remove only the files the installer previously wrote under `.agent/` (manifest-owned), never user files; leave `.agent/` itself if anything non-managed remains. Cover with tests.
- MCP registration for antigrav moves to `.agents/mcp_config.json` (same `mcpServers` shape). GitNexus postEnableHint mentions the Antigravity MCP file path.
- provider-map: antigrav hooks capability true (with link), MCP file, native dir; drop the "Antigravity agents deliberately deferred" text in AGENTS.md.
- agent-mode README: keep Antigravity as "no feature injection" (out of scope), but make the text accurate.
- README: provider section updated + pt-BR prompt limitation note.
- Tests: TDD red-green for new tested behavior (provider resolution, build output for antigrav agents, update migration from `.agent/`, MCP path, no `.agent/` written on fresh install).
