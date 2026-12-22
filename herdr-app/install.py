#!/usr/bin/env python3
"""Herdr 데스크톱 앱(dev.herdr.app)에 설정의 키와 이 폴더의 mod 를 얹는다 — 멱등.

1. 설정의 keys 파일(예: keys.example.json)의 섹션별 키를 라이브 ~/.config/herdr-app/keys.json 에 병합한다.
   라이브 파일은 앱 기본 키와 손으로 넣은 키가 섞인 머신 로컬 파일이라 심링크하지 않고, 원본에
   있는 키만 덮어쓴다.
2. mods/<name>/ (네이티브 GUI mod)과 설정의 extraMods 폴더의 mod 를 ~/.config/herdr-app/mods/<name>/ 으로 복사한다.
   lib/ 의 공용 모듈(k9single.js 등)도 mod 폴더마다 같이 복사한다.
   우리가 만든 폴더에는 표식 파일(.herdr-app-mods, 옛 표식 .kil9conf 도 우리 것으로 본다)을 두고, 표식 없는 같은 이름 폴더는 건드리지 않는다.
   원본에서 빠진 mod 의 폴더(표식 있는 것)는 지운다. 라이브 사본을 고치면 다음 적용이 덮어쓴다.
3. 앱 기본 main 레이아웃·tabs mod 에서 우측 패널(k9-backlog task-599·k9-usage task-602)을 단 사본을 파생한다:
   layouts/k9-main.json(panel-body stack 에 두 패널 자식, 탭 줄을 k9-tabs 로)과 mods/k9-tabs/(창 버튼
   앞에 Backlog·Usage 버튼). 기본 레이아웃·mod 는 읽기 전용이고 앱이 시작마다 통째로 다시 쓰므로 고칠 수 없고,
   손으로 복제하면 앱 업데이트를 못 따라간다 — 그래서 적용 때마다 기본 것에서 새로 만든다. tabs 의 앵커를
   못 찾으면(앱이 tabs 를 바꿈) WARN 하고 버튼 없이 만든다(F11·F1 로는 여닫힌다). k9-main.json 을 처음
   만들 때만 실행 중인 앱을 그 레이아웃으로 바꾼다(ctrl+shift+l 로 되돌린다). 두 파일 다 손으로 고치지 말 것.
   같은 방식으로 기본 spaces mod 에서 mods/k9-spaces/ 를 파생해 사이드바 + 가 그 머신의 liv 에 claude(ca) 를
   띄운 새 space 를 열게 하고, k9-main 의 사이드바를 그것으로 바꾼다(앵커가 안 맞으면 기본 spaces 를 둔다).
   기본 toast mod 에서는 mods/k9-toast/ 를 파생해 '<agent> needs you'·'finished' 알림을 뜨자마자 닫고, k9-main 루트의
   "toast" 로 지정한다(앵커가 안 맞으면 지정하지 않아 기본 알림이 그대로 뜬다).

앱은 TUI(herdr server)의 rc/herdr.config.toml [[keys.command]] 를 읽지 않는다. 그래서 TUI 팝업
(F12 치트시트·사용량·F11 milestone)을 GUI mod(k9-keys, 사용량·F11 은 우측 패널 k9-usage·k9-backlog)로 다시 만들었고
이 스크립트가 배선한다.
mods 는 바로 반영되지만 keys.json 에 새 키를 더한 것은 실행 중인 앱에 안 먹을 수 있다 — 2026-10-31 F1 을
더했을 때 앱을 다시 켜야 동작했다(실측). 새 키가 무반응이면 앱부터 재시작한다.

키 함정(2026-11-01 Windows 실측):
- 앱이 키를 직접 처리한다. 바인딩 없는 키는 OS 기본 동작(Shift+Insert 붙여넣기, Alt+F4 닫기)이 아니라
  터미널 프로그램으로 간다 — 그래서 terminal:shift-insert·global:alt-f4 를 명시 바인딩했다.
- ctrl-w 는 바인딩하지 않는다(사용자 결정) — 셸·vim 이 각자 쓰게 둔다. 탭 닫기 키가 필요하면 셸이
  안 쓰는 조합을 고른다.
- 앱 기본 단축키는 keys-retired 에 넣지 않는다(사용자 결정, 2026-11-09). 우리 chord 를 걷을 때 같은 키가 앱
  기본값인지 먼저 본다 — ctrl-pageup/pagedown 을 옛 chord 로 오인해 해제했다가 되돌렸다. 덮어쓴 기본값(f2 등)은
  그대로 둔다. 순수 기본값 목록 파일은 없으니 라이브 keys.json.bak-* 중 가장 오래된 것과 대조한다.
- KB16 이 쓰는 앱 기본 단축키(alt-[ ]·ctrl-shift-t/n/o/e/x/b·ctrl-shift-pageup/pagedown 등)도 원본에 같은 값으로
  명시한다. gadgets 치트시트는 라이브가 아니라 이 원본을 읽어 이름을 붙인다.
- 원본에서 키를 뺄 때는 rc/herdr-app/keys-retired.json 에 그 키와 옛 값을 옮겨 적는다. 병합은 더하기만 해서
  빼기만 하면 다른 머신의 라이브 keys.json 에 계속 남는다(task-601). 적용은 라이브 값이 옛 값과 같을 때만
  지운다 — 손으로 바꾼 바인딩은 건드리지 않는다. 원본에 다시 넣은 키는 은퇴 목록보다 원본이 이긴다.

  사용: install.py [--dry-run] [--home <herdr-app 디렉터리>] [--config <config.json>]
  (--home 을 주면 기본 경로 대신 그 디렉터리를 쓴다 — 테스트용)

설정(--config, 형식은 config.example.json): mod 가 부르는 바깥 명령·경로를 담는다. mod 코드는 경로를
직접 쓰지 않고 k9env.js 의 CONFIG 만 본다. 설정이 없으면 backlog.local 만 이 폴더의 scripts/ 로 채운다. 상대 경로는 설정 파일 기준으로 풀고, {local, remote} 의
remote 는 원격 머신의 셸이 풀 문자열이라 그대로 둔다. 키:
  claude      새 터미널에서 claude 를 띄우는 셸 명령(예: "ca", "claude")
  keys        앱 keys.json 에 병합할 키 파일 / keysRetired: 걷은 키 목록(선택)
  goto        {local, remote} goto 스크립트(python) — 없으면 goto·liv 가 열 곳을 못 찾는다
  usage       사용량 JSON 을 내는 python 스크립트(--json, --json --cached) — 없으면 사용량 패널이 안내만 한다
  backlog     {local, remote} backlog 패널 재료 스크립트(bash)
  shellRc     {local, remote} 비대화형 exec 에 backlog·gh 가 PATH 에 없을 때 source 할 zsh rc(선택)
  codex       goto 의 Codex 모드가 띄울 명령(선택, 기본 "codex")
  newSpaceGoto 사이드바 + 가 claude 를 띄울 폴더의 goto 이름(선택 — 없으면 앱 기본 +)
  extraMods   이 폴더 밖에서 함께 설치할 mod 폴더(선택 — 개인 mod). 같은 이름이면 extraMods 가 이긴다
"""
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime

# realpath: 심링크·junction 으로 불려도 실경로를 써서, 부르는 경로에 따라 mod 가 뒤집혀 매 적용 다시 쓰는 일을 막는다.
SRC = os.path.dirname(os.path.realpath(__file__))
HOME = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
# 설정 파일 기준으로 풀 로컬 경로 키. {local, remote} 꼴이면 local 만 푼다.
_PATH_KEYS = ("keys", "keysRetired", "goto", "usage", "backlog", "shellRc", "extraMods")


def _local_path(base, value):
    value = os.path.expanduser(value)
    if not os.path.isabs(value):
        value = os.path.normpath(os.path.join(base, value))
    return value.replace(os.sep, "/")


def load_config(path):
    """설정 파일을 읽어 로컬 경로를 절대 경로로 푼 dict 를 돌려준다. 파일이 없으면(None 포함) 기본값만."""
    cfg = {}
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    elif path:
        print(f"config: WARN {path} 가 없다 — 기본값만 쓴다")
    base = os.path.dirname(os.path.realpath(path)) if path else SRC
    backlog = cfg.get("backlog") if isinstance(cfg.get("backlog"), dict) else {}
    cfg["backlog"] = {"local": os.path.join(SRC, "scripts", "herdr-app-milestones.sh"), **backlog}
    for key in _PATH_KEYS:
        v = cfg.get(key)
        if isinstance(v, str):
            cfg[key] = _local_path(base, v)
        elif isinstance(v, dict) and isinstance(v.get("local"), str):
            cfg[key] = {**v, "local": _local_path(base, v["local"])}
    return cfg


CONFIG = {}


def merge_keys(home, dry):
    live = os.path.join(home, "keys.json")
    src = CONFIG.get("keys")
    if not src or not os.path.exists(src):
        print("keys: SKIP — 설정에 keys 파일이 없다")
        return
    with open(src, encoding="utf-8") as f:
        managed = json.load(f)
    keys = {}
    if os.path.exists(live):
        with open(live, encoding="utf-8") as f:
            keys = json.load(f)

    retired_path = CONFIG.get("keysRetired") or ""
    retired = {}
    if os.path.exists(retired_path):
        with open(retired_path, encoding="utf-8") as f:
            retired = json.load(f)

    changed = [f"{sec}:{k}" for sec, binds in managed.items() for k, v in binds.items()
               if keys.get(sec, {}).get(k) != v]
    dropped = [(sec, k) for sec, binds in retired.items() for k, v in binds.items()
               if k not in managed.get(sec, {}) and keys.get(sec, {}).get(k) == v]
    changed += [f"{sec}:{k}(제거)" for sec, k in dropped]
    if not changed:
        print("keys: 이미 적용돼 있다 — 변경 없음")
        return
    if dry:
        print(f"keys: [dry-run] 변경 예정: {', '.join(changed)}")
        return
    if os.path.exists(live):
        backup = f"{live}.bak-{datetime.now():%Y%m%d-%H%M%S}"
        shutil.copy2(live, backup)
        print(f"  백업: {backup}")
    for sec, binds in managed.items():
        keys.setdefault(sec, {}).update(binds)
    for sec, k in dropped:
        del keys[sec][k]
    with open(live, "w", encoding="utf-8") as f:
        json.dump(keys, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"keys: 적용 완료: {', '.join(changed)}")


MARK = ".herdr-app-mods"
LEGACY_MARKS = (".kil9conf",)   # kil9conf 시절 표식 — 그 폴더도 우리 것으로 보고, 다시 쓸 때 걷는다


def _marked(folder):
    return any(os.path.exists(os.path.join(folder, m)) for m in (MARK, *LEGACY_MARKS))


def _drop_legacy(folder):
    for m in LEGACY_MARKS:
        if os.path.exists(os.path.join(folder, m)):
            os.remove(os.path.join(folder, m))
# 복사할 때 mod 마다 만들어 넣는 모듈. 설정(CONFIG)을 담는다 — 바깥 스크립트 경로는 머신마다 달라
# (Windows 는 D:\work\... 같은 곳) mod 가 런타임에 짐작할 수 없다.
ENV_JS = "k9env.js"
# 모든 mod 가 같이 쓰는 모듈(rc/herdr-app/lib/*.js). mod 는 자기 폴더 밖을 import 할 수 없어 폴더마다 복사한다.
LIB = os.path.join(SRC, "lib")


def env_js():
    return ("// herdr-app/install.py 가 --config 에서 만든다 — 손으로 고치지 말 것.\n"
            f"export const CONFIG = {json.dumps(CONFIG, ensure_ascii=False, sort_keys=True)};\n")


def write_mods(home, dry, keep=()):
    """keep: 파생 단계가 만든 mod 이름들 — 원본에 없어도 지우지 않는다."""
    mods = os.path.join(home, "mods")
    sources = {}   # mod 이름 → 원본 폴더. extraMods 가 같은 이름이면 그쪽이 이긴다.
    for src_mods in (os.path.join(SRC, "mods"), CONFIG.get("extraMods")):
        if src_mods and os.path.isdir(src_mods):
            for name in sorted(os.listdir(src_mods)):
                # main.js 없는 폴더는 mod 가 아니다 — mod 를 옮긴 뒤 gitignore 된 편집기 파일만 남은 폴더가
                # 같은 이름의 공개 mod 를 가려 옛 main.js 가 라이브에 그대로 남는다.
                if os.path.isfile(os.path.join(src_mods, name, "main.js")):
                    sources[name] = os.path.join(src_mods, name)
    wanted = {os.path.join(mods, name) for name in keep}
    outputs = {}
    for name, folder in sorted(sources.items()):
        files = {}
        for fn in sorted(os.listdir(folder)):
            with open(os.path.join(folder, fn), encoding="utf-8") as f:
                files[fn] = f.read()
        for fn in sorted(os.listdir(LIB)):
            with open(os.path.join(LIB, fn), encoding="utf-8") as f:
                files[fn] = f.read()
        files[ENV_JS] = env_js()
        files[MARK] = "herdr-app/install.py 가 복사한다 — 손으로 고치지 말 것\n"
        outputs[name] = files

    for name, files in outputs.items():
        folder = os.path.join(mods, name)
        wanted.add(folder)
        if os.path.exists(folder) and not _marked(folder):
            print(f"mods: WARN {folder} 는 이 설치기가 만든 것이 아니다 — 건드리지 않는다")
            continue
        stale = [fn for fn, body in files.items()
                 if not os.path.exists(os.path.join(folder, fn))
                 or open(os.path.join(folder, fn), encoding="utf-8").read() != body]
        if not stale:
            continue
        if dry:
            print(f"mods: [dry-run] 갱신 예정: {name}")
            continue
        os.makedirs(folder, exist_ok=True)
        for fn in stale:
            with open(os.path.join(folder, fn), "w", encoding="utf-8") as f:
                f.write(files[fn])
        _drop_legacy(folder)
        print(f"mods: 갱신: {name}")

    if os.path.isdir(mods):
        for entry in sorted(os.listdir(mods)):
            folder = os.path.join(mods, entry)
            if folder in wanted or not _marked(folder):
                continue
            if dry:
                print(f"mods: [dry-run] 제거 예정: {entry}")
                continue
            shutil.rmtree(folder)
            print(f"mods: 제거: {entry}")


# 우측 패널들: (mod 이름 = 레이아웃 stack 자식 id, 탭 줄 버튼 이름, 아이콘). 탭 줄 버튼이 layout.select 의 child 로 쓴다.
PANELS = [("k9-backlog", "Backlog", "backlog.svg"),   # task-599
          ("k9-usage", "Usage", "usage.svg")]          # task-602
LAYOUT = "k9-main"        # 파생 레이아웃 이름
TABS = "k9-tabs"          # 파생 탭 줄 mod 이름
# 기본 tabs mod(0.1.11)의 두 앵커. 패널 목록에 우리 패널을 더해 space 별 패널 기억(syncPanel)이 우리 것도 복원하게
# 하고 — shared "workspace.panels" 는 사용자 설정이라 건드리지 않는다 —, 창 버튼 앞에 Backlog·Usage 버튼을 끼운다.
# 기본 Files·Changes 패널은 쓰지 않아 목록에서 빼 탭 줄 버튼을 숨긴다(2026-11-13 사용자 요청).
TABS_ENABLED = 'const enabled = shared("workspace.panels") ?? ["files", "changes"];'
_PANEL_IDS = ", ".join(f'"{pid}"' for pid, _, _ in PANELS)
TABS_ENABLED_NEW = f'const enabled = [{_PANEL_IDS}];'
TABS_BUTTONS = ".when(w?.buttons,"
# 패널 버튼 앞(= '+' 바로 오른쪽)에 Goto 버튼을 둔다 — 마우스만으로 k9-goto 팝업(ctrl+alt+o·F10)을 연다(2026-12-18 사용자
# 요청). 팝업 안의 목록 줄·'+ 새 tab'·claude↔셸 전환은 원래 클릭이 된다. 패널이 아니라 켜짐 상태 없이 panelButton 모양만 따른다.
TABS_GOTO = ('.child(h_flex().id("k9-goto-open").h(26).px(8).gap(5).flex_none().items_center().rounded(6)'
             '.text_size(12).bg(t.chrome).text_color(t.muted).hover(s => s.bg(t.hover)).on_mouse_down("left", stop)'
             '.on_click(() => run("mod.open", { name: "k9-goto" }))'
             '.child(svg("mods/k9-goto/goto.svg").size(14)).child("Goto"))\n      '
             # 마우스 옆 버튼(mouse4 = back)으로도 연다. keys.json 엔 마우스 버튼 문법이 없어 mod 로 받는다 —
             # on_window_mouse_up 은 창 어디서든(터미널 위 포함) release 를 수동 관찰한다(앱 0.1.21 gpui-kit.d.ts).
             '.on_window_mouse_up("back", () => run("mod.open", { name: "k9-goto" }))\n      ')
TABS_BUTTON_NEW = TABS_GOTO + "".join(f'.when(Boolean(find(root, "{pid}")), el => el.child(panelButton("{pid}", "{label}", '
                                      f'"mods/{pid}/{icon}")))\n      ' for pid, label, icon in PANELS)


SPACES = "k9-spaces"      # 파생 사이드바 mod 이름
# 기본 spaces mod(0.1.15)의 + 세 곳(머신 머리줄 +, 빈 머신의 New space there, 맨 위 Spaces +)을 newLivSpace 로 바꾼다 —
# 그 머신의 liv 에 claude(ca) 를 띄운 새 space(lib/k9open.js). 하나라도 안 맞으면 파생하지 않고 기본 spaces 를 둔다.
SPACES_IMPORT = 'from "herdr";\n'
SPACES_SWAPS = [
    ('.on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); })',
     '.on_click((_e, cx) => { cx.stop_propagation(); newLivSpace(m ?? null, cx); })'),
    ('.on_click(() => run("space.new", { machine: m ?? "" }))',
     '.on_click((_e, cx) => newLivSpace(m ?? null, cx))'),
    ('.on_click(() => run("space.new"))',
     '.on_click((_e, cx) => newLivSpace(focusedMachine(), cx))'),
]


TOAST = "k9-toast"        # 파생 알림 mod 이름 — 레이아웃 루트 "toast" 로 지정한다
# 기본 toast mod(0.1.21)의 두 앵커. agent 가 사람을 기다리거나 끝났을 때 앱이 띄우는 '<agent> needs you'·'<agent> finished'
# 알림을 뜨자마자 닫는다(2026-12-14 사용자 요청). Settings > Alerts 는 소리만 끄고 알림은 그대로 띄워 설정으로는
# 못 끈다 — 소리는 그 설정대로 난다. 오류·notify() 알림은 그대로 둔다.
TOAST_CLASS = "export default class Toast extends View {\n"
# 제목은 '<agent> needs you' / '<agent> finished' 다(실측 'Claude Code finished'). body 는 세션 제목이라 보지 않는다 —
# 2026-12-14 세션 제목에 'needs you' 가 들어 있어 엉뚱한 알림을 닫았다. init 의 인자와 props() 를 함께 보고, init 에서
# 닫기가 안 먹은 경우를 대비해 render 에서도 한 번 더 닫는다. 최근 알림 20개는 localStorage 'k9-toast.log' 에 남긴다(진단용).
TOAST_INIT = ("  init(initial, cx) {\n"
              "    const p = { ...(initial ?? {}), ...(props() ?? {}) };\n"
              "    this.hidden = / (needs you|finished)$/.test(p.title ?? \"\");\n"
              "    try {\n"
              "      const log = JSON.parse(localStorage.getItem(\"k9-toast.log\") ?? \"[]\");\n"
              "      log.push({ at: new Date().toISOString(), hidden: this.hidden, title: p.title, body: p.body, level: p.level });\n"
              "      localStorage.setItem(\"k9-toast.log\", JSON.stringify(log.slice(-20)));\n"
              "    } catch (_e) {}\n"
              "    if (this.hidden && p.overlay) closeOverlay(p.overlay);\n"
              "  }\n\n")
TOAST_RENDER = "  render(cx) {\n"
TOAST_RENDER_NEW = TOAST_RENDER + ("    if (this.hidden) {\n"
                                   "      if (!this.closed) { this.closed = true; closeOverlay(props()?.overlay); }\n"
                                   "      return div();\n"
                                   "    }\n")


def _lib_files():
    files = {}
    for fn in sorted(os.listdir(LIB)):
        with open(os.path.join(LIB, fn), encoding="utf-8") as f:
            files[fn] = f.read()
    files[ENV_JS] = env_js()
    return files


def derive_spaces(home):
    """기본 spaces mod 의 + 를 liv 새 space 로 바꾼 사본의 {파일: 내용}. 기본 spaces 가 없거나 앵커가 안 맞으면 None."""
    src = os.path.join(home, "mods", "spaces")
    try:
        with open(os.path.join(src, "main.js"), encoding="utf-8") as f:
            main_js = f.read()
        with open(os.path.join(src, "mod.json"), encoding="utf-8") as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None
    if main_js.count(SPACES_IMPORT) < 1 or any(main_js.count(old) != 1 for old, _ in SPACES_SWAPS):
        return None
    for old, new in SPACES_SWAPS:
        main_js = main_js.replace(old, new)
    main_js = main_js.replace(SPACES_IMPORT, SPACES_IMPORT + 'import { newLivSpace, focusedMachine } from "./k9open.js";\n', 1)
    head = ("// apply-herdr-app-keys.py 가 앱 기본 spaces mod 에서 파생한다 — + 가 그 머신의 liv 에 claude(ca) 를 띄운 새 space 를 연다.\n"
            "// 기본 spaces 가 바뀌면 다음 적용이 다시 만든다. 손으로 고치지 말 것.\n")
    manifest["title"] = f"{manifest.get('title', 'Spaces')} + liv"
    files = {"main.js": head + main_js, "mod.json": json.dumps(manifest, ensure_ascii=False) + "\n"}
    for fn in ("gpui-kit.d.ts", "jsconfig.json"):
        try:
            with open(os.path.join(src, fn), encoding="utf-8") as f:
                files[fn] = f.read()
        except OSError:
            pass
    files.update(_lib_files())
    files[MARK] = "herdr-app/install.py 가 앱 기본 spaces mod 에서 파생한다 — 손으로 고치지 말 것\n"
    return files


# 기본 main 레이아웃의 탭 줄 블록이 쓰는 mod. 0.1.21 부터 기본이 sheet-tabs 로 바뀌었다 — tabs 만 보던 동안 k9-tabs 가
# 레이아웃에 안 들어가 Backlog·Usage·Goto 버튼이 모두 안 보였다(2026-12-18). 두 mod 의 앵커(TABS_ENABLED·TABS_BUTTONS)는 같다.
TABS_SOURCES = ("tabs", "sheet-tabs")


def tabs_source(home):
    """기본 main 레이아웃의 tabs 블록이 쓰는 mod 이름(TABS_SOURCES 중 하나). 레이아웃이 없거나 다른 mod 면 None."""
    root = _read_json(os.path.join(home, "layouts", "main.json"))
    tabs = _find(root, "tabs") if isinstance(root, dict) else None
    mod = ((tabs or {}).get("content") or {}).get("mod")
    return mod if mod in TABS_SOURCES else None


def derive_tabs(home):
    """기본 탭 줄 mod(tabs·sheet-tabs)에 Goto·패널 버튼을 더한 사본의 {파일: 내용}. 원본이 없거나 앵커가 안 맞으면 None."""
    source = tabs_source(home)
    if not source:
        return None
    src = os.path.join(home, "mods", source)
    try:
        with open(os.path.join(src, "main.js"), encoding="utf-8") as f:
            main_js = f.read()
        with open(os.path.join(src, "mod.json"), encoding="utf-8") as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None
    if main_js.count(TABS_ENABLED) != 1 or main_js.count(TABS_BUTTONS) != 1:
        return None
    # 레이아웃 노드 찾기 함수 이름이 원본마다 다르다 — tabs 는 find, sheet-tabs 는 findNode(./sidebar.js 에서 import).
    # sheet-tabs 에 find 를 그대로 넣어 'find is not defined' 로 탭 줄이 깨졌다(2026-12-18).
    finder = "findNode" if source == "sheet-tabs" else "find"
    buttons = TABS_BUTTON_NEW.replace("Boolean(find(root,", f"Boolean({finder}(root,")
    main_js = main_js.replace(TABS_ENABLED, TABS_ENABLED_NEW).replace(TABS_BUTTONS, buttons + TABS_BUTTONS)
    head = (f"// apply-herdr-app-keys.py 가 앱 기본 {source} mod 에서 파생한다(task-599·602) — Goto 버튼과 {_PANEL_IDS} 패널 버튼을 더했다.\n"
            f"// 기본 {source} 가 바뀌면 다음 적용이 다시 만든다. 손으로 고치지 말 것.\n")
    manifest["title"] = f"{manifest.get('title', 'Tabs')} + backlog"
    # sheet-tabs 는 같은 폴더의 ./sidebar.js 를 import 한다 — main.js 만 옮기면 'cannot resolve module ./sidebar.js' 로
    # 탭 줄이 통째로 안 뜬다(2026-12-18). 원본 폴더의 다른 텍스트 파일도 함께 옮긴다.
    extra = {}
    for fn in sorted(os.listdir(src)):
        if fn in ("main.js", "mod.json", MARK, *LEGACY_MARKS) or not os.path.isfile(os.path.join(src, fn)):
            continue
        try:
            with open(os.path.join(src, fn), encoding="utf-8") as f:
                extra[fn] = f.read()
        except (OSError, UnicodeDecodeError):
            continue
    return {**extra, "main.js": head + main_js, "mod.json": json.dumps(manifest, ensure_ascii=False) + "\n",
            MARK: "herdr-app/install.py 가 앱 기본 tabs mod 에서 파생한다 — 손으로 고치지 말 것\n"}


def derive_toast(home):
    """기본 toast mod 에서 agent 의 needs you·finished 알림을 닫는 사본의 {파일: 내용}. 기본 toast 가 없거나 앵커가 안 맞으면 None."""
    src = os.path.join(home, "mods", "toast")
    try:
        with open(os.path.join(src, "main.js"), encoding="utf-8") as f:
            main_js = f.read()
        with open(os.path.join(src, "mod.json"), encoding="utf-8") as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None
    if main_js.count(TOAST_CLASS) != 1 or main_js.count(TOAST_RENDER) != 1 or "closeOverlay" not in main_js:
        return None
    main_js = main_js.replace(TOAST_CLASS, TOAST_CLASS + TOAST_INIT).replace(TOAST_RENDER, TOAST_RENDER_NEW)
    head = ("// apply-herdr-app-keys.py 가 앱 기본 toast mod 에서 파생한다 — agent 의 needs you·finished 알림을 뜨자마자 닫는다.\n"
            "// 기본 toast 가 바뀌면 다음 적용이 다시 만든다. 손으로 고치지 말 것.\n")
    files = {"main.js": head + main_js, "mod.json": json.dumps(manifest, ensure_ascii=False) + "\n"}
    for fn in ("gpui-kit.d.ts", "jsconfig.json"):
        try:
            with open(os.path.join(src, fn), encoding="utf-8") as f:
                files[fn] = f.read()
        except OSError:
            pass
    files[MARK] = "herdr-app/install.py 가 앱 기본 toast mod 에서 파생한다 — 손으로 고치지 말 것\n"
    return files


def _swap_mod(node, old, new):
    """레이아웃 트리에서 content.mod 가 old 인 블록을 new 로 바꾼다."""
    content = node.get("content") or {}
    if content.get("mod") == old:
        content["mod"] = new
    for child in node.get("children") or []:
        _swap_mod(child, old, new)


def _find(node, node_id):
    if node.get("id") == node_id:
        return node
    for child in node.get("children") or []:
        hit = _find(child, node_id)
        if hit:
            return hit
    return None


def derive_layout(home, with_tabs, with_spaces=False, with_toast=False):
    """기본 main 레이아웃에 패널 자식(과 k9-tabs)을 단 JSON 문자열. 기본 레이아웃이 없거나 모양이 다르면 None."""
    try:
        with open(os.path.join(home, "layouts", "main.json"), encoding="utf-8") as f:
            root = json.load(f)
    except (OSError, ValueError):
        return None
    body = _find(root, "panel-body")
    if not body or body.get("type") != "stack":
        return None
    for pid, _, _ in PANELS:
        if not any(c.get("id") == pid for c in body.get("children") or []):
            body.setdefault("children", []).append({"id": pid, "type": "block", "content": {"mod": pid}})
    tabs = _find(root, "tabs")
    if with_tabs and tabs and (tabs.get("content") or {}).get("mod") in TABS_SOURCES:
        tabs["content"]["mod"] = TABS
    if with_spaces:
        _swap_mod(root, "spaces", SPACES)
    if with_toast:
        root["toast"] = TOAST
    try:
        with open(os.path.join(home, "update-notes.json"), encoding="utf-8") as f:
            version = json.load(f).get("last_run")
    except (OSError, ValueError):
        version = None
    if version:
        root["cloned_from"] = {"name": "main", "version": version}
    theme = carried_theme(home)
    if theme and "theme" not in root:
        root["theme"] = theme
    return json.dumps(root, ensure_ascii=False, indent=2) + "\n"


def _read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def carried_theme(home):
    """k9-main 이 가질 테마. 테마 메뉴의 선택은 레이아웃마다 따로(layouts/.state/<name>.json 의 클릭)라 main 에서
    고른 테마가 k9-main 으로 오지 않는다(2026-11-02 첫 반영 때 atom-one-dark 가 windows-terminal 로 바뀌었다).
    순서: k9-main.json 에 이미 있는 테마(사용자가 k9-main 에서 고른 것) → k9-main 에 테마 클릭이 있으면 그대로 둠(None)
    → main 의 테마 클릭을 이어받음."""
    layouts = os.path.join(home, "layouts")
    mine = _read_json(os.path.join(layouts, f"{LAYOUT}.json")) or {}
    if mine.get("theme"):
        return mine["theme"]
    if (_read_json(os.path.join(layouts, ".state", f"{LAYOUT}.json")) or {}).get("theme"):
        return None
    return (_read_json(os.path.join(layouts, ".state", "main.json")) or {}).get("theme")


def _stale(folder, files):
    """내용이 다르거나 없는 파일 이름들."""
    out = []
    for fn, body in files.items():
        path = os.path.join(folder, fn)
        if not os.path.exists(path):
            out.append(fn)
            continue
        with open(path, encoding="utf-8") as f:
            if f.read() != body:
                out.append(fn)
    return out


def switch_layout(home):
    """실행 중인 앱을 파생 레이아웃으로 바꾼다. 앱이 안 떠 있거나 CLI 가 없으면 안내만 한다."""
    hint = f"herdr-app do layout.switch '{{\"name\":\"{LAYOUT}\"}}'"
    exe = shutil.which("herdr-app")
    if not exe:
        print(f"layout: {LAYOUT} 으로 바꾸려면 앱에서 ctrl+shift+l 또는 {hint}")
        return
    env = dict(os.environ, HERDR_APP_HOME=home)
    try:
        r = subprocess.run([exe, "do", "layout.switch", json.dumps({"name": LAYOUT})],
                           capture_output=True, text=True, timeout=15, env=env, check=False)
        ok = r.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        ok = False
    print(f"layout: 앱을 {LAYOUT} 으로 바꿨다(ctrl+shift+l 로 되돌린다)" if ok
          else f"layout: 앱을 바꾸지 못했다(앱이 꺼져 있나) — 다음에 {hint}")


def _ours(home, name):
    """mods/<name> 를 우리가 써도 되나 — 없거나 표식이 있으면 된다."""
    folder = os.path.join(home, "mods", name)
    if os.path.exists(folder) and not _marked(folder):
        print(f"layout: WARN {folder} 는 이 설치기가 만든 것이 아니다 — 건드리지 않는다")
        return False
    return True


def plan_derived(home):
    """3번 단계의 재료: ({파생 mod 이름: 파일들}, k9-main 레이아웃 문자열 | None). 아무것도 쓰지 않는다."""
    tabs = derive_tabs(home)
    if tabs is None:
        print("layout: WARN 앱 기본 tabs mod 에서 버튼 앵커를 못 찾았다 — 패널 버튼 없이 만든다(F11·F1 은 된다)")
    elif not _ours(home, TABS):
        tabs = None
    spaces = derive_spaces(home)
    if spaces is None and os.path.exists(os.path.join(home, "mods", "spaces", "main.js")):
        print("layout: WARN 앱 기본 spaces mod 에서 + 앵커를 못 찾았다 — + 는 앱 기본(셸만 있는 새 space)으로 둔다")
    elif not _ours(home, SPACES):
        spaces = None
    toast = derive_toast(home)
    if toast is None and os.path.exists(os.path.join(home, "mods", "toast", "main.js")):
        print("layout: WARN 앱 기본 toast mod 에서 앵커를 못 찾았다 — agent 알림이 그대로 뜬다")
    elif not _ours(home, TOAST):
        toast = None
    layout = derive_layout(home, tabs is not None, spaces is not None, toast is not None)
    if layout is None:
        print("layout: SKIP 앱 기본 main 레이아웃이 없거나 panel-body stack 이 없다 — 우측 패널(backlog·사용량)을 못 단다")
        return {}, None
    derived = {}
    if tabs is not None:
        derived[TABS] = tabs
    if spaces is not None:
        derived[SPACES] = spaces
    if toast is not None:
        derived[TOAST] = toast
    return derived, layout


def write_derived(home, dry, derived, layout, switch):
    """3번 단계 쓰기. 레이아웃은 mod(k9-backlog·k9-usage·파생 mod)가 다 놓인 뒤에 써야 앱이 없는 mod 를 잠깐 가리키지 않는다."""
    if layout is None:
        return
    out = os.path.join(home, "layouts", f"{LAYOUT}.json")
    first = not os.path.exists(out)
    layout_stale = bool(_stale(os.path.dirname(out), {os.path.basename(out): layout}))
    for name, files in derived.items():
        folder = os.path.join(home, "mods", name)
        stale = _stale(folder, files)
        if not stale:
            continue
        if dry:
            print(f"mods: [dry-run] 갱신 예정: {name}(파생)")
            continue
        os.makedirs(folder, exist_ok=True)
        for fn in stale:
            with open(os.path.join(folder, fn), "w", encoding="utf-8", newline="\n") as f:
                f.write(files[fn])
        _drop_legacy(folder)
        print(f"mods: 갱신: {name}(앱 기본 mod 에서 파생)")
    if dry:
        if layout_stale:
            print(f"layout: [dry-run] 갱신 예정: layouts/{LAYOUT}.json")
        return
    if layout_stale:
        with open(out, "w", encoding="utf-8", newline="\n") as f:
            f.write(layout)
        print(f"layout: 갱신: layouts/{LAYOUT}.json(앱 기본 main 에서 파생)")
        if first and switch:
            switch_layout(home)


def main(argv):
    global CONFIG
    dry = "--dry-run" in argv
    CONFIG = load_config(argv[argv.index("--config") + 1] if "--config" in argv else None)
    home = HOME
    custom_home = "--home" in argv
    if custom_home:
        home = argv[argv.index("--home") + 1]
    if not os.path.isdir(home):
        print(f"SKIP: {home} 가 없다 — Herdr 앱을 한 번 실행한 뒤 재적용하면 얹힌다")
        return 0
    merge_keys(home, dry)
    derived, layout = plan_derived(home)
    write_mods(home, dry, keep=set(derived))
    # --home(테스트·격리 창 준비)일 때는 실행 중인 앱을 건드리지 않는다.
    write_derived(home, dry, derived, layout, switch=not custom_home)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
