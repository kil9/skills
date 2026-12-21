// 우측 backlog 패널(k9-backlog)의 재료·동작: 재료 스크립트(script/herdr-app-milestones.sh) 실행, 포커스 터미널에
// 명령 넣기, 세부 파싱, 색·글리프. 옛 F11 다이얼로그(k9-milestones)에서 가져왔다 — 다이얼로그는 이 패널로 대체돼
// 없앴다(2026-11-02, task-600).
// 원본은 kil9/skills herdr-app/mods/k9-backlog — herdr-app/install.py 가 복사한다.

import { exec, hc, run, focused, spaces, theme, window as appWindow } from "herdr";
import { CONFIG } from "./k9env.js";

// 색: 강조는 파랑, 명백히 나쁜 상태(소진·실패·막힘)만 빨강(kil9-design-style §2-3). 테마 토큰을 쓰지 않는 이유:
// gruvbox 에는 또렷한 파랑이 없고(ansi12 #83a598 은 청록으로 읽힌다) accent 는 테마가 파생해 색이 보장되지 않는다.
// 라이트·다크는 settings().dark(시스템 외관)가 아니라 테마 바탕색의 밝기로 고른다 — gruvbox 는 시스템이 라이트여도 어둡다.
const isLight = () => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(theme().popover ?? "");
  return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) > 140 : false;
};
export const accent = () => (isLight() ? "#2563eb" : "#6ea8fe");
export const accentBg = () => (isLight() ? "#2563eb14" : "#6ea8fe1f");
export const bad = () => (isLight() ? "#dc2626" : "#f47174");

export const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
export const GLYPH = { "In Progress": "●", Blocked: "⊘", "To Do": "○", Done: "✓" };
export const ORDER = { "In Progress": 0, Blocked: 1, "To Do": 2, Done: 3 };

// 행과 무관한 스킬. 순서가 머리줄 '명령' 메뉴의 순서다. 인자 없이 넣고, /add-backlog 만 뒤에 공백을 둬 바로 이어 쓰게 한다.
export const SKILLS = [
  { key: "n", text: "/next-backlog", label: "다음 추천" },
  { key: "a", text: "/ask-backlog", label: "내 결정" },
  { key: "d", text: "/add-backlog ", label: "등록", noEnter: true }, // 뒤에 설명을 써야 해 두 번 눌러도 엔터 없음
  { key: "c", text: "/cleanup-backlog", label: "완료 정리" },
  { key: "l", text: "/start-backlog loop", label: "전부 진행" },
];

// 'TASK-574' → '/start-backlog task-574', 'm-52' → '/start-backlog m-52'
export const startCmd = (id) => `/start-backlog ${id.toLowerCase()}`;

// hc keys 는 키 이름을 받는다 — 글자는 그대로, 공백만 이름으로.
const toKeys = (text) => [...text].map((ch) => (ch === " " ? "space" : ch));

export const isTask = (id) => /^task-/i.test(id ?? "");

// 지금 포커스된 터미널의 머신(원격 space 면 그 이름, 이 머신이면 null)·space·cwd·터미널 주소.
export function focusTarget() {
  const f = focused();
  return {
    space: f?.space ?? null,
    machine: spaces().find((s) => s.id === f?.space)?.machine ?? null,
    cwd: f?.cwd ?? null,
    terminal: f?.shown ?? f?.terminal ?? null,
  };
}

// 그 머신·cwd 에서 재료 스크립트를 돌려 stdout 을 돌려준다. 실패하면 던진다.
// Windows 로컬: 앱 PATH 의 bash 는 WSL 런처(System32)라 Git Bash 를 전체 경로로 부르고,
// 스크립트·rc 경로는 설정의 backlog·shellRc 다 — 리모트면 remote(그 머신의 bash 가 $HOME 을 푼다), 아니면 local.
// K9_SHELL_RC 는 비대화형 exec 에 backlog·gh 가 PATH 에 없을 때 스크립트가 source 할 zsh rc 다.
// 'X=y exec bash "${X}.."' 처럼 명령 앞에 붙이면 같은 줄의 확장이 먼저 돌아 빈 값이 된다 — export; 로 먼저 둔다(task-590).
function scriptExec(machine, cwd, args) {
  const opts = { on: machine };
  if (cwd) opts.cwd = cwd;
  const pick = (v) => (machine ? v?.remote : v?.local);
  const script = pick(CONFIG.backlog);
  if (!script) return Promise.reject(new Error("설정에 backlog 스크립트가 없습니다"));
  const rc = pick(CONFIG.shellRc);
  const local = !machine && appWindow().platform === "windows";
  const bash = local ? "C:/Program Files/Git/bin/bash.exe" : "bash";
  const pre = rc ? `export K9_SHELL_RC="${rc}"; ` : "";
  return exec(bash, ["-c", pre + `exec bash "${script}" "$@"`, "k9", ...args], opts);
}

const lastLines = (r) => (r.stderr || r.stdout).trim().slice(-300) || `exit ${r.code}`;

export async function backlogScript(machine, cwd, args) {
  const r = await scriptExec(machine, cwd, args);
  if (r.code !== 0) throw new Error(lastLines(r));
  return r.stdout;
}

// 태스크·마일스톤을 보관한다(task-607): 스크립트가 backlog task archive 후 그 파일만 커밋·push 한다.
// 돌려주는 것: {warn} — 보관은 됐고 커밋·push 만 실패했으면 그 사유, 다 됐으면 null. 보관 자체가 실패하면 던진다.
// 첫 줄 'archived' 표지가 없으면 그 머신 스크립트가 옛 판(인자를 모르고 목록을 냄)이다.
// 마일스톤(m-N)이면 --archive-milestone: 완료 아닌 태스크가 남았으면 거부(던짐)하고, 완료 태스크는 함께 보관한다.
export async function archiveTask(machine, cwd, id) {
  const args = isTask(id) ? ["--archive", id.toUpperCase()] : ["--archive-milestone", id.toLowerCase()];
  const r = await scriptExec(machine, cwd, args);
  const ok = /^archived /.test(r.stdout);
  if (!ok && r.code === 0) throw new Error(`${machine ?? "이 머신"} 의 backlog 패널 스크립트가 옛 판이라 보관을 모릅니다 — 그 머신의 체크아웃을 pull 하세요.`);
  if (!ok) throw new Error(lastLines(r));
  return { warn: r.code === 0 ? null : lastLines(r) };
}

// 스크립트 실패 문구를 사람이 할 일로 바꾼다.
export function scriptError(e, machine) {
  const msg = String(e?.message ?? e);
  if (/herdr-app-milestones\.sh: No such file/.test(msg))
    return `${machine ?? "이 머신"} 에 herdr-app-milestones.sh 가 없습니다 — 설정의 backlog 경로를 확인하고 그 머신의 체크아웃을 pull 하세요.`;
  return msg;
}

// 원격 pane 은 그 머신에서 hc 를 돌려 그 core 의 맨 주소(tN)로 친다. 앱이 주는 원격 터미널 id 는 이미 'remote/t10' 처럼
// 머신이 붙어 있어 그대로 넘기면 원격 core 가 machine_unknown(hint no machines yet)으로 거부한다 — 원격 core 에는
// 머신 등록이 없다. 그래서 접두사를 떼고 넘긴다(2026-11-02 실측, doc-38). exec 환경의 PATH 에는 hc 가 없다.
function pressKeys(machine, terminal, names) {
  if (!machine) return hc(["keys", terminal, ...names]);
  const bare = terminal.slice(terminal.lastIndexOf("/") + 1);
  const sh = 'exec "$(command -v hc || echo "$HOME/.local/bin/hc")" keys "$@"';
  return exec("bash", ["-c", sh, "k9", bare, ...names], { on: machine });
}

// 그 터미널에 엔터 하나를 친다(스킬 메뉴 두 번 누름). 실패하면 던진다.
export async function pressEnter(machine, terminal) {
  const r = await pressKeys(machine, terminal, ["enter"]);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(-200) || `exit ${r.code}`);
}

// 이 머신(앱이 도는 곳)의 클립보드. swap(s) 는 s 를 올리고 {ok, before: 원래 글 | null} 을, write(s) 는 되돌리기용이다.
// exec 에 stdin 이 없어 글은 인자로 넘긴다. Windows 는 powershell -Command 가 뒤 인자를 명령 글에 이어 붙여 글을 인자로
// 넘길 수 없으므로, Git Bash 가 인자를 받아 powershell 의 stdin 으로 흘린다 — 읽기·쓰기를 한 번에 해 약 0.3초(2026-11-07 실측).
// 앱 PATH 의 bash 는 WSL 런처라 Git Bash 를 전체 경로로 부른다(scriptExec 와 같은 이유).
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const PS_SWAP = "[Console]::InputEncoding=[Text.UTF8Encoding]::new($false); [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " +
  "$o=Get-Clipboard -Raw; Set-Clipboard -Value ([Console]::In.ReadToEnd()); if ($null -eq $o) { exit 3 }; [Console]::Out.Write($o)";
function clipboard() {
  const p = appWindow().platform;
  if (p === "macos") {
    const write = (s) => exec("bash", ["-c", 'printf %s "$1" | pbcopy', "k9", s]);
    return {
      write,
      swap: async (s) => {
        const before = await exec("pbpaste", []).catch(() => null);
        const w = await write(s).catch(() => null);
        return { ok: w?.code === 0, before: before?.code === 0 ? before.stdout : null };
      },
    };
  }
  if (p === "windows") {
    const ps = (s) => exec(GIT_BASH, ["-c", 'printf %s "$1" | powershell.exe -NoProfile -NonInteractive -Command "$2"', "k9", s, PS_SWAP]);
    return {
      write: ps,
      swap: async (s) => {
        const r = await ps(s).catch(() => null);
        return { ok: r?.code === 0 || r?.code === 3, before: r?.code === 0 ? r.stdout : null };
      },
    };
  }
  return null;
}

export const RESTORE_MS = 400; // 앱이 클립보드를 읽어 붙여넣을 틈. 그 뒤 원래 글을 되돌린다.

// 그 터미널의 입력창에 text 를 넣는다(엔터 없음). 실패하면 던진다.
// hc keys 는 한 글자에 약 30ms 씩 차례로 쳐서 '/start-backlog loop' 에 0.6초가 걸렸다(2026-11-02 실측). 그래서
// 클립보드에 글을 올리고 그 터미널에 포커스를 준 뒤 terminal.paste 로 한 번에 붙여넣고, 원래 클립보드 글을 되돌린다.
// 원격 pane 도 앱이 붙여넣으므로 같은 길이다. 클립보드에 글이 아닌 것(그림·파일)이 있었으면 되돌리지 못한다.
// 클립보드를 못 쓰면 예전처럼 키로 친다. 돌려주는 것: 원래 클립보드를 되돌리는 함수 | null — 부르는 쪽이
// cx.timer.after(RESTORE_MS, …) 로 부른다(mod 에는 setTimeout 이 없다).
export async function typeInto(machine, terminal, text) {
  const cb = clipboard();
  if (cb) {
    const { ok, before } = await cb.swap(text);
    if (ok) {
      run("pane.focus", { terminal });
      run("terminal.paste");
      return before !== null ? () => { cb.write(before).catch(() => {}); } : null;
    }
  }
  const r = await pressKeys(machine, terminal, toKeys(text));
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(-200) || `exit ${r.code}`);
  return null;
}

// draft·문서 보기(머리줄 토글)의 재료: {drafts:[{id,title,file}], docs:[...]}. 스크립트가 frontmatter 를 직접 읽는다.
// drafts 가 없으면 그 머신 스크립트가 옛 판(--extras 를 모르고 태스크 목록을 냄)이다.
export async function loadExtras(machine, cwd) {
  const d = JSON.parse(await backlogScript(machine, cwd, ["--extras"]));
  if (d.backlog && !Array.isArray(d.drafts))
    throw new Error(`${machine ?? "이 머신"} 의 backlog 패널 스크립트가 옛 판이라 draft·문서 보기를 모릅니다 — 그 머신의 체크아웃을 pull 하세요.`);
  return d;
}

// draft 를 태스크로 올리는 명령, 문서는 그 파일 경로(에이전트에게 읽힐 때 붙여 쓴다).
export const extraCmd = (x) => (/^draft-/i.test(x.id) ? `/add-backlog ${x.id.toLowerCase()} 태스크로 올려줘` : x.file);

// 펼친 본문(마크다운)은 앞부분만 보인다 — 긴 문서(수천 줄)를 한 render 에 다 그리면 50ms 예산을 넘긴다(doc-39 §1).
// 표·목록 중간에서 끊으면 렌더링이 깨지므로 문단 경계(빈 줄)에서 자르고, 코드블록이 열린 채 끝나면 닫는다(task-610).
export const EXTRA_MAX = 6000;
export function extraText(text) {
  const s = text.replace(/<!--[^>]*-->\n?/g, "").trim();
  if (s.length <= EXTRA_MAX) return s;
  let cut = s.lastIndexOf("\n\n", EXTRA_MAX);
  if (cut < EXTRA_MAX / 2) cut = s.lastIndexOf("\n", EXTRA_MAX);
  if (cut <= 0) cut = EXTRA_MAX;
  let head = s.slice(0, cut).trimEnd();
  if (((head.match(/^\s*(```|~~~)/gm) ?? []).length) % 2) head += "\n```";
  return `${head}\n\n*… 이하 생략(전체 ${s.length}자)*`;
}

// `backlog task N --plain` 에서 설명·AC·notes 만 추린다.
export function parseDetail(text) {
  const sec = {};
  const re = /^([A-Z][A-Za-z ]+):\n-{5,}\n([\s\S]*?)(?=\n\n[A-Z][A-Za-z ]+:\n-{5,}|\s*$)/gm;
  for (let m; (m = re.exec(text));) sec[m[1].trim()] = m[2].trim();
  const desc = (sec.Description ?? "").replace(/<!--[^>]*-->/g, "").trim();
  const ac = (sec["Acceptance Criteria"] ?? "").split("\n").filter((l) => /^- \[[ x]\]/.test(l));
  const notes = (sec["Implementation Notes"] ?? "").replace(/<!--[^>]*-->/g, "").trim();
  return { desc, ac, notes };
}

// 행 제목에서 마일스톤 제목과 겹치는 앞부분을 뺀다(task-585): 'Herdr 앱 팝업 …' 묶음의 'Herdr 앱 F3 pimg: …' → 'F3 pimg: …'.
// 같은 묶음 행이 같은 말로 시작해 말줄임 뒤에 구분이 안 되던 것을 푼다. 두 낱말 이상 겹칠 때만, 그리고 다음 낱말이
// 마일스톤 낱말에 조사가 붙은 꼴('앱' → '앱에서')이면 문장이 끊겨 읽히므로 빼지 않는다. 전체 제목은 행을 펼치면 보인다.
export function shortTitle(title, msTitle) {
  if (!msTitle) return title;
  const tt = title.split(/\s+/), mt = msTitle.split(/\s+/);
  let n = 0;
  while (n < tt.length - 1 && n < mt.length && tt[n].toLowerCase() === mt[n].toLowerCase()) n++;
  if (n < 2) return title;
  if (n < mt.length && tt[n].toLowerCase().startsWith(mt[n].toLowerCase())) return title;
  return tt.slice(n).join(" ");
}

// 묶음: [id, 제목, 태스크들]. 마일스톤 없는 태스크는 '—' 묶음으로 맨 뒤에.
export function groupsOf(d) {
  const g = d.milestones.map((m) => [m.id, m.title, m.tasks]);
  if (d.unassigned.length) g.push(["—", "마일스톤 없음", d.unassigned]);
  return g;
}

export function allTasks(d) {
  return d?.backlog ? [...d.milestones.flatMap((m) => m.tasks), ...d.unassigned] : [];
}

// 막힘 종류(재료 스크립트의 kind) → 막힘 행 오른쪽 끝의 이모지. 옛 판 스크립트는 kind 가 없어 그리지 않는다.
export const KIND = { decide: "🔀", check: "🔍", wait: "⏳", other: "" };

const PRIO = { high: 0, medium: 1, low: 3 };

// 할 일 순서: 다음 후보(next 1-3) 먼저, 그다음 우선순위. 옛 판 재료(next·prio 없음)면 번호 순 그대로다(sort 는 안정).
function sortTodo(a, b) {
  return (a.next || 99) - (b.next || 99) || (PRIO[a.prio] ?? 2) - (PRIO[b.prio] ?? 2);
}

// 묶음 안의 순서이자 칸 띠의 순서: 진행 → 막힘 → 할 일(다음 후보 먼저) → 완료.
export function ordered(tasks) {
  const st = (s) => tasks.filter((x) => x.status === s);
  return { ip: st("In Progress"), bl: st("Blocked"), td: st("To Do").sort(sortTodo), dn: st("Done") };
}

