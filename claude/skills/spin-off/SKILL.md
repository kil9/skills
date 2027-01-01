---
name: spin-off
description: 별개 작업을 Herdr 새 claude(또는 codex·agy) 세션으로 떼어 사용자가 이어 가게 한다. 사용자가 `/spin-off` 를 적었거나 직접 요청했을 때만 부른다.
argument-hint: "(선택) 맨 앞 codex·agy 면 그 에이전트 세션 · 넘길 작업 설명 | backlog id(m-20, task-12, m-20 solo) | 슬래시 명령(/grill ...) — 생략하면 직전 대화에서 넘기라고 한 일. 띄운 뒤 이 세션은 기본으로 /wrap 하고 닫는다(--no-wrap 이면 안 한다)"
---

넘기는 일은 **handoff** 다: 새 세션은 이 대화를 모르고, 끝나도 이 세션으로 보고하지 않는다. 사용자가
그 탭으로 가서 이어 간다. 그래서 프롬프트 파일 하나가 새 세션이 가진 맥락의 전부다.

**기본 동작은 띄운 뒤 이 세션을 wrap 하고 닫는 것이다**(절차 7, 2026-12-21 사용자 결정). 일을 떼어 넘기면 이 세션은
대개 할 일이 끝나서다. 사용자가 이 세션에서 할 다른 일을 명시했을 때만 wrap 하지 않는다.

## 인자 모드

**`--no-wrap`·`/wrap` 은 어디 붙어 있든 이 세션 몫이다.** `--no-wrap` 은 절차 7 을 끈다. `/wrap` 은 이제 기본과
같아 덧붙여도 달라지는 것이 없다. 떼어 내고 남은 인자로 아래 모드를 고르며, 새 세션의
프롬프트에는 옮기지 않는다(절차 7). `/spin-off 원인 조사해봐 /sb /wrap` 을 새 세션 프롬프트에 "끝나면 /wrap 까지"
로 옮겨 이 세션이 wrap 하지 않은 사고가 있었다(2026-12-09).

| 인자 | 모드 | 새 세션의 첫 프롬프트 |
|---|---|---|
| 없음·작업 설명 | 일반 | 프롬프트 파일(절차 3) |
| `m-N`·`task-N`(`t-N`·`TASK-N`, 쉼표 목록 포함)만, 또는 그 뒤에 `/start-backlog` 수식어(`solo`·`para`·`lead`) | **backlog** | `/sb <id> [수식어]` 한 줄(`t-N` 은 `task-N` 으로) |
| `/` 또는 `./` 로 시작 | 명령 전달 | 그 문자열 그대로(예: `/grill ...`). `./x` 는 앞의 `.` 을 떼어 `/x` 로 넘긴다 |

**에이전트 선택.** 남은 인자의 첫 단어가 `codex` 면 떼어 내고 codex 세션으로 띄운다(`/spin-off codex <작업>`,
`/sp codex task-12`). `agy`(Antigravity)도 같다. 그 밖에는 claude 다. 고른 에이전트를 아래 모드와 절차 전체에 이어 쓴다.

codex 에는 kil9/skills 의 `codex/skills.txt` 에 적은 스킬(start-backlog·next-backlog·commit·cleanup-backlog)만 `~/.codex/skills/` 에
심링크로 열려 있다(`codex/link-skills.sh`). codex 는 슬래시가 아니라 `$이름` 으로 스킬을 부르므로 codex 일 때 첫 프롬프트를
이렇게 바꾼다:

agy 도 같은 목록이 `~/.gemini/config/skills/` 에 링크돼 있고 아래 규칙이 같되, 스킬을 `/이름` 으로 부른다(`/start-backlog <id>`).

- backlog: `$start-backlog <id>` 한 줄(2026-12-15 실측 — 임시 저장소의 task-1 을 착수→구현→`[task-1]` 커밋→Done→
  cleanup-backlog 아카이브까지 끝냈다).
- 명령 전달 `/x 인자`: `~/.codex/skills/x` 가 있으면 `$x 인자`(별칭 `sb`·`nb` 는 원본 이름으로). 없으면 codex 로 넘길 수
  없다고 알리고, claude 로 띄울지 `codex/skills.txt` 에 그 스킬을 더할지 묻는다.

**`./x` 는 오타가 아니다.** 인자를 `/x` 로 치면 그 스킬이 이 세션에서 바로 발동해 버려서, 사용자는 넘길 명령을 일부러
`./x` 로 적는다(2026-12-21). 묻거나 '잘못 친 것으로 보고' 라고 보고하지 말고 `/x` 로 고쳐 명령 전달 모드로 띄운다.

## backlog 모드

절차 1·2·5·6·7 은 그대로이고, 3·4 를 아래로 바꾼다.

1. **어느 backlog 의 id 인가.** cwd 의 backlog 를 먼저 본다(`backlog milestone list --plain` / `backlog task view <id> --plain`).
   거기 없거나 대화상 다른 저장소의 일이면 그 저장소에서 찾고, 둘 이상에서 보이면 AskUserQuestion 으로 묻는다.
   그 backlog 가 있는 저장소가 대상 저장소다(절차 2 를 갈음).
2. **인계 기록 — 범위를 그 id 로 좁힌 wrap.** 이 대화에서 그 태스크(마일스톤이면 소속 태스크)에 관련해 알게 된 것 —
   실측·에러 원문, 반박된 가설, 사용자 결정과 근거, 이미 해 둔 부분 — 을 해당 태스크 notes 에 `backlog task edit <id> --append-notes "…"` 로 덧붙인다(`--notes` 는 덮어쓴다). 판정 기준은
   `/wrap` §2 와 같고(`Skill("wrap", args: "<id> 관련만, 목적지는 <id> 태스크 notes")` 로 불러도 된다), 세션 전체 wrap 은
   여기서 하지 않는다 — 절차 7 에서 한다(끈 경우면 이 세션은 계속 일한다). 태스크 파일만으로 이미 이어 갈 수 있으면 건너뛴다. 대화에서 처음 나온 일이라
   태스크가 아직 없다면 backlog 모드가 아니다 — 먼저 `/add-backlog` 를 권한다.
3. **선점.** 대상 태스크를 `backlog task edit <id> -s "In Progress" -a @<세션 이름>` 으로 잡아 둔다(마일스톤이면 하지
   않는다 — /sb 가 고른다). 지금 세션이나 옆 세션이 같은 태스크를 다시 잡는 것을 막는다(kil9conf doc-29 §14).
4. **커밋·push.** 2·3 의 변경을 그 저장소에 `[<task id>]` 태그로 커밋하고 push 한다. 새 세션이 worktree 로 갈라져도
   리모트에서 보게 하려는 것이다.
5. **세션 이름**은 id 와 태스크(마일스톤) 제목에서 짓는다(예: `m20-ghub-sync`, `t636-spin-off-sb`).
6. **프롬프트 파일**에는 `/sb <id>` 한 줄만 쓰고 수식어가 왔으면 뒤에 그대로 붙인다(`/sb m-60 solo`, codex 면 위 '에이전트 선택' 의 한 줄, 경로 규칙은 절차 3 과 같다). 그다음 절차 5 로 띄운다.

보고(절차 6)에 인계 기록을 남겼는지·건너뛰었는지와 선점한 태스크를 한 줄 덧붙인다.

## 절차

1. **환경 판정.** `HC_TERMINAL_SOCKET` 이 있고 `HERDR_ENV` 가 없으면 Herdr 앱 경로(기본), `HERDR_ENV=1` 이면
   TUI 경로, 둘 다 아니면 "Herdr 안이 아니라 새 세션을 띄울 수 없다"고 알리고 프롬프트 파일만 써 준 뒤 멈춘다.

2. **대상 저장소 정하기.** 그 작업이 손댈 저장소(폴더)를 대화에서 정한다. 지금 세션의 cwd 가 기본값이 아니다
   — 넘기는 일은 대개 다른 저장소다. 둘 이상이 그럴듯하거나 하나도 안 보이면 AskUserQuestion 으로 묻는다.
   완료 기준: 실재하는 디렉터리 절대경로 하나.

3. **프롬프트 파일 쓰기.** `~/.cache/spin-off/<YYYYMMDD-HHMM>-<slug>.md` 에 쓴다 — 세션 scratchpad(`/tmp/claude-…`)는
   재부팅 때 지워져 새 세션이 다시 읽을 수 없다. 이 대화 없이 읽혀도 되게 다음을 담는다:
   - 무슨 일인가(한두 문장), 근거가 된 증상·관찰(실제 에러 문구·명령 출력·URL 그대로),
   - 대상 경로, 할 일과 완료 조건, 이 세션에서 이미 확인했거나 배제한 것.
   "위에서 말한", "아까 그" 처럼 이 대화를 가리키는 말이 남아 있으면 미완료다.

4. **이름 둘 정하기.** 묻지 않고 정한다.
   - **탭 제목**: 사용자가 사이드바에서 보는 이름. 넘기는 일을 한국어로 요약한 한 구(15자 안팎, 예: `s2z 대시보드 한국어 다듬기`,
     `m25 1차 16개 시험`). kebab-case 영문 slug 를 그대로 보여 주지 않는다(사용자 지적 2026-11-26).
   - **세션 이름**: `claude -n` 으로 넘기는 영문 kebab-case(`[A-Za-z0-9._-]`, 예: `dash-korean-polish`). ListAgents·SendMessage
     주소로 쓰인다. `-n` 을 주면 그 세션은 작업 요약을 제목으로 내보내지 않아(kil9conf task-518) 앱이 탭에 이 slug 를 띄우므로,
     스크립트가 claude 가 뜬 뒤 탭 이름을 탭 제목으로 덮어쓴다. codex 에는 `-n` 이 없어 세션 이름은 보고용으로만 정하고,
     탭 이름은 같은 방식으로 탭 제목을 쓴다.

5. **띄우기.**
   - **앱**: `~/.claude/skills/spin-off/spin-off-app.sh [--codex|--agy] <repo> <prompt file> <name> '<탭 제목>'`. 출력 JSON 의
     `app` 이 `claude-code`(codex 면 `codex`, agy 면 `antigravity`)이고 `tab_name` 이 탭 제목이면 성공(exit 0). `--codex` 는 Windows 에서 실측하지
     않아 스크립트가 exit 2 로 막는다 — 그때는 사용자에게 알리고 claude 로 띄울지 묻는다. `~/work` 아래 git 저장소는 스크립트가 띄우기 전에 `.claude.json` 의 `projects[<경로>].hasTrustDialogAccepted` 를 켜 두어 신뢰 확인이 뜨지 않는다. 그래도 `trust-prompt` 면 그 밖의 folder 가 신뢰 확인에서 멈춘 것 — 기본 선택이
     "No, exit" 라 대신 누르지 말고 사용자에게 그 탭에서 고르라고 알린다. `setup-prompt` 는 agy 첫 실행 설정(색상·약관·데이터 수집 동의)이라 역시 사용자가 고른다. `none` 이면 `hc read <terminal> --lines 40`
     으로 화면을 보고 원인을 보고한다.
   - **TUI**: 아래 'TUI 경로'.

6. **보고.** 탭 제목, 세션 이름, 터미널 주소, space 이름(새로 만들었으면 그렇다고), 탭, 프롬프트 파일 경로를 한 줄씩. 포커스는
   옮기지 않았으니 사용자가 그 space·탭으로 직접 가야 한다고 덧붙인다. 띄운 세션을 닫는 것은 사용자 몫이다.

7. **이 세션 wrap 하고 닫기(기본).** 보고 뒤 묻지 않고 `Skill("wrap")` 으로 이 세션을 wrap 한다. 닫기는 wrap 의
   자동 닫기("닫아도 된다" 판정이면 10초 입력 없을 때 pane 을 닫음)에 맡긴다 — 사용자가 그 사이 입력하면 취소되니
   따로 묻지 않는다. 넘긴 일은 남은 일로 다시 적지 않고 어느 세션(이름·탭 제목)으로 넘겼는지만 적는다.
   - **건너뛰는 경우**: 인자에 `--no-wrap` 이 있다, 사용자가 이 세션에서 이어 할 다른 일을 명시했다(같은 메시지에
     "넘기고 여기선 X 해" 같은 지시, 또는 아직 끝나지 않은 이 세션의 요청), 띄우기가 실패했다(절차 1 의 Herdr 밖·
     절차 5 의 실패). 건너뛰면 보고에 그 이유를 한 줄 붙이고, 남은 요청이 있으면 이어서 한다.
   - 완료 기준: wrap 이 끝났고(또는 건너뛴 이유를 보고했고) 프롬프트 파일에 `/wrap` 이 없다.

## 앱 경로의 근거 (스크립트가 하는 일)

`spin-off-app.sh` 가 정본이다. 바꿀 때 지켜야 할 실측(2026-11-16, hc 0.1.17, 이 머신):

- space 는 레이아웃 문서(`herdr-app` doc, `hc connect` 로 `doc.get`)의 `spaces[].folder` 로 찾는다. **양쪽을
  realpath 로 비교한다** — `~/work/kil9/ha.kil9.dev` 는 `home.kil9.dev` 의 심링크라, 그 경로로 띄운 세션 상태줄에
  `home.kil9.dev` 가 뜬 것은 cwd 오류가 아니었다.
- 처음 보는 `herdr.space`/`herdr.tab` label 로 `hc run` 하면 앱이 space·탭을 만든다. 새 space 의 `folder` 는 그
  터미널 cwd 로 채워지지만 `name` 은 빈 문자열로 남아 `doc.set` 으로 채운다(버전 충돌이면 다시 읽어 재시도).
  label 로 만든 space·탭은 포커스를 가져가지 않는다.
- `hc run` 은 호출자 환경이 아니라 core 의 환경을 준다: `ca` 는 login zsh 의 alias(`cld auto`)라
  `env K9_RUN='ca "$(< file)"' zsh -l` 로 띄우고, `CLAUDE_CONFIG_DIR`(ccs 프로필)를 env 로 직접 싣는다. `HC_TERMINAL_ID`·
  `HC_SCOPE` 를 빼고 `--no-parent` — 안 그러면 이 세션이 끝날 때 같이 죽는다.
- **Windows core**(Git Bash 에서 호출)에는 `env`·`zsh` 가 없어 위 형태가 `spawn_failed: env: not found on PATH` 로
  죽는다. 앱이 직접 띄운 세션과 같은 꼴 `pwsh -NoLogo -NoExit -Command "$env:CLAUDE_CONFIG_DIR='…'; claude -n <name>
  (Get-Content -Raw '<prompt>')"` 로 띄우고, 레이아웃 문서의 folder(`D:\work\x`)는 `cygpath -u` 로 바꿔 비교한다(2026-11-16).
- **codex**(2026-12-15, codex-cli 0.177.4): `cx` 는 login zsh 의 `codex --search --yolo` 함수라 `K9_RUN='cx "$(< file)"'`
  로 띄운다 — 위치 인자 `[PROMPT]` 가 첫 프롬프트로 들어가 바로 답했다. 1~2초 안에 `.status.app = codex`
  (`state` working→done)가 뜬다. `--yolo` 여도 `~/.codex/config.toml` 에 신뢰 기록(그 경로나 조상의
  `[projects."…"] trust_level = "trusted"`)이 없는 **git 저장소**에서는 "Trust this folder?" 확인에서 멈춘다(git 이 아닌
  폴더는 묻지 않았다). 스크립트가 `~/work` 아래 git 저장소면 그 항목을 덧붙여 두고, 그 밖은 `trust-prompt` 로 보고한다
  — 이쪽 기본 선택은 "Trust and continue" 지만 claude 와 같이 사람이 고르게 둔다. 앱은 codex 탭 이름을 빈 채로 두고, `doc.set` 으로 바꾼 이름은 유지됐다.
- **agy**(2027-01-02, agy 1.6.7, Windows): 첫 프롬프트는 위치 인자가 아니라 `-i` 로 준다. `--dangerously-skip-permissions`
  여도 `~/.gemini/antigravity-cli/settings.json` 의 `trustedWorkspaces` 에 없는 폴더에서는 신뢰 확인에서 멈춘다 — 스크립트가
  작업 폴더 아래 git 저장소를 미리 넣는다. 멈춘 상태에서도 `.status.app` 은 `antigravity` 라 `state`·`msg` 로 가른다.
  리눅스·맥의 `agd -i` 경로는 실측하지 않았다.
- 탭 이름은 앱이 claude 세션 제목으로 덮어쓴다. 띄운 지 몇 초 안에 `hc get` 의 `.status.app = claude-code` 가 뜬다.
  그 뒤 `doc.set` 으로 `spaces[].tabs[].name` 을 바꾸면 세션이 일하는 중에도 유지된다(2026-11-26 실측). 스크립트는
  덮인 경우를 대비해 2초 간격으로 세 번 확인한다.

## TUI 경로 (실측 안 됨)

이 머신은 앱만 쓰고 있어 아래는 `herdr --help`·herdr 스킬의 명령 형태로 조립만 했다. 처음 쓸 때 결과를 확인해
이 절을 고친다.

```sh
# 대상 workspace: herdr api snapshot 에서 cwd(realpath)가 <repo> 인 workspace id. 없으면
#   herdr workspace create --cwd <repo> --label <repo 이름> --no-focus  → .result.workspace / .result.root_pane
out=$(herdr tab create --workspace <wid> --cwd <repo> --no-focus \
  ${CLAUDE_CONFIG_DIR:+--env "CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR"})
pane=$(jq -r '.result.root_pane.pane_id' <<<"$out")
herdr pane run "$pane" 'ca -n <name> "$(< <prompt file>)"'     # 쌍따옴표째 넘겨 pane 의 zsh 가 펼치게 한다
herdr tab rename <tab id> '<탭 제목>'                            # 명령 형태 미확인 — herdr tab --help 로 확인
```

codex 면 `pane run` 에 `'cx "$(< <prompt file>)"'`, agy 면 `'agd -i "$(< <prompt file>)"'` 를 넘긴다. 확인은 `herdr agent list` 에 그 pane 이 claude(codex)로 잡히는지. 새 pane 의 셸이 rc 를 읽는 중이면 `pane run` 이 먹힐지
불확실하다 — 화면(`herdr pane read <pane> --source visible`)으로 확인한다.
