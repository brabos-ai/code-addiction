# agent-mode-antigravity (0140F)

Card: https://app.notion.com/p/434e0000aeae8195bdcde435a513aad6
Priority: Alta
Type: Feature
Target release: v1.12.0
Refined by: Code Addiction PM. Open items: none. The intent below is the card body. Do not invent extra scope.
Dogfooding: this plan is produced by agy (Gemini 4 Neon High) on the VPS. Record any agy friction you hit in a "## agy dogfooding notes" section at the end of the plan.


## Problema

O 0083F (v1.11.0) deixou o Antigravity pronto para uso interativo, mas deixou o modo de agente via `agy` de fora por causa dos termos antigos do Google. Em 01/12/2026 os termos mudaram: chamar o `agy` sem modificação como ferramenta ou subagente de outro harness, inclusive em headless com `agy -p`, passou a ser permitido ([FAQ do Antigravity](https://antigravity.google/docs/faq/), [matéria sobre a mudança](https://news.sulat.com/2026/12/01/antigravity-terms-update/)).

Hoje o guia do modo de agente (`framwork/.codeadd/agent-mode/README.md`) usa o Claude Code como exemplo em todas as chamadas: `claude -p` com `--output-format json` e `--json-schema` (linhas 3-6 e 23-24), retomada com `--resume <session_id>` (linhas 84-103), permissões com `--allowedTools` ou `--permission-mode acceptEdits` (linhas 56-73) e worktree próprio por agente (linha 103). O próprio guia diz que outro provider deve consultar a documentação dele (linhas 131-136). Para o Antigravity, ele ainda diz que o caminho headless (`agy -p`) está fora do escopo pelos termos e que não documenta nenhuma chamada headless (linhas 201-203).

A feature agent-mode também não chega ao Antigravity: ele instala os comandos como skills e não recebe injeção de feature (`framwork/provider-map.json:32`, `featureInjection: false`; `cli/src/providers.js:64`, `commandsSubdir: null`), então os comandos mantêm o texto escrito para uma pessoa (`README.md:197-199`). Os 22 subagentes chegam em `.agents/agents/` (`cli/src/providers.js:58-71`, `framwork/.antigravity/agents/`), mas só com `name` e `description`: o `model` não é levado, porque as fontes fixam nomes do Claude (`scripts/build.js:2197-2207`). No Claude, os subagentes usam `sonnet`, `haiku` ou `inherit` (`framwork/.codeadd/agents/*.md`, linha 4). Não existe um mapa que diga qual modelo do Antigravity equivale a cada papel.

## Objetivo

Um bot (por exemplo, o Engineer do Grok Bot na VPS) roda o fluxo do framework pelo Antigravity com o plano AI Pro ou Ultra do Maicon, do mesmo jeito que já roda pelo Claude Code: chama um comando, recebe o resultado estruturado, retoma a conversa certa depois de uma parada e segue até o review. O modo de agente passa a ter instruções por harness, uma para o Claude Code e outra para o Antigravity, e os comandos do Antigravity respondem no formato de bot.

## O que esperamos (visão de produto)

**Momento de uso.** Na VPS, um bot Engineer do Grok Bot recebe uma feature e roda o fluxo pelo `agy -p`, logado no plano AI Pro ou Ultra do Maicon. Ele chama `/add-plan`, lê o resultado estruturado, responde uma parada retomando a mesma conversa, segue para `/add-build` e `/add-review`, cada bot no seu worktree. O bot escolhe o harness e segue o guia daquele harness.

**Exemplo da saída (FICTÍCIO):**

```javascript
$ agy -p "/add-plan 0084F notificacoes" --output-format json --json-schema .codeadd/agent-mode/result.schema.json
{
  "conversation_id": "3c1f...a90e",
  "status": "SUCCESS",
  "structured_output": {
    "status": "needs-approval",
    "stage": "/add-plan",
    "reason": "2 perguntas sobre o escopo",
    "next_step": "Responder 1 e 2 na mesma conversa"
  }
}

$ agy -p "recommended" --conversation 3c1f...a90e --output-format json --json-schema .codeadd/agent-mode/result.schema.json
{ "conversation_id": "3c1f...a90e", "status": "SUCCESS",
  "structured_output": { "status": "done", "stage": "/add-plan", "next_step": "/add-build 0084F" } }
```

**Critério de pronto (verificável).**

- Um bot roda na VPS, num projeto de teste com o provider Antigravity e a feature agent-mode ligada, um fluxo real de `/add-plan` até `/add-review` pelo `agy -p`, logado no plano AI Pro ou Ultra. Cada chamada devolve o resultado no `result.schema.json`, e uma parada `needs-approval` é respondida retomando a mesma conversa pelo ID.
- O modo de agente tem um guia por harness: o do Claude Code mantém o conteúdo atual, e o do Antigravity traz os equivalentes e o mapa de modelos.
- Com a feature agent-mode ligada, os comandos do Antigravity fazem as perguntas em um lote numerado, sem ferramenta interativa e sem oferta de continuar.
- O Engineer desenvolveu este card usando o próprio Antigravity na VPS, e os ajustes que surgiram no caminho estão na entrega.

**Fora do escopo.** ACP (`agy acp`), `/swarm`, Remote Agents e a escolha automática de harness pelo orquestrador. Modo de agente pelo Codex e pelo ZCode, que também não recebem injeção de feature. Uso de chave de API (`GEMINI_API_KEY`) no lugar do login do plano. Troca de plano e medição de cota.

## Mapa de modelos (proposta, validar no dogfooding; no Antigravity, só modelos Gemini)

**Claude Code hoje:** Fable 5.2 (raciocínio pesado e tarefas longas), Opus 5.5 (padrão do Claude Code, agentes de código longos), Sonnet 5.5 (equilíbrio entre velocidade e capacidade) e Haiku 5.5 (tarefas rápidas e de volume). O modo `opusplan` usa Opus no plano e Sonnet na execução. Fontes: [KeepClaude, 08/12/2026](https://www.keepclaude.com/en/guides/claude-models), [CoreCode, modelos](https://corecode.live/docs/en/models/).

**Antigravity hoje:** Gemini 4 Neon (padrão das conversas novas no Pro e no Ultra, planejador padrão do Orchestrator), Gemini 4 Carbon (planejador alternativo, raciocínio profundo), Gemini 4 Hydrogen (rápido, executor padrão, disponível em todos os planos) e Orchestrator (um planejador e um executor na mesma conversa). Pro pago e Ultra incluem todos eles. Com a assinatura do Google, o Antigravity usa só estes modelos Gemini (decisão 11). Fonte: [Antigravity, modelos](https://antigravity.google/docs/models/).

**No framework hoje:** os subagentes do Claude usam `inherit` (architecture, backend, frontend, system-design), `haiku` (discovery, feature-history, git-history) e `sonnet` (os outros 15, incluindo reviewer, qa, test e plan-reviewer), em `framwork/.codeadd/agents/*.md`. O `/add-pull-request` pede `haiku` (`framwork/.codeadd/commands/add-pull-request.md:15`). No Antigravity, os subagentes não fixam modelo e rodam no modelo da sessão (`scripts/build.js:2197-2207`). A doc do Antigravity aceita `model` com `inherit`, `flash` ou `pro` ([subagentes](https://antigravity.google/docs/subagents/)).

| Papel no framework | Claude Code hoje | Equivalente no Antigravity | Motivo |
| --- | --- | --- | --- |
| Plan e brainstorm | Opus 5.5 (sessão; `inherit` nos agentes de arquitetura) | Gemini 4 Neon (High ou Extra), ou o planejador do Orchestrator | É o modelo de maior raciocínio e o planejador padrão do Antigravity |
| Tarefa muito difícil ou longa | Fable 5.2 | Gemini 4 Neon Extra, ou Gemini 4 Carbon | A doc indica Neon ou Carbon quando cada passo precisa de profundidade máxima |
| Build e dev | Sonnet 5.5 (ou Opus padrão da sessão) | Orchestrator com executor Gemini 4 Hydrogen; Hydrogen sozinho em tarefa simples | O executor faz edições, builds e testes; o Hydrogen é o rápido do dia a dia |
| Review e plan review | Sonnet 5.5 (reviewer, plan-reviewer) | Gemini 4 Neon, ou o planejador do Orchestrator, que revisa o progresso | A revisão pede raciocínio; o planejador já tem o papel de revisar |
| QA e testes | Sonnet 5.5 (qa, test, e2e) | Gemini 4 Hydrogen | Testes bem definidos são tarefa de execução rápida |
| Tarefas baratas e rápidas (discovery, histórico, PR) | Haiku 5.5 | Gemini 4 Hydrogen | É o nível rápido do Antigravity |

## Decisões

1. O modo de agente passa a ter instruções por harness. O bot escolhe o harness e segue o guia dele, que cobre chamada, retomada, saída estruturada, permissões, worktree e login. O guia do Claude Code mantém o conteúdo atual, reorganizado só se precisar. O do Antigravity entra com os equivalentes: `agy -p`, `--output-format json`, `--json-schema` (aceita o caminho do arquivo), retomada por `--conversation <conversation_id>` e permissões em `~/.gemini/antigravity-cli/settings.json`.
2. A injeção da feature agent-mode também chega às skills do Antigravity, para os comandos responderem no formato de bot.
3. O guia do Antigravity registra a conformidade com os termos novos: só o `agy` sem modificação, por `-p` ou ACP; nenhum token OAuth fora do runner; uma pessoa por conta; login pelo plano na VPS, não por chave de API.
4. Ficam fora do escopo ACP, `/swarm`, Remote Agents e a escolha automática de harness pelo orquestrador.
5. Pronto é um fluxo real, do plan ao review, rodado por um bot pelo `agy` na VPS num projeto de teste.
6. Dogfooding: o Engineer desenvolve este card usando o próprio Antigravity na VPS e ajusta o framework conforme a necessidade enquanto trabalha. Isso serve de teste real.
7. O guia de cada harness traz o mapa de modelos da tabela acima, marcado como proposta até o dogfooding validar.
8. Permissões: as permissões que o fluxo headless precisa ficam liberadas antes, e o bot confere o `stderr` e os artefatos esperados antes de aceitar um resultado como `done`, porque em headless uma ação negada não interrompe a execução e ela sai com código 0 ([headless](https://antigravity.google/docs/cli/headless/)).
9. O Engineer confirma, no começo do dogfooding, que `agy -p "/add-plan"` executa a skill em headless. A referência indica que sim por padrão ([referência](https://antigravity.google/docs/cli/reference/)).
10. Os subagentes do Antigravity ficam em `inherit` (o modelo da sessão) até o dogfooding definir o que `flash` e `pro` significam.
11. Só Gemini: quando o Antigravity é usado com a assinatura do Google, só modelos Gemini são usados (Gemini 4 Neon, Carbon, Hydrogen e Orchestrator com planejador e executor Gemini). Os modelos Claude dentro do Antigravity não são usados; o harness fica travado nos Gemini.

## Pré-requisito

O InfraBot Chief deixa o `agy` instalado e logado na VPS, com o plano do Maicon, pronto para uso headless por todos os bots, e pede ao Maicon o que depender dele (por exemplo, o código do login). O Engineer começa depois disso. O pedido já foi feito.

## Em aberto

Nenhum.

## Critérios de aceite

WHEN um bot na VPS, logado no plano AI Pro ou Ultra, chama `agy -p "/add-plan <id>"` com saída JSON e o schema do resultado num projeto de teste com o provider Antigravity e a feature agent-mode ligada,<br />THEN a skill `/add-plan` roda, e a resposta traz o resultado no formato de `result.schema.json`, com o ID da conversa.

WHEN essa chamada termina em `needs-approval`,<br />THEN o bot responde retomando a mesma conversa pelo ID, e o comando segue até `done`, sem pegar a conversa de outro bot.

WHEN o bot segue com `/add-build` e `/add-review` pelo `agy -p`,<br />THEN o fluxo real do plan ao review termina, cada bot no seu worktree, com os subagentes especializados entrando no build e no review.

WHEN a feature agent-mode está ligada numa instalação do Antigravity,<br />THEN os comandos fazem as perguntas em um lote numerado com recomendação, sem ferramenta interativa e sem oferta de continuar.

WHEN um bot abre o modo de agente,<br />THEN encontra um guia por harness: o do Claude Code com o conteúdo atual e o do Antigravity com chamada, retomada, saída estruturada, permissões, worktree, login pelo plano e o mapa de modelos.

WHEN alguém lê o guia do Antigravity,<br />THEN encontra as regras dos termos novos: `agy` sem modificação, por `-p` ou ACP, nenhum token OAuth fora do runner e uma pessoa por conta.

WHEN um bot roda o `agy` com a assinatura do Google,<br />THEN o modelo usado é um Gemini (Neon, Carbon, Hydrogen ou Orchestrator com modelos Gemini), e nenhum modelo Claude é usado.

WHEN uma ação é negada por falta de permissão numa chamada headless do `agy`,<br />THEN o bot não aceita o resultado como `done`: ele confere o `stderr` e os artefatos esperados, e as permissões necessárias já estavam liberadas antes.

WHEN o Engineer começa o dogfooding,<br />THEN ele primeiro confirma que `agy -p "/add-plan"` executa a skill em headless, e os subagentes do Antigravity seguem em `inherit`.

WHEN o Engineer começa este card,<br />THEN o InfraBot Chief já deixou o `agy` instalado e logado na VPS para uso headless por todos os bots, e o Engineer desenvolve o card usando o próprio Antigravity, com os ajustes que surgirem no caminho entrando na entrega.

O ID é atribuído pelo Engineer.

