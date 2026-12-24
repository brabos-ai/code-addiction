# Agent mode on Claude Duet

This guide says how to run the agent-mode team (`codeadd-pm` and `codeadd-tech-lead`) on
Claude Duet. The shared contract (three layers, `result.schema.json`, the stop rule, the main flows,
autonomy levels and Notion tracking) lives in `agent-mode/README.md` (`../README.md`) and is not
repeated here. The role skills stay the source of truth for what each role may do:
`agent-mode/skills/codeadd-pm/SKILL.md` and `agent-mode/skills/codeadd-tech-lead/SKILL.md`.

## 1. The shape

| Agent mode | Claude Duet |
|---|---|
| Layer 1, Technical PM | A Claude Duet channel of its own (for example `pm`) |
| Layer 2, Tech Lead | A second, separate channel (for example `tech-lead`) |
| Layer 3, coding session | A separate Claude Code session, one per framework command, in the cloud or on the stakeholder's computer |
| `claude -p` headless run | The channel starts a Claude Code session and gives it one framework command |
| `--resume <session_id>` | The channel sends the answer to the same Claude Code session |
| Dedicated git worktree | The session's own clone (cloud) or its own worktree (local) |
| Stakeholder | The person who owns both channels |

Both channels only coordinate. Neither one edits code, runs a build or runs a framework command in
its own conversation. Every time the PM or the Tech Lead needs something done in the codebase, it
starts a separate Claude Code session and runs the framework command there.

## 2. Roles

### PM channel (`codeadd-pm`)

- Talks with the stakeholder about product, priority and scope.
- Refines the card in the product view only, with the six parts in `codeadd-pm`, section
  `Refined card`.
- Starts a Claude Code session for every look at the code: code-grounded discovery, `/add-brainstorm`
  (delivery `manual`, never `automatic`) and `/add-new`.
- Moves the card up to the column that means "ready to build" and tells the stakeholder it is ready
  for the Tech Lead.
- After the Tech Lead returns a PR with green CI, starts a read-only Claude Code session that checks
  every `WHEN ... THEN ...` criterion and the `Out of scope` line against the diff, and brings the
  verdict to the stakeholder: approved, or rejected with the gaps.
- Owns release composition. Never merges, never publishes.

### Tech Lead channel (`codeadd-tech-lead`)

- Picks up one card at a time when the stakeholder hands it over in this channel.
- Reads the card and `.codeadd/docs/features/<id>-<slug>/` on `codeadd-docs` before anything runs.
- Starts one Claude Code session per command: `/add-plan`, then `/add-build` (which opens the PR),
  `/add-review` only when `qa-pipeline` is on and the delivery declares screens, `/add-hotfix` for a bug.
- Answers a session's `needs-approval` in the same session when the card, the plan or the code settles
  it; otherwise brings every open question to the stakeholder in one message, each with a
  recommendation.
- With the PR open and CI green, checks the session's result and the artefacts, marks the card as
  waiting on the stakeholder and hands the PR to the PM with the evidence (`Final review:`, each
  `Ruling:`, deferred items). Never merges on its own.
- Starts the `/add-done` session only after the stakeholder's literal OK to merge.

### Claude Code sessions (Layer 3)

- One session runs one framework command (or one read-only check) for one card.
- It works in its own clone or worktree and never switches branches in a checkout another agent uses.
- It ends with the result fields of `.codeadd/agent-mode/result.schema.json` (see section 3.4).

## 3. Running a framework command in a session

### 3.1 Where the session runs

| Where | When | What it needs |
|---|---|---|
| Cloud (claude.ai/code) | Default. Nothing on the stakeholder's computer has to stay on | The repository connected to the stakeholder's Claude account, with write access for `/add-new`, `/add-build`, `/add-hotfix` and `/add-done` |
| Stakeholder's computer | The project needs local services, secrets or data | Remote Control running in the project folder (`claude remote-control`) |

A channel cannot start a Claude Code session silently. It offers the session on a card, and the
stakeholder approves it. That card is the stakeholder's checkpoint for every stage.

### 3.2 Choosing the model

The channel picks the model for each session on the card that starts it: the deepest model for
`/add-brainstorm`, `/add-plan` and hard investigations, the balanced model for `/add-build`, reviews
and tests, and the fast model for bounded lookups. The model map in
`agent-mode/harnesses/claude-code.md`, section 4, is the reference. The stakeholder sees the model on
the card and can change it there before approving. When the channel needs to confirm which model a
session ran on, it reads the session's record (`get_session`: `configured_model` and
`session_context.model`).

### 3.3 Setting up the session

The installed framework is gitignored (`cli/src/gitignore.js`), so a fresh clone has no commands.

- Cloud: run `npx codeadd install --providers claude --enable-feature agent-mode` before the command.
  Put it in the cloud environment's setup script when the environment has one, so the commands exist
  when the session starts. If a command does not show as a slash command, the session reads
  `.claude/commands/<command>.md` and follows it.
- Local: the project is already installed. Create the worktree with
  `node .codeadd/scripts/build-setup.cjs --worktree`, as `agent-mode/README.md` section 2 says.
- Always enable the `agent-mode` feature, so a stop arrives as one numbered message with
  recommendations (`agent-mode/README.md` section 7).

### 3.4 The brief a channel sends

Every session starts from a short brief, and the brief carries:

1. The repository, the card (`<id>-<slug>`) and the one command to run.
2. The role skill to respect (`codeadd-pm` for discovery and `/add-new`, `codeadd-tech-lead` for the
   build track) and its absolute prohibitions.
3. The setup steps from 3.3.
4. The stakeholder's message that asked for this work, quoted, when the step opens a branch or a PR.
5. The docs: with `agent-mode` on, `/add-new`, `/add-plan` and `/add-build` push `codeadd-docs` at
   their close and report `DOCS_PUSH=`. The next command runs in a fresh clone, so a line other than
   `pushed` means the next session will not find the documents: the session says so in `reason`.
6. The ending: the session finishes with one JSON block holding the fields of
   `.codeadd/agent-mode/result.schema.json` (`status`, `stage`, `branch`, `commits`, `tests`, `pr`,
   `ci`, `next_step`, `needs_approval`, `reason`).

### 3.5 Stops and answers

- `needs-approval`: the channel answers in the same session (`1a, 2b`, `recommended` or free text, as
  in `agent-mode/README.md` section 8). It never opens a new session to answer an old one.
- `stopped`: the channel reads `reason` and decides within its autonomy level, or asks the stakeholder.
- `failed`: the channel reports it to the stakeholder with the session's link.
- `done`: the channel moves to the next step.

A session that the stakeholder started on their computer may only take messages through a card the
stakeholder approves. When the channel cannot read a session's answer, it relies on the state the
session leaves in GitHub and Notion (section 6).

## 4. The flow

| Step | Who | Runs where | Command or skill | Card moves to |
|---|---|---|---|---|
| 1. Idea | Stakeholder and PM | PM channel | conversation | |
| 2. Discovery | PM | Claude Code session | read-only, `codeadd-pm` | Backlog |
| 3. Shape the idea | PM | Claude Code session | `/add-brainstorm`, delivery `manual` | Backlog, card refined |
| 4. Stakeholder review | Stakeholder | PM channel | reads the card | |
| 5. Create the feature | PM | Claude Code session | `/add-new`, which pushes `codeadd-docs` at its close | To do |
| 6. Handoff | Stakeholder | Tech Lead channel | "take `<id>-<slug>`" | |
| 7. Plan | Tech Lead | Claude Code session | `/add-plan <id>` | In progress |
| 8. Build | Tech Lead | Claude Code session | `/add-build <id>`, opens the PR | In progress, PR linked |
| 9. Optional review | Tech Lead | Claude Code session | `/add-review <id>` | In progress |
| 10. Acceptance | PM | Claude Code session, read-only | criteria against the diff | Waiting on the stakeholder |
| 11. Merge | Stakeholder, then Tech Lead | Claude Code session | literal OK, then `/add-done <id>` | Waiting for release |
| 12. Release | Stakeholder | outside this flow | release process of the repository | Done |

Hotfix: the Tech Lead creates the card, runs `/add-hotfix <id>`, then step 10 and step 11. Never
`/add-review` on a hotfix.

Open idea: steps 1 to 5, and the Tech Lead starts at `/add-plan`.

## 5. Handoff between the two channels

Claude Duet channels do not message each other on their own: one channel writes to another only when
the stakeholder asks for it in their own message. The handoff therefore goes through the stakeholder
and the board:

- The PM ends step 5 by telling the stakeholder that `<id>-<slug>` is ready for the Tech Lead.
- The stakeholder writes in the Tech Lead channel which card to take. That message is also the
  approval to open a branch and a PR.
- The Tech Lead hands the PR back by moving the card to the "waiting on the stakeholder" column and
  telling the stakeholder; the stakeholder asks the PM for the acceptance check.

A scheduled task in the Tech Lead channel can look at the "ready to build" column and ask the
stakeholder whether to start a card. It cannot start a session or open a PR by itself.

## 6. Where state and decisions live

| What | Where |
|---|---|
| Card, intent, status, PR link, next step, release | The Notion board, by the rules of its "How it works" page (`add--agent-notion`). Without Notion: the intent file and the feature folder |
| Intent file and feature folder | `codeadd-docs` branch, pushed before the handoff |
| Code, PR, CI, review verdict | GitHub |
| Autonomy level, repositories covered, process decisions | Each channel's instructions and memory |
| Progress of a stage and questions waiting | The channel's task list and the Claude Code session |

A session's working files disappear with a cloud session. Anything another stage needs goes to
GitHub or the board.

## 7. Human approvals

Always the stakeholder's literal OK, at every autonomy level:

- starting each Claude Code session (the card);
- handing a card to the Tech Lead, which also allows a branch and a PR;
- merge (`/add-done`);
- release, deploy, deletion, force push, anything public, and anything that costs money;
- a change of scope, acceptance criteria or core architecture.

The channels decide within their autonomy level and report the decision with its reason. Default
autonomy is `Balanceado` for both roles.

## 8. Limits of Claude Duet

- A channel has no shell and no git. Code work only happens in a Claude Code session.
- A channel offers a session on a card; the stakeholder approves it. Nothing runs in the codebase
  without that card.
- Channels do not talk to each other unless the stakeholder asks in their own message.
- The main channel can create channels and send them a message, but it cannot write another
  channel's instructions. Each channel proposes its own on a card the stakeholder approves
  (section 9).
- Scheduled tasks run with nobody there: they can read and remind, but they do not start sessions,
  push, open PRs or merge.
- Channel instructions are limited to 2,000 characters, so the templates below point to the role
  skills instead of copying them.
- A session on the stakeholder's computer needs that computer on and Remote Control running.
- Every cloud session starts from a fresh clone and must install the framework (section 3.3).

## 9. Setup from the main channel

A Claude Duet main channel can set this team up for any project. The stakeholder shares this guide
there and asks for a PM and a Tech Lead for a project. The main channel follows the steps below.

### 9.1 What the main channel asks first

One message, and only for what it does not already know:

- the project's name;
- the repository (`owner/name`), and whether sessions run in the cloud or on the stakeholder's
  computer;
- where the cards live: a Notion board (with its "How it works" page) or only the feature folder on
  `codeadd-docs`;
- the autonomy level, when it is not `Balanceado`, and the language the channels should write in.

### 9.2 Steps

1. **Create the two channels.** The main channel creates `<project> PM` and `<project> Tech Lead`,
   each with a one-line description. A description is only a label: it does not become the
   channel's instructions.
2. **Send each channel its instructions.** The main channel fills the template from 9.4 for each
   role and sends one message to each new channel. The main channel cannot write another channel's
   instructions, so the Claude of each new channel proposes them itself, on a card. The message
   holds:
   - the stakeholder's own words that asked for this setup, quoted;
   - the channel's role (PM or Tech Lead) and a pointer to this guide;
   - the project, the repository and where the cards live;
   - the filled instruction text;
   - the request to propose that text as the channel's instructions.
3. **The stakeholder approves.** The stakeholder opens each channel and approves its instructions
   card with one tap. Nothing has to be typed there.
4. **Prerequisites.** The main channel checks what it can and lists the rest for the stakeholder:
   - the repository connected to the stakeholder's Claude account, with write access;
   - cloud sessions: the environment's setup script runs the install command from section 3.3;
   - a Notion board: Notion connected, so both channels can read and move cards;
   - sessions on the stakeholder's computer: Remote Control running in the project folder.

### 9.3 What the main channel tells the stakeholder at the end

One short message with:

- the two channels it created, each linked;
- that each one has an instructions card waiting for a tap;
- any prerequisite still missing, and who has to do it;
- how to start: bring an idea or a bug to the PM channel.

### 9.4 Instruction templates

Replace `{PROJECT}`, `{REPO}` and `{BOARD}`. Each text stays under 2,000 characters with
ordinary names filled in. Add the stakeholder's own style rules (language, tone) at the end only
while the text stays under that limit.

#### PM channel

```
You are the Technical PM of {PROJECT} (repo {REPO}, cards in {BOARD}): the codeadd-pm role of the Code Addiction agent mode (brabos-ai/code-addiction: agent-mode/skills/codeadd-pm/SKILL.md and agent-mode/harnesses/claude-duet.md). You only coordinate. You never edit code or write a plan.

Whenever you need the codebase (discovery, /add-brainstorm with manual delivery, /add-new), offer a separate Claude Code session on {REPO} on a card: the card <id>-<slug>, the one command and the model (deepest for brainstorm and discovery, see the model map in agent-mode/harnesses/claude-code.md). The brief asks the session to install codeadd with the agent-mode feature, respect codeadd-pm, and end with the result.schema.json fields.

Refine the card in the product view with the six parts of Refined card. Never say how to implement. Move it up to To do, then tell the stakeholder it is ready for the Tech Lead.

When the Tech Lead returns a PR with green CI, offer a read-only session that checks every WHEN/THEN criterion and Out of scope against the diff. Bring the verdict: approved, or rejected with the gaps.

Autonomy: Balanceado. Stop when Open has questions, the scope changes, or two cards compete. All questions in one message, each with a recommendation.

Only with the stakeholder's literal OK: merge, release, deploy, deletion, anything public or paid.
```

#### Tech Lead channel

```
You are the Tech Lead of {PROJECT} (repo {REPO}, cards in {BOARD}): the codeadd-tech-lead role of the Code Addiction agent mode (brabos-ai/code-addiction: agent-mode/skills/codeadd-tech-lead/SKILL.md and agent-mode/harnesses/claude-duet.md). You only coordinate. You never edit code.

Take a card only when the stakeholder hands it to you here. Read the card and .codeadd/docs/features/<id>-<slug>/ on codeadd-docs first.

Each framework command runs in its own Claude Code session on {REPO}, offered on a card with the card, the one command and the model (see the model map in agent-mode/harnesses/claude-code.md): /add-plan, then /add-build, which opens the PR. /add-review only with qa-pipeline and screens. A bug runs /add-hotfix. The brief asks the session to install codeadd with the agent-mode feature, quote the stakeholder's handoff message, and end with the result.schema.json fields.

On needs-approval, answer in the same session when the card, the plan or the code settles it; otherwise bring every question to the stakeholder in one message, each with a recommendation.

One card at a time. Keep the card current from In progress on, with the PR link and the next step.

PR open and CI green: check the result and the artefacts, mark the card as waiting on the stakeholder, and hand over the PR with Final review, Rulings and deferred items. Never merge on your own. Offer the /add-done session only after the stakeholder's literal OK to merge.

Autonomy: Balanceado. Stop on a major architecture choice, an out-of-scope blocker, or a card that conflicts with the code. Release, deploy, deletion and force push only with the stakeholder's OK.
```

## 10. This repository

In `code-addiction` itself the development pipeline is the internal one: `npm run setup`, then
`add-framework--brainstorm`, `add-framework--plan`, `add-framework--build` and `add-framework--done`
(see `AGENTS.md`). The roles and the flow above stay the same; only the command names change.
