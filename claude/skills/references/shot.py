#!/usr/bin/env -S uv run --quiet --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["playwright"]
# ///
"""URL 을 폭 x 테마 조합으로 찍고 가로 넘침·콘솔 오류를 알려 준다.

사용: shot.py URL [-o 폴더] [--widths 1440,390] [--themes light,dark] [--theme-key KEY] [--first-screen]

종료 코드: 0 캡처함(넘침·오류가 있어도) · 1 실행·접속 실패 · 2 인자 오류 · 3 브라우저 없음

상호작용이나 로그인이 필요한 캡처는 자체 스크립트에서 `from shot import find_browser` 로 가져다 쓴다.
"""

from __future__ import annotations

import argparse
import os
import sys
import tempfile
from pathlib import Path

INSTALL_COMMAND = "uvx playwright install chromium"

# 같은 빌드라도 playwright 판과 OS·CPU 에 따라 폴더 이름이 다르다.
BROWSER_LAYOUTS = (
    ("chromium", (
        "chrome-linux*/chrome",
        "chrome-mac*/Chromium.app/Contents/MacOS/Chromium",
        "chrome-mac*/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-win*/chrome.exe",
    )),
    ("chromium_headless_shell", (
        "chrome-headless-shell-*/chrome-headless-shell",
        "chrome-headless-shell-*/chrome-headless-shell.exe",
        "chrome-linux*/headless_shell",
    )),
)

OVERFLOW_JS = """() => {
  const root = document.documentElement;
  const width = root.clientWidth;
  const over = root.scrollWidth - width;
  if (over <= 0) return {over: 0, elements: []};
  const elements = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.getBoundingClientRect().right <= width + 0.5) continue;
    const parent = el.parentElement;
    if (parent !== document.body && parent.getBoundingClientRect().right > width + 0.5) continue;
    const cls = [...el.classList].slice(0, 2).map(c => '.' + c).join('');
    elements.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls);
    if (elements.length === 3) break;
  }
  return {over, elements};
}"""


class BrowserNotFound(Exception):
    pass


def browsers_root() -> Path:
    """playwright 가 브라우저를 두는 폴더."""
    override = os.environ.get("PLAYWRIGHT_BROWSERS_PATH")
    # "0" 은 playwright 패키지 안에 설치한다는 뜻이라 경로가 아니다.
    if override and override != "0":
        return Path(override)
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Caches"
    else:
        base = os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache"
    return Path(base) / "ms-playwright"


def find_browser() -> Path:
    """깔린 Chromium 가운데 가장 새 빌드의 실행 파일. 없으면 BrowserNotFound.

    playwright 는 자기 판과 짝인 빌드만 찾으므로 launch(executable_path=...) 에 이 값을 넘긴다.
    """
    root = browsers_root()
    for name, patterns in BROWSER_LAYOUTS:
        builds = [p for p in root.glob(f"{name}-*") if p.name.rpartition("-")[2].isdigit()]
        for build in sorted(builds, key=lambda p: int(p.name.rpartition("-")[2]), reverse=True):
            for pattern in patterns:
                for executable in sorted(build.glob(pattern)):
                    if executable.is_file():
                        return executable
    raise BrowserNotFound(f"깔린 Chromium 이 없다({root}). 설치: {INSTALL_COMMAND}")


def capture(browser, url: str, width: int, theme: str, out: Path, theme_key: str | None, first_screen: bool):
    from playwright.sync_api import TimeoutError as PlaywrightTimeout

    # 열린 페이지에서 테마를 바꾸면 transition 중간이 찍히므로 처음부터 그 테마로 연다.
    context = browser.new_context(
        viewport={"width": width, "height": 900 if width >= 768 else 844},
        device_scale_factor=2,
        color_scheme=theme,
    )
    try:
        if theme_key:
            context.add_init_script(f"localStorage.setItem({theme_key!r}, {theme!r})")
        page = context.new_page()
        errors: list[str] = []

        def on_console(message):
            if message.type == "error":
                source = message.location.get("url") or ""
                errors.append(f"{message.text} ({source})" if source else message.text)

        page.on("console", on_console)
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(url, wait_until="load")
        try:
            # 폴링·SSE 화면은 networkidle 에 닿지 않는다.
            page.wait_for_load_state("networkidle", timeout=5000)
        except PlaywrightTimeout:
            pass
        page.evaluate("() => document.fonts.ready.then(() => true)")
        page.wait_for_timeout(500)
        # 마우스가 버튼 위에 남으면 hover 색이 찍힌다.
        page.mouse.move(0, 0)

        files = []
        if first_screen:
            files.append(out / f"{width}-{theme}-first.png")
            page.screenshot(path=files[-1])
        files.append(out / f"{width}-{theme}.png")
        page.screenshot(path=files[-1], full_page=True)
        return {
            "status": response.status if response else None,
            "files": files,
            "overflow": page.evaluate(OVERFLOW_JS),
            "errors": list(dict.fromkeys(errors)),
        }
    finally:
        context.close()


def report(width: int, theme: str, result: dict) -> None:
    status = f" HTTP {result['status']}" if result["status"] else ""
    print(f"[{width} {theme}]{status}")
    for file in result["files"]:
        print(f"  파일: {file}")
    overflow = result["overflow"]
    if overflow["over"]:
        where = f" ({', '.join(overflow['elements'])})" if overflow["elements"] else ""
        print(f"  가로 넘침: {overflow['over']}px{where}")
    else:
        print("  가로 넘침: 없음")
    print(f"  콘솔 오류: {len(result['errors']) or '없음'}")
    for error in result["errors"]:
        print(f"    - {error}")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    def widths(value: str) -> list[int]:
        result = [int(v) for v in value.split(",")]
        if any(v <= 0 for v in result):
            raise ValueError(value)
        return result

    def themes(value: str) -> list[str]:
        result = value.split(",")
        if any(v not in ("light", "dark") for v in result):
            raise argparse.ArgumentTypeError(f"light, dark 만 된다: {value}")
        return result

    parser = argparse.ArgumentParser(description="URL 을 폭 x 테마 조합으로 찍는다.")
    parser.add_argument("url")
    parser.add_argument("-o", "--out", type=Path, help="출력 폴더(기본: 새 임시 폴더)")
    parser.add_argument("--widths", type=widths, default=[1440, 390], help="기본 1440,390")
    parser.add_argument("--themes", type=themes, default=["light", "dark"], help="기본 light,dark")
    parser.add_argument("--theme-key", help="테마를 localStorage 에 저장하는 화면이면 그 키")
    parser.add_argument("--first-screen", action="store_true", help="전체 페이지에 더해 첫 화면도 찍는다")
    return parser.parse_args(argv)


def main() -> int:
    args = parse_args()
    try:
        executable = find_browser()
    except BrowserNotFound as error:
        print(error, file=sys.stderr)
        return 3

    from playwright.sync_api import Error as PlaywrightError
    from playwright.sync_api import sync_playwright

    out = (args.out or Path(tempfile.mkdtemp(prefix="shot-"))).resolve()
    out.mkdir(parents=True, exist_ok=True)
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=str(executable))
            for width in args.widths:
                for theme in args.themes:
                    result = capture(browser, args.url, width, theme, out, args.theme_key, args.first_screen)
                    report(width, theme, result)
            browser.close()
    except PlaywrightError as error:
        print(f"캡처 실패({executable}): {error.message.splitlines()[0]}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
