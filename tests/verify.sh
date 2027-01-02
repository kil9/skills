#!/bin/bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo_root"

# 착수 가드 테스트가 목록에 없어 게이트를 안 타고 있었다 — file:// 픽스처와 NO_FETCH 로 돌아
# 네트워크가 필요 없고 1초도 안 걸린다(task-314). ID 가드와 그 테스트는 2026-08-22 에 걷어냈다
# (kil9conf task-441·442 — 예방 기계의 유지보수가 그것이 막은 사고보다 많았다).
scripts=(
  claude/skills/sync/sync-repo.sh
  claude/skills/all-sync/all-sync.sh
  claude/skills/cip/cip-push.sh
  claude/skills/references/backlog-context.sh
  claude/skills/references/backlog-start-guard.sh
  claude/skills/references/backlog-find.sh
  claude/skills/cleanup-backlog/cleanup-backlog.sh
  claude/skills/spin-off/spin-off-app.sh
  codex/link-skills.sh
  herdr-app/scripts/herdr-app-milestones.sh
)
tests=(
  tests/test-backlog-context.sh
  tests/test-backlog-start-guard.sh
  tests/test-backlog-hidden-guard.sh
  tests/test-cleanup-backlog.sh
  tests/test-backlog-find.sh
  tests/test-task-252-metrics.sh
  tests/test-sync-checkout-skip.sh
  tests/test-sync-rewritten-upstream.sh
  tests/test-cip-push-probe.sh
  tests/check-skill-refs.sh
  tests/check-private-identifiers.sh
  tests/test-private-identifiers.sh
)

bash -n "${scripts[@]}" "${tests[@]}" tests/verify.sh githooks/pre-push
shellcheck -S error "${scripts[@]}" "${tests[@]}" tests/verify.sh githooks/pre-push
for test in "${tests[@]}"; do
  bash "$test"
done
# codex 에 여는 스킬 목록이 실재하는 스킬만 가리키는지
bash codex/link-skills.sh --check
# web-show 저장(PUT) 계약 — 로컬 서버를 띄워 본다(kil9conf task-635)
python3 tests/test-web-show-save.py
# Herdr 앱 mod 설치기 — 키 병합·mod 복사·레이아웃 파생(herdr-app/README.md)
python3 herdr-app/tests/test_install.py
# 공용 캡처 스크립트 — 브라우저 찾기와 없을 때의 안내(브라우저·네트워크 불필요)
python3 tests/test-shot.py
# 맡긴 일의 기록 명령 — 결과 판정과 기록 실패 때의 동작
python3 tests/test-agent-run.py
