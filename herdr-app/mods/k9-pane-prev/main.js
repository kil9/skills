// shift+F8: 지금 탭의 이전 pane 으로 포커스를 옮긴다. 첫 pane 이면 마지막 pane 으로 간다(순환). F8(k9-pane-next)의 짝.
// panes()(탭 안 배치 순서)에서 앞 것을 골라 pane.focus 한다. 화면은 그리지 않고 열리자마자 닫는다.
// 원본은 kil9/skills herdr-app/mods/k9-pane-prev — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, focused, panes } from "herdr";

function prev() {
  const f = focused();
  if (!f?.tab) return;
  const list = panes().filter((p) => p.tab === f.tab);
  if (list.length < 2) return;
  const i = list.findIndex((p) => p.pane === f.pane);
  // 못 찾으면(i=-1) 마지막 pane 으로 간다.
  const j = i < 0 ? list.length - 1 : (i - 1 + list.length) % list.length;
  run("pane.focus", { pane: list[j].pane });
}

export default class PanePrev extends View {
  init(_props, _cx) {
    // herdr-app check 는 props 없이 init 을 돌린다 — 그때는 부수효과 없이 끝낸다.
    const p = props();
    if (!p) return;
    closeOverlay(p.overlay);
    prev();
  }

  render() {
    return div();
  }
}
