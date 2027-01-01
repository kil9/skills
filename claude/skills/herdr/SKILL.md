---
name: herdr
description: "Control herdr from inside it: workspaces, tabs, panes, spawning agents, reading output. Use inside herdr."
---

# herdr — agent skill

before using this skill, check which herdr you are in — by env, never by which binaries are on PATH (a machine can have both installed):

- `HERDR_ENV=1` → the herdr TUI. everything below applies.
- `HC_TERMINAL_SOCKET` set and no `HERDR_ENV` → the **Herdr app** (herdr-core). a different system: read [`references/app.md`](references/app.md) and do not use the `herdr` cli at all.
- neither → say you are not running inside herdr and stop. do not inspect or control the focused herdr pane from outside herdr.

you are running inside herdr, a terminal-native agent multiplexer. herdr gives you workspaces, tabs, and panes — each pane is a real terminal with its own shell, agent, server, or log stream — and you can control all of it from the cli.

this means you can:

- see what other panes and agents are doing
- create tabs for separate subcontexts inside one workspace
- split panes and run commands in them
- start servers, watch logs, and run tests in sibling panes
- wait for specific output before continuing
- wait for another agent to finish
- spawn more agent instances

the `herdr` binary is available in your PATH. its workspace, tab, pane, and wait commands talk to the running herdr instance over a local unix socket.

if you need the raw protocol or full api reference, read the [socket api docs](https://herdr.dev/docs/socket-api/).


## where the details live — read the side that matches your env check

- 앱(hc)일 때 → [`references/app.md`](references/app.md) 를 읽는다 (`hc`/`herdr-app` 명령, 앱에서 claude 띄우기, 라벨로 pane·space 만들기, Windows·Git Bash 함정).
- TUI(`HERDR_ENV=1`)일 때 → [`references/tui.md`](references/tui.md) 를 읽는다 (concepts·ids, discover yourself, 에이전트 spawn recipe, pane 비용, 번들 스킬 조정, 이 스킬이 다루지 않는 command groups).
- the traps and safety rules below stay here because they apply before anything else; the traps list belongs to the TUI spawn recipe in `references/tui.md` ("the recipe above" means that file).

## command reference

crud syntax for tabs, panes, workspaces, and waits lives in
**[`references/commands.md`](references/commands.md)** — TUI 에서 command shape 가 필요할 때 읽는다.
`herdr <subcommand> --help` is authoritative if it drifts. the sections in `references/tui.md` and below are what you cannot
look up: recipes that compose these commands, and traps learned by failing.

## spawn traps (TUI)

non-obvious traps (each burns a fresh session if you skip it). the ones about spawning, waiting,
and submitting were re-verified 2026-08-04 against herdr 0.8.0 by actually spawning a worker, and the
split -> start -> prompt -> read path again on 0.9.1 (2026-09-18); permissions and folder trust were
not re-run and carry over from 0.7.5:

- **anchor with `--current`, not `$HERDR_PANE_ID`.** the `HERDR_*` env vars are captured at pane start and go **stale** when the pane is later moved — a real session had `HERDR_WORKSPACE_ID=wAJ` while it was actually sitting in `wAQ`, and every spawn using it failed. `--current` asks the server where you are right now. (pane ids are **not** recycled — measured 2026-08-21 on 0.8.2, split -> close -> split handed out `p5` then `p6` — so a stale id fails loudly rather than aiming at someone else's pane. re-read ids anyway: a pane can be closed or moved out from under you.)
- **`agent start` needs `--kind` and an existing pane.** signature is `agent start <NAME> --kind <KIND> --pane <ID> [-- AGENT_ARGV...]`. `--workspace`, `--tab`, `--split`, `--no-focus`, and `--cwd` are all gone from it; the canonical executable comes from `--kind` (`claude`, `codex`, `agy`, …), so `-- claude ...` becomes `-- <claude's own flags>`.
- **`agent start` right after `pane split` fails fast with `agent_pane_busy` on 0.9.1** — it now demands an *available* shell (the shell itself in the foreground, at its prompt), and a pane split a moment ago is still sourcing zsh rc. measured 2026-09-18: first attempt `agent_pane_busy` every time, success on a retry ~1-5s later. so retry, but **only on that code** (the recipe loop above). once it does start, it still waits for interactive readiness itself (`--timeout <MS>`, default 30000, max 300000) and answers with `interactive_ready: true` — which is *why* the working-wait above backfires. any other failure is real; retrying blind just re-burns the readiness timeout.
- **`agent prompt` presses Enter now** (0.8.0), atomically and bracketed-paste-aware. the 0.7.5 trap — text left sitting in the input box — is gone. `agent_prompt_stalled` on 0.9.1 means no `working` or `blocked` state was *observed* within 5s, which is not the same as "the agent hung": a turn that finishes in under a poll also lands here. measured 2026-09-18 — a worker without the ccs env answered "Login expired · Please run /login" instantly and the prompt came back stalled with status `idle`. so on stalled, `agent read --source visible` before resubmitting. `pane run` into an agent is the one that has been seen to swallow Enter (above), so prompt through the agent surface.
- **a blocked agent refuses prompts outright** (0.8.2, from `agent prompt --help`): submission is rejected with `agent_blocked` *before any input is sent*, so a worker sitting on a permission or trust dialog cannot be nudged with `agent prompt` at all. read the dialog (`agent read`/`pane read --source visible`) and answer it with `send-keys` first. the bundled 0.8.2 skill says `agent start` likewise returns `agent_not_ready` immediately when the agent comes up blocked, while keeping the name usable for `agent read` and `agent send-keys` (not re-measured here) — that is the shape the folder-trust trap below now takes.
- **never wait on `--until idle`.** a finished pane you have not looked at reports `done`, not `idle`, so an idle wait runs to the timeout (measured: a full 300s while the task had finished in 19s). the bare `agent wait <name> --timeout <MS>` matches idle, done, **and** blocked — which also means a permission prompt wakes you instead of hanging. `--status` is spelled `--until` now. (`done` for an unfocused worker re-confirmed on 0.8.0; note a pane can also settle straight to `idle`, which is exactly why the bare wait is the only safe form.)
- **`agent wait --until working` is a trap on the spawn path.** see the recipe above: `agent start` returns interactive-ready, by which point a short task may already be done, and the transition never comes. keep it only for prompts submitted into a live agent, with a short timeout and `|| true`.
- **unattended runs need `--dangerously-skip-permissions`.** a spawned claude starts in the default interactive permission mode and goes `blocked` (see `pane list` status) on the very first tool call, waiting on a "Do you want to proceed?" prompt. an already-blocked pane can be approved with `herdr pane send-keys <id> Enter` (default highlight is "1. Yes"), but every new command re-prompts, so spawn with skip from the start.
- **retrieve the result via a file, not `pane read`.** claude's TUI collapses its final answer, so `pane read --source recent/visible/recent-unwrapped` often returns nothing usable — the pane runs on the terminal's alternate screen, and rows that scroll off it never enter herdr's host scrollback, so a bigger `--lines` cannot recover them. put "write the result to <repo>/scratchpad/<name>.md" in the task from the start and `cat` that file. **the bundled skill disagrees here** — it says to ask for file output only as a fallback after a failed read, and 0.9.1 adds that for "supported idle agents" `--lines` can collect application-owned history. measured 2026-09-18 on 0.9.1 with a `done` claude worker (herdr's claude integration not installed in the ccs profile): a 150-line answer read back with `--lines 400` on every source, `agent read` and `pane read` alike, yielded only the last 13 rows. whether `herdr integration install claude` changes that is untested. for claude workers we ask up front on purpose: the failed read is the common case, not the exception, and discovering it afterwards costs a whole extra round trip to an agent that has already gone idle. reserve `pane read` for progress checks. note also that claude may render a *suggested* follow-up in the input box, so text sitting at the `❯` prompt is not proof that your own input landed.
- **a fresh cwd triggers claude's folder-trust prompt.** on the first run in a directory claude has never seen, an "Is this a project you trust?" prompt appears before the task starts — `--dangerously-skip-permissions` does NOT bypass it, and herdr detects the pane as **idle** (not blocked), so the working-wait times out. confirm with `pane read --source visible`, then approve with `herdr pane send-keys <id> Enter` (default highlight is "1. Yes, I trust this folder"). already-trusted directories (existing repos) don't prompt.


## safety rules that cost a session when broken

- never `herdr server stop` from inside an active session, and never kill the main herdr process — it takes every pane's processes with it. use a named test session for experiments that need their own server.
- never (re)launch the herdr app or server straight from a Claude Bash tool shell — `open` included. the new process inherits `CLAUDECODE=1` and `CLAUDE_CODE_CHILD_SESSION=1`, every pane shell inherits them from it, and every claude started there treats itself as a child session and stops saving its transcript ("Transcript saving is off — inherited CLAUDE_CODE_CHILD_SESSION marker"; measured 2026-10-31 after `open ~/Applications/Herdr.app` during install). ask the user to launch it from Dock/Finder, or strip the markers: `env -u CLAUDECODE -u CLAUDE_CODE_CHILD_SESSION open ~/Applications/Herdr.app`. to diagnose, `ps eww -o command= -p <pid> | tr ' ' '\n' | grep ^CLAUDE` on `herdr-core serve` — that daemon spawns the pane shells and survives ⌘Q of the app, so relaunching the app alone fixes nothing. the fix is `herdr-core server stop` (ends every pane's program), then quit and relaunch the app from Dock so it starts a clean core. never `herdr-core server restart` from a pane: the pane shell carries the markers into the new server.
- do not close workspaces, tabs, or panes you did not create.
- a pane you created may have been taken over: the user can type into your test tab. read the screen in one call, check the last prompt is yours and the state is not `working`, and only then kill in a separate call. chaining read and kill ended an agy session mid-turn on a prompt the user had typed (2027-01-02; `agy --conversation <id>` from `agy conversations list` resumes it).
- `--no-focus` for background work; the user's focus is theirs.
- omitting a target does not mean "me" — it can resolve to the UI-focused pane, which may belong to the user or another client. use `--current`, an explicit id, or a live agent name.


## further reading

- recipes for the other branches — run a server, run tests, watch or coordinate with another pane: [`references/recipes.md`](references/recipes.md)
- spawning an `agy` agent instead of claude: [`references/agy-spawn.md`](references/agy-spawn.md)
- which commands print json vs text, and where ids live in the response: [`references/output-shapes.md`](references/output-shapes.md)
- worker panes for `/start-backlog` parallel runs (worktree workers, result files, coaching): [`references/backlog-pane-worker.md`](references/backlog-pane-worker.md)
- full command reference: [`references/commands.md`](references/commands.md)
