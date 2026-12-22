### brainstorm

For `/add-brainstorm` (creates `.codeadd/docs/brainstorm/YYYY-MM-DDTHHMMSS-<slug>.md`). Date prefix is mandatory for chronological tree ordering — and the `THHMMSS` time component is what makes that sentence true: two brainstorms written on the same day sort arbitrarily without it. Local time, no separators inside the time part (Windows forbids `:` in filenames), so lexicographic sort equals chronological sort.

- **Frontmatter:** `id: BRN-<slug>`, `type: brainstorm`, `schema: {{doc-schema}}`, `related: []`
- **Sections:** TL;DR · Objective · Discovery · Problem · Candidate Directions · Scope (Includes / Does NOT Include) · Key Decisions · Ecosystem Impact · Trade-offs & Risks · Open Threads
- **Depth floor:**
  - **Objective** — one or two sentences, in the user's words, answering: what will be true when this is done that is not true today? Drafted by `/add-brainstorm` and corrected by the user. It names an outcome, never the thing being built.
  - **Discovery** — what already exists near this topic: prior deliveries from the index and related work from the graph, each with its status.
  - **Problem** — what is bad or missing today, and who feels it.
  - **Candidate Directions** — per direction: one-line summary, pros, cons. Then the recommended direction with its reason and its named source.
  - **Scope** — explicit in/out lists per the Scope Notation in `new-feature.md`.
  - **Key Decisions** — every decision the conversation closed, with the part of the objective it serves.
  - **Ecosystem Impact** — each area of the project the design changes, and who uses it today. Filled from the graph; `NOT VERIFIED` where no graph answered, never a blank cell.
  - **Trade-offs & Risks** — what is gained, what is given up, and each risk with its mitigation.
  - **Open Threads** — the literal `None` at approval.
- **Compression:** bullets, except the three tables. Directions = `name — summary — pros/cons`. Key Decisions = table `Decision | Serves | Rationale`. Ecosystem Impact = table `Area | Used by | Impact`. Risks = table `risk | prob | mitigation`. Voice follows Brainstorm Voice rules above.
- **Hard bans:** implementation steps, technical jargon that obscures the user-perspective framing, full class/method implementations or multi-line code blocks (a single illustrative one-shot snippet is allowed to anchor a direction), a `Serves` cell restating the whole objective, a blank `Used by` cell, a question left in Open Threads at approval.

Write or check it with the Shared Notation of `{{skill:add--doc-schemas/references/new-feature.md}}` and the universal rules of `{{skill:add--doc-schemas/SKILL.md}}`.
