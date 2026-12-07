#!/bin/bash
# check-private-identifiers.sh·githooks/pre-push 회귀 테스트(kil9conf task-646).
# 가짜 식별자 패턴으로 픽스처 repo 를 만들어, 작업 트리·이력(넣었다 뺀 줄)·커밋 메시지·private-ok 허용·
# 패턴 파일 없음 SKIP·훅의 stdin 처리를 본다. 실제 사내 식별자는 이 파일에 적지 않는다.
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

fx="$tmp/repo"
mkdir -p "$fx/tests" "$fx/githooks"
cp "$repo_root/tests/check-private-identifiers.sh" "$fx/tests/"
cp "$repo_root/githooks/pre-push" "$fx/githooks/"
printf '%s\n' '# 주석은 패턴이 아니다' 'corp-secret\.example' '' >"$tmp/patterns.txt"
export SKILLS_PRIVATE_PATTERNS="$tmp/patterns.txt"
g() { git -C "$fx" "$@"; }
g init -q -b main
g config user.name fixture
g config user.email fixture@example.com
echo 'clean' >"$fx/a.txt"
g add -A && g commit -q -m init
check="$fx/tests/check-private-identifiers.sh"

bash "$check" >/dev/null || fail 'clean tree should pass'

echo 'host = api.corp-secret.example' >"$fx/a.txt"
if bash "$check" >/dev/null 2>&1; then fail 'identifier in tracked file should fail'; fi

echo 'host = api.corp-secret.example # private-ok' >"$fx/a.txt"
bash "$check" >/dev/null || fail 'private-ok line should pass'

# 이력: 넣었다 뺀 커밋은 트리가 깨끗해도 막는다.
base=$(g rev-parse HEAD)
echo 'leak CORP-SECRET.example' >"$fx/b.txt"
g add b.txt && g commit -q -m add-leak
g rm -q b.txt && g commit -q -m remove-leak
echo 'clean again' >"$fx/a.txt"
g add a.txt && g commit -q -m clean
head=$(g rev-parse HEAD)
bash "$check" >/dev/null || fail 'clean working tree should pass'
if bash "$check" "$head" "$base" >/dev/null 2>&1; then fail 'identifier added then removed in range should fail'; fi

# 커밋 메시지
base=$head
echo 'x' >"$fx/c.txt"
g add c.txt && g commit -q -m 'deploy to corp-secret.example'
if bash "$check" "$(g rev-parse HEAD)" "$base" >/dev/null 2>&1; then fail 'identifier in commit message should fail'; fi

# 훅: stdin 의 ref 줄을 읽어 검사한다. 리모트에 없는 sha(강제 갱신)면 리모트에 없는 커밋 전부를 본다.
zero=0000000000000000000000000000000000000000
line="refs/heads/main $(g rev-parse HEAD) refs/heads/main $base"
if (cd "$fx" && printf '%s\n' "$line" | bash githooks/pre-push >/dev/null 2>&1); then fail 'hook should block'; fi
line="refs/heads/main $(g rev-parse HEAD) refs/heads/main 1111111111111111111111111111111111111111"
if (cd "$fx" && printf '%s\n' "$line" | bash githooks/pre-push >/dev/null 2>&1); then fail 'hook should block unknown remote sha'; fi
line="refs/heads/old $zero refs/heads/old $base"
(cd "$fx" && printf '%s\n' "$line" | bash githooks/pre-push >/dev/null) || fail 'branch delete should pass'
(cd "$fx" && printf '%s\n' "refs/heads/main $(g rev-parse HEAD) refs/heads/main $base" |
  SKILLS_SKIP_PRIVATE_GUARD=1 bash githooks/pre-push >/dev/null) || fail 'bypass env should pass'

# 패턴 파일이 없으면 SKIP(개인 머신)
out=$(SKILLS_PRIVATE_PATTERNS="$tmp/none.txt" bash "$check" "$(g rev-parse HEAD)" "$base")
case "$out" in SKIP:*) ;; *) fail "missing pattern file should SKIP: $out" ;; esac

echo 'ok: private identifier guard'
