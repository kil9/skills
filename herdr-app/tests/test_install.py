#!/usr/bin/env python3
"""herdr-app/install.py 검증 — 키 병합·남의 키 보존·은퇴 키 제거·mod 생성·멱등·남의 폴더 보존·빠진 mod 정리·backlog 패널 레이아웃·tabs 파생·spaces + 파생·toast 파생."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
SCRIPT = BASE / "install.py"
MANAGED = json.loads((BASE / "keys.example.json").read_text(encoding="utf-8"))
MODS = sorted(p.name for p in (BASE / "mods").iterdir())
# 걷은 키 픽스처: 예시 키에 없는 두 키.
RETIRED = {"global": {"ctrl-alt-9": "mod.open:k9-old", "ctrl-alt-8": "mod.open:k9-older"}}
_FIX = Path(tempfile.mkdtemp(prefix="herdr-app-test-"))
(_FIX / "retired.json").write_text(json.dumps(RETIRED), encoding="utf-8")
CONFIG_FILE = _FIX / "config.json"
CONFIG_FILE.write_text(json.dumps({
    "claude": "ca", "keys": str(BASE / "keys.example.json"), "keysRetired": "retired.json", "usage": "bin/usage.py",
    "goto": {"local": "bin/goto.py", "remote": "$HOME/bin/goto.py"}, "newSpaceGoto": "liv"}), encoding="utf-8")
OTHER = {"global": {"cmd-q": "app.quit", "f12": "app.help"}, "terminal": {"cmd-c": "terminal.copy"}}


# 앱 기본 main 레이아웃·tabs mod 의 뼈대(0.1.11 에서 파생 단계가 쓰는 부분만).
MAIN_LAYOUT = {"id": "root", "type": "row", "children": [
    {"id": "work", "type": "column", "children": [
        {"id": "tabs", "type": "block", "content": {"mod": "tabs"}},
        {"id": "work-body", "type": "row", "children": [
            {"id": "main", "type": "block", "content": {"tab": "active"}},
            {"id": "panel", "type": "column", "hidden": True, "children": [
                {"id": "panel-body", "type": "stack", "active": "files", "children": [
                    {"id": "files", "type": "block", "content": {"mod": "files"}},
                    {"id": "changes", "type": "block", "content": {"mod": "changes"}}]}]}]}]}]}
TABS_JS = """export default class Tabs extends View {
  render() {
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    return h_flex()
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(w?.buttons, el => el.child(button("minimize", "-", () => run("window.minimize"))));
  }
}
"""


def seed_app(home, tabs_js=TABS_JS):
    (home / "layouts").mkdir(parents=True, exist_ok=True)
    (home / "layouts" / "main.json").write_text(json.dumps(MAIN_LAYOUT), encoding="utf-8")
    (home / "mods" / "tabs").mkdir(parents=True, exist_ok=True)
    (home / "mods" / "tabs" / "main.js").write_text(tabs_js, encoding="utf-8")
    (home / "mods" / "tabs" / "mod.json").write_text('{ "place": "none", "title": "Tabs" }', encoding="utf-8")
    (home / "update-notes.json").write_text('{"last_run": "0.1.11"}', encoding="utf-8")


def find(node, node_id):
    if node.get("id") == node_id:
        return node
    for child in node.get("children", []):
        hit = find(child, node_id)
        if hit:
            return hit
    return None


def run(home, *extra):
    if "--config" not in extra:
        extra = (*extra, "--config", str(CONFIG_FILE))
    # 자식도 -X utf8 로 띄우고 utf-8 로 읽는다 — Windows 는 기본 인코딩이 cp949 라 한글 출력에서 양쪽이 어긋나
    # UnicodeDecodeError 가 났다(doc-32 §6).
    return subprocess.run([sys.executable, "-X", "utf8", str(SCRIPT), "--home", str(home), *extra],
                          capture_output=True, text=True, encoding="utf-8", check=False)


# 앱 기본 spaces mod 의 + 세 곳(0.1.15)과 import 줄.
SPACES_JS = """import { spaces, run } from "herdr";
const a = div().on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+");
const b = div().on_click(() => run("space.new", { machine: m ?? "" }));
const c = div().on_click(() => run("space.new")).child("+");
"""


class ApplyHerdrAppKeysTest(unittest.TestCase):
    def test_merges_keys_writes_mods_then_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            (home / "keys.json").write_text(json.dumps(OTHER), encoding="utf-8")
            self.assertEqual(run(home).returncode, 0)
            keys = json.loads((home / "keys.json").read_text(encoding="utf-8"))
            self.assertEqual(keys["global"]["cmd-q"], "app.quit")
            self.assertEqual(keys["terminal"]["cmd-c"], OTHER["terminal"]["cmd-c"])
            for sec, binds in MANAGED.items():
                for k, v in binds.items():
                    self.assertEqual(keys[sec][k], v)
            for name in MODS:
                src = BASE / "mods" / name / "main.js"
                live = home / "mods" / name
                self.assertEqual((live / "main.js").read_text(encoding="utf-8"), src.read_text(encoding="utf-8"))
                self.assertTrue((live / ".herdr-app-mods").exists())
                env = (live / "k9env.js").read_text(encoding="utf-8")
                usage = json.dumps(str(_FIX.resolve() / "bin" / "usage.py").replace(chr(92), "/"))
                self.assertIn(f'"usage": {usage}', env)
                self.assertIn('"remote": "$HOME/bin/goto.py"', env)
                bundled = json.dumps(str(BASE / "scripts" / "herdr-app-milestones.sh").replace(chr(92), "/"))
                self.assertIn(f'"local": {bundled}', env)
            again = run(home).stdout
            self.assertIn("변경 없음", again)
            self.assertNotIn("mods:", again)

    def test_removes_retired_keys_only_when_unchanged_then_idempotent(self):
        retired = RETIRED
        items = [(sec, k, v) for sec, binds in retired.items() for k, v in binds.items()]
        self.assertGreaterEqual(len(items), 2)
        (sec0, k0, v0), (sec1, k1, _) = items[0], items[1]
        for sec, k, _ in items:
            self.assertNotIn(k, MANAGED.get(sec, {}), "은퇴 키가 원본에 다시 있다")
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            live = {"global": dict(OTHER["global"]), "terminal": dict(OTHER["terminal"])}
            live.setdefault(sec0, {})[k0] = v0               # 우리가 넣었던 값 그대로 → 지운다
            live.setdefault(sec1, {})[k1] = "app.help"       # 사용자가 바꾼 값 → 남긴다
            (home / "keys.json").write_text(json.dumps(live), encoding="utf-8")
            out = run(home).stdout
            self.assertIn(f"{sec0}:{k0}(제거)", out)
            keys = json.loads((home / "keys.json").read_text(encoding="utf-8"))
            self.assertNotIn(k0, keys[sec0])
            self.assertEqual(keys[sec1][k1], "app.help")
            self.assertEqual(keys["global"]["cmd-q"], "app.quit")
            self.assertIn("변경 없음", run(home).stdout)

    def test_leaves_foreign_folder_and_removes_dropped_mod(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            foreign = home / "mods" / MODS[0]
            foreign.mkdir(parents=True)
            (foreign / "main.js").write_text("// mine", encoding="utf-8")
            stale = home / "mods" / "k9-gone"
            stale.mkdir()
            (stale / ".kil9conf").write_text("", encoding="utf-8")
            out = run(home).stdout
            self.assertIn("WARN", out)
            self.assertEqual((foreign / "main.js").read_text(encoding="utf-8"), "// mine")
            self.assertFalse(stale.exists())

    def test_derives_from_sheet_tabs(self):
        # 0.1.21 부터 기본 레이아웃의 탭 줄은 sheet-tabs 다 — 그쪽에서 파생하고 레이아웃도 k9-tabs 로 바꾼다.
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            sheet = json.loads(json.dumps(MAIN_LAYOUT).replace('"mod": "tabs"', '"mod": "sheet-tabs"'))
            (home / "layouts").mkdir(parents=True)
            (home / "layouts" / "main.json").write_text(json.dumps(sheet), encoding="utf-8")
            (home / "mods" / "sheet-tabs").mkdir(parents=True)
            (home / "mods" / "sheet-tabs" / "main.js").write_text(TABS_JS, encoding="utf-8")
            (home / "mods" / "sheet-tabs" / "mod.json").write_text('{ "place": "none", "title": "Sheet tabs" }', encoding="utf-8")
            (home / "mods" / "sheet-tabs" / "sidebar.js").write_text("export const SIDEBAR = 1;", encoding="utf-8")
            self.assertEqual(run(home).returncode, 0)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertEqual(find(layout, "tabs")["content"]["mod"], "k9-tabs")
            tabs = (home / "mods" / "k9-tabs" / "main.js").read_text(encoding="utf-8")
            self.assertIn("sheet-tabs mod 에서 파생", tabs)
            self.assertIn('Boolean(findNode(root, "k9-backlog"))', tabs)
            self.assertNotIn("Boolean(find(root,", tabs)
            # main.js 가 import 하는 형제 파일도 옮긴다
            self.assertEqual((home / "mods" / "k9-tabs" / "sidebar.js").read_text(encoding="utf-8"), "export const SIDEBAR = 1;")
            self.assertIn('run("mod.open", { name: "k9-goto" })', tabs)
            # 마우스 옆 버튼(back)도 goto 를 연다
            self.assertIn('.on_window_mouse_up("back", () => run("mod.open", { name: "k9-goto" }))', tabs)

    def test_derives_backlog_layout_and_tabs_then_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            seed_app(home)
            out = run(home).stdout
            self.assertIn("k9-main.json", out)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            body = find(layout, "panel-body")
            self.assertEqual([c["id"] for c in body["children"]], ["files", "changes", "k9-backlog", "k9-usage"])
            self.assertEqual(find(layout, "tabs")["content"]["mod"], "k9-tabs")
            self.assertEqual(layout["cloned_from"], {"name": "main", "version": "0.1.11"})
            tabs = (home / "mods" / "k9-tabs" / "main.js").read_text(encoding="utf-8")
            self.assertIn('"k9-backlog", "k9-usage"];', tabs)
            self.assertLess(tabs.index('run("mod.open", { name: "k9-goto" })'), tabs.index('panelButton("k9-backlog"'))
            self.assertLess(tabs.index('panelButton("k9-backlog"'), tabs.index('panelButton("k9-usage"'))
            self.assertLess(tabs.index('panelButton("k9-usage"'), tabs.index(".when(w?.buttons,"))
            self.assertTrue((home / "mods" / "k9-tabs" / ".herdr-app-mods").exists())
            # 기본 레이아웃·tabs 는 그대로(앱 소유)
            self.assertEqual(json.loads((home / "layouts" / "main.json").read_text(encoding="utf-8")), MAIN_LAYOUT)
            again = run(home).stdout
            self.assertNotIn("layout:", again)
            self.assertNotIn("mods:", again)
            self.assertTrue((home / "mods" / "k9-tabs").exists())

    def test_carries_main_theme_pick_and_keeps_own(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            seed_app(home)
            state = home / "layouts" / ".state"
            state.mkdir()
            picked = {"light": "paper", "dark": "atom-one-dark"}
            (state / "main.json").write_text(json.dumps({"theme": picked, "file": {}}), encoding="utf-8")
            run(home)
            out = home / "layouts" / "k9-main.json"
            self.assertEqual(json.loads(out.read_text(encoding="utf-8"))["theme"], picked)
            # k9-main 에서 따로 고른 테마(파일에 있는 것)는 다음 적용이 덮지 않는다
            own = dict(json.loads(out.read_text(encoding="utf-8")), theme={"dark": "gruvbox"})
            out.write_text(json.dumps(own), encoding="utf-8")
            run(home)
            self.assertEqual(json.loads(out.read_text(encoding="utf-8"))["theme"], {"dark": "gruvbox"})

    def test_tabs_anchor_missing_warns_and_keeps_shipped_tabs(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            seed_app(home, tabs_js="export default class Tabs {}\n")
            stale = home / "mods" / "k9-tabs"
            stale.mkdir(parents=True)
            (stale / ".kil9conf").write_text("", encoding="utf-8")
            out = run(home).stdout
            self.assertIn("WARN", out)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertEqual(find(layout, "tabs")["content"]["mod"], "tabs")
            self.assertIn("k9-backlog", [c["id"] for c in find(layout, "panel-body")["children"]])
            self.assertFalse(stale.exists())

    def test_dry_run_and_missing_home(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.assertIn("[dry-run]", run(home, "--dry-run").stdout)
            self.assertFalse((home / "keys.json").exists())
            self.assertFalse((home / "mods").exists())
            self.assertIn("SKIP", run(home / "nope").stdout)




class ConfigTest(unittest.TestCase):
    """--config(task-679): 상대 경로는 설정 파일 기준으로 풀고 remote 는 그대로, 설정이 없으면 키를 건너뛴다."""

    def test_custom_config_resolves_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            home, conf = Path(tmp) / "app", Path(tmp) / "conf"
            home.mkdir()
            conf.mkdir()
            (conf / "k.json").write_text(json.dumps({"global": {"f1": "app.help"}}), encoding="utf-8")
            (conf / "c.json").write_text(json.dumps({
                "claude": "claude", "keys": "k.json", "usage": "bin/u.py",
                "backlog": {"local": "../b.sh", "remote": "$HOME/x/b.sh"}}), encoding="utf-8")
            r = run(home, "--config", str(conf / "c.json"))
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertEqual(json.loads((home / "keys.json").read_text(encoding="utf-8"))["global"]["f1"], "app.help")
            env = (home / "mods" / "k9-usage" / "k9env.js").read_text(encoding="utf-8")
            cfg = json.loads(env.split("export const CONFIG = ", 1)[1].rstrip().rstrip(";"))
            conf_real = Path(conf).resolve()
            self.assertEqual(cfg["usage"], str(conf_real / "bin" / "u.py").replace("\\", "/"))
            self.assertEqual(cfg["backlog"], {"local": str(conf_real.parent / "b.sh").replace("\\", "/"),
                                              "remote": "$HOME/x/b.sh"})
            self.assertEqual(cfg["claude"], "claude")

    def test_missing_config_skips_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            r = run(home, "--config", str(home / "none.json"))
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn("keys: SKIP", r.stdout)
            self.assertIn("config: WARN", r.stdout)
            env = (home / "mods" / "k9-usage" / "k9env.js").read_text(encoding="utf-8")
            cfg = json.loads(env.split("export const CONFIG = ", 1)[1].rstrip().rstrip(";"))
            self.assertEqual(list(cfg), ["backlog"])   # 설정이 없으면 같이 든 backlog 스크립트만
            self.assertTrue(cfg["backlog"]["local"].endswith("/scripts/herdr-app-milestones.sh"))

    def test_extra_mods_and_legacy_marker(self):
        with tempfile.TemporaryDirectory() as tmp:
            home, extra = Path(tmp) / "app", Path(tmp) / "extra"
            (extra / "k9-mine").mkdir(parents=True)
            (extra / "k9-mine" / "main.js").write_text("// mine", encoding="utf-8")
            (extra / "k9-goto").mkdir()   # main.js 없는 잔여 폴더는 공개 mod 를 가리지 않는다
            (extra / "k9-goto" / "jsconfig.json").write_text("{}", encoding="utf-8")
            legacy = home / "mods" / "k9-goto"
            legacy.mkdir(parents=True)
            (legacy / ".kil9conf").write_text("", encoding="utf-8")
            (legacy / "main.js").write_text("// old", encoding="utf-8")
            conf = Path(tmp) / "c.json"
            conf.write_text(json.dumps({"extraMods": "extra"}), encoding="utf-8")
            r = run(home, "--config", str(conf))
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            mine = home / "mods" / "k9-mine"
            self.assertEqual((mine / "main.js").read_text(encoding="utf-8"), "// mine")
            for fn in ("k9open.js", "k9env.js", ".herdr-app-mods"):
                self.assertTrue((mine / fn).exists(), fn)
            self.assertEqual((legacy / "main.js").read_text(encoding="utf-8"),
                             (BASE / "mods" / "k9-goto" / "main.js").read_text(encoding="utf-8"))
            self.assertFalse((legacy / ".kil9conf").exists())
            self.assertTrue((legacy / ".herdr-app-mods").exists())


class PortableModsTest(unittest.TestCase):
    """mod·lib 코드가 특정 체크아웃 경로를 직접 쓰지 않는다 — 바깥 경로는 설정(CONFIG)으로만 받는다."""

    def test_no_fixed_checkout_paths(self):
        files = list((BASE / "lib").glob("*.js")) + list((BASE / "mods").glob("*/*.js"))
        for f in files:
            code = "\n".join(line for line in f.read_text(encoding="utf-8").splitlines()
                             if not line.lstrip().startswith("//"))
            with self.subTest(file=str(f.relative_to(BASE))):
                self.assertNotRegex(code, r"\$HOME/\w|\bREPO\b|\bK9HOME\b")


class DeriveSpacesTest(unittest.TestCase):
    def seed(self, home, js=SPACES_JS):
        seed_app(home)
        mainl = json.loads((home / "layouts" / "main.json").read_text(encoding="utf-8"))
        mainl["children"].insert(0, {"id": "spaces", "type": "block", "content": {"mod": "spaces"}})
        (home / "layouts" / "main.json").write_text(json.dumps(mainl), encoding="utf-8")
        (home / "mods" / "spaces").mkdir(parents=True, exist_ok=True)
        (home / "mods" / "spaces" / "main.js").write_text(js, encoding="utf-8")
        (home / "mods" / "spaces" / "mod.json").write_text('{ "place": "none", "title": "Spaces" }', encoding="utf-8")

    def test_plus_opens_liv_space_then_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.seed(home)
            run(home)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertEqual(find(layout, "spaces")["content"]["mod"], "k9-spaces")
            js = (home / "mods" / "k9-spaces" / "main.js").read_text(encoding="utf-8")
            self.assertNotIn('run("space.new"', js)
            self.assertEqual(js.count("newLivSpace("), 3)
            self.assertIn('import { newLivSpace, focusedMachine } from "./k9open.js";', js)
            for fn in ("k9open.js", "k9claude.js", "k9env.js", ".herdr-app-mods"):
                self.assertTrue((home / "mods" / "k9-spaces" / fn).exists(), fn)
            again = run(home).stdout
            self.assertNotIn("layout:", again)
            self.assertNotIn("mods:", again)

    def test_anchor_mismatch_keeps_default_spaces(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.seed(home, js='import { run } from "herdr";\nrun("space.new");\n')
            out = run(home).stdout
            self.assertIn("spaces mod 에서 + 앵커를 못 찾았다", out)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertEqual(find(layout, "spaces")["content"]["mod"], "spaces")
            self.assertFalse((home / "mods" / "k9-spaces").exists())


# 앱 기본 toast mod(0.1.21)의 앵커 부분.
TOAST_JS = """import { props, closeOverlay, run, theme } from "herdr";

export default class Toast extends View {
  render(cx) {
    const p = props() ?? {};
    return div().on_click(() => closeOverlay(p.overlay)).child(p.title ?? "");
  }
}
"""


class DeriveToastTest(unittest.TestCase):
    def seed(self, home, js=TOAST_JS):
        seed_app(home)
        (home / "mods" / "toast").mkdir(parents=True, exist_ok=True)
        (home / "mods" / "toast" / "main.js").write_text(js, encoding="utf-8")
        (home / "mods" / "toast" / "mod.json").write_text('{ "place": "none" }', encoding="utf-8")

    def test_hides_needs_you_then_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.seed(home)
            run(home)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertEqual(layout["toast"], "k9-toast")
            js = (home / "mods" / "k9-toast" / "main.js").read_text(encoding="utf-8")
            self.assertIn("/ (needs you|finished)$/.test(p.title", js)
            self.assertIn("if (this.hidden && p.overlay) closeOverlay(p.overlay);", js)
            self.assertIn("  render(cx) {\n    if (this.hidden) {\n", js)
            self.assertTrue((home / "mods" / "k9-toast" / ".herdr-app-mods").exists())
            again = run(home).stdout
            self.assertNotIn("layout:", again)
            self.assertNotIn("mods:", again)

    def test_anchor_mismatch_keeps_default_toast(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.seed(home, js="export default class Note extends View {}\n")
            out = run(home).stdout
            self.assertIn("toast mod 에서 앵커를 못 찾았다", out)
            layout = json.loads((home / "layouts" / "k9-main.json").read_text(encoding="utf-8"))
            self.assertNotIn("toast", layout)
            self.assertFalse((home / "mods" / "k9-toast").exists())


if __name__ == "__main__":
    unittest.main()
