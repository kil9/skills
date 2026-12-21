// ctrl+alt+shift+t: 포커스 pane 의 터미널을 새 tab 으로 떼어 낸다 — TUI 의 `pane move --new-tab --focus` 짝.
// 앱엔 pane 이동 명령이 없어 terminal.park(pane 만 걷고 프로그램은 계속 돈다) 뒤 terminal.keep(place tab)으로
// 새 tab 에 다시 붙인다. 화면은 그리지 않고 열리자마자 닫는다(k9-claude-tab 과 같은 틀).
// 원본은 kil9/skills herdr-app/mods/k9-pane-to-tab — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, focused, notify } from "herdr";

export default class PaneToTab extends View {
  init(_props, _cx) {
    // herdr-app check 는 props 없이 init 을 돌린다 — 그때는 부수효과(터미널 이동·브라우저) 없이 끝낸다.
    const p = props();
    if (!p) return;
    closeOverlay(p.overlay);
    const terminal = focused()?.terminal;
    if (!terminal) {
      notify({ title: "포커스된 터미널이 없다", level: "warning", timeout: 3000 });
      return;
    }
    run("terminal.park", { terminal });
    run("terminal.keep", { terminal, place: "tab" });
  }

  render() {
    return div();
  }
}
