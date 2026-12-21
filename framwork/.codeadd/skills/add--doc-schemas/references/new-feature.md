# New-Feature Category — Schemas & Voice

Category file for the new-feature lifecycle: discovery, specification, planning, design, exploratory ideation. Universal rules (output-length doctrine, language, formatting, ID convention, validation gate) live in `{{skill:add--doc-schemas/SKILL.md}}`. This file owns only what is specific to new-feature docs — section-shape conventions, requirement notation, decision notation, scope notation, and voice rules shared across the schemas listed below, each in its own file.

**Schemas in this category:** `feature`, `feature-plan`, `feature-design`, `brainstorm`, `epic`.

## Shared Notation

These notation rules apply to every schema in this category. A schema may extend them but MUST NOT contradict them.

### Requirement Notation

Use stable IDs so specs can be referenced from plans, tests, and reviews.

```
- **[ID]:** [actor] [action] [object] [condition/context]
```

IDs are per-doc, monotonically increasing. Prefixes:

| Prefix | Kind |
|---|---|
| `RF` | Functional requirement |
| `RNF` | Non-functional requirement (performance, security, reliability) |
| `RN` | Business rule |

**Examples:**

```
- **RF01:** User can mark a notification as read with a single click.
- **RF02:** System groups notifications of the same type within a 24h window.
- **RNF01:** The list loads in under 200ms for up to 100 items.
- **RN01:** An unread notification older than 30 days is archived automatically.
- **RN02:** Free-plan users are capped at 50 stored notifications.
- **RN03:** Security notifications are always sent by email in addition to in-app.
```

Keep each line self-contained. If a requirement needs more than one line, split it or promote it to a sub-heading — do not bury conditions in prose.

### Decision Notation

Every non-trivial decision carries the alternative that was rejected and why. A decision without an alternative is a preference, not a decision.

**Table form (default):**

```markdown
| Decision | Rationale | Alternative rejected |
|---|---|---|
| WebSocket | Real-time without polling overhead | SSE — weaker mobile support |
| PostgreSQL | Already in the stack | MongoDB — adds operational surface |
```

**Expanded form (when the decision is load-bearing):**

```markdown
### Decision: [title]

**Context:** [what made this decision necessary]

**Options considered:**
1. **[Option A]** — [description] — pros / cons
2. **[Option B]** — [description] — pros / cons

**Choice:** [Option X], because [primary reason].

**Consequences:** [downstream impacts, constraints it introduces].
```

Use the expanded form only when the table form would lose information — typically architectural choices with long-lived consequences.

### Scope Notation

Split into **Includes** and **Does NOT Include**. The exclusion list is the more valuable half: it prevents scope creep and documents why a seemingly-related feature was left out.

```markdown
### Includes
- [item that IS in scope]
- [item that IS in scope]

### Does NOT Include
- [item left out] — [one-line reason]
- [item left out] — [one-line reason]
```

The reason on each exclusion is mandatory. "Out of scope" without a reason is a future argument waiting to happen.

### Brainstorm Voice

Brainstorm docs record the design the user approves before anything is written about how to build it. Voice rules:

- **User-perspective language.** Describe the pain the user feels, not the system behaviour. Save the technical vocabulary for plan/design.
- **Pros and cons for every candidate direction.** Directions without a cons list are proposals in disguise.
- **A recommendation, with its source named.** The direction you would take, and why — drawn from this project or from a named product, framework or convention. "Widely adopted" names nothing and cannot be checked. Where the two sources conflict, this project wins.
- **Decisions say what they serve.** Every decision names the part of the objective it advances. A decision that serves nothing in the objective is scope this brainstorm is not for.
- **Nothing open at approval.** Open Threads reads `None` by the time the user approves. A question that could not be closed goes to the intent file's `Open`.

## Schemas

Each schema lives in its own file. Read the Shared Notation above, then **only the file of the schema you write or check**:

| Schema | File |
|---|---|
| `feature` | `{{skill:add--doc-schemas/references/schemas/feature.md}}` |
| `feature-plan` | `{{skill:add--doc-schemas/references/schemas/feature-plan.md}}` |
| `feature-design` | `{{skill:add--doc-schemas/references/schemas/feature-design.md}}` |
| `brainstorm` | `{{skill:add--doc-schemas/references/schemas/brainstorm.md}}` |
| `brainstorm-intent` | `{{skill:add--doc-schemas/references/schemas/brainstorm-intent.md}}` |
| `epic` | `{{skill:add--doc-schemas/references/schemas/epic.md}}` |

## Anti-Patterns

| Wrong | Right |
|---|---|
| Long paragraphs explaining requirements | Bulleted `**[ID]:**` lines per Requirement Notation |
| "The system should be fast" | `**RNF01:** response under 200ms` |
| Decisions without alternatives | Table row with rejected alternative |
| Edge cases described but not handled | `**[case]:** [defined handling]` |
| Vague acceptance criteria | Verifiable, testable criteria |
| Technical jargon in brainstorm | User-perspective language |
| Scope list with no exclusions | Explicit "Does NOT Include" with reasons |
| Dropping requirement conditions to shorten the line | Keep the condition; split the line if needed |
| "Several files will be created" | `{"create":["path/a.ts","path/b.ts"]}` |
| Paragraphs describing structure | JSON with explicit paths |
| Tasks without estimates or signals | `task — signal — estimate` |
| Pretty-printed JSON spanning many lines | Minified, one line per object |
| Rules or rationale inside a JSON object | Markdown table or prose |
| Version ranges (`^1.2.0`) in plans | Pinned versions (`1.2.0`) |
| Hour estimates | S/M/L |
