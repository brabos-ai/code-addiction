# Agent mode — Antigravity harness (`agy -p`)

This guide covers running installed codeadd commands headless with `agy -p`. Shared rules — the
`result.schema.json` contract, the stop rule, main flows, the `codeadd` CLI, the `agent-mode` feature,
answering stops, 3-layer team orchestration, autonomy levels, and optional Notion tracking — live in
`agent-mode/README.md` (`../README.md`).

## 1. Google terms compliance (effective 2026-12-01)

Under Google's updated Antigravity terms (2026-12-01), running unmodified `agy` as a tool or subagent
from another harness — including headless `agy -p` — is permitted under AI Pro or AI Ultra
subscriptions, subject to these rules:

- Run only the **unmodified `agy` binary**, via `-p` or ACP.
- **Never extract or use an OAuth token outside the `agy` runner.**
- **One person per account.**
- Authenticate via **AI Pro or AI Ultra plan login** (`agy login`) on the VPS — never `GEMINI_API_KEY`.

## 2. Call a command

`agy -p` accepts a **file path** directly in `--json-schema` (unlike Claude Code, which requires raw
JSON text). Slash/skill expansion is enabled by default in print mode.

```bash
agy -p "/add-plan add a dark mode toggle" --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-pro-orchestrator-neon \
  --settings '{"orchestrator":{"planner":"gemini-4-neon-high","executor":"gemini-4-hydrogen-high"}}'
```

Stdout is one JSON envelope. Read `.conversation_id` and `.structured_output` from it. Read `status`
from `.structured_output`: `done`, `stopped`, `needs-approval` or `failed`. `needs_approval` repeats
the same fact as a boolean.

To fail a step on anything other than `done`, save the envelope and stderr to files and check both the
structured output and stderr (section 4):

```bash
agy -p "<command>" --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-4-neon-high > out.json 2> err.log
jq -e '.structured_output.status == "done"' out.json > /dev/null
```

## 3. Resume a stopped run

A run that ends with `status: needs-approval` is waiting for an answer. Take `.conversation_id` from
the envelope and continue in the same conversation:

```bash
agy -p "<your answer>" --conversation <conversation_id> --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json \
  --model gemini-4-neon-high
```

- `reason` says what the run asks. `next_step` carries the question or the next command.
- Pass `--json-schema` again on every call. The flag applies to one call, not the whole conversation.

Rules for a bot, every time:

- Always resume with `--conversation <conversation_id>`, where `<conversation_id>` is the
  `.conversation_id` of the envelope the run returned.
- Never use `-c` or `--continue`. They pick the most recent conversation in the directory, which can
  be another bot's.
- Never guess the latest conversation file or session ID.
- Always run each agent in its own git worktree. `build-setup.cjs --worktree` carries `.codeadd/` and
  `.agents/` into the new worktree; a worktree made by hand needs `.codeadd/` and `.agents/` copied, or
  `npx codeadd install --providers antigrav` run in it.
- Never switch branches in a checkout that other agents share.

## 4. Permissions and headless verification

Pre-authorize the permissions a headless flow needs in `~/.gemini/antigravity-cli/settings.json`
before running the bot. Grant only what the command needs — for example, scoped file edits
(`--mode accept-edits`), write access to `.agents/skills/` (for `/add-qa-setup`), and `node` / `git`
commands under `.codeadd/scripts/`.

`--dangerously-skip-permissions` is **not** the recommended default, and a guide that sets it by
default hands a bot every permission there is.

**Mandatory post-run check (silent-deny guard):** In headless print mode, a denied action does not
halt execution and `agy -p` can still exit with code `0`. Before accepting `.structured_output.status == "done"`,
always verify BOTH:

1. **`stderr` (`err.log`)** for permission denials or tool errors.
2. **Expected artefacts on disk** (for example, the plan file, commits, or test output) exist and
   match the command's contract.

If either check fails, treat the run as failed even when the process exited 0 and the envelope says
`done`.

## 5. Login and workspace setup

Log in on the VPS using your Google AI Pro or AI Ultra subscription (`agy login`). Do **not** use
`GEMINI_API_KEY` or extract OAuth tokens.

Install Antigravity with `agent-mode` enabled in the target project:

```bash
npx codeadd install --providers antigrav --enable-feature agent-mode
# or on an existing project:
npx codeadd modify --providers antigrav --force --enable-feature agent-mode
```

## 6. Gemini-only model lock and model map (proposal — validate in dogfooding)

**Gemini-only lock:** When running `agy` under a Google AI Pro or AI Ultra subscription, use **only
Gemini models**:

- **Gemini 4 Neon** (`gemini-4-neon-{low,medium,high,xhigh}`) — default for new conversations on Pro
  and Ultra, default Orchestrator planner.
- **Gemini 4 Carbon** (`gemini-4-carbon-{low,medium,high}`) — deep-reasoning alternative planner.
- **Gemini 4 Hydrogen** (`gemini-4-hydrogen-{low,medium,high,xhigh}`) — fast default executor,
  available on every plan.
- **Orchestrator** (`gemini-pro-orchestrator-neon`, `gemini-pro-orchestrator`,
  `gemini-pro-orchestrator-argon`) — planner and executor in the same conversation.

Although `agy models` also lists Claude models (`claude-opus-5-5-*`, `claude-sonnet-5-5-*`), **never
select or recommend Claude models under a Google subscription.** Pin an explicit Gemini model with
`--model <gemini-id>` or in `~/.gemini/antigravity-cli/settings.json`.

**Subagents:** Antigravity subagents installed at `.agents/agents/*.md` omit `model:` so they default
to `inherit` (the session's pinned Gemini model) until dogfooding defines `flash` and `pro` semantics.

| Framework role | Antigravity model (proposal) | Why |
| --- | --- | --- |
| Plan and brainstorm | Orchestrator (Neon) (`gemini-pro-orchestrator-neon`) with planner Gemini 4 Neon High (`gemini-4-neon-high`) and executor Gemini 4 Hydrogen High (`gemini-4-hydrogen-high`) | Neon High plans; Hydrogen High carries out the plan in the same conversation |
| Very hard or long task | Gemini 4 Neon Extra (`gemini-4-neon-xhigh`), or Gemini 4 Carbon (`gemini-4-carbon-high`) | Maximum depth on every step |
| Build and dev | Gemini 4 Hydrogen High (`gemini-4-hydrogen-high`), alone or as the executor of the Orchestrator | Hydrogen High handles edits, builds, and tests quickly |
| Review and plan review | Gemini 4 Neon (`gemini-4-neon-high`) | Review requires strong reasoning |
| QA and tests | Gemini 4 Hydrogen (`gemini-4-hydrogen-medium`) | Well-defined tests are fast execution work |
| Fast, low-cost tasks (discovery, history, PR) | Gemini 4 Hydrogen (`gemini-4-hydrogen-medium`) | Fast tier for bounded lookups and summaries |

### Como usar cada modelo e esforço (pt-BR)

Atualizado em 2026-12-16 a pedido do Maicon: planejar e brainstorm usam o Orchestrator com o planejador Gemini 4 Neon High; desenvolver usa o Gemini 4 Hydrogen High.

- **Só Gemini.** Com a assinatura do Google, nunca use modelos Claude dentro do `agy`. Sempre passe `--model <id gemini-*>`. Liste os ids disponíveis com `agy models`.
- **Esforço.** Nos modelos simples, o esforço é o sufixo do id: `low`, `medium`, `high` ou `xhigh` (Extra). Exemplo: `gemini-4-hydrogen-high` é o Hydrogen no esforço High. O `agy` também aceita `--effort` (`none|low|medium|high|xhigh|max`), mas o Orchestrator não aceita `--effort` (`agy -p "/effort"` responde "not adjustable"). Para seguir esta tabela, escolha o id com o sufixo certo.
- **Orchestrator com planner Neon High e executor Hydrogen High.** Use `--model gemini-pro-orchestrator-neon` e fixe os dois papéis com `--settings`, que vale só para aquela chamada e não grava nada:

  ```bash
  --settings '{"orchestrator":{"planner":"gemini-4-neon-high","executor":"gemini-4-hydrogen-high"}}'
  ```

  As chaves `orchestrator.planner` e `orchestrator.executor` de `~/.gemini/antigravity-cli/settings.json` fazem o mesmo de forma permanente, mas mudam o padrão de todos os bots da VPS; prefira `--settings` na chamada. Verificado na VPS com o `agy` 1.5.32: numa tarefa com edição de arquivo, o histórico da conversa registrou o planejador "Gemini 4 Neon (High)" e o executor "Gemini 4 Hydrogen (High)". Repita `--model` e `--settings` ao retomar com `--conversation`.

| Papel | Modelo |
| --- | --- |
| Planejar e brainstorm (`/add-plan`, `/add-brainstorm`) | Orchestrator `gemini-pro-orchestrator-neon` com planner `gemini-4-neon-high` e executor `gemini-4-hydrogen-high` |
| Tarefa muito difícil ou longa | `gemini-4-neon-xhigh` ou `gemini-4-carbon-high` |
| Desenvolver (`/add-build`) | `gemini-4-hydrogen-high` (sozinho ou como executor do Orchestrator) |
| Revisar (`/add-review`) | `gemini-4-neon-high` |
| QA e testes | `gemini-4-hydrogen-medium` |
| Tarefas baratas (discovery, histórico, PR) | `gemini-4-hydrogen-medium` |

Exemplo de chamada headless por papel:

```bash
# Planejar / brainstorm (Orchestrator: planner Neon High, executor Hydrogen High)
agy -p "/add-plan <id>" --model gemini-pro-orchestrator-neon \
  --settings '{"orchestrator":{"planner":"gemini-4-neon-high","executor":"gemini-4-hydrogen-high"}}' \
  --output-format json --json-schema .codeadd/agent-mode/result.schema.json

# Tarefa muito difícil ou longa
agy -p "<comando>" --model gemini-4-neon-xhigh --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json

# Desenvolver
agy -p "/add-build <id>" --model gemini-4-hydrogen-high --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json

# Revisar
agy -p "/add-review <id>" --model gemini-4-neon-high --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json

# QA, testes e tarefas baratas
agy -p "<comando>" --model gemini-4-hydrogen-medium --output-format json \
  --json-schema .codeadd/agent-mode/result.schema.json
```

Retomar uma conversa parada: pegue o `.conversation_id` do envelope JSON e passe o mesmo modelo (e o mesmo `--settings`, no Orchestrator) do papel:

```bash
agy -p "<sua resposta>" --conversation <conversation_id> --model gemini-4-hydrogen-high \
  --output-format json --json-schema .codeadd/agent-mode/result.schema.json
```

Nunca use `-c` ou `--continue` (seção 3).

**Atenção:** em headless, uma permissão negada não interrompe a execução, e o `agy -p` ainda sai com código `0`. Antes de aceitar `done`, confira o `stderr` e os artefatos esperados (seção 4).

## 7. Out of scope

- ACP (`agy acp`), `/swarm`, Remote Agents, and automatic harness selection by an orchestrator.
- API-key authentication (`GEMINI_API_KEY`), plan switching, and quota metering.
- Mapping Antigravity subagent `model:` frontmatter to `flash` or `pro`.
