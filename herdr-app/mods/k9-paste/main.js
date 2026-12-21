// Shift+Insert: 포커스된 pane 이 이 컴퓨터면 키를 프로그램에 넘기고, 다른 머신이면 앱이 붙여넣는다.
// 왜 가르나: Windows 의 Claude Code 는 Shift+Insert 를 직접 받아야 이미지를 붙인다(앱의 terminal.paste 는
// 로컬 이미지를 못 넘긴다). 반대로 원격 리눅스 zsh 는 그 키를 받아도 클립보드를 못 읽어서 앱이 붙여넣어야 한다.
// keys.json 은 pane 을 못 가르므로 이 mod 가 focused() 의 space.machine 으로 가른다. 로컬 셸도 키를 그대로
// 받는다 — PowerShell(PSReadLine)은 Shift+Insert 를 스스로 붙여넣는다.
// 원본은 kil9/skills herdr-app/mods/k9-paste — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, focused, spaces } from "herdr";

function paste() {
  const f = focused();
  if (!f?.terminal) return;
  const machine = spaces().find((s) => s.id === f.space)?.machine ?? null;
  if (machine) run("terminal.paste");
  else run("terminal.send_key", { keys: "shift-insert" });
}

export default class Paste extends View {
  init(_props, _cx) {
    // herdr-app check 는 props 없이 init 을 돌린다 — 그때는 부수효과 없이 끝낸다.
    const p = props();
    if (!p) return;
    closeOverlay(p.overlay);
    paste();
  }

  render() {
    return div();
  }
}
