#!/bin/bash
set -euo pipefail

# Herdr 앱 우측 backlog 패널(herdr-app/mods/k9-backlog, F11)의 재료 — 현재 디렉터리 프로젝트의 backlog 를
# JSON 한 덩어리로 낸다: {root, backlog, milestones:[{id,title,tasks:[...]}], unassigned:[...], error}.
# 앱이 포커스 pane 의 머신·cwd 에서 hc exec 로 부른다. 그리기는 mod 몫이다.
# `--task TASK-N` 은 한 태스크의 plain 본문을 낸다(행 펼치기용). `--extras`·`--file` 은 draft·문서 보기용(아래 주석). `--archive TASK-N`·`--archive-milestone m-N` 은 보관·커밋·push(아래 주석).
# python 은 3.9 호환으로 쓴다 — 맥 앱의 exec PATH 에서는 /usr/bin/python3(3.9)가 잡힌다.

# 비대화형 exec 에서 backlog·gh 가 PATH 에 없으면 source 할 zsh rc. 패널 mod 가 설정의 shellRc 로 넘긴다.
K9_SHELL_RC="${K9_SHELL_RC:-$HOME/.zshrc}"
# Windows python 은 기본 인코딩이 cp949 라 JSON 의 — 등에서 죽는다(doc-32 §6). 다른 OS 엔 무해하다.
export PYTHONUTF8=1
# Windows(Git Bash)에는 python3 가 없고 python 만 있다 — python3 를 먼저, 없으면 python 을 고른다.
PY=$(command -v python3 || command -v python || true)
[ -n "$PY" ] || { echo "python3·python 을 찾지 못했다 — 이 머신의 PATH 를 확인하세요." >&2; exit 1; }
ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd -P)
# 다른 repo 의 backlog 를 보는 repo: backlog/ 가 없고 루트에 .backlog-root(그 repo 경로 한 줄, 이 루트 기준 상대 경로 가능)가
# 있으면 그 repo 를 ROOT 로 삼는다 — 예: 설정만 다른 체크아웃이 원본 repo 의 backlog 를 볼 때(.backlog-root 에 ../원본). 낸 JSON 의 via 에
# 원래 루트를 실어 패널이 '넣기' 대신 그 repo 에 새 탭을 열게 한다(지금 터미널의 cwd 엔 backlog 가 없다).
VIA=
if [ ! -d "$ROOT/backlog" ] && [ -f "$ROOT/.backlog-root" ]; then
  ref=$(head -1 "$ROOT/.backlog-root" | tr -d '\r')
  case $ref in /*|[A-Za-z]:*) ;; *) ref="$ROOT/$ref" ;; esac
  if [ -d "$ref/backlog" ]; then
    VIA=$ROOT
    ROOT=$(git -C "$ref" rev-parse --show-toplevel 2>/dev/null || (cd "$ref" && pwd -P))
  fi
fi
export K9_BACKLOG_VIA=$VIA

emit() {
  "$PY" - "$ROOT" "$@" <<'PY'
import json, os, re, sys
root = sys.argv[1]
mode = sys.argv[2]
out = {"root": root, "backlog": mode != "none", "milestones": [], "unassigned": [], "error": None,
       "via": os.environ.get("K9_BACKLOG_VIA") or None}
if mode == "error":
    out["error"] = open(sys.argv[3], encoding="utf-8", errors="replace").read().strip()[-400:]
elif mode == "ok":
    ms_text = open(sys.argv[3], encoding="utf-8").read()
    tasks = json.load(open(sys.argv[4], encoding="utf-8"))["tasks"]
    active, _, done_text = ms_text.partition("Completed milestones")
    pat = r"^\s*(m-\d+):\s*(.*?)(?:\s+\(\d+/\d+ done\))?\s*$"
    order = [{"id": m.group(1), "title": m.group(2), "tasks": []} for m in re.finditer(pat, active, re.M)]
    by_id = {m["id"].lower(): m for m in order}
    # 완료됐지만 보관 안 된 마일스톤·이미 보관된 마일스톤을 가리키는 태스크도 빠뜨리지 않는다 — 활성 마일스톤 뒤에
    # 그 마일스톤 묶음을 따로 만든다(보관된 것은 제목을 몰라 id 에 '(보관됨)' 을 붙인다).
    done_title = {m.group(1).lower(): m.group(2) for m in re.finditer(pat, done_text, re.M)}
    extra = []
    def group_of(ms):
        key = ms.lower()
        if key not in by_id:
            g = {"id": ms, "title": done_title.get(key) or f"{ms} (보관됨)", "tasks": []}
            by_id[key] = g
            extra.append(g)
        return by_id[key]
    def num(t):
        m = re.search(r"(\d+)", t["id"])
        return int(m.group(1)) if m else 0
    # 막힘 사유: CLI JSON 에 notes 가 없어 그 태스크 파일의 Implementation Notes 첫 줄을 직접 읽는다(막힘 태스크만).
    # kind 는 패널이 이모지로 가르는 막힘 종류다 — decide(결정)·check(확인)·wait(대기)·other.
    def notes_head(tid):
        d = os.path.join(root, "backlog", "tasks")
        pre = tid.lower() + " - "
        for name in (os.listdir(d) if os.path.isdir(d) else []):
            if name.lower().startswith(pre) and name.endswith(".md"):
                body = open(os.path.join(d, name), encoding="utf-8", errors="replace").read()
                m = re.search(r"<!-- SECTION:NOTES:BEGIN -->\n?(.*?)<!-- SECTION:NOTES:END -->", body, re.S)
                lines = [l.strip() for l in (m.group(1) if m else "").splitlines() if l.strip()]
                return lines[0] if lines else ""
        return ""
    def kind_of(note):
        if re.search(r"결정 필요", note): return "decide"
        if re.search(r"확인 필요|사람 필요|사용자 확인|직접 눌러|실측해야", note): return "check"
        if re.search(r"대기|답변", note): return "wait"
        return "other"
    rows = []
    for t in sorted((t for t in tasks if not t.get("archived")), key=num):
        prio = t.get("priority")
        # upd 는 절대 시각으로 낸다 — 'N시간 전' 은 패널이 그릴 때 센다(상대 시각을 내면 raw 가 매번 달라져 폴링마다 전 행을 다시 그린다).
        row = {"id": t["id"], "title": t["title"], "status": t["status"],
               "ac": [t.get("acceptanceCriteriaCompleted") or 0, t.get("acceptanceCriteriaCount") or 0],
               "upd": t.get("updatedAt") or t.get("createdAt") or None,
               "prio": prio if prio in ("high", "medium", "low") else None}
        if t["status"] == "Blocked":
            note = notes_head(t["id"])
            row["kind"] = kind_of(note)
            row["reason"] = re.sub(r"^(?:[-*]\s*)?Blocked:\s*", "", note)[:240]
        ms = t.get("milestone")
        row["_ms"] = ms.lower() if ms else None
        rows.append(row)
        if ms:
            group_of(ms)["tasks"].append(row)
        else:
            out["unassigned"].append(row)
    # 다음 후보 1-3(next): 할 일 가운데 진행 중 태스크와 같은 마일스톤 → AC 일부 참 → 우선순위 높은 것 → 최근 갱신 순.
    active = {r["_ms"] for r in rows if r["status"] == "In Progress" and r["_ms"]}
    todo = sorted((r for r in rows if r["status"] == "To Do"), key=lambda r: r["upd"] or "", reverse=True)
    pr = {"high": 0, "medium": 1, None: 2, "low": 3}
    todo.sort(key=lambda r: (r["_ms"] not in active, not r["ac"][0] > 0, pr[r["prio"]]))
    for i, r in enumerate(todo[:3]):
        r["next"] = i + 1
    for r in rows:
        del r["_ms"]
    out["milestones"] = order + sorted(extra, key=num)
json.dump(out, sys.stdout, ensure_ascii=False)
print()
PY
}

[ -d "$ROOT/backlog" ] || { emit none; exit 0; }

# --extras: 패널의 'draft·문서' 보기 목록. CLI 를 거치지 않고 파일 frontmatter 를 직접 읽는다 — 빠르고(Windows 에서
# backlog 한 번이 1초 넘는다), CLI 의 git 인식이 항목을 감추는 일도 없다(doc-29 §15). docs/archive 는 이력용이라 뺀다.
# 낸다: {root, backlog, drafts:[{id,title,file}], docs:[...]}. file 은 root 기준 경로이고 --file 이 받는다.
# draft 는 번호 순, 문서는 최근 번호가 위다.
if [ "${1:-}" = --extras ]; then
  "$PY" - "$ROOT" <<'PY'
import json, os, re, sys
root = sys.argv[1]
def items(sub):
    d = os.path.join(root, "backlog", sub)
    out = []
    for name in (os.listdir(d) if os.path.isdir(d) else []):
        if not name.endswith(".md"):
            continue
        head = open(os.path.join(d, name), encoding="utf-8", errors="replace").read(4096)
        fm = re.match(r"---\n(.*?)\n---", head.replace("\r\n", "\n"), re.S)
        # 값이 길면 backlog 가 'title: >-' 아래 들여쓴 줄로 접어 쓴다 — 그 줄들을 공백으로 잇는다.
        meta = {k: (" ".join(more.split()) if v in (">-", ">", "|-", "|") else v.strip("'\""))
                for k, v, more in re.findall(r"^(id|title):[ \t]*(.*?)[ \t]*\n((?:[ \t]+.*\n?)*)", fm.group(1) + "\n", re.M)} if fm else {}
        ident = meta.get("id") or name.split(" - ", 1)[0]
        out.append({"id": ident, "title": meta.get("title") or name[:-3], "file": "backlog/%s/%s" % (sub, name)})
    def num(x):
        m = re.search(r"\d+", x["id"])
        return int(m.group(0)) if m else 0
    return sorted(out, key=num)
out = {"root": root, "backlog": True, "drafts": items("drafts"), "docs": items("docs")[::-1],
       "via": os.environ.get("K9_BACKLOG_VIA") or None}
json.dump(out, sys.stdout, ensure_ascii=False)
print()
PY
  exit 0
fi
# --file backlog/(drafts|docs)/<이름>.md: 그 파일의 frontmatter 뒤 본문을 낸다(draft·문서 행 펼치기용). 그 두 폴더 밖은 거부한다.
if [ "${1:-}" = --file ]; then
  case ${2:-} in
    */../*|../*|*/..) echo "usage: $0 --file backlog/drafts|docs/NAME.md" >&2; exit 2 ;;
    backlog/drafts/*.md|backlog/docs/*.md) ;;
    *) echo "usage: $0 --file backlog/drafts|docs/NAME.md" >&2; exit 2 ;;
  esac
  rel=${2#backlog/*/}
  case $rel in */*) echo "usage: $0 --file backlog/drafts|docs/NAME.md" >&2; exit 2 ;; esac
  [ -f "$ROOT/$2" ] || { echo "$2 가 없습니다(옮겨졌거나 다른 브랜치에 있습니다)" >&2; exit 1; }
  "$PY" - "$ROOT/$2" <<'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8", errors="replace").read().replace("\r\n", "\n")
sys.stdout.write(re.sub(r"\A---\n.*?\n---\n", "", text, count=1, flags=re.S).strip() + "\n")
PY
  exit 0
fi

tmp=$(mktemp -d "${TMPDIR:-/tmp}/k9-ms.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
# 존재가 아니라 동작을 본다(WSL 의 backlog shim 은 있어도 안 돌 수 있다). 안 돌면 K9_SHELL_RC 로 PATH 를 복구한다.
if backlog --version >/dev/null 2>&1; then
  run() { (cd "$ROOT" && backlog "$@"); }
else
  run() { zsh -c 'source "$1"; cd "$2"; shift 2; backlog "$@"' zsh "$K9_SHELL_RC" "$ROOT" "$@"; }
fi
# --task TASK-N: 팝업이 행을 펼칠 때 그 태스크의 본문(plain)을 그대로 낸다(task-574). JSON 이 아니다.
if [ "${1:-}" = --task ]; then
  case ${2:-} in [Tt][Aa][Ss][Kk]-[0-9]*) ;; *) echo "usage: $0 --task TASK-N" >&2; exit 2 ;; esac
  run task "$2" --plain
  exit $?
fi
# --archive TASK-N: 패널의 '보관' 버튼(task-607). backlog task archive 로 archive/tasks 로 옮기고, 그 파일의 두 경로만
# 커밋해 push 한다(옆 세션의 dirty 변경은 건드리지 않는다). 성공하면 stdout 첫 줄이 'archived TASK-N' 이다 — 옛 판
# 스크립트는 이 인자를 모르고 목록 JSON 을 내므로 mod 는 이 표지로 판을 가른다.
# 종료 코드: 0 = 보관·커밋·push 모두 됨, 3 = 보관은 됐고 커밋·push 가 실패(stderr 에 사유), 그 밖 = 보관 실패.
if [ "${1:-}" = --archive ]; then
  case ${2:-} in [Tt][Aa][Ss][Kk]-[0-9]*) ;; *) echo "usage: $0 --archive TASK-N" >&2; exit 2 ;; esac
  n=${2#*-}
  find_file() { find "$ROOT/backlog/$1" -maxdepth 1 -iname "task-$n - *.md" 2>/dev/null | head -1; }
  old=$(find_file tasks)
  [ -n "$old" ] || { echo "backlog/tasks 에 task-$n 파일이 없습니다(이미 보관됐거나 다른 브랜치에 있습니다)" >&2; exit 1; }
  run task archive "$2" >&2 || exit 1
  new=$(find_file archive/tasks)
  echo "archived $2"
  [ -n "$new" ] || { echo "보관했지만 archive/tasks 에서 파일을 찾지 못해 커밋하지 않았습니다" >&2; exit 3; }
  cd "$ROOT"
  # https 리모트의 자격증명 helper 는 '!gh auth git-credential' 이다. exec 환경 PATH 에 gh 가 없으면(비대화형 ssh 에서 실제로
  # 'gh: command not found' 로 push 가 실패했다) K9_SHELL_RC 의 PATH 를 빌린다.
  command -v gh >/dev/null 2>&1 || PATH=$(zsh -c 'source "$1" >/dev/null 2>&1; print -r -- "$PATH"' zsh "$K9_SHELL_RC" 2>/dev/null || echo "$PATH")
  paths=("$new")
  git ls-files --error-unmatch -- "$old" >/dev/null 2>&1 && paths+=("$old")
  git add -- "${paths[@]}" && git commit -q -m "backlog: [task-$n] 보관 (Herdr 앱 backlog 패널)" -- "${paths[@]}" >&2 \
    || { echo "보관했지만 커밋하지 못했습니다" >&2; exit 3; }
  # 옆 세션이 먼저 push 했으면 거부된다 — 그때만 rebase 하고 한 번 더 민다.
  git push -q >&2 || { git pull --rebase --autostash -q >&2 && git push -q >&2; } \
    || { echo "보관·커밋했지만 push 하지 못했습니다 — 그 repo 에서 /sync 하세요" >&2; exit 3; }
  echo "pushed"
  exit 0
fi
# --archive-milestone m-N: 패널 마일스톤 띠의 '보관' 버튼. 남은(완료 아닌) 태스크가 있으면 거부하고(종료 4), 없으면 그
# 마일스톤의 완료 태스크를 모두 보관한 뒤 마일스톤을 보관하고, 옮긴 파일들의 경로만 커밋해 push 한다(--archive 와 같은 규약).
# 성공하면 stdout 첫 줄이 'archived m-N' 이다. 종료 코드: 0 = 다 됨, 3 = 보관은 됐고 커밋·push 실패, 4 = 남은 태스크, 그 밖 = 실패.
if [ "${1:-}" = --archive-milestone ]; then
  case ${2:-} in [Mm]-[0-9]*) ;; *) echo "usage: $0 --archive-milestone m-N" >&2; exit 2 ;; esac
  ms=$(printf %s "$2" | tr 'M' 'm')
  mfind() { find "$ROOT/backlog/$1" -maxdepth 1 -iname "$ms - *.md" 2>/dev/null | head -1; }
  mold=$(mfind milestones)
  [ -n "$mold" ] || { echo "backlog/milestones 에 $ms 파일이 없습니다(이미 보관됐거나 다른 브랜치에 있습니다)" >&2; exit 1; }
  run task list --json > "$tmp/tasks" || exit 1
  # 첫 줄: 남은 태스크 수, 다음 줄부터: 완료 태스크 번호
  "$PY" - "$ms" "$tmp/tasks" > "$tmp/plan" <<'PY' || exit 1
import json, sys
ms = sys.argv[1]
ts = [t for t in json.load(open(sys.argv[2], encoding="utf-8"))["tasks"] if not t.get("archived") and (t.get("milestone") or "").lower() == ms]
print(sum(1 for t in ts if t["status"] != "Done"))
for t in ts:
    if t["status"] == "Done": print(t["id"].split("-", 1)[1])
PY
  live=$(head -1 "$tmp/plan")
  [ "$live" = 0 ] || { echo "$ms 에 완료되지 않은 태스크가 ${live}개 남아 보관하지 않았습니다" >&2; exit 4; }
  paths=()
  track() { git -C "$ROOT" ls-files --error-unmatch -- "$1" >/dev/null 2>&1 && paths+=("$1"); return 0; }
  for n in $(tail -n +2 "$tmp/plan"); do
    told=$(find "$ROOT/backlog/tasks" -maxdepth 1 -iname "task-$n - *.md" | head -1)
    run task archive "task-$n" >&2 || exit 1
    tnew=$(find "$ROOT/backlog/archive/tasks" -maxdepth 1 -iname "task-$n - *.md" | head -1)
    [ -n "$tnew" ] && paths+=("$tnew")
    [ -n "$told" ] && track "$told"
  done
  run milestone archive "$ms" >&2 || exit 1
  mnew=$(mfind archive/milestones)
  echo "archived $ms"
  [ -n "$mnew" ] || { echo "보관했지만 archive/milestones 에서 파일을 찾지 못해 커밋하지 않았습니다" >&2; exit 3; }
  paths+=("$mnew"); track "$mold"
  cd "$ROOT"
  command -v gh >/dev/null 2>&1 || PATH=$(zsh -c 'source "$1" >/dev/null 2>&1; print -r -- "$PATH"' zsh "$K9_SHELL_RC" 2>/dev/null || echo "$PATH")
  git add -- "${paths[@]}" && git commit -q -m "backlog: $ms 보관 (Herdr 앱 backlog 패널)" -- "${paths[@]}" >&2 \
    || { echo "보관했지만 커밋하지 못했습니다" >&2; exit 3; }
  git push -q >&2 || { git pull --rebase --autostash -q >&2 && git push -q >&2; } \
    || { echo "보관·커밋했지만 push 하지 못했습니다 — 그 repo 에서 /sync 하세요" >&2; exit 3; }
  echo "pushed"
  exit 0
fi
if run milestone list --plain --show-completed > "$tmp/ms" 2> "$tmp/err" && run task list --json > "$tmp/tasks" 2>> "$tmp/err"; then
  emit ok "$tmp/ms" "$tmp/tasks"
else
  emit error "$tmp/err"
fi
