// F3: 포커스 pane 을 오른쪽로 나누고 새 pane 에서 claude(ca) 를 띄운다(task-603).
// keys.json 은 명령의 첫 인자(pane.split 은 direction)만 넘겨 argv 를 줄 수 없다 — k9-claude-tab 처럼 mod 를 열자마자
// 닫고 pane.split 을 argv 와 함께 부른다. argv 규칙은 lib/k9claude.js. 새 터미널의 폴더는 앱이 포커스 pane 것을 쓴다.
// 원본은 kil9/skills herdr-app/mods/k9-claude-split-right — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay } from "herdr";
import { claudeArgv } from "./k9claude.js";

export default class SplitRight extends View {
  init(_props, _cx) {
    if (!props()?.overlay) return; // herdr-app check 는 props 없이 init 한다
    closeOverlay(props().overlay);
    run("pane.split", { direction: "right", argv: claudeArgv() });
  }

  render() {
    return div();
  }
}
