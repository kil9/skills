// Shift+Insert: 포커스된 pane 이 이 컴퓨터면 키를 프로그램에 넘기고, 다른 머신이면 앱이 붙여넣는다.
// 왜 가르나: Windows 의 Claude Code 는 Shift+Insert 를 직접 받아야 이미지를 붙인다(앱의 terminal.paste 는
// 로컬 이미지를 못 넘긴다). 반대로 원격 리눅스 zsh 는 그 키를 받아도 클립보드를 못 읽어서 앱이 붙여넣어야 한다.
// keys.json 은 pane 을 못 가르므로 이 mod 가 focused() 의 space.machine 으로 가른다. 로컬 셸도 키를 그대로
// 받는다 — PowerShell(PSReadLine)은 Shift+Insert 를 스스로 붙여넣는다. 키를 넘기는 것은 Windows 에서만이다 —
// 맥·리눅스의 로컬 Claude Code 에는 Shift+Insert 연결(keybindings.json)이 없어 넘기면 아무것도 안 붙는다.
// 클립보드에 텍스트가 있으면 Windows 로컬이라도 앱이 붙인다 — Claude Code 의 이미지 붙여넣기는 PowerShell 을
// 두 번(이미지 조회 → 텍스트 조회) 띄워 'Pasting…' 이 잠깐 뜬다. 키는 텍스트가 없을 때(이미지)만 넘긴다.
// 원본은 kil9/skills herdr-app/mods/k9-paste — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, focused, spaces } from "herdr";
import { platform } from "os";

const WINDOWS = /^win/i.test(platform());

function paste(cx) {
  const f = focused();
  if (!f?.terminal) return;
  const machine = spaces().find((s) => s.id === f.space)?.machine ?? null;
  const text = cx?.read_from_clipboard?.();
  if (machine || !WINDOWS || text) run("terminal.paste");
  else run("terminal.send_key", { keys: "shift-insert" });
}

export default class Paste extends View {
  init(_props, cx) {
    // herdr-app check 는 props 없이 init 을 돌린다 — 그때는 부수효과 없이 끝낸다.
    const p = props();
    if (!p) return;
    closeOverlay(p.overlay);
    paste(cx);
  }

  render() {
    return div();
  }
}
