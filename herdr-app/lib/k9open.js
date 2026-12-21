// 폴더 하나에 터미널을 여는 공용 함수 — k9-goto(ctrl+alt+o)와 설정 쪽 mod 가 같이 쓴다.
// 원본은 kil9/skills herdr-app/lib — herdr-app/install.py 가 모든 mod 폴더에 복사한다.
//
// `on` 인자: 리모트 머신 이름(space 의 machine, `hc machine ls`). null 이면 이 머신이다. 리모트에서는 goto 를
// 설정의 goto.remote 로 돌리고 space·tab 도 그 머신에 연다(리모트는 Linux·zsh 로 가정한다).

import { exec, run, spaces, panes, focused, window as appWindow } from "herdr";
import { CONFIG } from "./k9env.js";
import { claudeArgvFor } from "./k9claude.js";

export const isWindows = () => appWindow().platform === "windows";

// 지금 보이는 space 의 머신(이 머신이면 null).
export function focusedMachine() {
  const cur = focused()?.space;
  return spaces().find((s) => s.id === cur)?.machine ?? null;
}

const norm = (p, on) => {
  const s = String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return !on && isWindows() ? s.toLowerCase() : s;
};

// goto 스크립트(설정의 goto.local·goto.remote) 호출. -X utf8: Windows 기본 코드페이지(CP949)면 한글 이름이 깨진다.
// 리모트 경로는 그 머신의 sh 가 풀 문자열이다($HOME 등). 설정에 없으면 실패 결과를 돌려 resolveGoto 가 null 이 된다.
export const gotoPy = (args, on = null) => {
  const path = on ? CONFIG.goto?.remote : CONFIG.goto?.local;
  if (!path) return Promise.resolve({ code: 1, stdout: "", stderr: "설정에 goto 가 없습니다" });
  return on
    ? exec("sh", ["-c", `exec python3 -X utf8 "${path}" "$@"`, "sh", ...args], { on })
    : exec(isWindows() ? "python" : "python3", ["-X", "utf8", path, ...args]);
};

// goto 이름·별칭 → {dir, name}. 못 풀면 null.
export async function resolveGoto(target, on = null) {
  if (!target) return null;
  try {
    const r = await gotoPy([target], on);
    const out = r.stdout.trim();
    if (r.code !== 0 || !out.startsWith("cd ")) return null;
    // 출력 계약은 "cd <path>|<name>"(script/goto/AGENTS.md). 마지막 '|' 기준으로 나눈다.
    const body = out.slice(3);
    const cut = body.lastIndexOf("|");
    const dir = cut >= 0 ? body.slice(0, cut) : body;
    const name = cut >= 0 ? body.slice(cut + 1) : dir.split(/[\\/]/).pop();
    return { dir, name };
  } catch {
    return null;
  }
}

// 같은 폴더에 pane 이 떠 있는 그 머신의 space 가 있으면 거기에 tab 을, 없으면 새 space 를 연다.
// 여럿이면 지금 보이는 space, 그다음 목록 순서(TUI 판과 같은 규칙).
// 기본값은 claude, goto 는 선택한 argv 를 넘긴다. 빈 객체면 앱 기본 셸이다.
export function openAt({ dir, name }, on = null, cmd = { argv: claudeArgvFor(on) }) {
  const target = norm(dir, on);
  const mine = spaces().filter((s) => (s.machine ?? null) === on);
  const tabSpace = new Map(mine.flatMap((s) => s.tabs.map((t) => [t.id, s])));
  const hits = new Set(panes().filter((p) => p.cwd && norm(p.cwd, on) === target).map((p) => tabSpace.get(p.tab)).filter(Boolean));
  const cur = focused()?.space;
  const space = [...hits].sort((a, b) => (b.id === cur) - (a.id === cur))[0];
  if (space) {
    run("space.select", { id: space.id });
    run("tab.new", { space: space.id, folder: dir, ...cmd });
  } else {
    run("space.new", on ? { name, folder: dir, ...cmd, machine: on } : { name, folder: dir, ...cmd });
  }
}

// 사이드바 Spaces 의 + (k9-spaces, install.py 가 앱 기본 spaces 에서 파생) — 그 머신에서 설정의 newSpaceGoto(goto 이름)가
// 가리키는 폴더에 claude 를 띄운 새 space 를 연다. 기존 space 로 가지 않고 늘 새로 연다.
// 설정이 없거나 그 머신에서 못 풀면 앱 기본 + 와 같다(셸만 있는 새 space). name 을 주지 않아 space 이름이 repo 를 따른다.
export function newLivSpace(on, cx) {
  cx.spawn(async () => {
    const hit = CONFIG.newSpaceGoto ? await resolveGoto(CONFIG.newSpaceGoto, on) : null;
    run("space.new", hit ? { folder: hit.dir, argv: claudeArgvFor(on), machine: on ?? "" } : { machine: on ?? "" });
  });
}
