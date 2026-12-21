// 우측 사이드 패널(task-599): 포커스 pane 프로젝트의 backlog 를 상시 띄운다 — herdr-issues 처럼 탭 줄 버튼으로 여닫는다.
// F11·ctrl+alt+shift+l 도 여닫기다. 옛 F11 다이얼로그(k9-milestones)는 이 패널로 대체돼 없앴다(task-600).
// 재료·명령 넣기·색은 같은 폴더의 k9backlog.js.
//
// 두 얼굴:
//   - 레이아웃 블록(layouts/k9-main.json 의 panel-body stack 자식 'k9-backlog'): 패널.
//   - mod.open(F11·ctrl+alt+shift+l): 오버레이로 떠서 패널을 여닫고 곧바로 닫힌다(k9-claude-tab 과 같은 수법).
// 레이아웃·탭 줄 버튼은 앱 기본 main·tabs 를 install.py 가 파생해 만든다(기본 것은 읽기 전용이라 고칠 수 없다).
//
// 보관: 펼친 세부의 '보관' 을 두 번(확인) 누르면 backlog task archive 후 그 파일만 커밋·push 한다(task-607).
// 마일스톤 띠를 고르면 나오는 '보관' 도 같다 — 남은 태스크가 없을 때만, 완료 태스크와 함께 보관한다(--archive-milestone).
// 조작: 행을 한 번 누르면 고르고 세부를 펼치고, 두 번 누르거나 '넣기' 버튼이면 포커스 터미널 입력창에
// '/start-backlog task-N' 을 친다(엔터 없음). '새 탭' 버튼은 그 터미널의 space·폴더에 새 tab 을 열고
// `ca '/start-backlog task-N'` 으로 claude 를 띄워 엔터 없이 바로 시작한다(lib/k9claude.js 의 prompt 인자).
// 다른 repo 의 backlog 를 보는 repo(.backlog-root, 재료 JSON 의 via)에서는 지금 터미널에 backlog 가 없으므로 '넣기' 를
// 감추고 두 번 누르기·스킬 메뉴도 새 tab 에서 바로 실행하며, 새 tab 은 그 backlog 의 repo(root)에 연다.
//
// 구조(task-634, design-explore 시안 D1): 머리줄은 backlog·repo·↻·'명령' 메뉴(행과 무관한 스킬 n·a·d·c·l 과 draft·문서 보기)
// 한 줄과, 상태 수가 곧 필터인 칩 한 줄(task-605: 누르면 그 상태 행만, 다시 누르면 푼다). 아래 스킬 띠·안내 문구는 없고
// 상태 문구 줄은 메시지가 있을 때만 뜬다. 묶음 순서는 진행 있는 마일스톤 → 막힘 있는 것 → 나머지이고, 다 끝난 마일스톤은
// 맨 아래 '끝난 마일스톤 N' 한 줄로 접는다. 묶음 머리줄은 번호·제목·완료/전체뿐이다(칸 띠는 왼쪽 행 목록과 겹쳐 2026-11-30 걷었다).
// 행은 모두 한 줄이고(진행 중은 굵게, 막힘은 오른쪽 끝에 종류 이모지),
// 할 일은 재료의 next(다음 후보 순위) 순으로 놓는다. 완료는 묶음마다 접힘.
// 'draft·문서' 보기(메뉴): 행을 누르면 본문 앞부분을 펼치고, '넣기' 는 draft 면 '/add-backlog draft-N 태스크로 올려줘',
// 문서면 그 파일 경로를 친다(엔터 없음).
// 갱신: 패널이 보일 때만 — 보이게 될 때, 포커스가 다른 폴더로 갈 때, 그리고 보이는 동안 backlog/ 가 바뀔 때.
// 폴링(POLL_MS)은 모든 backlog 에 그대로 두고, 이 머신의 backlog 는 watchFolder 로 backlog/ 를 지켜봐 바뀌면 DEBOUNCE_MS 뒤
// 한 번 더 읽는다. 원격 머신은 watchFolder 에 on 이 없어 폴링만 받는다.
// 행마다 자식 View(task-586, doc-39 §1): 한 render 의 tick 을 작게 해 50ms 예산의 'interrupted' 를 피한다.
// 원본은 kil9/skills herdr-app/mods/k9-backlog — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView, Popover } from "gpui-base";
import { props, closeOverlay, theme, settings, run, spaces, watchFolder } from "herdr";
import { claudeArgvFor } from "./k9claude.js";
import { panelState as statePanel, togglePanel } from "./k9panel.js";
import {
  accent, accentBg, bad, SPIN, GLYPH, SKILLS, startCmd, isTask, focusTarget, backlogScript, scriptError,
  typeInto, pressEnter, RESTORE_MS, parseDetail, shortTitle, groupsOf, allTasks, archiveTask,
  loadExtras, extraCmd, extraText, KIND, ordered,
} from "./k9backlog.js";

const ID = "k9-backlog";   // 패널 블록 id(= mod 이름). 탭 줄 버튼이 layout.select 의 child 로 쓴다.
const POLL_MS = 20000;     // 재료 스크립트가 2-3초 걸린다(Windows 실측) — 보이는 동안만 이 간격으로.
const DEBOUNCE_MS = 500;  // backlog task edit 한 번에 이벤트가 여러 번 온다 — 잠잠해진 뒤 한 번만 읽는다.
const TICK_MS = 400;       // 포커스 따라가기 주기
const ROW = 26;            // 한 줄 행의 최소 높이
const DETAIL = 200;        // 펼친 세부의 높이. 고정이라 높이 transition 이 걸리고, 넘치면 그 안에서 스크롤한다.
const DETAIL_EX = 320;     // draft·문서 본문은 길어 더 높게 펼친다.
const EASE = { duration: 200, easing: "ease-out" };
const W_GLYPH = 14, W_ID = 34;
const BAND = 31;
const TWO_COL = 536;       // 패널이 이 폭 이상이면 묶음을 2열로 놓는다
const TODO_FOLD = 4, MANY = 15; // 남은 태스크가 MANY 를 넘으면 묶음마다 할 일 TODO_FOLD 개 뒤를 접는다
const CLEAR = "#00000000";

const panelState = () => statePanel(ID);
const toggle = () => togglePanel(ID, "backlog");

// 행 View 가 부모(패널) 상태를 찾는 표. props 로는 함수·객체 참조를 넘길 수 없어 번호로 잇는다.
const OWNERS = new Map();
let OWNER_SEQ = 0;

class Row extends View {
  init(p) {
    this.owner = p.owner;
    this.rowId = p.id;
  }

  render() {
    const o = OWNERS.get(this.owner);
    const r = o?.byId.get(this.rowId);
    if (r) return o.task(theme(), settings().font_family, r.x, r.msTitle);
    const e = o?.exById.get(this.rowId);
    return e ? o.extraRow(theme(), settings().font_family, e) : div();
  }
}

// 스킬 메뉴 항목을 이 시간 안에 다시 누르면 '두 번 누름'(엔터)으로 본다. 넣기(붙여넣기)가 끝나길 기다리는 시간보다
// 넉넉해야 하고, 같은 글을 두 번 넣고 싶은 경우는 없으니 길어도 손해가 없다.
const AGAIN_MS = 3000;

export default class BacklogPanel extends View {
  init(_props, cx) {
    if (props()?.overlay) {
      closeOverlay(props().overlay);
      toggle();
      this.action = true;
      return;
    }
    this.acx = cx;
    this.owner = ++OWNER_SEQ;
    OWNERS.set(this.owner, this);
    this.rows = new Map();     // 태스크 id → 행 View(Entity)
    this.byId = new Map();     // 태스크 id → {x, msTitle}
    this.rootOf = new Map();   // [머신, cwd] → 머신|root (같은 repo 의 하위 폴더끼리 캐시를 나눈다)
    this.byRoot = new Map();   // 머신|root → 마지막 재료
    this.key = null;           // 지금 대상의 [머신, cwd]
    this.target = null;        // {machine, cwd, terminal}
    this.data = null;
    this.raw = null;
    this.error = null;
    this.sel = null;           // 고른 행: 태스크 id 또는 마일스톤 id
    this.expanded = null;      // 세부를 펼친 태스크 id
    this.details = {};         // 태스크 id → {desc, ac, notes} | {error} | "loading"
    this.open = {};            // 완료 접힘 펼침: 마일스톤 id → bool
    this.more = {};            // '할 일 N 더' 펼침: 마일스톤 id → bool
    this.endOpen = false;      // '끝난 마일스톤 N' 펼침
    this.filter = null;        // 칩으로 고른 상태(그 상태 행만 보인다) | "All"(접힘 없이 전부) | null
    this.menu = false;         // '명령' 메뉴가 열렸나
    this.width = 0;            // 패널 폭(on_size_change) — 2열을 정한다
    this.msg = null;
    this.arch = null;          // 보관 단계(task-607): {id, step: "confirm"|"run"} | null
    this.archErr = {};         // 태스크 id → 보관 실패 문구(세부에 남는다)
    this.fetchedAt = 0;
    this.extras = false;       // draft·문서 보기(머리줄 토글). 평소엔 꺼 둔다.
    this.ex = null;            // {drafts, docs} | null
    this.exById = new Map();   // draft·문서 id → {id, title, file}
    this.exErr = null;
    this.exAt = 0;
    this.watchDir = null;      // 지켜보는 backlog/ 폴더 | null
    this.watchGen = 0;         // 지켜보기 세대 — 대상이 바뀌면 올려 옛 루프를 끝낸다
    this.dirtyAt = 0;          // 마지막 변경 이벤트 시각(0 = 읽을 것 없음)
    // 따라가기·갱신은 render 가 아니라 이 타이머가 한다. render 안에서 띄운 task 는 첫 await 뒤로 다시 깨어나지 않았다
    // (격리 창 계측: 'task start' 뒤 exec 결과가 영영 안 옴, init·타이머·클릭에서 띄운 task 는 정상). 한 번에 하는 일은
    // focused()·layout() 읽기뿐이라 짧은 주기도 싸다.
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
  }

  tick(cx) {
    const shown = panelState().shown;
    if (shown) {
      const before = this.key;
      this.follow(cx); // 대상이 바뀌었으면 여기서 읽는다
      const appeared = !this.wasShown && before !== null && this.key === before;
      this.watch(cx);
      const now = Date.now();
      const dirty = this.dirtyAt && now - this.dirtyAt > DEBOUNCE_MS;
      if (dirty) this.dirtyAt = 0;
      if (this.key === before && (appeared || dirty || now - this.fetchedAt > POLL_MS)) this.refresh(cx);
      if (this.extras && this.key === before && (appeared || dirty || now - this.exAt > POLL_MS)) this.refreshExtras(cx);
    }
    this.wasShown = shown;
  }

  close() {
    if (!this.action) OWNERS.delete(this.owner);
    this.watchGen++;
  }

  // 지금 보이는 backlog 가 이 머신의 것이면 그 backlog/ 를 지켜본다. 대상이 바뀌면 세대를 올려 옛 루프를 끝낸다
  // (옛 루프는 기다리던 watchFolder 가 돌아올 때 끝난다). 타이머(tick)에서 부른다 — render 에서 띄운 task 는 깨어나지 않는다.
  watch(cx) {
    const d = this.data;
    const dir = !this.target?.machine && d?.backlog && d.root ? `${d.root}/backlog` : null;
    if (dir === this.watchDir) return;
    const gen = ++this.watchGen;
    this.watchDir = dir;
    this.dirtyAt = 0;
    if (!dir) return;
    cx.spawn(async () => {
      try {
        while (this.watchGen === gen) {
          await watchFolder(dir);
          if (this.watchGen === gen) this.dirtyAt = Date.now();
        }
      } catch { /* 거부(Linux 4096 디렉터리 등) — 폴링만 남는다 */ }
    });
  }

  // 상태가 바뀌면 부모와 지금 보이는 행 View 를 다시 그린다.
  touch() {
    this.acx.notify();
    for (const m of [this.byId, this.exById]) for (const id of m.keys()) {
      const e = this.rows.get(id);
      if (e) this.acx.notify(e);
    }
  }

  // 지금 재료의 행 View 를 만든다. 행 View 는 init·task 문맥에서만 만들 수 있어 render 경로에서는 부르지 않는다.
  // 만든 행은 repo 를 바꿔도 버리지 않는다 — 행은 번호로 부모의 byId 를 찾을 뿐이라 다른 repo 의 같은 번호에도 맞는다.
  ensureRows(cx) {
    for (const m of [this.byId, this.exById])
      for (const id of m.keys()) if (!this.rows.has(id)) this.rows.set(id, cx.new(Row, { owner: this.owner, id }));
  }

  // 포커스가 다른 폴더로 가면 대상을 바꾸고, 같은 repo 를 본 적 있으면 그 재료를 바로 보인 뒤 새로 읽는다.
  // 터미널이 아닌 곳(mod pane 등)에 포커스가 있으면 마지막 대상을 유지한다.
  follow(cx) {
    const t = focusTarget();
    if (!t.terminal) return;
    const key = JSON.stringify([t.machine, t.cwd]);
    if (key === this.key) { this.target.terminal = t.terminal; this.target.space = t.space; return; }
    this.key = key;
    this.target = t;
    const rk = this.rootOf.get(key);
    const cached = rk ? this.byRoot.get(rk) : null;
    if (!cached || this.rootKey !== rk) this.reset();
    this.error = null;
    if (cached) {
      this.show(cached, rk);
      this.ensureRows(cx);
    } else { this.data = null; this.raw = null; this.byId = new Map(); }
    this.ex = null; this.exById = new Map(); this.exErr = null;
    this.touch();
    this.refresh(cx);
    if (this.extras) this.refreshExtras(cx);
  }

  // 다른 repo 로 넘어가면 고른 행·세부를 비운다(태스크 번호가 repo 마다 겹친다).
  reset() {
    this.sel = null; this.expanded = null; this.details = {}; this.open = {}; this.more = {}; this.endOpen = false; this.filter = null;
    this.arch = null; this.archErr = {};
  }

  // 상태 칩을 누르면 그 상태로 거르고, 같은 것을 다시 누르면 푼다.
  setFilter(st) {
    this.filter = this.filter === st ? null : st;
    this.touch();
  }

  // draft·문서 보기를 켜고 끈다. 켤 때 읽은 지 오래됐으면 다시 읽는다.
  toggleExtras(cx) {
    this.extras = !this.extras;
    if (this.extras && (!this.ex || Date.now() - this.exAt > POLL_MS)) this.refreshExtras(cx);
    this.touch();
  }

  refreshExtras(cx) {
    if (!this.target || this.exBusy) return;
    const key = this.key, { machine, cwd } = this.target;
    this.exBusy = true;
    this.exAt = Date.now();
    this.acx.notify();
    cx.spawn(async (cx) => {
      try {
        const d = await loadExtras(machine, cwd);
        if (this.key !== key) return;
        this.ex = d;
        this.exById = new Map((d.backlog ? [...d.drafts, ...d.docs] : []).map((x) => [x.id, x]));
        this.exErr = null;
        this.ensureRows(cx);
      } catch (e) {
        if (this.key === key) this.exErr = scriptError(e, machine);
      } finally {
        this.exBusy = false;
        this.touch();
      }
    });
  }

  refresh(cx) {
    if (!this.target) return;
    if (this.busy) { this.again = true; return; }
    const key = this.key, { machine, cwd } = this.target;
    this.busy = true;
    this.fetchedAt = Date.now();
    this.acx.notify(); // 머리줄의 '읽는 중'만 바뀐다 — 행은 재료가 바뀔 때만 다시 그린다
    cx.spawn(async (cx) => {
      let changed = false;
      try {
        const raw = await backlogScript(machine, cwd, []);
        if (this.key !== key) return;
        const data = JSON.parse(raw);
        const rk = `${machine ?? ""}|${data.root ?? cwd}`;
        this.rootOf.set(key, rk);
        this.byRoot.set(rk, raw);
        if (this.rootKey && this.rootKey !== rk) this.reset();
        this.error = null;
        if (raw !== this.raw) { this.show(raw, rk); this.ensureRows(cx); changed = true; }
      } catch (e) {
        if (this.key === key) this.error = scriptError(e, machine);
      } finally {
        this.busy = false;
        if (changed) this.touch(); else this.acx.notify();
        if (this.again) { this.again = false; this.refresh(cx); }
      }
    });
  }

  // 재료를 펼친다. 행 View 가 아직 없는 행은 ensureRows 전까지 rowOf 가 바로 그린다.
  show(raw, rk) {
    this.raw = raw;
    this.rootKey = rk;
    this.data = JSON.parse(raw);
    this.byId = new Map();
    if (this.data?.backlog) {
      for (const [, title, tasks] of groupsOf(this.data)) for (const x of tasks) this.byId.set(x.id, { x, msTitle: title });
    }
    if (this.sel && !this.byId.has(this.sel) && !this.exById.has(this.sel) && !this.data?.milestones?.some((m) => m.id === this.sel)) this.sel = null;
  }

  say(cx, text, isBad = false) {
    const msg = { text, bad: isBad };
    this.msg = msg;
    this.touch();
    cx.timer.after(5000, () => { if (this.msg === msg) { this.msg = null; this.touch(); } });
  }

  // 포커스 터미널 입력창에 text 를 친다(엔터 없음). 넣은 뒤 그 터미널에 포커스를 돌려 바로 엔터를 칠 수 있게 한다.
  insert(text, cx) {
    const t = this.target;
    if (!t?.terminal) return this.say(cx, "넣을 터미널이 없습니다 — 터미널을 한 번 누르세요", true);
    this.say(cx, `넣는 중: ${text.trim()}`);
    let done;
    this.inserting = new Promise((r) => { done = r; });
    cx.spawn(async (cx) => {
      try {
        const restore = await typeInto(t.machine, t.terminal, text);
        if (restore) cx.timer.after(RESTORE_MS, restore);
        run("pane.focus", { terminal: t.terminal });
        this.say(cx, `넣었습니다: ${text.trim()} — 엔터는 치지 않았습니다`);
        this.insertedAt = Date.now();
        done(t);
      } catch (e) {
        this.say(cx, `넣지 못했습니다: ${String(e?.message ?? e)}`, true);
        done(null);
      }
    });
  }

  // 스킬 메뉴 항목을 두 번 누르면 첫 번째 누름이 넣은 글에 엔터를 친다. 두 번째 누름은 넣기가 끝나기 전에 올 수 있어
  // 그것을 기다리고, 앱의 붙여넣기(terminal.paste)가 터미널에 닿을 틈(RESTORE_MS)을 둔 뒤 친다 — 먼저 치면 엔터가
  // 글보다 앞서 빈 입력이 나간다. 그 틈은 넣기가 끝난 시각부터 세므로 천천히 두 번 눌렀으면 기다리지 않는다.
  // 넣기가 실패했으면 치지 않는다. 상태 문구에 단계별 시간을 남긴다 — '느리다' 를 어느 단계인지로 가르려고.
  // 붙여넣은 뒤 3초 안에 두 번째로 누르면 엔터가 그 3초가 끝날 때까지 밀린다 — hc 코어가 사람 입력(앱 붙여넣기 포함) 뒤
  // 약 3초간 hc keys 를 붙잡는 규칙이라 mod 에서 끌 수 없다(HC_QUIET_MS 는 코어가 읽는다, 2026-11-07 재현). 키로 치는
  // 우회는 한 글자씩 보여 체감이 더 나빠 되돌렸다(937e7948).
  submit(cx) {
    const pending = this.inserting;
    if (!pending) return;
    this.inserting = null;
    const t0 = Date.now();
    cx.spawn(async (cx) => {
      const t = await pending;
      if (!t) return;
      const waitedInsert = Date.now() - t0;
      const gap = Math.max(0, RESTORE_MS - (Date.now() - (this.insertedAt ?? 0)));
      if (gap > 0) await new Promise((r) => cx.timer.after(gap, r));
      const t1 = Date.now();
      try {
        await pressEnter(t.machine, t.terminal);
        this.say(cx, `엔터까지 쳤습니다 (넣기 대기 ${waitedInsert}ms · 틈 ${gap}ms · 엔터 ${Date.now() - t1}ms)`);
      } catch (e) {
        this.say(cx, `엔터를 치지 못했습니다: ${String(e?.message ?? e)}`, true);
      }
    });
  }

  // 그 터미널의 space·폴더에 새 tab 을 열어 claude 로 cmd(예: '/start-backlog <id>')를 바로 시작한다(엔터 없음).
  // tab.new 는 지금 tab 바로 오른쪽에 붙고 새 tab 은 run 직후의 spaces() 에 아직 없다 — k9-goto 처럼 짧게 다시 보며
  // 기다렸다가 맨 오른쪽으로 옮긴다(패널은 닫히지 않으니 타이머가 산다).
  runInTab(cmd, cx) {
    const t = this.target;
    const folder = this.data?.via ? this.data.root : t?.cwd;
    if (!folder) return this.say(cx, "열 폴더를 모릅니다 — 터미널을 한 번 누르세요", true);
    cmd = cmd.trim();
    const tabsOf = () => spaces().find((s) => s.id === t.space)?.tabs ?? [];
    const before = new Set(tabsOf().map((x) => x.id));
    try {
      run("tab.new", { ...(t.space ? { space: t.space } : {}), folder, argv: claudeArgvFor(t.machine, cmd) });
    } catch (e) {
      return this.say(cx, `새 탭을 열지 못했습니다: ${String(e?.message ?? e)}`, true);
    }
    this.say(cx, `새 탭에서 시작: ${cmd}`);
    if (!t.space) return;
    let tries = 0;
    const settle = () => {
      const after = tabsOf();
      const added = after.find((x) => !before.has(x.id));
      if (!added && ++tries < 30) return cx.timer.after(50, settle);
      if (added && after.at(-1)?.id !== added.id) run("tab.move", { id: added.id, index: after.length });
    };
    settle();
  }

  // file 이 있으면 draft·문서 행이다 — 본문을 --file 로 읽는다.
  toggleDetail(id, cx, file = null) {
    if (this.expanded === id) { this.closing = id; this.expanded = null; this.touch(); return; }
    if (this.expanded) this.closing = this.expanded;
    this.expanded = id;
    this.opening = id;
    cx.timer.after(16, () => { if (this.opening === id) { this.opening = null; this.touch(); } });
    if (!this.details[id] || this.details[id].error) {
      this.details[id] = "loading";
      const { machine, cwd } = this.target;
      cx.spawn(async () => {
        try {
          const raw = await backlogScript(machine, cwd, file ? ["--file", file] : ["--task", id]);
          this.details[id] = file ? { text: extraText(raw) } : parseDetail(raw);
        } catch (e) {
          this.details[id] = { error: String(e?.message ?? e) };
        }
        this.touch();
      });
    }
    this.touch();
  }

  // 보관(task-607): 한 번 누르면 '정말 보관' 으로 바뀌고 4초 안에 한 번 더 눌러야 실행된다.
  // 스크립트가 backlog task archive 후 그 파일만 커밋·push 한다(herdr-app-milestones.sh --archive). 끝나면 다시 읽어 행이 빠진다.
  archive(id, cx) {
    const a = this.arch;
    if (a?.id === id && a.step === "run") return;
    if (a?.id !== id || a.step !== "confirm") {
      const mine = { id, step: "confirm" };
      this.arch = mine;
      delete this.archErr[id];
      this.touch();
      cx.timer.after(4000, () => { if (this.arch === mine) { this.arch = null; this.touch(); } });
      return;
    }
    const { machine, cwd } = this.target;
    const key = this.key;
    this.arch = { id, step: "run" };
    this.touch();
    cx.spawn(async (cx) => {
      try {
        const { warn } = await archiveTask(machine, cwd, id);
        if (this.key !== key) return;
        if (this.expanded === id) this.expanded = null;
        if (this.sel === id) this.sel = null;
        if (warn) this.say(cx, `${id} 보관함 — ${warn}`, true); else this.say(cx, `${id} 를 보관하고 push 했습니다`);
        delete this.archErr[id];
        this.refresh(cx);
      } catch (e) {
        if (this.key === key) this.archErr[id] = `보관하지 못했습니다: ${String(e?.message ?? e)}`;
      } finally {
        this.arch = null;
        this.touch();
      }
    });
  }

  // live: 마일스톤의 완료 아닌 태스크 수. 남아 있으면 누를 수 없고 사유만 보인다(스크립트도 거부한다).
  archiveButton(t, id, live = 0) {
    if (live > 0) return h_flex().id(`arc-${id}`).flex_none().h(22).px(7).items_center().rounded_sm().text_size(12)
      .border_1().border_color(t.border).text_color(t.dim).child(`남은 태스크 ${live}개 — 보관 불가`);
    const step = this.arch?.id === id ? this.arch.step : null;
    const hot = step === "confirm";
    return h_flex().id(`arc-${id}`).flex_none().h(22).px(7).gap(6).items_center().rounded_sm().text_size(12)
      .border_1().border_color(hot ? bad() : t.border).text_color(hot ? bad() : t.muted)
      .when(step !== "run", (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.archive(id, cx)))
      .when(step === "run", (el) => el.child(div().frames(SPIN, 90).child(SPIN[0])))
      .child(step === "run" ? "보관 중" : hot ? "한 번 더 누르면 보관" : "보관");
  }

  // 두 번 누르기: 보통은 지금 터미널에 넣고, 다른 repo 의 backlog 를 보는 중이면 그 repo 에 새 탭을 연다.
  start(id, cx) {
    return this.data?.via ? this.runInTab(startCmd(id), cx) : this.insert(startCmd(id), cx);
  }

  insertButton(t, mono, id) {
    return h_flex().id(`ins-${id}`).flex_none().h(22).px(7).gap(6).items_center().cursor_pointer()
      .border_1().border_color(accent()).rounded_sm().text_size(12).text_color(accent())
      .hover((s) => s.bg(accentBg()))
      .on_click((_e, cx) => this.insert(startCmd(id), cx))
      .child(div().font_family(mono).child(startCmd(id)))
      .child(div().text_color(t.muted).child("넣기"));
  }

  tabButton(t, id) {
    return h_flex().id(`tab-${id}`).flex_none().h(22).px(7).items_center().cursor_pointer()
      .border_1().border_color(accent()).rounded_sm().text_size(12).text_color(accent())
      .bg(accentBg()).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.runInTab(startCmd(id), cx))
      .child("새 탭에서 시작");
  }

  // 펼친 세부: 설명·AC·notes 와 새 탭·넣기·보관.
  detail(t, mono, x) {
    const open = this.expanded === x.id;
    if (!open && this.closing !== x.id) return null;
    const d = this.details[x.id];
    let body;
    if (d === "loading" || !d) {
      body = h_flex().gap(8).items_center().text_color(t.dim).child(div().frames(SPIN, 90).child(SPIN[0])).child("불러오는 중");
    } else if (d.error) {
      body = div().whitespace_normal().text_color(bad()).child(d.error);
    } else {
      // 설명·notes·AC 는 마크다운으로 그린다(draft·문서 본문과 같은 TextView, 설명·notes 는 같은 자르기).
      const md = (key, text) => div().w_full().min_w(0).child(TextView.markdown(`md-${key}-${x.id}`, extraText(text)).selectable());
      body = v_flex().gap(6)
        .when(Boolean(d.desc), (el) => el.child(md("desc", d.desc).text_size(12.5).text_color(t.foreground)))
        .when(d.ac.length > 0, (el) => el.child(v_flex().gap(2).children(d.ac.map((l, i) =>
          h_flex().gap(6).items_start().text_size(12.5).text_color(/^- \[x\]/.test(l) ? t.dim : t.foreground)
            .child(div().flex_none().font_family(mono).child(/^- \[x\]/.test(l) ? "☑" : "☐"))
            .child(div().flex_1().min_w(0).child(TextView.markdown(`md-ac-${x.id}-${i}`, l.replace(/^- \[[ x]\]\s*/, "")).selectable()))))))
        .when(Boolean(d.notes), (el) => el.child(v_flex().gap(2).pt(4).border_t_1().border_color(t.border)
          .child(div().text_size(11.5).text_color(t.dim).child("notes"))
          .child(md("notes", d.notes).text_size(12).text_color(t.muted))));
    }
    // 펼칠 때는 opening 으로 한 번 높이 0 으로 그린 뒤 DETAIL 로 바꿔 transition 을 잇는다(F11 과 같은 수법).
    const h = open && this.opening !== x.id ? DETAIL : 0;
    return div().id(`det-${x.id}`).overflow_hidden().h(h).transition("height", EASE)
      .child(v_flex().id(`dets-${x.id}`).h(DETAIL).overflow_y_scrollbar().pl(W_GLYPH + 12).pr(10).pt(4).pb(8).gap(8)
        .child(h_flex().gap(6).flex_wrap().child(this.tabButton(t, x.id)).when(!this.data?.via, (el) => el.child(this.insertButton(t, mono, x.id))).child(this.archiveButton(t, x.id)))
        .when(Boolean(this.archErr[x.id]), (el) => el.child(div().whitespace_normal().text_size(12).text_color(bad()).child(this.archErr[x.id])))
        .child(body));
  }

  // 행: 모두 한 줄 — 상태 | 번호 | 제목(말줄임) | 오른쪽 끝. 진행 중은 굵게·파랑 번호와 AC 분수, 막힘은 종류 이모지
  // (사유는 펼친 세부의 notes 에 있다), 일부 끝난 할 일은 AC 분수. 펼치면 제목 전체가 보인다(2026-11-15 사용자: 여러 줄
  // 행보다 다 한 줄이 낫다, '다음 N' 표지는 필요 없다).
  task(t, mono, x, msTitle) {
    const st = x.status, done = st === "Done", doing = st === "In Progress", blocked = st === "Blocked";
    const sel = this.sel === x.id, open = this.expanded === x.id;
    const [acDone, acAll] = x.ac ?? [0, 0];
    const right = blocked && x.kind ? div().flex_none().text_size(12.5).child(KIND[x.kind] ?? KIND.other)
      : (doing || st === "To Do") && acAll && (doing || acDone > 0)
        ? div().flex_none().font_family(mono).text_size(12).text_color(doing ? accent() : t.dim).child(`${acDone}/${acAll}`)
      : null;
    const row = h_flex().id(`row-${x.id}`).min_h(ROW).px(6).gap(6).items_center().cursor_pointer()
      .on_click((e, cx) => {
        if (e.click_count >= 2) return this.start(x.id, cx);
        this.sel = x.id;
        this.toggleDetail(x.id, cx);
      })
      .child(div().w(W_GLYPH).flex_none().text_size(13).text_color(blocked ? bad() : doing ? accent() : t.dim).child(GLYPH[st] ?? "·"))
      .child(div().flex_none().font_family(mono).text_size(12)
        .text_color(doing || sel ? accent() : done ? t.dim : t.muted).child(x.id.replace(/^task-/i, "")))
      .child(div().flex_1().min_w(0).when(open, (e) => e.whitespace_normal()).when(!open, (e) => e.truncate())
        .text_color(done ? t.dim : blocked ? t.muted : t.foreground).when(doing, (e) => e.font_semibold())
        .child(open ? x.title : shortTitle(x.title, msTitle)))
      .when(Boolean(right), (el) => el.child(right));
    const det = this.detail(t, mono, x);
    return v_flex().rounded(6).border_1().border_color(CLEAR)
      .when(sel, (e) => e.bg(accentBg()))
      .when(!sel, (e) => e.hover((s) => s.bg(t.hover)))
      .child(row)
      .when(Boolean(det), (el) => el.child(det));
  }

  // draft·문서 행: 번호 | 제목(말줄임). 누르면 본문을 펼치고, 두 번 누르면 넣기와 같다.
  extraRow(t, mono, x) {
    const sel = this.sel === x.id;
    const row = h_flex().id(`row-${x.id}`).h(ROW).px(6).gap(6).items_center().border_b_1().border_color(t.border).cursor_pointer()
      .when(sel, (el) => el.bg(accentBg()))
      .when(!sel, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((e, cx) => {
        if (e.click_count >= 2) return this.insert(extraCmd(x), cx);
        this.sel = x.id;
        this.toggleDetail(x.id, cx, x.file);
      })
      .child(div().w(W_ID + 14).flex_none().font_family(mono).text_size(12).text_color(sel ? accent() : t.muted)
        .child(x.id.replace(/^draft-/i, "d-")))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(x.title));
    const det = this.extraDetail(t, mono, x);
    return det ? v_flex().child(row).child(det) : row;
  }

  extraDetail(t, mono, x) {
    const open = this.expanded === x.id;
    if (!open && this.closing !== x.id) return null;
    const d = this.details[x.id];
    const cmd = extraCmd(x);
    let body;
    if (d === "loading" || !d) {
      body = h_flex().gap(8).items_center().text_color(t.dim).child(div().frames(SPIN, 90).child(SPIN[0])).child("불러오는 중");
    } else if (d.error) {
      body = div().whitespace_normal().text_color(bad()).child(d.error);
    } else {
      // 마크다운으로 그린다(task-610). 스크롤은 바깥 세부 상자가 맡는다 — TextView 는 scrollable 을 켜지 않는다.
      body = d.text
        ? div().w_full().min_w(0).text_size(12.5).text_color(t.foreground).child(TextView.markdown(`md-${x.id}`, d.text).selectable())
        : div().text_color(t.dim).child("(본문 없음)");
    }
    const h = open && this.opening !== x.id ? DETAIL_EX : 0;
    return div().id(`det-${x.id}`).overflow_hidden().h(h).transition("height", EASE)
      .border_b_1().border_color(open ? t.border : t.background).bg(t.raised)
      .child(v_flex().id(`dets-${x.id}`).h(DETAIL_EX).overflow_y_scrollbar().px(10).py(8).gap(8)
        .child(div().whitespace_normal().text_size(13.5).font_semibold().text_color(t.foreground).child(x.title))
        .child(h_flex().child(h_flex().id(`ins-${x.id}`).flex_none().min_w(0).h(22).px(7).gap(6).items_center().cursor_pointer()
          .border_1().border_color(accent()).rounded_sm().text_size(12).text_color(accent())
          .hover((s) => s.bg(accentBg()))
          .on_click((_e, cx) => this.insert(cmd, cx))
          .child(div().min_w(0).truncate().font_family(mono).child(cmd))
          .child(div().flex_none().text_color(t.muted).child("넣기"))))
        .child(body));
  }

  extrasBody(t, mono) {
    const center = (...kids) => v_flex().flex_1().items_center().justify_center().gap(8).px(28).text_center().children(kids);
    const d = this.ex;
    if (!d) {
      if (this.exErr) return center(div().whitespace_normal().text_color(bad()).child(this.exErr));
      return center(h_flex().gap(8).items_center().text_color(t.dim).child(div().frames(SPIN, 90).child(SPIN[0])).child("draft·문서 불러오는 중"));
    }
    if (!d.backlog) return center(div().text_color(t.muted).child("backlog 프로젝트가 아닙니다"));
    const head = (label, n) => h_flex().h(BAND - 3).px(6).gap(8).items_center().border_b_1().border_color(t.border)
      .child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(label))
      .child(div().flex_none().font_family(mono).text_size(12).text_color(t.dim).child(`${n}`));
    const rows = (xs) => xs.map((x) => this.rows.get(x.id) ?? this.extraRow(t, mono, x));
    return v_flex().id("k9b-extras").flex_1().min_h(0).overflow_y_scrollbar().px(8).py(8).gap(12)
      .when(Boolean(this.exErr), (el) => el.child(div().whitespace_normal().text_size(11.5).text_color(bad()).child(this.exErr)))
      .child(v_flex().child(head("draft", d.drafts.length)).children(rows(d.drafts)))
      .child(v_flex().child(head("문서", d.docs.length)).children(rows(d.docs)));
  }

  rowOf(t, mono, x, title) {
    return this.rows.get(x.id) ?? this.task(t, mono, x, title);
  }

  // 무엇을 어떤 순서로 그릴지. 상태만 읽는다. '전체'(F === "All")면 완료·할 일·끝난 마일스톤을 접지 않고 다 펼친다.
  // blocks: 묶음마다 [머리줄, 행·접힘…], end: 다 끝나 맨 아래 한 줄로 접는 마일스톤들.
  plan(d) {
    const F = this.filter, exp = this.expanded;
    const gs = groupsOf(d).map(([id, title, tasks], i) => {
      const o = ordered(tasks);
      return { id, title, tasks, i, o, n: tasks.length, done: o.dn.length, live: tasks.length - o.dn.length };
    }).filter((g) => g.n > 0);
    const many = allTasks(d).filter((x) => x.status !== "Done").length > MANY;
    const has = (xs) => xs.some((x) => x.id === exp);
    const rank = (g) => (g.o.ip.length ? 0 : g.o.bl.length ? 1 : 2);
    const act = [], end = [];
    for (const g of gs) (g.id !== "—" && g.live === 0 && !F && !has(g.tasks) ? end : act).push(g);
    // 마일스톤 없음('—')은 진행 중 태스크가 있어도 늘 맨 아래다 — 진행 순 정렬은 마일스톤끼리만.
    const last = (g) => (g.id === "—" ? 1 : 0);
    act.sort((a, b) => last(a) - last(b) || rank(a) - rank(b) || a.i - b.i);
    const blocks = [];
    for (const g of act) {
      const e = [], rows = (xs) => xs.map((x) => ({ type: "row", x, g }));
      const show = (s) => !F || F === "All" || F === s;
      if (show("In Progress")) e.push(...rows(g.o.ip));
      if (show("Blocked")) e.push(...rows(g.o.bl));
      if (show("To Do")) {
        const fold = many && !F && g.o.td.length > TODO_FOLD;
        const open = !fold || Boolean(this.more[g.id]) || has(g.o.td.slice(TODO_FOLD));
        e.push(...rows(open ? g.o.td : g.o.td.slice(0, TODO_FOLD)));
        if (fold) e.push({ type: "more", g, n: g.o.td.length - TODO_FOLD, open });
      }
      if (g.o.dn.length && show("Done")) {
        const open = F === "Done" || F === "All" || Boolean(this.open[g.id]) || has(g.o.dn);
        e.push({ type: "done", g, n: g.o.dn.length, open });
        if (open) e.push(...rows(g.o.dn));
      }
      if (e.length) blocks.push([{ type: "band", g }, ...e]);
    }
    return { blocks, end };
  }

  // 묶음 머리줄: m-N · 제목 · 완료/전체. 번호·제목을 누르면 고르고(넣기·새 탭·보관 줄이 붙는다), 두 번 누르면 시작.
  band(t, mono, g, first) {
    const { id, title } = g;
    const sel = this.sel === id, pickable = id !== "—";
    return v_flex().when(!first, (el) => el.mt(10))
      .child(h_flex().h(BAND - 3).px(6).gap(8).items_center().rounded(6).when(sel, (el) => el.bg(t.raised))
        .child(h_flex().id(`band-${id}`).flex_1().min_w(0).gap(8).items_center()
          .when(pickable, (el) => el.cursor_pointer().on_click((e, cx) => {
            if (e.click_count >= 2) return this.start(id, cx);
            this.sel = sel ? null : id;
            this.touch();
          }))
          .child(div().flex_none().font_family(mono).text_size(12).text_color(sel ? accent() : t.dim).child(id))
          .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(title)))
        .child(div().flex_none().w(40).text_right().font_family(mono).text_size(12).text_color(t.muted).child(`${g.done}/${g.n}`)))
      .when(sel, (el) => el.child(h_flex().px(6).py(4).gap(6).flex_wrap().items_center()
        .when(!this.data?.via, (e) => e.child(this.insertButton(t, mono, id)))
        .child(this.tabButton(t, id))
        .child(this.archiveButton(t, id, g.live))))
      .when(sel && Boolean(this.archErr[id]), (el) => el.child(div().px(6).py(4).whitespace_normal().text_size(12).text_color(bad()).child(this.archErr[id])));
  }

  // 접힘 줄: '할 일 N 더' · '완료 N' · '끝난 마일스톤 N'.
  fold(t, e) {
    const key = e.g?.id ?? "";
    const label = e.type === "more" ? (e.open ? "접기" : `할 일 ${e.n} 더`) : e.type === "done" ? `완료 ${e.n}` : `끝난 마일스톤 ${e.n}`;
    const flip = () => {
      if (e.type === "more") this.more[key] = !e.open;
      else if (e.type === "done") this.open[key] = !e.open;
      else this.endOpen = !e.open;
      this.touch();
    };
    return h_flex().id(`fold-${e.type}-${key}`).h(24).pl(e.type === "end" ? 6 : W_GLYPH + 12).gap(6).items_center().rounded(6)
      .cursor_pointer().text_size(12.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => flip())
      .child(div().text_size(10).child(e.open ? "▾" : "▸"))
      .child(label);
  }

  entry(t, mono, e, first) {
    if (e.type === "band") return this.band(t, mono, e.g, first);
    if (e.type === "row") return this.rowOf(t, mono, e.x, e.g.title);
    return this.fold(t, e);
  }

  // '명령' 메뉴: 행과 무관한 스킬과 태스크·draft·문서 보기 전환. 스킬을 고른 뒤에도 열어 둔다 — 같은 스킬을 AGAIN_MS 안에
  // 다시 누르면 넣은 글에 엔터를 치는 '두 번 누름'(옛 아래 띠의 동작)을 그대로 쓰게.
  menuButton(t, mono) {
    const trigger = h_flex().id("k9b-menu-btn").flex_none().h(26).px(8).gap(4).items_center().rounded(6).cursor_pointer()
      .text_size(12.5).text_color(this.menu ? accent() : t.muted)
      .when(this.menu, (el) => el.bg(accentBg()))
      .when(!this.menu, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .child("명령").child(div().text_size(9).child("▾"));
    const view = (on, label, extras) => h_flex().id(`k9b-view-${extras ? "ex" : "task"}`).h(24).px(8).items_center().cursor_pointer()
      .text_size(12.5).text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.hover))
      .on_click((_e, cx) => { this.menu = false; if (this.extras !== extras) this.toggleExtras(cx); else this.touch(); })
      .child(label);
    const item = (s) => h_flex().id(`k9b-skill-${s.key}`).h(28).px(8).gap(10).items_center().rounded(5).cursor_pointer()
      .hover((st) => st.bg(accentBg()))
      .on_click((e, cx) => this.skill(s, e, cx))
      .child(div().flex_1().min_w(0).truncate().font_family(mono).text_size(12.5).text_color(t.foreground).child(s.text.trim()))
      .child(div().flex_none().text_size(12.5).text_color(t.muted).child(s.label));
    return Popover.new("k9b-menu").anchor("top_right").open(this.menu)
      .on_open_change((o) => { this.menu = o; this.acx.notify(); })
      .trigger(trigger)
      .content(v_flex().w(280).p(4).gap(2).rounded(8).border_1().border_color(t.border).bg(t.popover ?? t.raised).shadow_lg()
        .text_color(t.foreground)
        .child(h_flex().mx(4).my(4).rounded(6).border_1().border_color(t.border).overflow_hidden()
          .child(view(!this.extras, "태스크", false)).child(view(this.extras, "draft·문서", true)))
        .children(SKILLS.map(item)));
  }

  // 스킬 한 번 누름 = 넣기(via 면 새 탭에서 실행), 두 번 누름 = 넣은 글에 엔터.
  // '두 번 누름' 은 더블클릭(click_count)만이 아니라 같은 항목을 AGAIN_MS 안에 다시 누른 것도 친다 — click_count 는 OS
  // 더블클릭 간격(macOS 기본 약 0.5초) 안이어야 2 가 되는데, 그보다 천천히 두 번 누르면 글이 한 번 더 들어갔다(2026-11-07).
  // via(다른 폴더의 backlog)면 새 탭을 여는 것이라 두 번째 누름은 탭을 하나 더 열지 않게 버린다.
  skill(s, e, cx) {
    const now = Date.now();
    const again = this.lastSkill?.key === s.key && now - this.lastSkill.at < AGAIN_MS;
    if (e.click_count >= 2 || again) {
      this.lastSkill = null;
      return this.data?.via || s.noEnter ? undefined : this.submit(cx);
    }
    this.lastSkill = { key: s.key, at: now };
    return this.data?.via ? this.runInTab(s.text, cx) : this.insert(s.text, cx);
  }

  // 머리줄: backlog · repo@머신 · ↻ · 명령 ▾. 아래 줄은 상태 수가 곧 필터인 칩(draft·문서 보기에선 돌아가기).
  // 맨 앞 '전체' 칩은 거르지 않고 접힘(완료 N·할 일 N 더·끝난 마일스톤)만 다 편다.
  header(t, d) {
    const repo = (d?.root ?? this.target?.cwd ?? "").replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? "";
    const machine = this.target?.machine;
    const all = allTasks(d);
    const busy = this.extras ? this.exBusy : this.busy;
    const chip = (st, label) => {
      const n = st === "All" ? all.length : all.filter((x) => x.status === st).length, on = this.filter === st;
      const tone = n === 0 ? t.dim : st === "Blocked" ? bad() : st === "In Progress" ? accent() : t.foreground;
      return h_flex().id(`k9b-filter-${st}`).h(24).px(7).gap(5).items_center().rounded(6).cursor_pointer().text_size(12.5)
        .text_color(on ? accent() : t.muted)
        .when(on, (e) => e.bg(accentBg()))
        .when(!on, (e) => e.hover((s) => s.bg(t.hover)))
        .on_click(() => this.setFilter(st))
        .when(st !== "All", (e) => e.child(div().text_color(on ? accent() : n === 0 ? t.dim : st === "Blocked" ? bad() : st === "In Progress" ? accent() : t.muted).child(GLYPH[st])))
        .child(label)
        .child(div().font_family(settings().font_family).text_color(on ? accent() : tone).child(`${n}`));
    };
    return v_flex().flex_none().border_b_1().border_color(t.border)
      .child(h_flex().h(40).pl(12).pr(8).gap(4).items_center()
        .child(h_flex().flex_1().min_w(0).gap(8).items_baseline()
          .child(div().flex_none().font_semibold().text_size(14).child("backlog"))
          .child(div().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(machine ? `${repo} @${machine}` : repo)))
        .child(h_flex().id("k9b-refresh").flex_none().h(26).min_w(26).px(6).justify_center().items_center().rounded(6)
          .text_size(14).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => (this.extras ? this.refreshExtras(cx) : this.refresh(cx)))
          .child(busy ? div().frames(SPIN, 90).child(SPIN[0]) : div().child("↻")))
        .child(this.menuButton(t, settings().font_family)))
      .when(Boolean(d?.backlog), (el) => el.child(h_flex().px(6).pb(6).gap(2).items_center().flex_wrap()
        .when(this.extras, (e) => e.child(h_flex().id("k9b-back").h(24).px(7).gap(5).items_center().rounded(6).cursor_pointer()
          .text_size(12.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.toggleExtras(cx)).child("← 태스크"))
          .child(div().px(4).text_size(12.5).text_color(t.foreground).child("draft·문서")))
        .when(!this.extras, (e) => e.child(chip("All", "전체")).child(chip("In Progress", "진행")).child(chip("Blocked", "막힘"))
          .child(chip("To Do", "할 일")).child(chip("Done", "완료")))));
  }

  body(t, mono, d) {
    const center = (...kids) => v_flex().flex_1().items_center().justify_center().gap(8).px(28).text_center().children(kids);
    if (!this.target) return center(div().text_color(t.muted).child("터미널을 한 번 누르면 그 프로젝트의 backlog 가 여기 뜹니다"));
    if (!d) {
      if (this.error) return center(div().whitespace_normal().text_color(bad()).child(this.error));
      return center(h_flex().gap(8).items_center().text_color(t.dim).child(div().frames(SPIN, 90).child(SPIN[0])).child("backlog 불러오는 중"));
    }
    if (!d.backlog) return center(div().text_color(t.muted).child("backlog 프로젝트가 아닙니다"), div().text_size(11.5).text_color(t.dim).child(d.root ?? ""));
    if (d.error) return center(div().whitespace_normal().text_color(bad()).child(d.error));
    const { blocks, end } = this.plan(d);
    if (!blocks.length && !end.length) return center(div().text_color(t.dim).child(this.filter && this.filter !== "All" ? "그 상태의 태스크가 없습니다" : "태스크가 없습니다"));
    const two = this.width >= TWO_COL;
    const ents = (es) => es.map((e, i) => this.entry(t, mono, e, i === 0));
    const endPart = end.length ? [
      v_flex().mt(14).pt(6).border_t_1().border_color(t.border)
        .child(this.fold(t, { type: "end", n: end.length, open: this.endOpen }))
        .when(this.endOpen, (el) => el.children(end.map((g) => this.band(t, mono, g, false)))),
    ] : [];
    const list = v_flex().id("k9b-list").flex_1().min_h(0).overflow_y_scrollbar().px(8).pt(4).pb(12)
      .when(Boolean(this.error), (el) => el.child(div().whitespace_normal().text_size(11.5).text_color(bad()).child(this.error)));
    if (!two) return list.children(ents(blocks.flat())).children(endPart);
    // 2열: 묶음을 더 짧은 열에 차례로 놓는다(높이는 행 종류로 어림한다).
    const cols = [[], []], hs = [0, 0];
    const est = (e) => (e.type === "band" ? 34 : e.type !== "row" ? 24 : e.x.status === "In Progress" ? 80 : e.x.status === "Blocked" && e.x.kind ? 48 : 28);
    for (const b of blocks) {
      const c = hs[0] <= hs[1] ? 0 : 1;
      cols[c].push(...b);
      hs[c] += b.reduce((s, e) => s + est(e), 10);
    }
    return list.child(h_flex().items_start().gap(14)
      .children(cols.map((c, i) => v_flex().id(`k9b-col-${i}`).flex_1().min_w(0).children(ents(c)))))
      .children(endPart);
  }

  // 상태 문구 줄: 메시지가 있을 때만 뜬다.
  footer(t) {
    const m = this.msg;
    return div().flex_none().px(12).py(7).border_t_1().border_color(t.border).when(!m.bad, (el) => el.bg(accentBg()))
      .whitespace_normal().text_size(12.5).text_color(m.bad ? bad() : accent()).child(m.text);
  }

  // 그리기만 한다 — 따라가기·읽기는 tick 이 한다(init 주석).
  render() {
    if (this.action) return div();
    const t = theme(), mono = settings().font_family;
    const d = this.data;
    return v_flex().id("k9-backlog").size_full().min_h(0).rounded(10).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .on_size_change((s) => { if (Math.abs(s.width - this.width) >= 1) { this.width = s.width; this.acx.notify(); } })
      .child(this.header(t, d))
      .child(this.target && this.extras ? this.extrasBody(t, mono) : this.body(t, mono, d))
      .when(Boolean(this.msg), (el) => el.child(this.footer(t)));
  }
}
