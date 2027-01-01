// F10·ctrl+alt+o: goto 대상을 골라 새 space(그 폴더에 열린 space 가 있으면 그 space 의 새 tab)를 열고 선택한 모드를
// 띄운다 — 옛 TUI 판 herdr 의 ctrl+alt+o 팝업(2026-11-26 에 걷었다)과
// 같은 일. 앱은 TUI 의 [[keys.command]] 팝업을 못 읽어서 fzf 대신 이 mod 가 목록을 그린다.
// 순위는 TUI 판처럼 `main.py -l --match <query>` 가 매기고(입력마다 다시 받는다), Enter 규칙도 같다:
// 커서를 옮겼으면 보이는 줄이 정답, 맨 윗줄이면 query 를 먼저 풀고 안 풀리면 그 줄로 간다.
// 여는 동작(공용 lib/k9open.js)은 k9-liv 와 같이 쓴다.
// 단축(task-608): 입력이 정확히 t 면 지금 space 에 포커스 pane 폴더로 새 tab 을 연다. goto 에 t 라는
// 이름·alias 가 있어도, 커서를 옮겼어도 단축이 이긴다. 아무것도 안 치고 Enter 도 같다(맨 윗줄이 '새 탭'). w(같은 폴더로 새 space)는 뺐다 — 같은 폴더로 space 를
// 또 열 일이 드물고 다른 폴더면 goto 를 쓰면 된다.
// F10 을 한 번 더 누르면 Enter 와 같다 — keys.json 의 mod:k9-goto 섹션이 global 의 F10(다시 누르면 닫기)보다
// 먼저 잡아 "enter" 를 nextCommand() 로 보낸다. 그래서 F10 두 번이면 지금 space 에 claude 새 tab 이 뜬다.
// F2·F3 은 Enter 대신 고른 폴더를 포커스 pane 의 아래·오른쪽 분할로 연다(같은 섹션이 "split-down"·"split-right" 를 보낸다).
// '새 탭' 줄이면 포커스 pane 폴더로 나눈다. 실행 모드는 Enter 와 같다.
// Tab 은 goto 대상과 '새 탭' 의 실행 모드를 claude → 셸 → codex 순으로 바꾼다.
//   상단 탭으로 직접 고르거나 Tab 으로 순환한다. Tab 은 on_key_down·keys.json 으로는 못 받는다 — 입력창에서 Tab 을 누르면 앱의
//   포커스 이동(다음 tab stop)이 먼저 먹어 팝업이 포커스를 잃고 Esc 도 안 먹었다(2026-11-26 Windows 실측). 그래서
//   cx.bind_keys 로 tab 을 K9Goto 키 컨텍스트의 액션에 묶어 포커스 이동보다 먼저 잡는다.
// 한글 자모(ㅅ·ㅈ)는 받지 않는다 — 사용자가 세벌식이라 두벌식 자리 대응이 의미 없다.
// 리모트 머신의 space 에서 누르면 목록·해석·여는 곳이 모두 그 머신이다(설정의 goto.remote).
// 원본은 kil9/skills herdr-app/mods/k9-goto — herdr-app/install.py 가 복사한다.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { props, closeOverlay, notify, theme, settings, run, focused, spaces, nextCommand } from "herdr";
import { claimDialog, releaseDialog, checkStaleLock } from "./k9single.js";
import { gotoPy, resolveGoto, openAt, focusedMachine } from "./k9open.js";
import { shellArgvFor } from "./k9claude.js";
import { CONFIG } from "./k9env.js";

const MODES = [
  { label: "Claude Code", cmd: CONFIG.claude ?? "claude", icon: "icons/claude.svg", color: "#e98660" },
  { label: "셸", cmd: null, icon: "mods/workspace-chrome/terminal.svg", color: "#40bf95" },
  { label: "Codex", cmd: CONFIG.codex ?? "codex", icon: "icons/codex.svg", color: "#689eff" },
];
const SHORTCUTS = { t: "tab" };
// 키맵은 앱 전역이라 mod 가 로드될 때 한 번만 건다.
let tabBound = false;

// "name | path | alias" (고정 폭 패딩) → {name, path, alias}
function parseRows(stdout) {
  return stdout.split(/\r?\n/).filter((l) => l.includes("|")).map((l) => {
    const [name, path, alias] = l.split("|").map((s) => s.trim());
    return { name, path: path ?? "", alias: alias ?? "" };
  });
}

export default class Goto extends View {
  init(_props, cx) {
    // 다른 k9 다이얼로그가 떠 있으면 겹쳐 띄우지 않는다(task-589).
    if (!claimDialog("k9-goto")) { this.dup = true; return; }
    this.rows = [];
    this.scroll = ScrollHandle.new();
    this.at = 0;
    this.seq = 0;
    this.error = null;
    this.mode = 0;
    // 열 때 보이던 space 의 머신으로 고정한다 — 고르는 동안 포커스가 바뀌어도 대상 머신은 그대로다.
    this.on = focusedMachine();
    // 단축이 쓸 space·폴더도 열 때 값으로 고정한다.
    const f = focused();
    this.space = f?.space ?? null;
    this.cwd = f?.cwd ?? null;
    this.input = InputState.new({ placeholder: "이름 또는 별칭 검색" });
    this.input.on("change", (_e, cx) => this.reload(cx));
    this.input.on("submit", (_e, cx) => this.go(cx));
    this.input.focus();
    cx.timer.after(120, () => this.input.focus());
    this.handle = cx.focus_handle();
    if (!tabBound) { cx.bind_keys([{ keystroke: "tab", action: "k9-goto-shell", context: "K9Goto" }]); tabBound = true; }
    this.reload(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "enter") this.go(cx);
        else if (c === "split-down") this.go(cx, "down");
        else if (c === "split-right") this.go(cx, "right");
      }
    });
  }

  reload(cx) {
    const q = this.input.value();
    const n = ++this.seq;
    cx.notify(); // 단축 입력은 목록을 기다리지 않고 바로 반영한다.
    cx.spawn(async (cx) => {
      try {
        const r = await gotoPy(["-l", "--match", q], this.on);
        if (n !== this.seq) return;
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(-200) || `exit ${r.code}`);
        this.rows = parseRows(r.stdout);
        this.error = null;
      } catch (e) {
        if (n !== this.seq) return;
        this.error = String(e?.message ?? e);
      }
      this.at = 0;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
  }

  cycleMode(cx) {
    this.mode = (this.mode + 1) % MODES.length;
    cx?.notify?.();
  }

  launchOptions() {
    const { cmd } = MODES[this.mode];
    return cmd ? { argv: shellArgvFor(this.on, cmd) } : {};
  }

  close() {
    if (this.dup) return checkStaleLock("k9-goto");
    releaseDialog();
    closeOverlay(props().overlay);
  }


  // t 단축: 지금 space 에 tab. folder 가 없으면 앱이 포커스 터미널 폴더를 쓴다.
  shortcut(cx) {
    const folder = this.cwd ? { folder: this.cwd } : {};
    return this.newTabAtEnd({ ...folder, ...this.launchOptions() }, cx);
  }

  // pane.split 은 folder 를 받지 않아 terminal.open 을 쓴다.
  split(place, folder) {
    run("terminal.open", { place, ...(folder ? { folder } : {}), ...this.launchOptions() });
    this.close();
  }

  // tab.new 는 지금 tab 바로 오른쪽에 붙인다 — 맨 오른쪽으로 옮긴다. 새 tab 은 run 직후의 spaces() 에는
  // 아직 안 보인다(2026-11-03 실측: 같은 호출 안에서 비교하면 못 찾아 그 자리에 남았다). 그래서 팝업을 닫지 않은
  // 채 짧게 다시 보며 새 tab 을 기다린 뒤 옮기고 닫는다 — 닫으면 이 mod 의 타이머가 같이 취소된다.
  newTabAtEnd(args, cx) {
    const tabsOf = () => spaces().find((s) => s.id === this.space)?.tabs ?? [];
    const before = new Set(tabsOf().map((x) => x.id));
    run("tab.new", { ...(this.space ? { space: this.space } : {}), ...args });
    let tries = 0;
    const settle = () => {
      const after = tabsOf();
      const added = after.find((x) => !before.has(x.id));
      if (!added && ++tries < 30 && cx?.timer) return cx.timer.after(50, settle);
      if (!added) notify({ title: "새 tab 을 못 찾아 맨 오른쪽으로 못 옮겼다", level: "warning", timeout: 3000 });
      else if (after.at(-1)?.id !== added.id) run("tab.move", { id: added.id, index: after.length });
      this.close();
    };
    settle();
  }

  modeTabs(t) {
    return h_flex().p(4).gap(3).rounded(11).bg(t.background).flex_none()
      .children(MODES.map(({ label, icon, color, cmd }, i) => {
        const active = i === this.mode;
        return h_flex().id("goto-mode-" + i).h(32).px(12).gap(7).items_center().rounded(8)
          .cursor_pointer().text_color(active ? t.foreground : t.muted)
          .when(active, (el) => el.bg(color + "22").border_1().border_color(color + "88").font_semibold())
          .hover((el) => el.bg(t.hover))
          .on_click((_e, cx) => {
            this.mode = i;
            this.input.focus();
            cx.notify();
          })
          .child(cmd ? image(icon).size(18) : svg(icon).size(18).text_color(color))
          .child(label);
      }));
  }

  // 보이는 목록. 입력이 정확히 t 면 '새 탭' 한 줄, 비어 있으면 goto 목록 맨 위에 '새 탭' 을 얹는다 —
  // 그래서 Enter 가 무엇을 할지 화면에 그대로 보인다(task-609). 빈 입력에서 ↓ 로 내려가면 goto 항목을 고른다.
  visibleRows() {
    const q = this.input.value().trim();
    const tab = { name: "새 탭", path: this.cwd ?? "", alias: "t", tab: true };
    if (SHORTCUTS[q.toLowerCase()]) return [tab];
    if (!q) return [tab, ...this.rows];
    return this.rows;
  }

  // place: 없으면 tab·space 로 열고, "down"·"right" 면 포커스 pane 을 그 방향으로 나눠 연다.
  go(cx, place = null) {
    const q = this.input.value().trim();
    const rows = this.visibleRows();
    if (rows[this.at]?.tab) return place ? this.split(place, this.cwd) : this.shortcut(cx);
    const sel = rows[this.at]?.name ?? "";
    const top = this.at === 0;
    const options = this.launchOptions();
    cx.spawn(async () => {
      let hit = null;
      if (sel && !top) hit = await resolveGoto(sel, this.on);
      if (!hit && q) hit = await resolveGoto(q, this.on);
      if (!hit && sel) hit = await resolveGoto(sel, this.on);
      // 닫기를 맨 끝에 둔다 — overlay 가 닫히면 이 mod 의 비동기 작업이 취소된다(k9single.js 머리말).
      if (hit && place) return this.split(place, hit.dir);
      if (hit) openAt(hit, this.on, options);
      else if (q || sel) notify({ title: `goto: '${q || sel}' 을(를) 못 찾았다`, level: "warning", timeout: 3000 });
      this.close();
    });
  }


  render() {
    if (this.dup) return div();
    const t = theme();
    const mono = settings().font_family;
    const rows = this.visibleRows();
    if (this.at >= rows.length) this.at = Math.max(0, rows.length - 1);
    const selected = rows[this.at];
    const action = selected?.tab ? "현재 위치에 새 탭" : selected ? selected.name + " 열기" : "입력한 위치 찾기";
    const key = (text) => div().flex_none().font_family(mono).text_size(11.5).text_color(t.muted)
      .px(6).py(2).rounded(5).border_1().border_color(t.border).child(text);
    const rowHeight = 42;
    const row = (r, i) => h_flex()
      .id(`goto-${i}`)
      .mx(4).px(12).h(rowHeight).gap(12).items_center().rounded(8).cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.at = i; this.go(cx); })
      .child(svg(r.tab ? "mods/workspace-chrome/plus.svg" : "mods/workspace-chrome/folder.svg")
        .size(16).flex_none().text_color(i === this.at ? t.accent : t.muted))
      .child(div().w(132).flex_none().truncate().text_color(t.foreground)
        .when(i === this.at, (d) => d.font_semibold().text_color(t.accent)).child(r.name))
      .child(div().flex_1().min_w(0).truncate().font_family(mono).text_size(12).text_color(t.muted).child(r.path))
      .when(Boolean(r.alias), (el) => el.child(key(r.alias).max_w(100).truncate()));

    const list = this.error && !rows.some((r) => r.tab)
      ? div().px(14).py(8).text_size(12).text_color(t.blocked ?? t.muted).child(`goto 목록을 못 읽었다: ${this.error}`)
      : rows.length
        // popup 은 내용 높이에 맞춰지므로 flex_1 이면 0 으로 접힌다 — 높이를 직접 준다(내장 picker 와 같은 방식).
        ? v_flex().h(Math.min(9, rows.length) * rowHeight).min_h(0).flex_shrink(1).overflow_y_scrollbar()
          .track_scroll(this.scroll).children(rows.map(row))
        : div().px(14).py(8).text_size(12).text_color(t.dim).child("맞는 곳이 없다 — Enter 로 query 를 그대로 풀어 본다");

    return v_flex()
      .id("k9-goto")
      .track_focus(this.handle)
      .key_context("K9Goto")
      .on_action("k9-goto-shell", (_e, cx) => this.cycleMode(cx))
      .size_full().min_h(0).p(14).gap(12)
      .bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key;
        if (k === "escape") return this.close();
        if (!rows.length) return;
        if (k === "down" || (k === "n" && e.modifiers.control)) this.at = (this.at + 1) % rows.length;
        else if (k === "up" || (k === "p" && e.modifiers.control)) this.at = (this.at + rows.length - 1) % rows.length;
        else return;
        this.scroll.scroll_to_item(this.at);
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().gap(10).flex_none()
        .child(this.modeTabs(t))
        .child(key("Tab"))
        .child(div().flex_1())
        .child(div().size(6).rounded(3).bg("#59c99e").flex_none())
        .child(div().font_family(mono).text_size(12).text_color(t.muted).truncate().child(this.on || "local")))
      .child(h_flex().h(44).flex_none().px(14).gap(10).items_center().rounded(10)
        .border_1().border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(17).text_color(t.muted))
        .child(Input.new(this.input).flex_1().h_full().text_size(14).text_color(t.foreground)))
      .child(list)
      .child(h_flex().items_center().gap(7).flex_none().border_t_1().border_color(t.border).pt(12)
        .text_size(12).text_color(t.muted)
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(action + "  ·  " + MODES[this.mode].label))
        .child(key("↑↓")).child("선택").child(key("Enter")).child("열기")
        .child(key("F2")).child("아래 분할").child(key("F3")).child("오른쪽 분할").child(key("Esc")).child("닫기"));
  }
}
