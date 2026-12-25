#!/usr/bin/env python3
"""references/shot.py 의 브라우저 찾기와 '브라우저 없음' 계약 테스트.

네트워크·브라우저·playwright 없이 돈다. 가짜 캐시 폴더를 PLAYWRIGHT_BROWSERS_PATH 로 넘긴다.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
REFERENCES = Path(__file__).resolve().parent.parent / "claude" / "skills" / "references"
sys.path.insert(0, str(REFERENCES))

import shot  # noqa: E402


class ShotTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        env = mock.patch.dict(os.environ, {"PLAYWRIGHT_BROWSERS_PATH": str(self.tmp)})
        env.start()
        self.addCleanup(env.stop)

    def install(self, relative: str) -> Path:
        path = self.tmp / relative
        path.parent.mkdir(parents=True)
        path.touch()
        return path

    def test_import_does_not_need_playwright(self) -> None:
        code = "import sys; sys.path.insert(0, sys.argv[1]); import shot; sys.exit('playwright' in sys.modules)"
        subprocess.run([sys.executable, "-B", "-c", code, str(REFERENCES)], check=True)

    def test_no_browser_exits_with_install_command(self) -> None:
        out = self.tmp / "out"
        run = subprocess.run([sys.executable, "-B", str(REFERENCES / "shot.py"), "http://127.0.0.1:9/", "-o", str(out)],
                             capture_output=True, encoding="utf-8", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
        self.assertEqual(run.returncode, 3, run.stderr)
        self.assertIn("uvx playwright install chromium", run.stderr)
        self.assertFalse(out.exists())

    def test_build_without_executable_is_not_found(self) -> None:
        (self.tmp / "chromium-1228").mkdir()
        with self.assertRaises(shot.BrowserNotFound):
            shot.find_browser()

    def test_newest_build_by_number(self) -> None:
        self.install("chromium-999/chrome-linux/chrome")
        newest = self.install("chromium-1228/chrome-linux64/chrome")
        self.assertEqual(shot.find_browser(), newest)

    def test_full_chromium_before_headless_shell(self) -> None:
        shell = self.install("chromium_headless_shell-1300/chrome-headless-shell-linux64/chrome-headless-shell")
        self.assertEqual(shot.find_browser(), shell)
        full = self.install("chromium-1228/chrome-linux64/chrome")
        self.assertEqual(shot.find_browser(), full)

    def test_mac_and_windows_layouts(self) -> None:
        for revision, relative in enumerate((
            "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
            "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
            "chrome-win64/chrome.exe",
        ), start=1):
            expected = self.install(f"chromium-{revision}/{relative}")
            self.assertEqual(shot.find_browser(), expected)

    def test_cache_root_per_os(self) -> None:
        env = {"LOCALAPPDATA": str(self.tmp / "local")}
        with mock.patch.dict(os.environ, env), mock.patch.object(shot.Path, "home", return_value=self.tmp):
            os.environ.pop("PLAYWRIGHT_BROWSERS_PATH")
            os.environ.pop("XDG_CACHE_HOME", None)
            for platform, expected in (("linux", ".cache"), ("darwin", "Library/Caches"), ("win32", "local")):
                with mock.patch.object(shot.sys, "platform", platform):
                    self.assertEqual(shot.browsers_root(), self.tmp / expected / "ms-playwright")


if __name__ == "__main__":
    unittest.main()
