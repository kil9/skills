#!/bin/bash
# 공개 repo 에 사내 식별자(사내 도메인·계정·장비명 등)가 들어가지 않게 막는다(kil9conf task-646).
# 패턴은 공개 repo 에 적을 수 없어 머신 로컬 파일에서 읽는다 — $SKILLS_PRIVATE_PATTERNS, 없으면
# ~/.claude/private-domains.txt(한 줄에 grep -E 패턴 하나, kil9conf 재적용이 만든다). 파일이 없는 머신은 SKIP 한다.
# 기능상 꼭 필요한 줄(sync 의 사내 리모트 skip 패턴 등)은 그 줄에 `private-ok` 를 적어 통과시킨다.
#
# 쓰임: check-private-identifiers.sh                # 작업 트리의 추적 파일
#       check-private-identifiers.sh <rev> [<base>]  # pre-push: <rev> 의 트리 + 올라갈 커밋의 추가 줄·메시지
#                                                    # (<base> 가 없으면 어느 리모트에도 없는 커밋)
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
pat_file="${SKILLS_PRIVATE_PATTERNS:-$HOME/.claude/private-domains.txt}"
if [ ! -s "$pat_file" ]; then
  echo "SKIP: 사내 식별자 패턴 파일이 없다($pat_file)"
  exit 0
fi
pats=$(mktemp)
trap 'rm -f "$pats"' EXIT
# Windows 에서 CRLF 로 저장된 패턴 파일도 읽게 \r 을 걷고, 빈 줄·주석은 뺀다.
tr -d '\r' <"$pat_file" | grep -v -E '^[[:space:]]*(#|$)' >"$pats" || true
if [ ! -s "$pats" ]; then
  echo "SKIP: 패턴이 비었다($pat_file)"
  exit 0
fi

rev=${1:-}
base=${2:-}
cd "$repo_root"
if [ -z "$rev" ]; then
  tree_hits=$(git grep -n -I -i -E -f "$pats" -- . | grep -v 'private-ok' || true)
  log_hits=""
else
  tree_hits=$(git grep -n -I -i -E -f "$pats" "$rev" -- . | grep -v 'private-ok' || true)
  if [ -n "$base" ]; then
    commits=("$base..$rev")
  else
    commits=("$rev" --not --remotes)
  fi
  # 중간 커밋에서 넣었다 뺀 것도 이력에 남으니 추가 줄과 메시지를 함께 본다.
  log_hits=$({
    git log --format='%h %B' "${commits[@]}"
    git log --format= -p "${commits[@]}" | grep '^+' | grep -v '^+++'
  } | grep -i -E -f "$pats" | grep -v 'private-ok' || true)
fi
if [ -n "$tree_hits$log_hits" ]; then
  echo "사내 식별자가 공개 repo 로 나간다 — 일반화하거나, 기능상 필요한 줄이면 그 줄에 private-ok 를 적는다:" >&2
  [ -z "$tree_hits" ] || printf '%s\n' "$tree_hits" >&2
  [ -z "$log_hits" ] || printf '올라갈 커밋(추가 줄·메시지):\n%s\n' "$log_hits" >&2
  exit 1
fi
echo "ok: private identifiers"
