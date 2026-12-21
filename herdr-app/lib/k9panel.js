// 우측 패널(layouts/k9-main.json 의 panel-body stack 자식) 여닫기 — k9-backlog(task-599)·k9-usage(task-602)가 같이 쓴다.
// 패널 mod 는 두 얼굴이다: 레이아웃 블록이면 패널, mod.open(키)이면 오버레이로 떠서 togglePanel 을 부르고 곧바로 닫힌다.
// 원본은 kil9/skills herdr-app/lib — herdr-app/install.py 가 모든 mod 폴더에 복사한다.

import { run, notify, layout } from "herdr";

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

// 지금 레이아웃에 패널 블록 id 가 있는지, 그것이 보이는지.
export function panelState(id) {
  const root = layout(), body = findNode(root, "panel-body");
  const has = Boolean(body?.children?.some((c) => c.id === id));
  return { has, shown: has && !findNode(root, "panel")?.hidden && body.active === id };
}

// 보이면 패널을 숨기고, 아니면 이 자식으로 바꿔 보인다(다른 패널이 떠 있었으면 그 자리를 이것으로 바꾼다).
export function togglePanel(id, label) {
  const { has, shown } = panelState(id);
  if (!has) {
    notify({
      title: `이 레이아웃에는 ${label} 패널이 없습니다`,
      body: "k9-main 레이아웃에 있습니다 — 눌러서 바꾸기(ctrl+shift+l 로 되돌림)",
      level: "warning", timeout: 6000, action: { name: "layout.switch", args: { name: "k9-main" } },
    });
    return;
  }
  if (shown) run("layout.hide", { id: "panel" });
  else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
}
