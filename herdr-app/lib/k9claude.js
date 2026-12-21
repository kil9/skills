// 새 터미널에서 claude(ca) 를 띄우는 argv — k9-goto(F10 의 t 단축)·k9-claude-split-*(F2·F3, pane 분할)·k9-claude-tab 이 같이 쓴다.
// 명령은 TUI 와 같은 K9_RUN 배관으로 넘긴다 — 새 zsh 가 첫 프롬프트에서 K9_RUN 을 한 번 실행한다
// (rc/zshrc_home 의 _k9_run_once). argv 로 `ca` 를 바로 주지 않는 이유: ca 는 alias 라 셸 밖에선 안 풀리고,
// claude 가 끝나면 터미널이 같이 닫힌다. 셸 위에서 띄우면 ca 처럼 띄운 것과 똑같고 끝나도 셸이 남는다.
// claude 명령은 설정의 claude(기본 "claude") — 프로필을 고르는 래퍼(예: `ca`)를 줘도 된다.
// 원본은 kil9/skills herdr-app/lib — herdr-app/install.py 가 모든 mod 폴더에 복사한다.

import { focused, spaces, window as appWindow } from "herdr";
import { CONFIG } from "./k9env.js";

export function claudeArgv() {
  // 분기 기준은 창의 OS 가 아니라 터미널이 생길 머신이다. Windows 창에서 원격 space 를 보고 있으면
  // 그 리눅스 core 에서 열리므로 zsh 판을 써야 한다 — 창 OS 로 가르면 원격에 pwsh 를 띄우려다
  // `sh: 1: pwsh: not found` 로 끝난다. machine 이 없으면 로컬 space 다(k9-backlog 와 같은 판별).
  const f = focused();
  return claudeArgvFor(spaces().find((s) => s.id === f?.space)?.machine ?? null);
}

// machine: 터미널이 생길 머신(null 이면 이 머신). 열 때 머신을 고정해 두는 k9-goto 가 직접 부른다.
// prompt: 주면 claude 의 첫 프롬프트로 넘긴다(`ca '<prompt>'`) — claude 는 위치 인자를 첫 메시지로 바로 보내므로
// 엔터 없이 시작된다(k9-backlog 의 '새 탭에서 시작'). 작은따옴표로 싸므로 prompt 에 작은따옴표가 있으면 떼어 낸다.
// profile: 주면 auto 선택 대신 그 ccs 프로필로 띄운다(`ca <profile>`) — k9-usage 패널에서 프로필 기둥을 눌렀을 때.
export function claudeArgvFor(machine, prompt = null, profile = null) {
  const safe = profile && /^[A-Za-z0-9_-]+$/.test(profile) ? ` ${profile}` : "";
  const cmd = `${CONFIG.claude ?? "claude"}${safe}${prompt ? ` '${String(prompt).replace(/'/g, "")}'` : ""}`;
  return shellArgvFor(machine, cmd);
}

export function shellArgvFor(machine, cmd) {
  // Windows 엔 env(1)·zsh 가 없다. 프로필을 읽는 pwsh 에서 ca 또는 cx 를 부르고 -NoExit 로 셸을 남긴다.
  if (!machine && appWindow().platform === "windows") return ["pwsh", "-NoLogo", "-NoExit", "-Command", cmd];
  return ["env", `K9_RUN=${cmd}`, "zsh", "-l"];
}
