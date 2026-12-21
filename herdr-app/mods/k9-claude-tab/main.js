// (키 없음 — F10 은 task-608 에서 k9-goto 로 갔고 같은 일은 goto 팝업의 t 단축이 한다) 포커스 pane 의 폴더에 새 tab 을 열고 claude(ca) 를 띄운다 — TUI 판 herdr 의 F10(prefix+shift+c)과 같은 일.
// keys.json 은 명령의 첫 인자(tab.new 는 name)만 넘길 수 있어 argv 를 줄 수 없다. 그래서 mod.open 으로 이 mod 를
// 띄우고, init 에서 오버레이를 바로 닫은 뒤 tab.new 를 argv 와 함께 부른다(화면에는 아무것도 그리지 않는다).
// argv 규칙(K9_RUN 배관·Windows pwsh 분기)은 lib/k9claude.js. F2·F3 의 pane 분할판은 k9-claude-split-*.
// folder 를 안 주면 앱이 포커스 터미널의 폴더를 쓴다. 원격(devbox) space 면 그 머신의 core 에서 돈다.
// 원본은 kil9/skills herdr-app/mods/k9-claude-tab — herdr-app/install.py 가 복사한다.

import { View, div } from "gpui-kit";
import { run, props, closeOverlay } from "herdr";
import { claudeArgv } from "./k9claude.js";

export default class ClaudeTab extends View {
  init(_props, _cx) {
    if (!props()?.overlay) return; // herdr-app check 는 props 없이 init 한다
    closeOverlay(props().overlay);
    run("tab.new", { argv: claudeArgv() });
  }

  render() {
    return div();
  }
}
