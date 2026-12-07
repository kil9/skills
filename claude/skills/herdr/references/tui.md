# herdr TUI (HERDR_ENV=1)

언제 읽는가: `HERDR_ENV=1` 인 herdr TUI 안에서 herdr cli 로 workspace·tab·pane 을 다루거나 에이전트를 띄울 때(앱이면 읽지 않는다).

## concepts

**workspaces** are project contexts. each workspace has one or more tabs. unless manually renamed, a workspace's label follows the first tab's root pane — usually the repo name, otherwise the root pane's current folder name.

**tabs** are subcontexts inside a workspace. each tab has one or more panes.

**panes** are terminal splits inside a tab. each pane runs its own process — a shell, an agent, a server, anything.

**agent status** is detected automatically by herdr. the api exposes one public field for it:

- `agent_status` — `idle`, `working`, `blocked`, `done`, `unknown`

`idle` and `done` are the **same underlying ready-for-input state**, split by whether the work has been
seen: `done` is that state reached by background work in a tab you have not looked at. what marks it
seen is focusing the tab, or targeting the pane/agent with a *focus* command — **CLI reads do not mark
it seen**, so polling with `agent get` or `pane read` will never turn a `done` into an `idle`. this is
exactly why the bare wait (matching both) is the only safe form.

`blocked` means herdr recognized an approval or question UI. `unknown` means an agent is present but
herdr cannot classify it confidently — it is **not** evidence that the work finished.

plain shells still exist as panes, but herdr's sidebar agent section intentionally focuses on detected agents rather than listing every shell.

**ids** — a workspace id is an opaque handle like `w19`; its tabs and panes are namespaced under it,
`w19:t1` and `w19:p4` (kil9 note, verified 2026-08-21 on herdr 0.8.2 — the old positional `1` /
`1:1` / `1-1` shapes are gone. the part after `w` is not a number either: 0.8.0 gave `wHW`, 0.8.2
`w19`, and 0.9.1 `w1D` / `w1D:p4` on 2026-09-18 — treat it as an opaque token). a pane's
number is scoped to its workspace, not its tab: `w19:p2` may well live in `w19:t2`. never assemble an
id from parts; read whole ids out of responses.

`workspace list` also carries a separate human-facing `number` (`1`, `2`, …) — that is the sidebar
position, **not** an id. passing it where a `workspace_id` is expected fails.

important: ids are for the current live session only. re-read them from `workspace list`, `tab list`,
`pane list`, `pane current`, or create/split responses when you need a current id. do not guess that
an older `w19:p3` is still the same pane later. `pane move` in particular **mints a new pane id** when
it crosses into another workspace — continue with `.result.move_result.pane.pane_id`, not the value you
passed in (the old one comes back as `.result.move_result.previous_pane_id` and only resolves for the
moved process's own inherited context).

**agent names** must match `[a-z][a-z0-9_-]{0,31}` and be unique among live agents; a name follows the
pane's current occupant and is cleared when that agent exits or is replaced. agent commands take a live
name or the hosting pane id — never a terminal id or a bare kind label. (lowercase `<role>-<model>`
names like `reviewer-opus` are valid as-is.)


## discover yourself

identify the pane running this command, then list its neighbors:

```bash
herdr pane current --current
herdr pane list
```

Use the id returned by `pane current --current` as your own. The UI-focused pane may belong to
another session; focus is not evidence of ownership.

list workspaces:

```bash
herdr workspace list
```

## command reference

crud syntax for tabs, panes, workspaces, and waits lives in
**[`references/commands.md`](references/commands.md)** — read it when you need a command shape.
`herdr <subcommand> --help` is authoritative if it drifts. the sections below are what you cannot
look up: recipes that compose these commands, and traps learned by failing.


## recipes

### spawn a new agent and give it a task

spawning takes **three** commands: make the pane, attach the agent with its task, wait. `agent start`
does not create panes (kil9 note, re-verified 2026-08-04 on herdr 0.8.0 — the old one-step
`agent start --split --cwd -- claude ...` form no longer exists):

```bash
# 1) make the pane. --current anchors to YOUR pane; --cwd lives here now, not on agent start.
#    --env forwards the ccs profile; without it the worker comes up "Not logged in".
PID=$(herdr pane split --current --direction right --no-focus --cwd /path/to/repo \
    ${CLAUDE_CONFIG_DIR:+--env "CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR"} \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["result"]["pane"]["pane_id"])')

# 2) attach the agent. everything after `--` is the agent's own argv (flags only here).
#    retry ONLY on agent_pane_busy: the fresh shell is still sourcing its rc (0.9.1).
for _ in $(seq 1 20); do
  out=$(herdr agent start reviewer --kind claude --pane "$PID" \
    -- --model opus --effort medium --dangerously-skip-permissions 2>&1) && break
  echo "$out" | grep -q agent_pane_busy || { echo "$out" >&2; break; }
  sleep 0.5
done

# 3) submit the task and wait in one call. --wait settles on idle, done, OR blocked.
herdr agent prompt reviewer \
  "review the test coverage in src/api/. write the result to /path/to/repo/scratchpad/reviewer.md" \
  --wait --timeout 600000
cat /path/to/repo/scratchpad/reviewer.md      # retrieve via file, not pane read
```

**`agent prompt` submits atomically on 0.8.0** — text plus an encoded Enter in one request, honoring
the pane's live bracketed-paste mode. this reverses the 0.7.5 rule that it "does not press Enter", and
it is why the opening prompt no longer has to ride in argv (measured 2026-08-04: `agent prompt … --wait`
returned in 11s with the task's output file written). passing the prompt as a positional argv arg to
claude still works and is fine when you want the task visible in the pane's own scrollback from the
first frame; both are supported.

**do not open with `agent wait --until working` on 0.8.0.** `agent start` now returns only once the
pane is interactive-ready (`interactive_ready: true` in its response), which takes long enough that a
short task can already be *finished* by the time it returns — the working transition then never
arrives and the wait burns its whole timeout (measured 2026-08-04: a full 60s on a task that had
already written its output file). `agent prompt --wait` has its own guard and needs no help: a prompt
sent from a non-working state must produce an observed lifecycle change within 5s or herdr returns
`agent_prompt_stalled` rather than hanging. reach for `--until` only for a state-specific wait, e.g.
`agent wait <name> --until blocked` to catch an already-running agent asking for input.

**prefer `agent prompt` over `pane run` for anything typed into an agent.** `pane run` types and
presses Enter for an ordinary shell reliably (verified 2026-08-04), but into a claude TUI it has been
seen to leave its text sitting unsubmitted at the `❯` prompt with the agent idle — observed once on
0.8.0 right after a completed turn, **and not reproduced** on a later identical attempt the same day,
so treat it as probabilistic rather than as a rule about timing. `agent prompt` is the surface with the
atomic-submit guarantee. if you do use `pane run` on an agent, verify with `pane read --source visible`
and send Enter yourself (`pane send-keys <id> Enter`) when the text is still there.


**pick the split direction from the pane's geometry**, not by habit: `herdr pane layout --pane <id>`
(or `--current`) reports it — split a wide pane `right`, a narrow or tall one `down`. repeated
same-direction splits leave columns too narrow to read.

`--cwd` on the split is required in practice: without it the new pane inherits the herdr server's cwd (usually `~`), not your repo. `pane split --env KEY=VALUE` sets env for the launched shell — **forward `CLAUDE_CONFIG_DIR` whenever it is set** (ccs profile). without it the worker starts against the default config dir, shows "Not logged in", and every prompt dies instantly as `agent_prompt_stalled` (measured 2026-09-18).

this path is also the only place you control **effort**: `--effort <level>` in the agent's argv works and is visible in the spawned pane's banner (`Opus 5 with medium effort`). pick the level per the effort policy in the global rules — the Agent-tool path has no effort knob at all.

**what a pane actually costs** (kil9 note, measured 2026-07-25 on herdr 0.7.5 with Opus 5, same trivial task; the earlier numbers were Haiku on 2026-07-12). startup + one turn is ~6s (split 0.06s + `agent start` 3.2s + first response 2.7s), on par with the old ~7s. the prefix (first-turn `cache_write`) is 67k for a pane (two samples: 66,684 / 66,763) vs 50k for an Agent-tool subagent — 1.3x, same order of magnitude. so the real cost of a pane is not tokens but the **completion-detection round trip and orchestration chores**, a constant per task. a fork reuses the leader's prefix cache, so anything a fork can do is always cheapest that way.

**a pane sometimes pays the prefix twice.** in one of those two samples the second turn came back with `cache_read=0` and regenerated the prefix, putting total `cache_write` at 134k against 68k for the healthy sample. the Agent-tool path never did this. it is probabilistic — one measurement will not show it — and when it hits, the pane costs double.


## the binary ships its own skill — read it when in doubt

`herdr --skill` (0.8.0+) prints the agent skill bundled with the running binary: ~215 lines stating
herdr's own contract for ids, lifecycle states, spawning, and reading. it is version-locked to the
binary in your PATH, so it cannot drift the way this file can. **this file is the measured layer on
top of it** — the traps below are things the bundled skill does not tell you, and where the two
disagree, prefer whichever was verified more recently and say so. (a 2026-08-04 pass reconciled them
on 0.8.0; the bundled skill was right about error streams, `wait-output` semantics, and atomic prompt
submission, and this file keeps its own line on retrieving results by file. 0.8.2 rewrote the bundled
skill wholesale — new id examples, geometry-driven splits, `agent_blocked`/`agent_not_ready`, and a
much narrower trigger clause telling an agent to use herdr only when the user names it. a 2026-08-21
pass folded its facts in; the trigger clause is deliberately **not** adopted — when to reach for a
pane is decided by the global rules, not by the vendor's default. a 2026-09-18 pass on 0.9.1 kept
that stance; what 0.9.1 added is `--machine` remote control, the `terminal` group, the "run a group
with no subcommand to print its help" discovery rule, and the history-collection claim that the
retrieval trap above measured against.)

discovery rules the bundled skill states and we follow: `herdr <group>` with no subcommand prints that
group's usage, but **bare `herdr` launches or attaches the TUI** and a nested mutating command with
omitted arguments may simply run with defaults (`herdr workspace create` does) — never probe those.
client and server can differ after an update; `herdr status` shows both versions before you lean on a
new server feature.


## command groups this skill does not cover

these exist on 0.9.1 and are not described anywhere above — reach for `herdr <group>` before
assuming a capability is missing:

- `herdr --machine <label-or-id> <command>` — run any API command against a saved SSH machine's session (`herdr machine list|add|rename|remove|enable|disable` manages the profiles; this machine has none as of 2026-09-18). the prefix goes on discovery and every later command; local ids, `--current`, and `HERDR_*` do not identify remote panes. do not combine it with `--session`/`--remote`, and touch profiles only when the user asks. a connection failure does not prove a mutation was not applied — inspect remote state before retrying.
- `herdr terminal attach|session control|session observe|title set|title clear` — attach to or observe a raw terminal by terminal id, and set the pane title.

- `herdr worktree list|create|open|remove` — git worktree-backed workspaces, first-class. relevant to any parallel-worker flow that would otherwise hand-roll `git worktree add`.
- `herdr integration install|uninstall|status` — built-in per-agent integrations (this is what an opencode pane needs before its history is readable).
- `herdr api snapshot|schema` — the whole live session as one json document, and the bundled socket-api schema. `api snapshot` is usually cheaper than several `list` calls.
- `herdr agent explain` — why herdr detected (or failed to detect) an agent in a pane. the first thing to run when a spawn "worked" but no agent shows up. `--file PATH --agent LABEL` runs the same detector over a captured transcript.
- `herdr agent attach [--takeover]` — hand an already-running pane agent over to this session. `agent rename <target> <name>|--clear` and `agent focus <target>` (focus marks a `done` as seen).
- `herdr pane report-agent|report-metadata`, `workspace report-metadata` — integration-side hooks that push agent state, titles, and tokens into herdr; not something a worker recipe needs.
- `herdr pane neighbor|edges|layout|zoom|swap|process-info` — geometry and layout queries, plus what is actually running in a pane.
- `herdr session list|attach|stop|delete`, `herdr notification show`, `herdr config check|reset-keys`, `herdr channel show|set`.

