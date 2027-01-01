#!/usr/bin/env bash
# link-skills.sh [--check] — codex/skills.txt 의 스킬을 ~/.codex/skills/<이름> -> claude/skills/<이름> 으로 잇는다.
# agy(Antigravity CLI)가 있으면 ~/.gemini/config/skills 에도 같은 링크를 건다.
# --check 는 목록의 스킬이 repo 에 있는지만 본다(tests/verify.sh 가 부른다).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dests=("${CODEX_HOME:-$HOME/.codex}/skills")
if command -v agy >/dev/null 2>&1; then dests+=("$HOME/.gemini/config/skills"); fi
check=false; [ "${1:-}" = --check ] && check=true
fail=0
while read -r s; do
  s="${s%$'\r'}"  # Windows 체크아웃은 CRLF 다
  case "$s" in ''|'#'*) continue ;; esac
  src="$root/claude/skills/$s"
  if [ ! -f "$src/SKILL.md" ]; then echo "missing skill: $s" >&2; fail=1; continue; fi
  $check && continue
  for dest in "${dests[@]}"; do
    mkdir -p "$dest"
    if [ -e "$dest/$s" ] && [ ! -L "$dest/$s" ]; then echo "skip (not a symlink): $dest/$s" >&2; continue; fi
    ln -sfn "$src" "$dest/$s"
    echo "LINK: $dest/$s -> $src"
  done
done <"$root/codex/skills.txt"
exit "$fail"
