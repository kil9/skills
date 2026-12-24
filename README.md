# kil9/skills

개인용 에이전트 스킬 모음. Claude Code 가 대상이고, codex 에는 backlog 를 돌리는 데 필요한 몇 개만 연다.
넓은 의미의 스킬로 Herdr 데스크톱 앱 mod(`herdr-app/` — backlog·AI 사용량 패널, goto 팝업 등)도 함께 둔다.

## 구조

```
claude/skills/<skill>/   # SKILL.md + 부속 스크립트 실체
claude/skills/references/ # 여러 스킬이 함께 쓰는 절차·스크립트(스킬 아님)
codex/skills.txt          # codex 에 심링크로 여는 claude 스킬 목록(사본 아님) + link-skills.sh
herdr-app/                # Herdr 데스크톱 앱 mod·키 배치·설치기 — 설치·설정은 herdr-app/README.md
```

- **두 스킬 이상에 같은 절차를 복사하지 않는다.** 복사본은 한쪽만 고쳐져 어긋난다. 두 번째 사본이 생길 때 `claude/skills/references/` 로 끌어올리고 각 스킬에는 경로만 남긴다(예: `vi-pane.md`). 사내 repo(skills-naver)도 `~/.claude/skills/references/…` 로 가리킨다. 경로가 깨지면 `tests/check-skill-refs.sh` 가 `verify.sh` 에서 잡는다.

- **gemini(Antigravity) 미러는 두지 않는다.** 2026-07-20 에 갱신을 멈췄고(Antigravity 를 거의 안 써서 스킬마다 세 번째 사본을 다시 쓰는 토큰이 값을 못 했다), 2026-07-23 에 실물 `gemini/skills/`(+ 소비용 `.agents/skills` 심링크)를 지웠다. 남겨 둔 stale 사본이 스킬 이름을 바꾸거나 본문을 고칠 때마다 "이것도 같이 고쳐야 하나" 를 되묻게 만드는 값이 유지 비용의 전부였기 때문이다. 다시 쓰기로 하면 **claude 원본에서 새로 굽는다** — 옛 사본을 되살리지 말 것(지운 시점에 이미 loop-task·next-task 시절 이름이었다). 원문은 git history 에 있고, 치환 규칙은 참고용으로 남긴다: →`ask_question`, `invoke_subagent`, `view_file` 등.
- **codex 미러(사본)는 두지 않는다.** 2026-10-06 에 `codex/skills/`·`codex/agents/` 사본을 지웠다 — 스킬을 고칠 때마다 사본을 맞추는 비용이 값을 못 했다. codex 전용이던 `sol-advisor`·`lunamax-threads`·`opus-threads` 도 함께 사라졌다. 2026-12-15 에 `/spin-off codex` 세션이 backlog 를 돌리도록 **사본 대신 심링크**로 다시 열었다: `codex/skills.txt` 의 스킬(start-backlog·next-backlog·commit·cleanup-backlog)을 `codex/link-skills.sh` 가 `~/.codex/skills/<이름>` → `claude/skills/<이름>` 으로 잇는다. 본문은 claude 원본 하나라 맞출 사본이 없다 — 대신 그 스킬들은 codex 에서도 읽힌다는 것만 기억한다(claude 전용 도구를 쓰는 대목은 codex 가 제 도구로 옮겨 따른다). 목록에 더할 때는 그 스킬이 부르는 스킬까지 함께 더한다.

## 설치

에이전트별 스킬 디렉터리에 개별 스킬을 심링크한다. 예:

```bash
git clone https://github.com/kil9/skills.git ~/work/skills
for s in ~/work/skills/claude/skills/*/; do
  ln -sfn "$s" ~/.claude/skills/"$(basename "$s")"
done
bash ~/work/skills/codex/link-skills.sh   # codex 에 여는 몇 개(codex/skills.txt)
```

Herdr 앱 mod 는 `herdr-app/README.md` 의 설치 절을 따른다.

## 스킬 개요

| 분류 | 스킬 |
|---|---|
| backlog 워크플로 | add-backlog, ask-backlog, cleanup-backlog, init-backlog, migrate-to-backlog, next-backlog, start-backlog (짧은 별칭: ab·cb·nb·sb — 프롬프트 끝에 적어도 불리도록 모델 호출을 열어 둠), absp(확인 태스크 하나 등록 뒤 /sp 로 넘기고 wrap) |
| git 워크플로 | commit, cip, cipd, sync, all-sync (현재 repo 를 /sync 한 뒤 다른 머신들의 같은 체크아웃도 pull --ff-only) |
| 에이전트 메타 | fable-advisor, grill, review-loop, skill-creator, wrap·w (세션을 닫기 전 기록, 옛 learn 을 흡수), zip-it |
| 에이전트 운용 | afk (기본은 묻지 않고 진행, `grill`·afk-grill 이면 출문 전에 한 번에 묻기), follow-up-auto (사용자가 다음에 칠 요청을 예측해 되돌릴 수 있는 것은 처리, 나머지는 한 번에 묻기), herdr, ask-herdr (Chrome 사이드패널에서 지금 보는 페이지를 그 페이지를 만든 Herdr 세션에 묻는 확장의 설치·고장 대응 — 코드는 kil9/ask-herdr), spin-off·sp (별개 작업을 Herdr 의 새 claude 세션으로 떼어 냄, `codex` 를 앞에 붙이면 codex 세션 — 대상 저장소 space 에 탭, 없으면 새 space) |
| 저장소·퍼블리시 유틸 | copy-to-clipboard (OSC 52 로 로컬 클립보드에 넣음 — 시크릿은 응답에 안 찍음), init-project, publish-til, show-qr (QR 을 이미지 대신 블록 문자로 응답에 띄움), side-show·ss (herdr 옆 pane 의 vi), web-show·ws (산출물·개발 서버를 FQDN URL 로 브라우저에 띄움) |
| 글쓰기 | kil9-writing-style (kil9 말투), korean-polish (한국어 윤문: daleseo/korean-skills·epoko77-ai/im-not-ai·nomadamas/k-skill 합성, MIT) |
| 디자인 | impeccable (upstream 4.0.4, 명시 호출 전용, 내장 이미지 생성만 사용), design-loop (수상작 기준 채점·개선 반복, 고치는 손은 impeccable), design-explore (구조가 다른 시안 여럿을 채점해 사용자가 고른 하나를 이식 — 레이아웃을 갈아엎는 쪽, `loop` 면 design-loop 로 이어감), 짧은 별칭 dl·dx, kil9-design-style (kil9 화면 취향의 정본·기록장 — 위 셋이 먼저 읽는다) |
| 자료 제작 | make-slides (강의·발표를 HTML 슬라이드 덱으로 — 표·정적 그림이 주인공, 문장 4줄, 빌드·검사·캡처 스크립트 포함), problem-solving-slide-style (규칙이 정해진 과정을 '그런데 → 그래서' 난관·해결 연쇄로 짜는 이야기 규칙, 장 만들기는 make-slides) |
| 개인 워크플로 | manage-gmail-inbox |
| TRPG | roll20-sync (저장소 마크다운 → Roll20 핸드아웃·캐릭터 동기화, Chrome 확장으로 게임 화면의 페이지 JS 실행) |

각 스킬의 동작·호출법은 해당 디렉터리의 `SKILL.md` 가 정본이다.

서브에이전트 정의(`claude/agents/`)는 두지 않는다. review-* 4종을 2026-12-07 에 지웠다 — 리뷰
관점·점검 항목은 그것을 쓰는 스킬 본문에 두고, 몇 개를 어떤 모델로 띄울지는 메인 에이전트가 정한다.

## 라이선스

[MIT](LICENSE)
