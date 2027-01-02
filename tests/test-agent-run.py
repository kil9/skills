#!/usr/bin/env python3
"""agent-run.py 의 기록과 결과 판정(네트워크 불필요)."""
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "claude/skills/references/agent-run.py"


class AgentRun(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "AGENT_"))}
        self.env["AGENT_RUNS_DIR"] = str(self.dir / "runs")
        subprocess.run(["git", "init", "-q", str(self.dir / "repo")], check=True)

    def tearDown(self):
        self.tmp.cleanup()

    def run_it(self, *args, **kw):
        return subprocess.run([sys.executable, str(SCRIPT), *args], env={**self.env, **kw.pop("env", {})},
                              cwd=self.dir / "repo", capture_output=True, text=True, **kw)

    def records(self):
        return [json.loads(f.read_text()) for f in sorted((self.dir / "runs").glob("*.json"))]

    def exec_(self, script, tool="codex", **kw):
        for f in (self.dir / "runs").glob("*.json"):
            f.unlink()
        r = self.run_it("exec", "7", "--tool", tool, "--log", str(self.dir / "o"), "--", *kw.pop("pre", []),
                        "sh", "-c", script, **kw)
        return r, self.records()[0]

    def test_exec_judges_result(self):
        cases = [
            ("echo ok", 0, "done"),
            ("echo '결정 필요: 색을 무엇으로 할까'", 0, "decision"),
            ("echo '결정 필요: 없음'", 0, "done"),
            ("echo '결정 필요 사항은 없습니다.'", 0, "done"),
            ("printf '## 남은 일과 결정 필요\\n남은 일은 머지입니다. 결정이 필요한 것은 없습니다.'", 0, "done"),
            ("printf '**결정 필요**\\n- 색을 무엇으로 할까?'", 0, "decision"),
            ("echo bad; exit 3", 3, "failed"),
            ("echo 'RESOURCE_EXHAUSTED 를 다루는 코드를 고쳤다'", 0, "done"),
            ("""echo 'AGY_ERROR: {"status":"RESOURCE_EXHAUSTED"}'; echo '{"status":"ERROR","response":"x"}'""", 0, "limit"),
            ("""echo '{"is_error":true,"result":"You have hit your 5-hour limit"}'; exit 1""", 1, "limit"),
            ("""echo '{"is_error":false,"result":"끝"}'""", 0, "done"),
            ("kill -TERM $$", 143, "stopped"),
        ]
        for script, code, want in cases:
            with self.subTest(script):
                r, rec = self.exec_(script)
                self.assertEqual((r.returncode, rec["result"]), (code, want))
                self.assertEqual(rec["tasks"], ["TASK-7"])
                self.assertEqual(rec["repo"], str(self.dir / "repo"))

    def test_exec_passes_stdin_and_reads_account(self):
        _, rec = self.exec_("cat", tool="claude", input="지시", pre=["env", "CLAUDE_CONFIG_DIR=/x/other"])
        self.assertEqual((rec["report"], rec["account"]), ("지시", "other"))

    def test_exec_runs_without_record_dir(self):
        (self.dir / "file").write_text("")
        r = self.run_it("exec", "1", "--tool", "agy", "--log", str(self.dir / "o"), "--", "sh", "-c", "echo hi",
                        env={"AGENT_RUNS_DIR": str(self.dir / "file/x")})
        self.assertEqual(r.returncode, 0)
        self.assertEqual((self.dir / "o").read_text(), "hi\n")

    def test_killed_exec_is_stopped(self):
        p = subprocess.Popen([sys.executable, str(SCRIPT), "exec", "1", "--tool", "agy", "--log", str(self.dir / "o"),
                              "--", "sleep", "30"], env=self.env, cwd=self.dir / "repo", stdout=subprocess.DEVNULL)
        for _ in range(100):
            if (self.dir / "o").exists():
                break
            time.sleep(0.05)
        time.sleep(0.2)
        self.assertIsNone(self.records()[0]["ended"])
        p.send_signal(signal.SIGTERM)
        p.wait(10)
        self.assertEqual(self.records()[0]["result"], "stopped")

    def test_start_end_reopen(self):
        self.run_it("start", "3", "TASK-4", "--tool", "agent", "--model", "opus", "--agent-id", "a1")
        self.assertEqual(self.run_it("end", "4", "decision", "--note", "색").returncode, 0)
        self.assertEqual(self.records()[0]["result"], "decision")
        self.run_it("start", "3", "--tool", "agent", "--agent-id", "a1")
        recs = self.records()
        self.assertEqual((len(recs), recs[0]["ended"], recs[0]["model"]), (1, None, "opus"))
        self.assertEqual(self.run_it("end", "a1", "done").returncode, 0)
        self.assertEqual(self.run_it("end", "99", "done").returncode, 1)


if __name__ == "__main__":
    unittest.main()
