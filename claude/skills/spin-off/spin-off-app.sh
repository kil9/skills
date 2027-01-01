#!/usr/bin/env bash
# spin-off-app.sh [--codex|--agy] <repo dir> <prompt file> [name] [title]
# Herdr 앱(herdr-core)에서 <repo dir> 의 space 에 탭을 붙이고 `ca "$(< prompt)"` 를 띄운다.
# --codex 면 `cx "$(< prompt)"`(codex --search --yolo)를 띄운다. codex 에는 -n 이 없어 [name] 은 쓰지 않는다.
# --agy 면 agy(Antigravity CLI)를 `-i <prompt>` 로 띄운다. agy 에도 -n 이 없다.
# 그 folder 의 space 가 없으면 새로 만들고 name 을 repo 이름으로 채운다. 포커스는 옮기지 않는다.
# [name] 을 주면 `ca -n <name>` 으로 띄워 ListAgents·SendMessage 주소를 처음부터 고정한다.
# [title] 을 주면 claude 가 뜬 뒤 탭 이름을 그 한국어 요약으로 바꾼다(안 주면 탭에 name 이 뜬다).
# 성공하면 stdout 에 JSON 한 줄: {terminal, space, space_name, tab, tab_name, new_space, app}
set -euo pipefail

agent=claude
case "${1:-}" in --codex) agent=codex; shift ;; --agy) agent=agy; shift ;; esac

repo="${1:?usage: spin-off-app.sh <repo dir> <prompt file>}"
prompt="${2:?usage: spin-off-app.sh <repo dir> <prompt file>}"
[ -n "${HC_TERMINAL_SOCKET:-}" ] || { echo "not in the Herdr app (no HC_TERMINAL_SOCKET)" >&2; exit 2; }
[ -d "$repo" ] || { echo "no such dir: $repo" >&2; exit 2; }
[ -s "$prompt" ] || { echo "empty or missing prompt file: $prompt" >&2; exit 2; }
name="${3:-}"
title="${4:-}"
# K9_RUN 이 셸 문자열로 타이핑되므로 이름은 따옴표가 필요 없는 문자만 받는다.
[[ -z "$name" || "$name" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "name must match [A-Za-z0-9._-]+: $name" >&2; exit 2; }
repo_real="$(realpath "$repo")"
prompt="$(realpath "$prompt")"
# Windows core(Git Bash 에서 호출)에는 env·zsh 가 없고, 레이아웃 문서의 folder 는 `D:\work\x` 꼴이다.
win=false; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) win=true ;; esac
if [ $agent = codex ] && $win; then echo "--codex is not measured on Windows" >&2; exit 2; fi
case $agent in codex) want_app=codex ;; agy) want_app=antigravity ;; *) want_app=claude-code ;; esac
norm() { if $win; then realpath -m "$(cygpath -u "$1")"; else realpath -m "$1"; fi; }

rpc() {
  printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"generation":1}}' "$1" | hc connect | tail -1
}

# 레이아웃 문서의 space·탭 하나를 고친다. $1 = jq 필터(.value 기준), 이후는 jq 인자. 버전 충돌이면 다시 읽어 재시도.
doc_edit() {
  local f="$1"; shift
  for _ in $(seq 1 10); do
    local req res
    req="$(doc_get | jq -c "$@" "{jsonrpc:\"2.0\",id:3,method:\"doc.set\",params:{name:\"herdr-app\",version:.version,value:(.value | $f)}}")"
    res="$(rpc "$req")"
    jq -e '.error' <<<"$res" >/dev/null || return 0
    sleep 0.3
  done
  return 1
}

doc_get() {
  printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"generation":1}}' \
    '{"jsonrpc":"2.0","id":2,"method":"doc.get","params":{"name":"herdr-app"}}' \
    | hc connect | tail -1 | jq -c '.result'
}

# 1) folder 로 space 찾기. 심링크(ha.kil9.dev -> home.kil9.dev)가 있어 양쪽 다 realpath 로 비교한다.
space="" new_space=false
while IFS=$'\t' read -r sid sfolder; do
  [ -n "$sfolder" ] || continue
  if [ "$(norm "$sfolder")" = "$repo_real" ]; then space="$sid"; break; fi
done < <(doc_get | jq -r '.value.spaces[] | [.id, (.folder // "")] | @tsv')
if [ -z "$space" ]; then
  space="sp$(head -c16 /dev/urandom | xxd -p)"; new_space=true
fi
tab="tb$(head -c16 /dev/urandom | xxd -p)"

# 1.5) ~/work 아래 git 저장소면 폴더 신뢰를 미리 기록해 신뢰 프롬프트를 건너뛴다(2026-12-07 사용자 지시).
#      키를 대신 누르지 않는 이유: 기본 선택이 "No, exit" 라 잘못 보내면 세션이 끝난다. 그 밖의 폴더는 사람이 고른다.
#      codex 는 --yolo 여도 신뢰 기록 없는 git 저장소에서 확인을 띄운다(2026-12-15 실측). 그 저장소나 조상
#      경로의 [projects."<경로>"] 가 ~/.codex/config.toml 에 없으면 trust_level = "trusted" 로 덧붙인다.
work_root="$(realpath -m "$HOME/work")"
# Git Bash 의 HOME 은 작업 폴더 자체일 수 있어, 이 스크립트가 든 skills 체크아웃의 부모로 정한다.
$win && work_root="$(realpath "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/../../../..")"
in_work_git() {
  case "$repo_real/" in "$work_root"/*) ;; *) return 1 ;; esac
  git -C "$repo_real" rev-parse --git-dir >/dev/null 2>&1
}
ccfg="${CODEX_HOME:-$HOME/.codex}/config.toml"
if [ $agent = codex ] && [ -f "$ccfg" ] && in_work_git; then
  p="$repo_real" covered=false
  while [ "$p" != / ]; do
    grep -qxF "[projects.\"$p\"]" "$ccfg" && { covered=true; break; }
    p="$(dirname "$p")"
  done
  $covered || printf '\n[projects."%s"]\ntrust_level = "trusted"\n' "$repo_real" >>"$ccfg"
fi
cfg="${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json"
if [ $agent = claude ] && ! $win && [ -f "$cfg" ] && in_work_git; then
  tmp="$(mktemp "$cfg.XXXXXX")"
  if jq --arg a "$repo_real" --arg b "$(realpath -ms "$repo")" \
    'reduce ([$a, $b] | unique[]) as $p (.; .projects[$p].hasTrustDialogAccepted = true)' "$cfg" >"$tmp"; then
    chmod --reference="$cfg" "$tmp" && mv "$tmp" "$cfg"
  else
    rm -f "$tmp"
  fi
fi

# agy 는 settings.json 의 trustedWorkspaces 에 그 폴더가 없으면 --dangerously-skip-permissions 여도 묻는다.
if [ $agent = agy ] && in_work_git; then
  ahome="$HOME" apath="$repo_real"
  if $win; then ahome="$(cygpath -u "$USERPROFILE")"; apath="$(cygpath -w "$repo_real")"; fi
  acfg="$ahome/.gemini/antigravity-cli/settings.json"
  mkdir -p "$(dirname "$acfg")"
  [ -s "$acfg" ] || echo '{}' >"$acfg"
  if new="$(jq --arg p "$apath" '.trustedWorkspaces = ((.trustedWorkspaces // []) + [$p] | unique)' "$acfg")"; then
    printf '%s\n' "$new" >"$acfg"
  fi
fi

# 2) 띄우기. hc run 은 호출한 쪽 환경을 넘기지 않으므로 ccs 프로필을 env 로 직접 싣는다.
#    ca 는 login zsh 의 alias 라 K9_RUN 으로 첫 프롬프트에 타이핑시킨다.
if $win; then
  # Windows: ca alias 가 없다. 앱이 직접 띄운 세션과 같은 꼴(pwsh -Command, claude -n)로 띄운다(2026-11-16 실측).
  ps="claude ${name:+-n $name }(Get-Content -Raw '$(cygpath -w "$prompt")')"
  # 앱이 agy 설치 전에 떴으면 PATH 에 agy 가 없다.
  [ $agent = agy ] && ps="\$env:PATH += \";\$env:LOCALAPPDATA\\agy\\bin\"; agy --dangerously-skip-permissions -i (Get-Content -Raw '$(cygpath -w "$prompt")')"
  [ -n "${CLAUDE_CONFIG_DIR:-}" ] && ps="\$env:CLAUDE_CONFIG_DIR='$(cygpath -w "$CLAUDE_CONFIG_DIR")'; $ps"
  cmd=(pwsh -NoLogo -NoExit -Command "$ps")
  cwd="$(cygpath -w "$repo_real")"
else
  envs=()
  [ -n "${CLAUDE_CONFIG_DIR:-}" ] && envs+=("CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR")
  case $agent in codex) run="cx" ;; agy) run="agd -i" ;; *) run="ca${name:+ -n $name}" ;; esac
  cmd=(env "${envs[@]}" "K9_RUN=$run \"\$(< $prompt)\"" zsh -l)
  cwd="$repo_real"
fi
out="$(env -u HC_TERMINAL_ID -u HC_SCOPE hc run --bg --json --no-parent --cwd "$cwd" \
  --label "herdr.space=$space" --label "herdr.tab=$tab" -- "${cmd[@]}")"
term="$(jq -r '.address // .id // .terminal // empty' <<<"$out")"
[ -n "$term" ] || { echo "hc run gave no terminal: $out" >&2; exit 1; }

# 3) 새 space 면 name 채우기. folder 는 앱이 터미널 cwd 로 채우지만 name 은 빈 채로 남는다(2026-11-16 실측).
space_name="$(basename "$repo_real")"
if $new_space; then
  for _ in $(seq 1 20); do
    if doc_get | jq -e --arg s "$space" '.value.spaces[] | select(.id==$s)' >/dev/null; then
      doc_edit '.spaces |= map(if .id==$s then .name=$n else . end)' --arg s "$space" --arg n "$space_name" && break
    fi
    sleep 0.5
  done
else
  space_name="$(doc_get | jq -r --arg s "$space" '.value.spaces[] | select(.id==$s) | .name // ""')"
fi

# 4) 에이전트가 자기 상태를 보고할 때까지 기다린다(claude-code·codex·antigravity). 처음 보는 folder 는 신뢰 프롬프트에서 멈춘다.
app=""
for _ in $(seq 1 60); do
  status="$(hc get "$term" 2>/dev/null | jq -c '.status // {}' || true)"
  app="$(jq -r '.app // empty' <<<"$status")"
  if [ $agent = agy ] && [ "$app" = antigravity ]; then
    # agy 는 신뢰 확인·첫 실행 설정에서 멈춰도 app 을 보고하므로 상태까지 본다.
    case "$(jq -r '[.state, .msg] | join(" ")' <<<"$status")" in
      working*|done*) break ;;
      *"Trust this folder"*) app="trust-prompt"; break ;;
      *"Finish setup"*) app="setup-prompt"; break ;;
    esac
    sleep 1; continue
  fi
  [ "$app" = "$want_app" ] && break
  if hc read "$term" --lines 60 2>/dev/null | grep -qi 'trust this folder'; then app="trust-prompt"; break; fi
  sleep 1
done

# 5) 탭 이름을 한국어 요약으로. 앱이 claude 세션 제목(-n 이름)으로 탭을 채우므로 그 뒤에 덮고, 잠시 뒤 한 번 더 본다.
#    codex 탭은 이름이 빈 채로 남으니 title 이 없으면 name 을 쓴다.
tab_title() { doc_get | jq -r --arg t "$tab" '.value.spaces[].tabs[]? | select(.id==$t) | .name'; }
[ $agent != claude ] && [ -z "$title" ] && title="$name"
if [ -n "$title" ] && [ "$app" = "$want_app" ]; then
  for _ in 1 2 3; do
    [ "$(tab_title)" = "$title" ] || doc_edit '.spaces |= map(.tabs |= map(if .id==$t then .name=$n else . end))' \
      --arg t "$tab" --arg n "$title" || true
    sleep 2
  done
fi

jq -nc --arg t "$term" --arg s "$space" --arg sn "$space_name" --arg tb "$tab" \
  --argjson ns "$new_space" --arg a "${app:-none}" --arg tt "$(tab_title)" \
  '{terminal:$t, space:$s, space_name:$sn, tab:$tb, tab_name:$tt, new_space:$ns, app:$a}'
[ "$app" = "$want_app" ]
