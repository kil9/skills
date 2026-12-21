// F12: Herdr 앱 함수키 안내. F1-F12 만 보여 준다(task-581) — 기본 chord(탭·pane·space·앱)는 전체 키 목록(⌘/)과
// 명령 팔레트가 맡는다. 설정이 더한 chord(설정의 keys 파일에서 F 키 아닌 것)만 아래 구석에 작게 둔다.
// keys() 를 실시간으로 읽으므로 키를 바꾸면 이 화면도 따라온다. 맥북 F키 홀드(Karabiner) 표시는 2026-11-04 에
// 그 룰을 걷으며 같이 뺐다.
// 배치는 왼쪽에 F1-F12 를 세로 한 열, 오른쪽에 설명 — 가로로 퍼지면 눈이 오가기 힘들어 좁은 창에 모은다.
// F1-4 · F5-8 · F9-12 묶음 사이에만 가는 선을 둬 자판 위치 감각은 남긴다.
// 원본은 kil9/skills herdr-app/mods/k9-keys — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { keys, props, closeOverlay, theme, settings, readTextFile, window as appWindow } from "herdr";
import { CONFIG } from "./k9env.js";
import { claimDialog, releaseDialog, checkStaleLock } from "./k9single.js";

const FKEYS = Array.from({ length: 12 }, (_, i) => `f${i + 1}`);
const F_ROW = 32;

const LABELS = {
  "tab.new": "새 탭", "tab.close": "탭 닫기", "tab.next": "다음 탭", "tab.prev": "이전 탭",
  "tab.rename": "agent(탭) 이름 바꾸기",
  "space.new": "새 space", "space.next": "다음 space", "space.prev": "이전 space",
  "space.rename": "space 이름 바꾸기",
  "pane.split:right": "오른쪽으로 나누기", "pane.split:down": "아래로 나누기",
  "pane.close": "pane 닫기", "pane.zoom": "pane 확대 토글",
  "pane.go:left": "왼쪽 pane 으로", "pane.go:right": "오른쪽 pane 으로",
  "pane.go:up": "위 pane 으로", "pane.go:down": "아래 pane 으로",
  "pane.swap:left": "왼쪽 pane 과 맞바꾸기", "pane.swap:right": "오른쪽 pane 과 맞바꾸기",
  "pane.swap:up": "위 pane 과 맞바꾸기", "pane.swap:down": "아래 pane 과 맞바꾸기",
  "agent.next": "다음 agent", "agent.prev": "이전 agent",
  "layout.toggle:sidebar": "사이드바 접기/펴기", "layout.switch": "레이아웃 바꾸기",
  "mod.open:k9-keys": "단축키 안내", "mod.open:k9-usage": "AI 사용량",
  "mod.open:k9-backlog": "backlog 패널 여닫기", "mod.open:k9-claude-tab": "새 tab + claude(ca)", "mod.open:k9-claude-split-down": "아래 분할 + claude(ca)", "mod.open:k9-claude-split-right": "오른쪽 분할 + claude(ca)", "mod.open:k9-pane-to-tab": "pane 을 새 tab 으로", "mod.open:k9-vial": "KB16 키맵", "mod.open:k9-vial-rgb": "KB16 RGB 모드표", "mod.open:picker": "탭·agent 찾기", "mod.open:k9-goto": "goto · t 새 tab (+claude)", "mod.open:k9-liv": "liv(작업 repo 비서) + claude", "mod.open:k9-sidebars": "최대화", "mod.open:k9-pane-next": "다음 pane (순환)", "mod.open:k9-pane-prev": "이전 pane (순환)",
  "app.palette": "명령 팔레트", "app.settings": "설정", "app.help": "전체 키 목록(검색)",
  "app.zoom_in": "글자 크게", "app.zoom_out": "글자 작게", "app.zoom_reset": "글자 원래대로",
  "app.quit": "종료", "app.hide": "숨기기", "app.hide_others": "다른 앱 숨기기",
  "window.close": "창 닫기",
};

// 맥은 기호(⌃⌥⇧)로 붙여 쓰고, Windows 는 기호가 낯설어 Ctrl+Alt+U 처럼 글자를 + 로 잇는다(task-564).
const MOD_GLYPH = { cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" };
const MOD_WORD = { cmd: "Win", ctrl: "Ctrl", alt: "Alt", shift: "Shift" };
const KEY_GLYPH = { "#": "1–9", left: "←", right: "→", up: "↑", down: "↓", enter: "↵", tab: "⇥", backspace: "⌫", escape: "esc", space: "␣" };
// herdr-app check 에서는 창이 없어 window() 가 null 이다.
const isWindows = () => appWindow()?.platform === "windows";

function label(action) {
  if (LABELS[action]) return LABELS[action];
  const [name, arg] = action.split(":");
  return name.replace(/[._]/g, " ") + (arg ? ` ${arg}` : "");
}

// 맥: "cmd-shift-]" → "⌘⇧]", "ctrl-a c" → "⌃A C", "cmd--" → "⌘-"
// Windows: "ctrl-alt-shift-left" → "Ctrl+Alt+Shift+←"
function keyText(spec, win) {
  return spec.split(" ").map((step) => {
    const parts = step.split("-");
    let key = parts.pop();
    if (key === "" && parts.length) { parts.pop(); key = "-"; }
    const k = KEY_GLYPH[key] ?? (/^f\d+$/.test(key) ? key.toUpperCase() : key.length === 1 ? key.toUpperCase() : key);
    if (win) return [...parts.map((m) => MOD_WORD[m] ?? m), k].join("+");
    return parts.map((m) => MOD_GLYPH[m] ?? m).join("") + k;
  }).join(" ");
}

export default class Keys extends View {
  init(_props, cx) {
    // 다른 k9 다이얼로그가 떠 있으면 겹쳐 띄우지 않는다(task-589).
    if (!claimDialog("k9-keys")) { this.dup = true; return; }
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(120, () => this.handle.focus());
    this.custom = [];
    this.win = isWindows();
    cx.spawn(async (cx) => {
      // 설정이 더한 키: 설정의 keys 파일 global 중 F 키가 아닌 것.
      try {
        const text = await (CONFIG.keys ? readTextFile(CONFIG.keys) : "");
        this.custom = Object.keys((text ? JSON.parse(text) : {}).global ?? {}).filter((k) => !FKEYS.includes(k));
      } catch {}
      cx.notify();
    });
  }

  close() {
    if (this.dup) return checkStaleLock("k9-keys");
    releaseDialog();
    closeOverlay(props().overlay);
  }

  render() {
    if (this.dup) return div();
    const t = theme();
    const mono = settings().font_family;
    const all = keys().filter((k) => k.section === "global");
    const byKey = Object.fromEntries(all.map((k) => [k.keys, k.action]));

    const keycap = (f, on) => div().w(46).h(26).flex_none().flex().items_center().justify_center()
      .rounded(5).border_1().border_color(t.border).bg(on ? t.raised : t.popover)
      .font_family(mono).text_size(13).font_semibold().text_color(on ? t.foreground : t.dim)
      .child(f.toUpperCase());
    // 한 키: 키캡 | 설명.
    const fRow = (f) => {
      const action = byKey[f];
      return h_flex().id(`f-${f}`).h(F_ROW).gap(14).items_center()
        .child(keycap(f, Boolean(action)))
        .child(div().flex_1().min_w(0).truncate().text_size(14).text_color(action ? t.foreground : t.dim)
          .when(Boolean(action), (el) => el.font_medium()).child(action ? label(action) : "비어 있음"));
    };
    const group = (i) => v_flex().children(FKEYS.slice(i, i + 4).map(fRow));
    const sep = () => div().h_px().mx(2).my(5).bg(t.border);

    // 구석: 설정이 더한 chord(KB16 chord 포함). 아래 띠에 작게, 4단 격자로 — 팝업 여는 키를 앞에.
    const custom = this.custom.filter((k) => byKey[k])
      .sort((x, y) => byKey[y].startsWith("mod.open:k9-") - byKey[x].startsWith("mod.open:k9-"));
    const NC = 2;
    const per = Math.ceil(custom.length / NC);
    // Windows 표기(Ctrl+Alt+Shift+←)는 기호보다 길어 키 열을 넓힌다.
    const cItem = (k) => h_flex().h(19).gap(8).items_center()
      .child(div().w(this.win ? 118 : 66).flex_none().font_family(mono).text_color(t.muted).child(keyText(k, this.win)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(label(byKey[k])));
    // 전체 키 목록 키는 플랫폼마다 다르므로 바인딩에서 읽는다. 못 찾으면 맥은 기본 ⌘/ 를 쓰고 Windows 는 감춘다.
    const helpSpec = keys().find((k) => k.action === "app.help")?.keys;
    const helpKey = helpSpec ? keyText(helpSpec, this.win) : (this.win ? null : "⌘/");
    const corner = v_flex().px(20).pt(8).pb(10).gap(4).border_t_1().border_color(t.border).text_size(12)
      .child(h_flex().items_center().justify_between()
        .child(div().text_color(t.dim).child("설정이 더한 키"))
        .when(Boolean(helpKey), (el) => el.child(h_flex().gap(6).text_color(t.dim)
          .child(div().font_family(mono).text_color(t.muted).child(helpKey)).child("전체 키 목록"))))
      .when(custom.length > 0, (el) => el.child(h_flex().gap(16).items_start().children(
        Array.from({ length: NC }, (_, i) => v_flex().flex_1().min_w(0).children(custom.slice(i * per, (i + 1) * per).map(cItem))))));
    // 키가 늘면 고정 높이 다이얼로그를 넘친다 — F 키 영역은 고정하고 구석만 남은 높이에서 스크롤한다.
    const cornerScroll = div().id("k9-keys-corner").flex_1().min_h(0).overflow_y_scrollbar().child(corner);

    return v_flex()
      .id("k9-keys")
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (/^(escape|enter|space|q)$/.test(e.key)) this.close();
      })
      .on_mouse_down("left", () => this.handle.focus())
      .size_full()
      .min_h(0)
      .bg(t.popover)
      .text_size(13)
      .child(
        h_flex().h(42).px(20).items_center().justify_between().border_b_1().border_color(t.border)
          .child(div().text_size(15).font_semibold().text_color(t.foreground).child("함수키"))
          .child(div().text_size(12).text_color(t.dim).child("esc 닫기")),
      )
      .child(
        v_flex().flex_none().px(20).py(10)
          .child(group(0)).child(sep()).child(group(4)).child(sep()).child(group(8)),
      )
      .child(cornerScroll);
  }
}
