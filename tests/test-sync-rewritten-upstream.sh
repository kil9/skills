#!/bin/bash
# sync-repo.sh 가 이력을 다시 쓴(강제 갱신된) upstream 을 만나면 pull·push 하지 않는지 본다(kil9conf task-646).
#
# 공개 skills repo 의 이력을 filter-repo 로 다시 쓰고 force push 하면, 옛 이력을 가진 다른 머신의 /sync 가
# `pull --rebase` 로 옛 커밋을 새 이력 위에 옮겨 다시 push 해 지운 것이 되살아난다. 반대로 내가 새로
# 만든 로컬 커밋 위에 평범하게 쌓인 upstream 은 지금처럼 rebase 로 합쳐져야 한다(오탐 금지).
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
script="$repo_root/claude/skills/sync/sync-repo.sh"
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT

export GIT_CONFIG_GLOBAL="$fixture/gitconfig"
export GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@e GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@e
git config --global init.defaultBranch main
git config --global user.name t
git config --global user.email t@e
fail() { echo "FAIL: $*" >&2; exit 1; }

make_repo() { # make_repo <이름> — bare 리모트 + 커밋 셋을 가진 체크아웃
  local name=$1 i
  git init -q --bare "$fixture/$name.git"
  git clone -q "$fixture/$name.git" "$fixture/$name" 2>/dev/null
  for i in 1 2 3; do
    echo "v$i" > "$fixture/$name/f$i"
    git -C "$fixture/$name" add "f$i"
    git -C "$fixture/$name" commit -qm "c$i"
  done
  git -C "$fixture/$name" push -q origin main
}
rewrite_remote() { # rewrite_remote <이름> — 다른 클론에서 c2 부터 다시 써서 force push
  local name=$1 w="$fixture/$1-rewriter"
  git clone -q "$fixture/$name.git" "$w"
  git -C "$w" reset -q --hard HEAD~2
  echo "v2-clean" > "$w/f2"
  git -C "$w" add f2
  git -C "$w" commit -qm "c2-rewritten"
  git -C "$w" push -q --force origin main
}
run_sync() { # run_sync <cwd 체크아웃> [다른 체크아웃 목록]
  # 목록이 비면 sync-repo.sh 가 기본 목록(실제 ~/work/skills 등)으로 돌아가니 없는 경로를 넘겨 막는다.
  (cd "$1" && SYNC_SKILL_REPOS="${2:-$fixture/no-such-checkout}"     SYNC_EXTRA_REPOS_CONF="$fixture/no-such.conf" bash "$script" 2>&1)
}

# --- 1. 메인 체크아웃: 이력을 다시 쓴 upstream → exit 1, HEAD·리모트 그대로 ------------------------
make_repo main
git -C "$fixture/main" fetch -q origin # reflog 에 옛 upstream 값이 남아 있어야 판정이 선다(평소 /sync 가 남긴다)
rewrite_remote main
before=$(git -C "$fixture/main" rev-parse HEAD)
remote_after_rewrite=$(git -C "$fixture/main.git" rev-parse main)
rc=0
out=$(run_sync "$fixture/main") || rc=$?
[ "$rc" = 1 ] || { echo "$out"; fail "이력 재작성인데 exit $rc"; }
case "$out" in *"이력을 다시 썼다"*) ;; *) echo "$out"; fail "재작성을 알리지 않았다" ;; esac
[ "$(git -C "$fixture/main" rev-parse HEAD)" = "$before" ] || fail "메인 HEAD 가 바뀌었다"
[ "$(git -C "$fixture/main.git" rev-parse main)" = "$remote_after_rewrite" ] || fail "옛 이력이 다시 push 됐다"

# --- 2. 다른 체크아웃(스킬 repo 목록): 같은 상황이면 그 체크아웃만 실패로 남기고 건드리지 않는다 ----
make_repo self
make_repo other
git -C "$fixture/other" fetch -q origin
rewrite_remote other
before=$(git -C "$fixture/other" rev-parse HEAD)
remote_after_rewrite=$(git -C "$fixture/other.git" rev-parse main)
rc=0
out=$(run_sync "$fixture/self" "$fixture/other") || rc=$?
[ "$rc" = 1 ] || { echo "$out"; fail "다른 체크아웃의 이력 재작성인데 exit $rc"; }
case "$out" in *"$fixture/other(rewritten)"*) ;; *) echo "$out"; fail "다른 체크아웃의 재작성을 실패로 남기지 않았다" ;; esac
[ "$(git -C "$fixture/other" rev-parse HEAD)" = "$before" ] || fail "다른 체크아웃 HEAD 가 바뀌었다"
[ "$(git -C "$fixture/other.git" rev-parse main)" = "$remote_after_rewrite" ] || fail "다른 체크아웃의 옛 이력이 다시 push 됐다"

# --- 3. 오탐 금지: 내 새 로컬 커밋 + 평범하게 앞선 upstream 은 rebase 로 합쳐 push 한다 -------------
make_repo plain
side="$fixture/plain-side"
git clone -q "$fixture/plain.git" "$side"
echo remote > "$side/r"
git -C "$side" add r
git -C "$side" commit -qm remote-change
git -C "$side" push -q origin main
echo local > "$fixture/plain/l"
git -C "$fixture/plain" add l
git -C "$fixture/plain" commit -qm local-change
out=$(run_sync "$fixture/plain") || { echo "$out"; fail "평범한 앞섬인데 실패했다"; }
# git log 를 grep -q 에 바로 물리지 않는다 — 첫 줄에서 맞으면 grep 이 먼저 닫아 git 이 SIGPIPE 로 죽고 pipefail 이 실패로 읽는다.
subjects=$(git -C "$fixture/plain.git" log --format=%s main)
grep -qx local-change <<< "$subjects" || fail "로컬 커밋이 push 되지 않았다"
grep -qx remote-change <<< "$subjects" || fail "리모트 커밋이 사라졌다"

echo "ok: test-sync-rewritten-upstream"
