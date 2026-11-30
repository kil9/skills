# 옆 pane 에 vi 띄우기

herdr 안에서 문서를 사용자 옆 pane 의 vi 로 여는 공용 레시피다. herdr 는 둘이라 환경변수로 가른다 —
`HERDR_ENV=1` 이면 herdr TUI, `HERDR_ENV` 없이 `HC_TERMINAL_SOCKET` 만 있으면 Herdr 앱(herdr-core)이다.
둘 다 아니면 경로만 알리고 이 절차는 건너뛴다. herdr 명령 자체의 함정은 `/herdr` 스킬이 정본이다.

## herdr TUI (`HERDR_ENV=1`)

```bash
VI_PANE=$(herdr pane split --current --direction right --cwd "$(pwd)" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["result"]["pane"]["pane_id"])')
herdr pane run "$VI_PANE" "vi '/abs/path/doc.md'"          # 편집용: 결과를 회수한다
herdr pane run "$VI_PANE" "vi -o '/abs/1.md' '/abs/2.md'; exit"  # 보기용: :q 로 pane 이 닫힌다
```

- 닫기: `herdr pane close "$VI_PANE"`. 사용자가 이미 닫았으면(`pane_not_found`) 에러를 무시한다.
- **`--no-focus` 를 주지 않는다.** 사용자가 바로 보거나 고치라고 여는 pane 이다.
- **앵커는 `--current`.** `$HERDR_PANE_ID` 는 pane 이 옮겨지면 stale 이 된다.

## Herdr 앱 (`HC_TERMINAL_SOCKET`, `HERDR_ENV` 없음)

앱에는 pane 을 나누는 명령이 없다. `hc run` 으로 띄운 터미널에 내 탭의 `herdr.space`·`herdr.tab` 레이블을
붙이면 앱이 그 탭을 나눠 오른쪽 pane 으로 넣는다(2026-11-02 실측, hc 0.1.15).

```bash
SPACE=$(hc get "$HC_TERMINAL_ID" | jq -r '.labels["herdr.space"]')
TAB=$(hc get "$HC_TERMINAL_ID" | jq -r '.labels["herdr.tab"]')
ED=$(command -v nvim || command -v vi)
SOCK="${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/vi-pane-$HC_TERMINAL_ID-$(date +%s).sock"   # 크기 점검용, 기억해 둔다
case "$ED" in *nvim) LISTEN="--listen '$SOCK'" ;; *) LISTEN="" ;; esac
WAIT='i=0; while [ "$(stty size)" = "120 200" ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done; sleep 0.3'
VI_PANE=$(hc run --bg --rm --no-notify --label herdr.space="$SPACE" --label herdr.tab="$TAB" --cwd "$(pwd)" \
  "$WAIT; '$ED' $LISTEN '/abs/path/doc.md'; exec \"\${SHELL:-sh}\" -i" | jq -r .address)  # 편집용: 결과를 회수한다
VI_PANE=$(hc run --bg --rm --no-notify --label herdr.space="$SPACE" --label herdr.tab="$TAB" --cwd "$(pwd)" \
  "$WAIT; '$ED' $LISTEN -o /abs/1.md /abs/2.md" | jq -r .address)                  # 보기용: :q 로 pane 이 닫힌다
```

띄운 직후 nvim 이 아는 크기와 pane 크기를 맞춰 본다(`$ED` 가 nvim 일 때만, 최대 10초):

```bash
MISS=0
for i in $(seq 20); do
  HC=$(hc get "$VI_PANE" | jq -r '"\(.cols) \(.rows)"')
  NV=$([ -S "$SOCK" ] && "$ED" --server "$SOCK" --remote-expr 'printf("%d %d", &columns, &lines)')
  [ -n "$NV" ] && [ "$HC" = "$NV" ] && [ "$HC" != "200 120" ] && break
  # pane 크기는 왔는데 nvim 이 다르게 아는 상태가 1초(2회) 이어지면 바로 고친다
  if [ -n "$NV" ] && [ "$HC" != "200 120" ] && [ "$HC" != "$NV" ]; then
    MISS=$((MISS+1))
    [ $MISS -ge 2 ] && break
  else
    MISS=0
  fi
  sleep 0.5
done
[ -n "$NV" ] && [ "$HC" != "$NV" ] && \
  "$ED" --server "$SOCK" --remote-send "<C-\\><C-N>:set columns=${HC% *} lines=${HC#* } | redraw!<CR>"
```

- 닫기: `hc kill "$VI_PANE"`. `--rm` 이라 앱에서 pane 도 빠진다. 이미 닫혔으면(`not_found`) 에러를 무시한다.
  `hc send "$VI_PANE" ":q"` 로 닫으려 하지 않는다 — send 는 붙여넣기라 `:q` 가 버퍼에 글자로 들어간다.
- **편집기는 `$WAIT` 뒤에 띄운다(고정 `sleep` 금지).** 앱이 터미널을 기본 200x120(`stty size` 로는
  `120 200`)으로 만든 뒤 실제 pane 크기를 늦게 보낸다. 크기 신호는 약 1.2초에 오기도 하고 끝내 안 오기도
  한다(안 오면 200x120 그대로도 정상으로 보인다). `sleep 1` 은 nvim 기동을 바로 그 1.2초에 겹치게 해
  깨졌고(2026-11-04), "크기가 바뀔 때까지 3초"도 신호가 3초 뒤에 오자 깨졌다(2026-11-09). 그래서 `$WAIT` 는
  기본값 `120 200` 을 벗어나면 0.3초 뒤, 5초가 지나면 그냥 띄운다.
- **띄운 뒤 크기 점검을 빼지 않는다.** 기동 뒤에 늦게 온 크기 신호를 nvim 0.12 가 놓치면 200x120 으로 계속
  그려서 67칸 pane 이 그 줄을 접어 보여 준다 — 상태줄 조각이 세로로 쌓이고 줄 끝 글자가 떨어져 나온다.
  `ctrl+l` 도, nvim 에 `kill -WINCH` 도 안 통했고 `:set columns= lines=` 는 통했다(2026-11-09 calcium 실측,
  nvim 0.12.4). 점검이 그 명령을 원격으로 보낸다. 사용자가 이미 고치고 있을 때 끼어들지 않도록 기동 직후
  10초 안에만 하고, 맞으면 아무것도 보내지 않는다. **어긋남을 보면 10초를 채우지 말고 1초 안에 고친다.** 옛
  루프는 둘이 같아지기를 10초 내내 기다린 뒤에야 고쳐서, 그동안 사용자가 깨진 화면을 보고 손을 대다가
  (VISUAL 등) 수정 명령에 끊겼다(2026-11-22 nuc14).
  눈으로 확인할 때는 `hc read <pane>` 에 본문 첫 줄이 보이는지 본다. 화면에 비밀이 있으면 가려서 읽는다.
- **편집기는 `$ED` 절대경로로 넘긴다.** `hc run` 은 셸을 거치지 않아 `alias vi='nvim'`(kil9conf
  `rc/aliases`)이 먹지 않고 `/usr/bin/vi`(vim)가 뜬다. hc 터미널의 PATH 에는 `~/.local/bin` 도 없어
  이름만 `nvim` 으로 주면 `/usr/bin/nvim`(구버전)이 뜬다(2026-11-02 실측).
- **레이블이 `null` 이면 이 터미널은 앱 화면 밖이다.** 띄워도 어느 탭에도 안 보이니 경로만 알린다.
  레이블 없이 `hc run --bg vi` 만 하면 사용자는 그 vi 를 볼 방법이 없다.
- **`--rm` 을 뺀 채 띄우지 않는다.** 빼면 vi 가 끝난 뒤에도 끝난 터미널이 pane 을 차지한다.
- **`--no-notify` 를 뺀 채 띄우지 않는다.** 빼면 vi 가 끝날 때 hc 가 내 Claude 입력창에 알림을 친다.
- 띄운 터미널은 이 Claude 세션의 자식이라 세션이 끝나면 함께 닫힌다.

### Windows 의 Herdr 앱

Windows 에서는 앱 터미널이 `pwsh.exe` 로 뜨고 Git Bash 에 `jq`·`stty`·`$SHELL` 이 없어, 위 sh 한 줄을 그대로
쓸 수 없다. 기다렸다가 nvim 을 띄우는 일은 [`vi-pane-open.ps1`](vi-pane-open.ps1) 이 맡고, `hc run` 에는
그 스크립트를 argv 로 넘긴다(2026-11-30 실측, nvim 0.12.1).

```bash
J() { python -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
SPACE=$(hc get "$HC_TERMINAL_ID" | J "d['labels']['herdr.space']")
TAB=$(hc get "$HC_TERMINAL_ID" | J "d['labels']['herdr.tab']")
OPEN=$(cygpath -w ~/.claude/skills/references/vi-pane-open.ps1)
NV='/c/Program Files/Neovim/bin/nvim.exe'
B=$(printf '\x5c'); PIPE="$B$B.${B}pipe${B}vi-pane-$HC_TERMINAL_ID-$(date +%s)"   # \\.\pipe\…, 크기 점검용
VI_PANE=$(MSYS_NO_PATHCONV=1 hc run --json --bg --rm --no-notify --label "herdr.space=$SPACE" --label "herdr.tab=$TAB" \
  --cwd "$(cygpath -w "$PWD")" pwsh.exe -NoLogo -NoExit -File "$OPEN" -Pipe "$PIPE" 'D:\abs\doc.md' | J "d['address']")   # 편집용
VI_PANE=$(MSYS_NO_PATHCONV=1 hc run --json --bg --rm --no-notify --label "herdr.space=$SPACE" --label "herdr.tab=$TAB" \
  pwsh.exe -NoLogo -File "$OPEN" -Pipe "$PIPE" 'D:\abs\1.md' 'D:\abs\2.md' | J "d['address']")                     # 보기용
```

크기 점검은 위 루프와 같다. 단 `$SOCK`·`$ED` 대신 `$PIPE`·`$NV` 를 쓰고, `[ -S "$SOCK" ]` 검사는 빼며,
nvim 호출마다 `MSYS_NO_PATHCONV=1 "$NV" --headless --server "$PIPE" …` 로 부르고, `jq` 는 `J "f\"{d['cols']} {d['rows']}\""` 로 바꾼다.
그리고 `seq 20` 을 `seq 30`(15초)으로 늘린다. pwsh 기동과 크기 대기 때문에 nvim 이 파이프를 여는 것은 띄운 뒤 7-8초다.
그 전의 `E247 … connection refused` 는 아직 안 뜬 것이니 `NV` 가 비어 있는 동안은 기다린다.

- **편집용·보기용은 `-NoExit` 로 가른다.** `-NoExit` 면 nvim 이 끝나도 pwsh 가 남아 pane 이 셸로 남고(sh 판의
  `exec "${SHELL}" -i`), 빼면 `:q` 로 pane 까지 닫힌다.
- **파일은 `-Path` 없이 위치 인자로 넘긴다.** `-Path a b` 로 주면 pwsh 가 `b` 를 못 묶어 nvim 이 뜨기 전에
  죽고, `--rm` 이라 pane 이 소리 없이 사라진다.
- **파이프 이름은 `printf '\x5c'` 로 만든다.** 역슬래시를 문자열로 적으면 Bash 도구 호출(JSON)과 bash 따옴표를
  거치며 `\\.\pipe` 가 `\.\pipe` 로 줄어 `nvim.exe: Failed to --listen: no such file or directory` 가 난다.
- **원격 호출에는 `--headless` 를 붙인다.** Windows nvim 은 `--server … --remote-expr` 를 그냥 부르면 TUI
  클라이언트로 떠서 결과 대신 터미널 제어 문자를 내놓는다. 옛 실측의 `E247 … connection refused` 는 파이프
  이름이 줄어 서버가 아예 안 떴던 것이다(doc-32 §13 의 미해결이 이것으로 풀렸다).
- `hc kill` 은 `--rm` 터미널을 닫은 뒤 `not_found … was removed` 를 돌려준다. 실패가 아니다.
- 앱 화면이 그려지지 않는 동안(창을 내렸거나 다른 space 를 볼 때)은 pane 크기가 200x120 으로 남는다. 그래서
  점검이 둘이 같다고 보고 아무것도 보내지 않는다. 사용자가 그 탭을 열면 크기 신호가 늦게 오는데, 그때 어긋나면
  `:set columns= lines=` 를 사람이 친다.

## 공통

- **경로는 절대경로.** pane 의 cwd 를 믿지 않는다. 열기 전에 파일이 있는지 본다 — 없는 경로는 vi 가
  빈 새 파일로 열어 "만든 문서"처럼 보인다.
- **`VI_PANE` 을 기억해 두고, 쓰임이 끝나면 에이전트가 닫는다.** 게시·생성을 마쳤거나 취소했을 때 위의
  '닫기'로 닫는다.
- **편집용은 vi 가 끝나도 pane 을 셸로 남긴다.** 회수 전에 pane 이 사라지면 안 되기 때문이다. TUI 는
  `; exit` 를 붙이지 않는 것으로, 앱은 `exec "${SHELL}" -i` 로 그렇게 한다. 보기용은 사용자가 `:q` 하면
  pane 까지 정리된다.
