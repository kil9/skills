// AI 사용량 우측 패널(task-602): F1·ctrl+alt+u·탭 줄 Usage 버튼이 여닫는다. 예전 F1 다이얼로그를 대체했다.
// 재료는 script/usage-unified.py --json 이다 — 파싱과 페이스 판정(단계)은 셸의 usage 와 같은 코드가 하고, 여기는 그리기만 한다.
//
// 두 얼굴(k9-backlog 와 같다, lib/k9panel.js):
//   - 레이아웃 블록(layouts/k9-main.json 의 panel-body stack 자식 'k9-usage'): 패널.
//   - mod.open(F1·ctrl+alt+u): 오버레이로 떠서 패널을 여닫고 곧바로 닫힌다.
//
// 조회 간격: 사용량 API 는 자주 부르면 레이트 리밋에 걸릴 수 있어서 backlog 패널(보이는 동안 20초)보다 훨씬 아낀다.
// 전체 조회는 ① 패널이 보이게 될 때(직전 조회가 MIN_GAP_MS 안이면 건너뜀) ② 보이는 동안 POLL_MS 마다 ③ 새로 고침 버튼
// 뿐이고, 숨겨진 동안에는 아무것도 부르지 않는다. 첫 표시는 --cached(스냅샷, 조회 없음)로 바로 그린다.
//
// 색은 셸 usage(TUI)의 문법을 따른다(task-579): 막대·숫자 색이 페이스 단계(여유·적정·빠름·감속·소진 = 청록·초록·노랑·
// 주황·빨강)를 싣는다 — 사용자가 "색을 충분히 잘 쓰라"고 지시해 이 화면만 kil9-design-style §2-3(색 절제)의 예외다.
// 세로선은 지난 시간.
//
// 배치는 2026-11-11 재디자인 시안 'R4-D 왼쪽 기둥'이다(주목 상자 B → 색 띠 머리 R4 → 기둥 D 순으로 골랐다). 프로필마다
// 테두리 상자 하나: 왼쪽 84px 기둥에 이름(숫자는 오른쪽 줄과 겹쳐 뺐다), 오른쪽에 창마다 한 줄(이름 · 8px 막대 · 숫자 ·
// 리셋). 사용 중인 프로필의 기둥만 그 창의 단계 색으로 칠하고 나머지는 회색 기둥이다 — '사용 중·대기' 말과 범례는
// 두지 않는다(색이 뜻을 싣는다, 사용자 지시). 막대 문법(옅은 트랙 + 막대 안에 든 시간선 — 2026-12-15 사용자 지시로 위아래로 삐져나오던 것을 거뒀다)과 산세리프 숫자는
// task-629 '고요한 막대'를 잇고, 상시 움직임 없이 값이 바뀔 때 막대와 선이 미끄러지는 것(task-569)만 있다.
// 스파크라인 · 맨 위 주목 상자 · 색 면 타일 · 세로 막대 시안은 사용자가 고르지 않았다.
// 원본은 kil9/skills herdr-app/mods/k9-usage — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, props, closeOverlay, theme, focused, spaces, window as appWindow } from "herdr";
import { claudeArgvFor } from "./k9claude.js";
import { CONFIG } from "./k9env.js";
import { panelState, togglePanel } from "./k9panel.js";

const ID = "k9-usage";          // 패널 블록 id(= mod 이름)
const TICK_MS = 1000;           // 보임 여부 확인 주기 — layout() 읽기뿐이라 싸다
const MIN_GAP_MS = 60 * 1000;   // 보이게 될 때 이보다 최근에 조회했으면 다시 부르지 않는다
const POLL_MS = 5 * 60 * 1000;  // 보이는 동안의 조회 간격

// 라이트·다크는 settings().dark(시스템 외관)가 아니라 테마 바탕색의 밝기로 고른다 — gruvbox 는 시스템이 라이트여도 어둡다.
const isLight = () => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(theme().background ?? "");
  return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) > 140 : false;
};

// 다섯 단계 색. 다크는 TUI 의 xterm-256 색(73·108·221·208·167)을 그대로, 라이트는 같은 색상각을 흰 바탕에서
// 읽히게 어둡게 내렸다. 이웃 단계는 색상각과 명도를 함께 벌린 TUI 팔레트의 원칙(TestLevelPaletteSeparation)을 따른다.
const RANK = { cool: 0, ok: 1, mild: 2, warn: 3, hot: 4 };
// 색만으로 단계를 싣지 않게, 손을 써야 하는 단계(감속·소진)만 말로도 적는다. 범례는 두지 않는다.
const WORD_ALERT = { warn: "감속", hot: "소진" };
// 트랙은 따로 색을 두지 않고 테마 글자색을 옅게(다크 9%·라이트 7%) 깐다 — 어떤 테마 바탕에도 녹는다.
// ink 는 단계 색으로 칠한 기둥 위 글자색.
const PALETTE = {
  dark: { cool: "#5fafaf", ok: "#87af87", mild: "#ffd75f", warn: "#ff8700", hot: "#e05f5f",
    trackAlpha: "17", tick: "#e4e4e4", ink: "#15161a" },
  light: { cool: "#2a8c8c", ok: "#4f8a4f", mild: "#b8860b", warn: "#d46a00", hot: "#c93030",
    trackAlpha: "12", tick: "#1f2328", ink: "#ffffff" },
};
const pal = () => PALETTE[isLight() ? "light" : "dark"];
const levelColor = (level) => pal()[level] ?? theme().muted;
const trackColor = () => {
  const fg = /^#[0-9a-f]{6}/i.exec(theme().foreground ?? "");
  return fg ? `${fg[0]}${pal().trackAlpha}` : isLight() ? "#1f232812" : "#cccccc17";
};

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const BAR_H = 8;
const TICK_INSET = BAR_H / 2 - 1; // 시간선이 다니는 길을 둥근 끝 안쪽으로 좁힌다 — 0%·100% 에서도 막대 밖으로 안 나간다
const PILLAR_W = 88;     // 왼쪽 기둥 폭 — 13.5 로 'Codex Plus' 가 한 줄에 들어가는 폭
const LINE_H = 25;       // 창 한 줄 높이
const WIN_W = 38;        // 창 이름 칸(5h · 7d · Fable)
const NUM_W = 40;        // 숫자 칸(~ + 3자리 + %)
const MARK_W = 24;       // 리셋 칸 앞 표지 자리(↻ 또는 감속·소진) — 오른쪽 정렬이라 시간이 늘 같은 x 에서 시작한다
const RESET_W = 70;      // 리셋 칸(표지 + 4d23h)
const SLIDE = { duration: 450, easing: "ease-out" };

// 기둥에 올릴 창: 단계가 높은 것 → 같으면 사용률이 높은 것.
function worstWindow(windows) {
  let best = null;
  for (const w of windows ?? []) {
    if (!best || (RANK[w.level] ?? 0) > (RANK[best.level] ?? 0)
      || ((RANK[w.level] ?? 0) === (RANK[best.level] ?? 0) && (w.pct ?? 0) > (best.pct ?? 0))) best = w;
  }
  return best;
}

// 앱이 exec 에 주는 PATH 에서는 /usr/bin/python3(3.9)가 먼저 잡힌다. usage 스크립트는 3.10+ 가
// 필요해서(TemporaryDirectory ignore_cleanup_errors 등) Homebrew 쪽을 먼저 고른다(2026-10-31 실측).
const PY = 'for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 python3; do command -v "$p" >/dev/null && exec "$p" "$@"; done; exit 127';

// Windows: 앱의 exec PATH 에 sh·bash 가 없다(Git 은 cmd\ 만 PATH 에 있고, System32\bash.exe 는 WSL 을
// 깨운다). PATH 의 python 을 바로 부르고, -X utf8 로 cp949 기본 인코딩을 끈다(doc-32 §6).
const isWindows = () => appWindow().platform === "windows";
// 큰 숫자는 산세리프(task-629 에서 고정폭보다 낫다고 골랐다). Windows 는 Noto Sans KR 을 지정하고, 맥은 그 글꼴이
// 없어(맥 실측) 패널 기본 산세리프를 그대로 쓴다.
const numFont = (el) => (isWindows() ? el.font_family("Noto Sans KR") : el);

function python(args) {
  if (isWindows()) return exec("python", ["-X", "utf8", ...args]);
  return exec("sh", ["-c", PY, "sh", ...args]);
}

function openUrl(url) {
  if (isWindows()) return exec("rundll32", ["url.dll,FileProtocolHandler", url]);
  return exec("open", [url]);
}

// 그 ccs 프로필로 claude 새 탭(`ca <profile>`). 폴더는 앱이 포커스 터미널의 것을 쓰고, 원격 space 면 그 머신에서 연다.
function openProfileTab(profile) {
  const f = focused();
  const machine = spaces().find((s) => s.id === f?.space)?.machine ?? null;
  run("tab.new", { argv: claudeArgvFor(machine, null, profile) });
}

const clamp = (p) => Math.max(0, Math.min(100, p ?? 0));

// 프로필 묶음(2026-12-15 사용자 지시): 팀 계정(이름이 team 으로 시작하는 ccs 프로필)끼리, 나머지(Personal
// 같은 개인 계정)끼리 테두리 상자 하나에 담는다. 사용 중인 프로필이 든 묶음을 위로, 그 밖에는 원래 순서를 지킨다.
// 묶음이 하나뿐인 서비스(Codex)는 지금처럼 프로필마다 상자 하나다.
const setOf = (r) => (/^team/i.test(r.profile ?? r.label ?? "") ? "team" : "solo");
function groupRows(rows) {
  const groups = new Map();
  rows.forEach((r, i) => {
    const k = r.kind === "quota" || r.kind === "text" ? setOf(r) : `row-${i}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ r, i });
  });
  const list = [...groups.values()];
  const live = (g) => g.some(({ r }) => r.state === "active");
  return [...list.filter(live), ...list.filter((g) => !live(g))];
}

// 이모지는 크기·기준선이 어긋나서 GUI 에서는 뗀다(문구는 그대로).
function plain(text) {
  return String(text ?? "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\u{FE0F}?\s*/gu, "").trim();
}

const ago = (ms) => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? "방금 갱신" : m < 60 ? `${m}분 전 갱신` : `${Math.floor(m / 60)}시간 전 갱신`;
};

export default class Usage extends View {
  init(_props, cx) {
    if (props()?.overlay) {
      closeOverlay(props().overlay);
      togglePanel(ID, "AI 사용량");
      this.action = true;
      return;
    }
    this.data = null;
    this.busy = false;
    this.error = null;
    this.fetchedAt = 0;   // 마지막 전체 조회를 시작한 시각(성공·실패 무관 — 실패해도 바로 다시 두드리지 않는다)
    this.okAt = 0;        // 마지막으로 성공한 시각(머리줄의 'N분 전')
    this.shown = false;
    // 재료 스크립트는 설정의 usage 다(--json 을 내는 python). 없으면 조회하지 않고 안내만 한다.
    this.script = CONFIG.usage ?? null;
    if (!this.script) this.error = "설정에 usage 스크립트가 없습니다 — herdr-app/install.py 의 --config 를 확인하세요";
    // 조회는 render 가 아니라 이 타이머가 띄운다(render 안에서 띄운 task 는 재개되지 않았다, doc-39 §5).
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
  }

  tick(cx) {
    const shown = panelState(ID).shown;
    const appeared = shown && !this.shown;
    this.shown = shown;
    if (!shown) return;
    if (appeared && !this.data) this.loadCached(cx);
    const since = Date.now() - this.fetchedAt;
    if ((appeared && since > MIN_GAP_MS) || since > POLL_MS) this.refresh(cx);
    // 'N분 전' 문구만 바뀌는 다시 그리기 — 분이 넘어갈 때만.
    const minute = Math.floor((Date.now() - this.okAt) / 60000);
    if (appeared || minute !== this.minute) { this.minute = minute; cx.notify(); }
  }

  loadCached(cx) {
    if (!this.script) return;
    cx.spawn(async (cx) => {
      try {
        const r = await python([this.script, "--json", "--cached"]);
        if (r.code === 0 && !this.data) this.data = JSON.parse(r.stdout);
      } catch {}
      cx.notify();
    });
  }

  refresh(cx) {
    if (this.busy || !this.script) return;
    this.busy = true;
    this.fetchedAt = Date.now();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await python([this.script, "--json"]);
        if (r.code === 0) {
          this.data = JSON.parse(r.stdout);
          this.error = null;
          this.okAt = Date.now();
        } else this.error = (r.stderr || r.stdout).trim().slice(-300) || `exit ${r.code}`;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.busy = false;
      cx.notify();
    });
  }

  // 막대: 옅은 트랙 위에 단계 색 채움, 지난 시간 자리에 막대 높이만 한 세로선(막대 밖으로 나가지 않는다). 값이 바뀌면 채움과 선이 새 자리로
  // 미끄러진다(task-569) — 그 밖의 움직임은 없다.
  bar(w, key, color) {
    const u = clamp(w.pct);
    return div().relative().w_full().min_w(0).h(BAR_H).rounded(BAR_H / 2).bg(trackColor())
      .child(div().id(`${key}-u`).absolute().left(0).top(0).h(BAR_H).w(`${u}%`).when(u > 0, (el) => el.min_w(BAR_H)).rounded(BAR_H / 2).bg(color)
        .transition("width", SLIDE))
      .when(w.elapsed != null, (el) => el.child(div().absolute().top(0).h(BAR_H).left(TICK_INSET).right(TICK_INSET + 2)
        .child(div().id(`${key}-t`).absolute().top(0).h(BAR_H).w(2).rounded(1).bg(pal().tick)
          .left(`${Math.max(0, Math.min(100, w.elapsed * 100))}%`).transition("left", SLIDE))));
  }

  // 창 한 줄: 이름 | 막대 | 숫자 | (감속·소진) 리셋. 그 프로필에서 가장 빠듯한 창은 이름을 진하게.
  // same: 바로 위 창과 리셋 시각이 같다 — 같은 값을 줄마다 되풀이하지 않게 리셋 칸을 비운다(감속·소진 말은 남긴다).
  line(t, w, key, same = false) {
    const color = levelColor(w.level);
    const word = WORD_ALERT[w.level];
    const reset = same ? "" : w.reset;
    return h_flex().id(key).w_full().min_w(0).h(LINE_H).gap(8).items_center()
      .child(div().w(WIN_W).flex_none().truncate().text_size(12.5)
        .text_color(w.tightest ? t.foreground : t.dim).when(Boolean(w.tightest), (el) => el.font_semibold()).child(w.win))
      .child(h_flex().flex_1().min_w(0).items_center().child(this.bar(w, key, color)))
      .child(h_flex().w(NUM_W).flex_none().justify_end().items_end()
        .child(numFont(div()).text_size(15).font_weight(700).text_color(color).child(`${w.is_est ? "~" : ""}${w.pct}`))
        .child(div().ml(1).mb(2).text_size(10).text_color(t.dim).child("%")))
      .child(h_flex().w(RESET_W).flex_none().gap(4).items_center().min_w(0)
        .child(h_flex().w(MARK_W).flex_none().justify_end()
          .child(word ? div().text_size(11.5).font_semibold().text_color(color).child(word)
            : div().text_size(11.5).text_color(t.dim).child(reset ? "↻" : "")))
        .child(numFont(div()).flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(reset ?? "")));
  }

  // 왼쪽 기둥: 이름과 그 아래 요금제(trail). 사용 중인 프로필은 가장 빠듯한 창의 단계 색으로 칠하고(글자는 바탕색), 나머지는 회색 기둥.
  // '사용 중·대기' 말은 색이 대신한다. 조회 실패한 프로필은 이름이 빨강. 그 창의 숫자를 여기 다시 크게 적던 것은
  // 오른쪽 줄과 겹쳐 뺐다(2026-11-11 사용자 지시 — 새 정보가 아니면 두지 않는다).
  // first·last: 묶음 상자 안에서 맨 위·맨 아래인가 — 그 모서리만 둥글린다.
  pillar(t, r, w0, first = true, last = true) {
    const active = r.state === "active";
    const color = w0 ? levelColor(w0.level) : t.muted;
    const ink = active ? pal().ink : t.foreground;
    // 둥근 상자의 overflow_hidden 은 자식을 모서리 곡선대로 자르지 않는다 — 기둥이 직접 왼쪽 두 모서리를 둥글린다
    // (상자 반지름 5 에서 테두리 1 을 뺀 4).
    // 회색 기둥(쓰고 있지 않은 Claude 프로필)은 누르면 그 프로필로 새 탭을 연다 — 돌고 있는 세션은 못 바꾸므로.
    const openable = !active && Boolean(r.profile);
    return v_flex().id(`pillar-${r.profile ?? r.label}`).w(PILLAR_W).flex_none().px(8).pt(5).pb(6).when(first, (el) => el.rounded_tl(4)).when(last, (el) => el.rounded_bl(4))
      .bg(active ? color : t.border)
      .when(openable, (el) => el.cursor_pointer().hover((st) => st.bg(t.hover)).on_click(() => openProfileTab(r.profile)))
      .child(div().whitespace_normal().text_size(13.5).font_weight(active ? 700 : 600)
        .text_color(r.state === "error" ? pal().hot : ink).child(r.label || "—"))
      .when(Boolean(r.trail), (el) => el.child(div().whitespace_normal().text_size(11.5).text_color(active ? ink : t.dim).child(r.trail)));
  }

  // 프로필 하나: 왼쪽 기둥 + 오른쪽 창 줄들. cost 는 같은 줄 문법(채움 = 쓴 비율, 세로선 = 지난 날), text 는 글 한 줄.
  profile(t, s, r, i, first = true, last = true) {
    const key = `${s.id}-${i}`;
    let lines, w0 = null;
    if (r.kind === "quota") {
      w0 = worstWindow(r.windows);
      lines = r.windows.map((w, j) => this.line(t, w, `${key}-${j}`, j > 0 && Boolean(w.reset) && w.reset === r.windows[j - 1].reset));
    } else if (r.kind === "cost") {
      w0 = { win: "월", pct: r.pct, level: "ok", elapsed: r.days_pct / 100, reset: `${r.used}/$${r.limit}` };
      const extra = [r.days_detail, plain(r.pace)].filter(Boolean).join(" · ");
      lines = [this.line(t, w0, `${key}-c`)];
      if (extra) lines.push(div().pt(2).whitespace_normal().text_size(12).text_color(t.dim).child(extra));
    } else {
      lines = [div().py(4).whitespace_normal().text_size(12.5).text_color(t.dim).child(plain(r.text))];
    }
    // 덧붙일 말(credits 등)은 그 프로필 상자 안 마지막 줄 — 상자 밖에 두면 이름을 다시 적어야 어느 것인지 안다.
    const note = [r.extras, r.remainder, r.kind === "cost" ? r.src : null].filter(Boolean).join(" · ");
    if (note) lines.push(div().pb(3).ml(WIN_W + 8).whitespace_normal().text_size(12).text_color(t.dim).child(note));
    return h_flex().w_full().min_w(0).items_stretch().when(!first, (el) => el.border_t_1().border_color(t.border))
      .child(this.pillar(t, r, w0, first, last))
      .child(v_flex().flex_1().min_w(0).px(10).py(3).justify_center().children(lines));
  }

  // 서비스 묶음 머리: 이름 · 주소(누르면 열림) · 저장된 값/조회 실패.
  serviceHead(t, s) {
    const when = s.age === "방금" ? "방금 전" : s.age;
    const note = s.status === "stale" ? `저장된 값 · ${when}` : s.status === "stale_fail" ? `조회 실패 · ${when} 값` : "";
    return h_flex().h(30).pt(8).gap(6).items_center()
      .child(div().flex_none().text_size(12.5).font_semibold().text_color(t.muted).child(s.title))
      .when(Boolean(s.url), (el) => el.child(
        div().id(`url-${s.id}`).min_w(0).truncate().text_size(12).text_color(t.dim).cursor_pointer()
          .hover((st) => st.text_color(t.foreground))
          .on_click(() => openUrl(s.url))
          .child(`${s.url.replace(/^https?:\/\//, "").split("/")[0]} ↗`)))
      .child(div().flex_1())
      .when(Boolean(note), (el) => el.child(div().flex_none().text_size(12)
        .text_color(s.status === "stale_fail" ? pal().hot : t.dim).child(note)));
  }

  service(t, s) {
    return v_flex().gap(8)
      .child(this.serviceHead(t, s))
      .when(Boolean(s.error), (el) => el.child(div().whitespace_normal().text_size(12.5).text_color(pal().hot).child(s.error)))
      .children(groupRows(s.rows).map((g) => v_flex().w_full().min_w(0).rounded(5).overflow_hidden().border_1().border_color(t.border)
        .children(g.map(({ r, i }, k) => this.profile(t, s, r, i, k === 0, k === g.length - 1)))));
  }

  // 머리줄: AI 사용량 · 상태(갱신 중 / N분 전 갱신 / 조회 실패) · 새로 고침.
  header(t, services) {
    const label = this.busy ? (services.length ? "갱신 중" : "불러오는 중")
      : this.error ? "조회 실패"
      : this.okAt ? ago(Date.now() - this.okAt)
      : services.length ? "저장된 값" : "";
    return h_flex().flex_none().h(42).px(14).gap(8).items_center().border_b_1().border_color(t.border)
      .child(div().flex_none().font_semibold().text_size(15).child("AI 사용량"))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(this.error && !this.busy ? pal().hot : t.dim).child(label))
      .child(h_flex().id("k9u-refresh").flex_none().h(24).px(8).gap(5).items_center().rounded(6).border_1().border_color(t.border)
        .text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => this.refresh(cx))
        .child(this.busy ? div().frames(SPIN, 90).child(SPIN[0]) : div().child("↻"))
        .child(this.busy ? "읽는 중" : "새로 고침"));
  }

  render() {
    if (this.action) return div();
    const t = theme();
    const services = this.data?.services ?? [];
    const center = (...kids) => v_flex().flex_1().items_center().justify_center().gap(8).px(28).text_center().children(kids);
    let body;
    if (services.length) {
      body = v_flex().id("k9u-list").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(4)
        .when(Boolean(this.error), (el) => el.child(div().pt(6).whitespace_normal().text_size(12).text_color(pal().hot).child(this.error)))
        .children(services.map((s) => this.service(t, s)));
    } else if (this.error) {
      body = center(div().whitespace_normal().text_color(pal().hot).child(this.error));
    } else {
      body = center(h_flex().gap(8).items_center().text_color(t.dim).child(div().frames(SPIN, 90).child(SPIN[0])).child("사용량 불러오는 중"));
    }
    return v_flex().id("k9-usage").size_full().min_h(0).rounded(10).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(this.header(t, services))
      .child(body);
  }
}
