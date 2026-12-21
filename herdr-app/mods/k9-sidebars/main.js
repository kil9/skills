// F4: 지금 pane 최대화 토글 — 왼쪽 사이드바와 우측 패널(F11 backlog·F1 사용량, lib/k9panel.js)을 숨기고 탭 안에서
// 지금 pane 을 줌한다(옛 F8 pane.zoom 을 흡수했다). 사이드바·패널 중 하나라도 보이면 최대화로, 둘 다 숨어 있으면 복원으로
// 본다. 최대화할 때 패널이 보였는지 기억해 두고, 복원하면 사이드바를 열고 기억해 둔 패널만 되살린다 — 패널을 닫아 둔
// 채 최대화했으면 복원해도 사이드바만 연다. 패널이 어느 자식(backlog·usage)이었는지는 panel-body stack 이 들고 있으므로
// layout.show 만 하면 그대로 돌아온다. 줌은 pane 이 둘 이상인 탭에서만 걸고, 복원할 때 그 탭에 줌이 걸려 있으면 푼다.
// 사이드바만 여닫는 키는 앱 기본 ctrl+shift+b(layout.toggle:sidebar)다.
// 원본은 kil9/skills herdr-app/mods/k9-sidebars — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay, layout, focused, panes } from "herdr";
import { findNode } from "./k9panel.js";

const MEMO = "k9-sidebars:panel"; // F4 로 숨길 때 패널이 보였는지

const visible = (root, id) => {
  const node = findNode(root, id);
  return Boolean(node) && !node.hidden;
};

function remember(on) {
  try { localStorage.setItem(MEMO, on ? "1" : "0"); } catch (_) {}
}

function recall() {
  try { return localStorage.getItem(MEMO) === "1"; } catch (_) { return false; }
}

// 지금 탭의 pane 들과 포커스 pane. 포커스를 모르면 null.
function currentTab() {
  const f = focused();
  if (!f?.tab) return null;
  const list = panes().filter((p) => p.tab === f.tab);
  return { list, pane: f.pane, zoomed: list.find((p) => p.zoomed) };
}

function zoomIn() {
  const t = currentTab();
  if (t && t.pane && t.list.length > 1 && !t.zoomed) run("pane.zoom", { pane: t.pane });
}

function zoomOut() {
  const t = currentTab();
  if (t?.zoomed) run("pane.zoom", { pane: t.zoomed.pane });
}

function toggle() {
  const root = layout();
  const hasPanel = Boolean(findNode(root, "panel"));
  const side = visible(root, "sidebar"), panel = hasPanel && visible(root, "panel");
  if (side || panel) {
    remember(panel);
    if (side) run("layout.hide", { id: "sidebar" });
    if (panel) run("layout.hide", { id: "panel" });
    zoomIn();
    return;
  }
  run("layout.show", { id: "sidebar" });
  if (hasPanel && recall()) run("layout.show", { id: "panel" });
  zoomOut();
}

export default class Sidebars extends View {
  init(_props, _cx) {
    if (!props()?.overlay) return; // herdr-app check 는 props 없이 init 한다
    closeOverlay(props().overlay);
    toggle();
  }

  render() {
    return div();
  }
}
