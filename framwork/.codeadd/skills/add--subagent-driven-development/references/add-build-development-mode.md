# /add-build chapter: DEVELOPMENT MODE

Read when STEP add-build.mode output is `DEVELOPMENT`. It covers the area order, the area notes, the dispatch and the coordination flow. Each area then goes to STEP add-build.validate, as the flow below says.

#### STEP add-build.dependency-order Dependency Order — ONE IMPLEMENTATION AGENT AT A TIME

```
Contract Tests (if exist) -> Database -> Backend API -> Workers -> Frontend
```

**Dispatch implementation agents SEQUENTIALLY, in that order, restricted to the in-scope areas.**
Wait for each one to return before dispatching the next.

```
IF MORE THAN ONE AREA IS IN SCOPE:
  ⛔ DO NOT: Send two implementation agents in one message
  ⛔ DO NOT: Dispatch Workers and Frontend together because neither depends on the other
  ✅ DO: Dispatch one, WAIT for its report, then dispatch the next
```

⛔ **Independence of two areas is not a licence to overlap them.** Workers and Frontend do not depend
on each other's code, but they share one working tree: two writers in it at once means neither can
tell its own build failure from its sibling's, and an agent that cannot tell reaches for a clean
baseline — which is how `git stash` takes another agent's uncommitted work.

Single area: nothing to sequence; DIRECT skips only the implementer agent.

⛔ **This holds whether or not the `tdd-pipeline` feature is on.** The multi-writer tree is a property
of this command's base body, not of the feature that adds test generation to it.

#### STEP add-build.area-specific-notes Area-Specific Notes

**Paths and build commands are project-specific. Consult AGENTS.md for exact locations and commands.**

- **Database:** Entities, query types, migration file, Repository, barrel exports (if the project uses them)
- **Backend:** Module structure, DTOs, Commands, Events, Controller, Service, registration per project DI convention
- **Workers:** Worker, Processor, queue config, error handling, registration per project DI convention
- **Frontend:** Pages, Components, state store, Hooks, mirror DTOs, API integration, forms
  - MANDATORY: Load skill `add--frontend-development` first
  - The frontend skill will check for design.md → if missing, auto-load ux-design/SKILL.md

**Skills Reference (MANDATORY):**
- Backend: skill `add--backend-development` (RESTful, DTOs, project conventions)
- Database: skill `add--database-development` (Entities, Migrations, query types, Repositories)
- Frontend: skill `add--frontend-development` (Types, Hooks, State, API, Forms, Routing + auto-loads ux-design)

#### STEP add-build.subagent-dispatch Subagent Dispatch

⛔ **One implementation dispatch per message, and the next one only after the previous returned.**
Per STEP add-build.dependency-order: they share one working tree, so overlapping them is what makes a build failure
unattributable.

**DISPATCH AGENT: @${AREA}-agent** (see the Agent Roster in STEP add-build.implement) (first prompt line: run Domain Skills Bootstrap first) — start prompt with `Run Domain Skills Bootstrap first: node .codeadd/scripts/feature-skills.cjs --inline "<feature docs dir>"` (fill dir + `SFxx` on epic), never waive for any area or TDD red contract tests
- **Prompt:** Use the Universal Subagent Prompt Template (STEP add-build.universal-subagent-prompt), filled from the paths STEP add-build.handoff-by-path resolved

#### STEP add-build.coordination-flow Coordination Flow

**One commit per area dispatch in this mode**, plus one for the fix wave — there are no task ids to
commit against.

```
FOR EACH in-scope area, in the STEP add-build.dependency-order order, ONE AT A TIME:
  Record BASE -> Dispatch the area agent -> Wait -> Validator (STEP add-build.validate) -> Verify build
    -> COMMIT the area batch (STEP add-build.commit) -> ledger line with BASE..HEAD
  (next area only after the line is written)
THEN, once every area has landed:
  Collect the wave's routed rows -> Record FIX_BASE
    -> Dispatch ONE @fix-agent for the whole wave (Correction Dispatch)
    -> COMMIT one cross-area batch (STEP add-build.commit) -> one ledger line
Documentation -> DONE
```

On a failing build, collect the rows and dispatch `@fix-agent` per the **Correction
Dispatch** contract above: **one dispatch for the whole wave**, `AREAS` and
`ROUTED_ROWS` derived from the build errors and validator output, and the `ATTEMPT`
counter tracked here. The cap is `MAX_ATTEMPTS = 3` per wave.
