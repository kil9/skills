// F8: 지금 탭의 다음 pane 으로 포커스를 옮긴다. 마지막 pane 이면 첫 pane 으로 돌아간다(순환).
// 앱엔 pane.next 가 없고 pane.go 는 방향을 받아 끝에서 멈추므로, panes()(탭 안 배치 순서)에서 다음 것을 골라
// pane.focus 한다. 화면은 그리지 않고 열리자마자 닫는다(k9-pane-to-tab 과 같은 틀).
// 원본은 kil9/skills herdr-app/mods/k9-pane-next — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, focused, panes } from "herdr";

function next() {
  const f = focused();
  if (!f?.tab) return;
  const list = panes().filter((p) => p.tab === f.tab);
  if (list.length < 2) return;
  const i = list.findIndex((p) => p.pane === f.pane);
  run("pane.focus", { pane: list[(i + 1) % list.length].pane });
}

export default class PaneNext extends View {
  init(_props, _cx) {
    // herdr-app check 는 props 없이 init 을 돌린다 — 그때는 부수효과 없이 끝낸다.
    const p = props();
    if (!p) return;
    closeOverlay(p.overlay);
    next();
  }

  render() {
    return div();
  }
}
