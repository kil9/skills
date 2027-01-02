#!/usr/bin/env python3
"""맡긴 일의 기록을 저장소와 상관없이 같은 모양으로 남긴다.

  agent-run.py exec TASK-1 --tool codex --model M --log F [--brief F] -- 명령...   CLI 를 돌리고 시작·끝·결과를 적는다
  agent-run.py start TASK-1 [TASK-2] --tool agent --model M --agent-id ID [--brief F]   이미 띄운 것을 적는다
  agent-run.py end <기록 id | agent id | TASK-1> done|failed|stopped|limit|decision [--note 글]
  agent-run.py list

기록은 ${AGENT_RUNS_DIR:-${XDG_STATE_HOME:-~/.local/state}/agent-runs}/<id>.json 한 파일씩이다. 기록을 못 써도
경고만 하고 맡긴 일은 그대로 돈다. exec 는 한도 소진을 종료 코드 0 이어도 limit 로 적고 명령의 종료 코드로 끝난다.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

RESULTS = ("done", "failed", "stopped", "limit", "decision")
KEEP_SEC = 14 * 86400
REPORT_MAX = 20000
LIMIT_RE = re.compile(r"RESOURCE_EXHAUSTED|hit your [\w\- ]*limit|usage limit|quota reached", re.I)
DECISION_RE = re.compile(r"결정 필요[* ]*[:：][\s*-]*(\S.*)|^[#* ]*결정 필요[* ]*\n[\s*-]*(\S.*)", re.M)
NO_DECISION_RE = re.compile(r"없|[^?]{0,40}없(음|다|습니다)\W*$")


def runs_dir() -> Path:
    if os.environ.get("AGENT_RUNS_DIR"):
        return Path(os.environ["AGENT_RUNS_DIR"]).expanduser()
    return Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "agent-runs"


def warn(msg: str) -> None:
    print(f"agent-run: {msg}", file=sys.stderr)


def save(rec: dict) -> None:
    try:
        d = runs_dir()
        d.mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = d / f".{rec['id']}.{os.getpid()}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(rec, f, ensure_ascii=False, indent=1)
        os.replace(tmp, d / f"{rec['id']}.json")
    except OSError as e:
        warn(f"기록을 쓰지 못했다: {e}")


def load_all() -> list[dict]:
    out = []
    for f in runs_dir().glob("*.json"):
        try:
            rec = json.loads(f.read_text(encoding="utf-8"))
            if isinstance(rec, dict) and rec.get("id") == f.stem:
                out.append(rec)
        except (OSError, ValueError):
            continue
    return sorted(out, key=lambda r: r.get("started") or 0)


def prune(now: float) -> None:
    for rec in load_all():
        if rec.get("ended") and now - rec["ended"] > KEEP_SEC:
            (runs_dir() / f"{rec['id']}.json").unlink(missing_ok=True)


def task_id(s: str) -> str:
    return f"TASK-{s}" if re.fullmatch(r"[\d.]+", s) else s.upper()


def main_repo(path: str) -> str | None:
    """worktree 안이어도 본 저장소 경로를 준다."""
    try:
        r = subprocess.run(["git", "-C", path, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                           capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return None
    common = r.stdout.strip()
    if r.returncode or not common:
        return None
    return os.path.dirname(common) if os.path.basename(common) == ".git" else common


def proc_start(pid: int) -> str | None:
    """pid 가 재사용됐는지 가리는 값. /proc 이 없는 OS 에서는 None."""
    try:
        return Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[19]
    except (OSError, IndexError):
        return None


def account_of(args: argparse.Namespace, cmd: list[str]) -> str | None:
    if args.account:
        return args.account
    if args.tool not in ("agent", "claude"):
        return None
    conf = os.environ.get("CLAUDE_CONFIG_DIR", "")
    for a in cmd:
        if a.startswith("CLAUDE_CONFIG_DIR="):
            conf = a.split("=", 1)[1]
    return os.path.basename(conf.rstrip("/")) or None


def new_record(args: argparse.Namespace, cmd: list[str]) -> dict:
    now = time.time()
    tasks = [task_id(t) for t in args.tasks]
    where = os.path.abspath(os.path.expanduser(args.worktree or "."))
    full = lambda p: os.path.abspath(os.path.expanduser(p)) if p else None  # noqa: E731
    return {
        "v": 1, "id": f"{time.strftime('%Y%m%d-%H%M%S')}-{re.sub(r'[^A-Za-z0-9.-]', '_', tasks[0])}-{os.getpid()}",
        "tasks": tasks, "title": args.title, "tool": args.tool, "account": account_of(args, cmd), "model": args.model,
        "repo": full(args.repo) or main_repo(where) or where, "worktree": where if args.worktree else None,
        "brief": full(args.brief), "log": full(args.log), "agent_id": getattr(args, "agent_id", None),
        "lead_session": os.environ.get("CLAUDE_CODE_SESSION_ID"), "pid": None, "pid_start": None,
        "started": now, "ended": None, "result": None, "exit": None, "note": None, "report": None,
    }


def parse_output(text: str) -> tuple[str, bool | None]:
    """출력에서 (마지막 보고, 오류 여부)를 꺼낸다. 오류 여부를 말해 주지 않는 형식이면 None."""
    for line in reversed(text.splitlines()):
        if not line.startswith("{"):
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if "is_error" in d and "result" in d:
            return str(d["result"]), bool(d["is_error"])
        if "status" in d and ("response" in d or "error" in d):
            bad = str(d["status"]).upper() not in ("SUCCESS", "OK", "COMPLETED")
            return "\n".join(str(d[k]) for k in ("response", "error") if d.get(k)), bad
    m = list(re.finditer(r"^tokens used\n[\d,]+\n", text, re.M))  # codex exec 는 이 뒤에 마지막 답만 쓴다
    if m:
        return text[m[-1].end():].strip(), None
    return "\n".join(text.splitlines()[-60:]), None


def question(report: str) -> str | None:
    """보고가 사용자에게 묻는 질문. '결정 필요: 없음' 은 질문이 아니다."""
    found = (m[1] or m[2] for m in DECISION_RE.finditer(report))
    return next((q.replace("**", "") for q in found if not NO_DECISION_RE.match(q)), None)


def judge(text: str, code: int) -> tuple[str, str]:
    report, bad = parse_output(text)
    # 한도 문구는 맡긴 일이 다루는 코드에도 나올 수 있어 실패했을 때와 도구가 쓴 오류 줄에서만 찾는다.
    if re.search(r"^AGY_ERROR:.*RESOURCE_EXHAUSTED", text, re.M) or ((bad or code) and LIMIT_RE.search(report[-3000:])):
        return "limit", report
    if code < 0 or code in (130, 137, 143):
        return "stopped", report
    if bad or code:
        return "failed", report
    return ("decision" if question(report) else "done"), report


def cmd_exec(args: argparse.Namespace) -> int:
    cmd = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not cmd:
        warn("-- 뒤에 돌릴 명령이 없다")
        return 2
    args.worktree = args.worktree or os.getcwd()
    rec = new_record(args, cmd)
    rec["pid"], rec["pid_start"] = os.getpid(), proc_start(os.getpid())
    prune(rec["started"])
    save(rec)
    code, got = 127, []
    try:
        with open(rec["log"], "wb") as log:
            child = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, cwd=args.worktree)

            def forward(sig: int, _frame: object) -> None:
                got.append(sig)
                child.send_signal(sig)

            for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
                signal.signal(s, forward)
            code = child.wait()
        text = Path(rec["log"]).read_text(encoding="utf-8", errors="replace")
        result, report = judge(text, code)
        if got and result != "limit":
            result = "stopped"
    except OSError as e:
        result, report = "failed", str(e)
    rec.update(ended=time.time(), result=result, exit=code, report=report[-REPORT_MAX:])
    save(rec)
    print(f"{rec['id']} {result} (exit {code}) {rec['log']}\n\n{report[-6000:]}")
    return 128 - code if code < 0 else code


def cmd_start(args: argparse.Namespace) -> int:
    rec = new_record(args, [])
    # SendMessage 로 이어 간 서브에이전트는 같은 기록을 다시 연다.
    old = next((r for r in reversed(load_all()) if args.agent_id and r.get("agent_id") == args.agent_id), None)
    if old:
        old.update(ended=None, result=None, note=None, tasks=sorted({*old["tasks"], *rec["tasks"]}))
        rec = old
    prune(time.time())
    save(rec)
    print(rec["id"])
    return 0


def cmd_end(args: argparse.Namespace) -> int:
    runs = load_all()
    hit = [r for r in runs if args.key in (r["id"], r.get("agent_id"))]
    if not hit:
        # 태스크 번호는 저장소마다 겹친다.
        repo = os.path.abspath(os.path.expanduser(args.repo)) if args.repo else main_repo(".")
        hit = [r for r in runs if task_id(args.key) in r["tasks"] and r.get("repo") == repo]
        hit = [r for r in hit if not r.get("ended")] or hit
    if not hit:
        warn(f"'{args.key}' 의 기록이 없다(다른 저장소면 --repo)")
        return 1
    rec = hit[-1]
    rec.update(ended=time.time(), result=args.result, note=args.note)
    save(rec)
    print(f"{rec['id']} {args.result}")
    return 0


def cmd_list(_args: argparse.Namespace) -> int:
    for r in load_all():
        who = " ".join(x for x in (r.get("account"), r["tool"], r.get("model")) if x)
        print(f"{r['id']}  {r.get('result') or '열림'}  {who}  {os.path.basename(r.get('repo') or '')}")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="verb", required=True)
    for verb in ("exec", "start"):
        s = sub.add_parser(verb)
        s.add_argument("tasks", nargs="+", metavar="TASK")
        s.add_argument("--tool", required=True, help="agent, claude, codex, agy, pane ...")
        s.add_argument("--model")
        s.add_argument("--account", help="Claude 는 CLAUDE_CONFIG_DIR 에서 읽으니 생략해도 된다")
        s.add_argument("--title")
        s.add_argument("--repo")
        s.add_argument("--worktree")
        s.add_argument("--brief", help="지시서 파일")
        s.add_argument("--log", required=verb == "exec")
        if verb == "start":
            s.add_argument("--agent-id")
    e = sub.add_parser("end")
    e.add_argument("key")
    e.add_argument("result", choices=RESULTS)
    e.add_argument("--note")
    e.add_argument("--repo")
    sub.add_parser("list")
    argv, command = sys.argv[1:], []
    if argv[:1] == ["exec"] and "--" in argv:
        i = argv.index("--")
        argv, command = argv[:i], argv[i + 1:]
    args = p.parse_args(argv)
    args.command = command
    return {"exec": cmd_exec, "start": cmd_start, "end": cmd_end, "list": cmd_list}[args.verb](args)


if __name__ == "__main__":
    sys.exit(main())
