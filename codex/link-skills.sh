#!/usr/bin/env bash
# link-skills.sh [--check] — codex/skills.txt 의 스킬을 ~/.codex/skills/<이름> -> claude/skills/<이름> 으로 잇는다.
# --check 는 목록의 스킬이 repo 에 있는지만 본다(tests/verify.sh 가 부른다).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dest="${CODEX_HOME:-$HOME/.codex}/skills"
check=false; [ "${1:-}" = --check ] && check=true
fail=0
while read -r s; do
  case "$s" in ''|'#'*) continue ;; esac
  src="$root/claude/skills/$s"
  if [ ! -f "$src/SKILL.md" ]; then echo "missing skill: $s" >&2; fail=1; continue; fi
  $check && continue
  mkdir -p "$dest"
  if [ -e "$dest/$s" ] && [ ! -L "$dest/$s" ]; then echo "skip (not a symlink): $dest/$s" >&2; continue; fi
  ln -sfn "$src" "$dest/$s"
  echo "LINK: $dest/$s -> $src"
done <"$root/codex/skills.txt"
exit "$fail"
