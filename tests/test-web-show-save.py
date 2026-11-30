#!/usr/bin/env python3
"""web-show server.py 의 md 저장(PUT) 계약 테스트 (kil9conf task-635).

임시 디렉터리에 md 를 두고 127.0.0.1 의 빈 포트로 서버를 띄운다. 네트워크 밖으로 나가지 않는다.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

SERVER = Path(__file__).resolve().parent.parent / "claude" / "skills" / "web-show" / "server.py"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class WebShowSaveTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.doc = self.tmp / "doc.md"
        self.doc.write_text("# 제목\n\n원래 내용\n", encoding="utf-8")
        (self.tmp / "other.md").write_text("다른 파일\n", encoding="utf-8")
        self.port = free_port()
        self.proc = subprocess.Popen([sys.executable, str(SERVER), "--port", str(self.port), "--bind", "127.0.0.1",
                                      str(self.doc)], stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.addCleanup(self.proc.stdout.close)
        self.addCleanup(self.proc.wait)
        self.addCleanup(self.proc.kill)
        line = self.proc.stdout.readline()
        self.assertTrue(line.startswith("READY "), line)
        self.slug = line.split()[1]

    def req(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=body, method=method,
                                   headers=headers or {})
        try:
            with urllib.request.urlopen(r, timeout=5) as resp:
                return resp.status, resp.read().decode("utf-8"), resp.headers
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read().decode("utf-8"), e.headers

    def base(self) -> str:
        status, _, headers = self.req("GET", f"/{self.slug}/doc.md?raw=1")
        self.assertEqual(status, 200)
        return headers["X-Mtime"]

    def put(self, body: str, base: str, path: str | None = None, marker: bool = True):
        h = {"X-Base-Mtime": base, "Content-Type": "text/markdown; charset=utf-8"}
        if marker:
            h["X-Web-Show"] = "1"
        return self.req("PUT", path or f"/{self.slug}/doc.md", body.encode("utf-8"), h)

    def test_save_with_current_mtime_writes_file(self) -> None:
        status, new, _ = self.put("# 제목\n\n고친 내용\n", self.base())
        self.assertEqual(status, 200, new)
        self.assertEqual(self.doc.read_text(encoding="utf-8"), "# 제목\n\n고친 내용\n")
        self.assertEqual(new, str(os.stat(self.doc).st_mtime_ns))

    def test_stale_mtime_is_rejected_without_writing(self) -> None:
        base = self.base()
        time.sleep(0.05)
        self.doc.write_text("# 제목\n\nnvim 이 고친 내용\n", encoding="utf-8")  # 불러온 뒤 바깥에서 바뀜
        status, cur, _ = self.put("웹에서 고친 내용\n", base)
        self.assertEqual(status, 409)
        self.assertEqual(self.doc.read_text(encoding="utf-8"), "# 제목\n\nnvim 이 고친 내용\n")
        self.assertEqual(cur, str(os.stat(self.doc).st_mtime_ns))
        status, _, _ = self.put("웹에서 고친 내용\n", "force")  # 사용자가 덮어쓰기를 고른 경우
        self.assertEqual(status, 200)
        self.assertEqual(self.doc.read_text(encoding="utf-8"), "웹에서 고친 내용\n")

    def test_unregistered_paths_are_rejected(self) -> None:
        base = self.base()
        for path in (f"/{self.slug}/other.md", "/nope/doc.md", f"/{self.slug}/../doc.md", f"/{self.slug}/sub/doc.md"):
            status, _, _ = self.put("x\n", base, path=path)
            self.assertEqual(status, 403, path)
        self.assertEqual((self.tmp / "other.md").read_text(encoding="utf-8"), "다른 파일\n")
        self.assertEqual(self.doc.read_text(encoding="utf-8"), "# 제목\n\n원래 내용\n")

    def test_missing_marker_header_is_rejected(self) -> None:
        status, _, _ = self.put("x\n", self.base(), marker=False)
        self.assertEqual(status, 403)
        self.assertEqual(self.doc.read_text(encoding="utf-8"), "# 제목\n\n원래 내용\n")

    def test_page_has_edit_controls(self) -> None:
        status, page, _ = self.req("GET", f"/{self.slug}/")
        self.assertEqual(status, 200)
        for needle in ('id="ws-toggle"', 'id="ws-text"', "'X-Web-Show': '1'", "X-Base-Mtime"):
            self.assertIn(needle, page)


if __name__ == "__main__":
    unittest.main()
