# herdr-app — Herdr 데스크톱 앱 mod

Herdr 데스크톱 앱(dev.herdr.app)에 얹는 네이티브 GUI mod 와 키 배치. 스킬처럼 Claude Code 작업 흐름을 돕는
도구라서 이 repo 에 둔다(스킬 규칙인 SKILL.md 형식·codex 링크·스킬 참조 검사는 이 폴더에 걸지 않는다).

## 무엇이 있나

| mod | 하는 일 | 기본 키(keys.example.json) |
|---|---|---|
| k9-backlog | 우측 패널: 포커스 pane 프로젝트의 backlog(마일스톤·태스크·draft·문서), 펼쳐 보기, `/start-backlog` 넣기·새 탭 시작, 보관 | F11 · 탭 줄 Backlog |
| k9-usage | 우측 패널: AI 사용량(5시간·7일 창, 페이스 색) | F1 · 탭 줄 Usage |
| k9-goto | goto 팝업: 이름으로 폴더를 찾아 새 tab·space 를 연다(claude·셸·codex). 팝업에서 F2·F3 은 아래·오른쪽 분할로 연다 | F10 · 탭 줄 Goto · 마우스 뒤로 |
| k9-keys | 함수키 표 | F12 |
| k9-claude-tab · k9-claude-split-down/right | 새 tab·분할에 claude | |
| k9-pane-next/prev · k9-pane-to-tab · k9-sidebars | pane 순환·tab 으로 떼기·최대화 | |
| k9-paste | Shift+Insert — 로컬 pane 은 키를 프로그램에(Claude Code 이미지 붙여넣기), 원격 pane 은 앱이 붙여넣는다 | Shift+Insert |

설치기는 앱 기본 레이아웃·탭 줄·사이드바·알림 mod 에서 사본(`layouts/k9-main.json`, `mods/k9-tabs` 등)을 매번
새로 파생한다 — 기본 것은 읽기 전용이고 앱 업데이트마다 바뀌어서 손으로 복제하면 따라가지 못한다.

```
install.py            설치기(멱등) — 키 병합, mod 복사, 레이아웃 파생
config.example.json   설정 예시
keys.example.json     키 배치 예시
lib/                  mod 공용 모듈 — 설치 때 모든 mod 폴더에 복사된다
mods/<name>/          mod 원본
scripts/              mod 가 부르는 재료 스크립트(backlog 패널)
tests/test_install.py 설치기 테스트
```

## 설치

```bash
git clone https://github.com/kil9/skills.git ~/work/skills
cp ~/work/skills/herdr-app/config.example.json ~/.config/herdr-app-mods.json   # 고쳐 쓴다
python3 ~/work/skills/herdr-app/install.py --config ~/.config/herdr-app-mods.json [--dry-run]
```

Herdr 앱을 한 번 실행한 뒤 돌린다(`~/.config/herdr-app` 이 있어야 한다). 다시 돌려도 바뀐 것만 쓴다.
새 키가 안 먹으면 앱을 다시 켠다.

## 설정

mod 코드는 바깥 경로를 직접 쓰지 않고 설치기가 만든 `k9env.js` 의 `CONFIG` 만 본다. 상대 경로는 설정 파일 기준으로
풀고, `{local, remote}` 의 `remote` 는 원격 머신의 셸이 풀 문자열이라 그대로 둔다.

| 키 | 뜻 | 없으면 |
|---|---|---|
| `claude` · `codex` | 새 터미널에서 띄울 명령 | `claude` · `codex` |
| `keys` · `keysRetired` | 앱 keys.json 에 병합할 키 / 원본에서 뺀 키(라이브 값이 같을 때만 지운다) | 키를 건드리지 않는다 |
| `goto` | `{local, remote}` goto 스크립트. `python3 goto.py <이름>` 이 `cd <경로>\|<이름>` 을 내야 한다 | goto 팝업이 열 곳을 못 찾는다 |
| `usage` | 사용량 JSON 을 내는 python 스크립트(`--json`, `--json --cached`) | 사용량 패널이 안내만 한다 |
| `backlog` | `{local, remote}` backlog 패널 재료 스크립트 | local 은 `scripts/herdr-app-milestones.sh` |
| `shellRc` | `{local, remote}` 비대화형 실행에서 backlog·gh 가 PATH 에 없을 때 source 할 zsh rc | `~/.zshrc` |
| `newSpaceGoto` | 사이드바 `+` 가 claude 를 띄울 폴더의 goto 이름 | 앱 기본 `+` |
| `extraMods` | 함께 설치할 개인 mod 폴더(같은 이름이면 이쪽이 이긴다). `main.js` 가 없는 폴더는 mod 로 치지 않는다. 그 mod 도 `lib/` 를 import 할 수 있다 | |

사용량 JSON 의 모양(패널이 읽는 필드):

```json
{"services": [{"id": "claude", "title": "Claude", "status": "ok", "age": "3분 전", "url": "…", "error": null,
  "rows": [{"kind": "quota", "label": "Personal", "trail": "Max 5x", "profile": "personal", "state": "active",
    "windows": [{"win": "5h", "pct": 42, "reset": "1h20m", "elapsed": 0.6, "level": "ok", "tightest": false}]}]}]}
```

주석의 `task-N`·`doc-N` 은 이 mod 를 처음 만든 개인 설정 repo 의 작업 기록 번호다(공개되지 않음).

## 고친 뒤

`python3 herdr-app/tests/test_install.py` — repo 의 `tests/verify.sh` 가 함께 돌린다.
라이브 사본(`~/.config/herdr-app/mods/*`)을 고치면 다음 설치가 덮어쓰니 원본을 고친다.
