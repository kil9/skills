#!/usr/bin/env python3
"""web-show 문서 서버.

등록한 파일을 /<slug>/ 로 서빙한다. md 는 브라우저 쪽에서 GFM·코드 하이라이트·mermaid 로
렌더링하고 mtime 폴링으로 새로고침 없이 갱신한다. 그 밖의 파일(html·이미지·pdf …)은 원본
그대로 준다. 등록한 파일의 디렉터리가 그 slug 의 루트라 상대 경로 자산(이미지·css)도 열린다.

  python3 server.py --port 18080 --state-dir DIR FILE [FILE ...]

등록 추가는 같은 머신에서만: POST /__register  (body = 절대경로 한 줄)
등록 목록도 같은 머신에서만: GET /__list → [{"slug", "path", "t"(등록 epoch 초)}] (Herdr 앱 F5 가 쓴다)

md 는 화면에서 고쳐 저장할 수 있다: PUT /<slug>/<등록한 파일명>  (헤더 X-Web-Show: 1, X-Base-Mtime: 불러온 때의
mtime_ns). 등록한 파일 자체만 쓴다 — 같은 디렉터리의 다른 파일·자산은 읽기만 된다. 불러온 뒤 파일이 바깥(nvim 등)
에서 바뀌었으면 409 와 현재 mtime 을 돌려주고 쓰지 않는다. 사설망 한정 서버라 토큰은 없고, 커스텀 헤더를
요구해 다른 사이트의 페이지가 사용자 브라우저를 빌려 쓰지 못하게 한다(CORS preflight 에 답하지 않는다).
"""
import argparse
import html
import subprocess
import time
import urllib.request
import json
import mimetypes
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit, parse_qs

MD_EXT = {".md", ".markdown", ".mdx"}
LOCK = threading.Lock()
REGISTRY = {}  # slug -> {"root": dir, "entry": filename, "t": 등록 시각}

# 이슈·PR 본문의 그림 저장소(GHE raw URL) 그림은 미리보기 페이지에서 안 보인다. 페이지가 다른
# 사이트라 브라우저가 GHE 로그인 쿠키를 싣지 않아 로그인 화면으로 넘어가기 때문이다. 그래서 페이지가
# 그 URL 을 /__image-store/<ref>/<path> 로 바꾸고 서버가 gh 토큰으로 받아 준다. 0.0.0.0 에 열린
# 서버라 다른 저장소로 넓히면 그 토큰이 읽는 private 저장소를 누구나 받아 갈 수 있다 — 조직 전체가
# 읽는 그림 저장소 하나만 연다.
# 저장소는 공개 repo 에 적지 않고 설정으로 받는다: $WEB_SHOW_IMAGE_STORE 또는 ~/.claude/web-show-image-store.txt
# 의 한 줄 `<GHE 호스트>/<owner>/<repo>`. 없으면 변환하지 않는다.
IMAGE_STORE_CONF = os.path.join(os.path.expanduser("~"), ".claude", "web-show-image-store.txt")


def load_image_store():
    value = os.environ.get("WEB_SHOW_IMAGE_STORE", "").strip()
    if not value:
        try:
            with open(IMAGE_STORE_CONF, encoding="utf-8") as f:
                value = f.read().strip()
        except OSError:
            value = ""
    parts = value.strip("/").split("/")
    if len(parts) != 3 or not all(parts):
        return None, None
    return parts[0], f"{parts[1]}/{parts[2]}"


GHE, IMAGE_STORE = load_image_store()
IMAGE_PREFIX = f"https://{GHE}/{IMAGE_STORE}/raw/" if GHE else None
IMAGE_CACHE = {}  # "<ref>/<path>" -> (bytes, ctype)

PAGE = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/github-markdown-css/5.5.1/github-markdown.min.css">
<link rel="stylesheet" media="(prefers-color-scheme: light)" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css">
<link rel="stylesheet" media="(prefers-color-scheme: dark)" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
<style>
  body {{ margin: 0; background: #fff; }}
  @media (prefers-color-scheme: dark) {{ body {{ background: #0d1117; }} }}
  .markdown-body {{ box-sizing: border-box; max-width: 980px; margin: 0 auto; padding: 32px 16px 64px; }}
  #ws-status {{ position: fixed; top: 6px; right: 10px; font: 12px system-ui; opacity: .5; }}
  #ws-bar {{ position: fixed; top: 4px; left: 10px; display: flex; gap: 6px; align-items: center; font: 12px system-ui; z-index: 2; }}
  #ws-bar button {{ font: 12px system-ui; padding: 2px 10px; cursor: pointer; }}
  #ws-note {{ color: #b35900; }}
  #ws-edit {{ display: none; box-sizing: border-box; width: 100%; max-width: 980px; margin: 0 auto; padding: 36px 16px 16px; }}
  #ws-edit textarea {{ box-sizing: border-box; width: 100%; height: calc(100vh - 60px); font: 14px/1.5 ui-monospace, Consolas, monospace;
    padding: 12px; border: 1px solid #888; border-radius: 6px; background: transparent; color: inherit; }}
  @media (prefers-color-scheme: dark) {{ #ws-edit {{ color: #e6edf3; }} #ws-note {{ color: #f0a050; }} }}
</style></head>
<body><div id="ws-status"></div>
<div id="ws-bar"><button id="ws-toggle" type="button">편집</button><button id="ws-save" type="button" hidden>저장</button>
<button id="ws-force" type="button" hidden>내 글로 덮어쓰기</button><span id="ws-note"></span></div>
<div id="ws-edit"><textarea id="ws-text" spellcheck="false"></textarea></div>
<article id="doc" class="markdown-body">불러오는 중…</article>
<script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js"></script>
<script>
const SRC = {src};
const IMAGE_PREFIX = {image_prefix};
const dark = matchMedia('(prefers-color-scheme: dark)').matches;
mermaid.initialize({{ startOnLoad: false, theme: dark ? 'dark' : 'default' }});
let last = null, n = 0, editing = false, base = null, rawText = '';
const $ = id => document.getElementById(id);
async function render() {{
  const r = await fetch(SRC + '?raw=1', {{ cache: 'no-store' }});
  const text = await r.text();
  rawText = text; base = r.headers.get('X-Mtime');
  const y = scrollY;
  const doc = document.getElementById('doc');
  doc.innerHTML = marked.parse(text, {{ gfm: true }});
  doc.querySelectorAll('img').forEach(el => {{
    const src = el.getAttribute('src') || '';
    if (IMAGE_PREFIX && src.startsWith(IMAGE_PREFIX)) el.src = '/__image-store/' + src.slice(IMAGE_PREFIX.length);
  }});
  doc.querySelectorAll('pre code').forEach(el => {{
    if (el.classList.contains('language-mermaid')) {{
      const d = document.createElement('div');
      d.className = 'mermaid'; d.textContent = el.textContent;
      el.parentElement.replaceWith(d);
    }} else hljs.highlightElement(el);
  }});
  try {{ await mermaid.run({{ querySelector: '.mermaid' }}); }} catch (e) {{ console.error(e); }}
  scrollTo(0, y);
  const h = doc.querySelector('h1');
  if (h) document.title = h.textContent;
}}
function setEditing(on) {{
  editing = on;
  $('ws-edit').style.display = on ? 'block' : 'none';
  $('doc').style.display = on ? 'none' : '';
  $('ws-toggle').textContent = on ? '보기' : '편집';
  $('ws-save').hidden = !on; $('ws-force').hidden = true; $('ws-note').textContent = '';
  if (on) {{ $('ws-text').value = rawText; $('ws-text').dataset.base = base; $('ws-text').focus(); }}
}}
async function save(force) {{
  const r = await fetch(SRC, {{ method: 'PUT', body: $('ws-text').value,
    headers: {{ 'X-Web-Show': '1', 'X-Base-Mtime': force ? 'force' : $('ws-text').dataset.base,
               'Content-Type': 'text/markdown; charset=utf-8' }} }});
  if (r.status === 409) {{
    // 바깥에서 바뀌었다 — 내 글은 textarea 에 그대로 두고 고르게 한다. 조용히 덮지 않는다.
    $('ws-note').textContent = '파일이 바깥에서 바뀌었다(nvim 등). 덮어쓰면 그쪽 변경이 사라진다';
    $('ws-force').hidden = false; return;
  }}
  if (!r.ok) {{ $('ws-note').textContent = '저장 실패: ' + r.status + ' ' + (await r.text()); return; }}
  last = null; setEditing(false);
}}
$('ws-toggle').onclick = () => setEditing(!editing);
$('ws-save').onclick = () => save(false);
$('ws-force').onclick = () => save(true);
addEventListener('keydown', e => {{
  if (editing && (e.ctrlKey || e.metaKey) && e.key === 's') {{ e.preventDefault(); save(false); }}
}});
async function poll() {{
  try {{
    const r = await fetch(SRC + '?mtime=1', {{ cache: 'no-store' }});
    const m = await r.text();
    if (m !== last && editing) {{
      // 편집 중에는 다시 그리지 않는다(textarea 를 덮지 않는다). 바뀐 것만 알린다.
      if (m !== $('ws-text').dataset.base && $('ws-force').hidden) $('ws-note').textContent = '파일이 바깥에서 바뀌었다 — 저장하면 확인한다';
    }} else if (m !== last) {{ last = m; await render();
      document.getElementById('ws-status').textContent = n++ ? '갱신 ' + new Date().toLocaleTimeString() : ''; }}
  }} catch (e) {{ document.getElementById('ws-status').textContent = '서버 연결 끊김'; }}
  setTimeout(poll, 1000);
}}
poll();
</script></body></html>
"""


def slugify(name):
    s = re.sub(r"[^0-9A-Za-z가-힣._-]+", "-", os.path.splitext(name)[0]).strip("-") or "doc"
    return s[:60]


def register(path):
    path = os.path.realpath(path)
    if not os.path.isfile(path):
        raise FileNotFoundError(path)
    root, entry = os.path.split(path)
    with LOCK:
        for slug, e in REGISTRY.items():
            if e["root"] == root and e["entry"] == entry:
                e["t"] = time.time()  # 다시 등록하면 가장 최근 것으로 친다
                return slug
        base = slug = slugify(entry)
        i = 2
        while slug in REGISTRY:
            slug = f"{base}-{i}"
            i += 1
        REGISTRY[slug] = {"root": root, "entry": entry, "t": time.time()}
        return slug


class Handler(BaseHTTPRequestHandler):
    server_version = "web-show"

    def log_message(self, fmt, *args):
        pass

    def send(self, code, body, ctype="text/plain; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "_mtime", None):
            self.send_header("X-Mtime", self._mtime)  # 편집 화면이 저장 때 X-Base-Mtime 으로 돌려보낸다
            self._mtime = None
        self.end_headers()
        self.wfile.write(body)

    def do_PUT(self):
        """등록한 md 파일 자체를 화면에서 고친 내용으로 바꾼다(모듈 docstring 참고)."""
        if self.headers.get("X-Web-Show") != "1":
            return self.send(403, "X-Web-Show 헤더가 없다\n")
        parts = [unquote(p) for p in urlsplit(self.path).path.split("/") if p]
        with LOCK:
            e = REGISTRY.get(parts[0]) if parts else None
        if not e or parts[1:] not in ([], [e["entry"]]):
            return self.send(403, "등록한 파일만 저장할 수 있다\n")
        target = os.path.join(e["root"], e["entry"])
        if os.path.splitext(target)[1].lower() not in MD_EXT or not os.path.isfile(target):
            return self.send(403, "등록한 md 파일만 저장할 수 있다\n")
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        try:
            body.decode("utf-8")
        except UnicodeDecodeError:
            return self.send(400, "UTF-8 이 아니다\n")
        base = self.headers.get("X-Base-Mtime") or ""
        with LOCK:
            cur = str(os.stat(target).st_mtime_ns)
            if base not in ("force", cur):
                return self.send(409, cur)
            # 교체(os.replace)하지 않고 그 파일에 그대로 쓴다 — 심링크·권한·inode 를 지켜 nvim 이 같은 파일로 본다.
            with open(target, "wb") as f:
                f.write(body)
            new = str(os.stat(target).st_mtime_ns)
        self.send(200, new)

    def do_POST(self):
        if self.path != "/__register" or self.client_address[0] not in ("127.0.0.1", "::1"):
            return self.send(403, "forbidden\n")
        length = int(self.headers.get("Content-Length") or 0)
        path = self.rfile.read(length).decode().strip()
        try:
            slug = register(path)
        except FileNotFoundError:
            return self.send(404, f"not a file: {path}\n")
        self.send(200, slug + "\n")

    def do_GET(self):
        url = urlsplit(self.path)
        q = parse_qs(url.query)
        parts = [unquote(p) for p in url.path.split("/") if p]
        if not parts:
            return self.index()
        if parts == ["__list"]:
            if self.client_address[0] not in ("127.0.0.1", "::1"):
                return self.send(403, "forbidden\n")
            with LOCK:
                rows = [{"slug": s, "path": os.path.join(e["root"], e["entry"]), "t": e["t"]} for s, e in REGISTRY.items()]
            return self.send(200, json.dumps(rows, ensure_ascii=False), "application/json; charset=utf-8")
        if parts[0] == "__image-store" and len(parts) >= 3:
            return self.image_store(parts[1], "/".join(parts[2:]))
        with LOCK:
            e = REGISTRY.get(parts[0])
        if not e:
            return self.send(404, "등록되지 않은 문서\n")
        if len(parts) == 1 and not url.path.endswith("/"):
            self.send_response(301)
            self.send_header("Location", f"/{parts[0]}/")
            self.end_headers()
            return
        rel = "/".join(parts[1:]) or e["entry"]
        target = os.path.realpath(os.path.join(e["root"], rel))
        if not (target == e["root"] or target.startswith(e["root"] + os.sep)):
            return self.send(403, "forbidden\n")
        if not os.path.isfile(target):
            return self.send(404, "없는 파일\n")
        if "mtime" in q:
            return self.send(200, str(os.stat(target).st_mtime_ns))
        is_md = os.path.splitext(target)[1].lower() in MD_EXT
        if is_md and "raw" not in q:
            src = "/" + parts[0] + "/" + "/".join(parts[1:]) if len(parts) > 1 else f"/{parts[0]}/{e['entry']}"
            page = PAGE.format(title=html.escape(os.path.basename(target)), src=json.dumps(src),
                               image_prefix=json.dumps(IMAGE_PREFIX))
            return self.send(200, page, "text/html; charset=utf-8")
        with open(target, "rb") as f:
            data = f.read()
        if is_md:
            self._mtime = str(os.stat(target).st_mtime_ns)
        ctype = "text/markdown; charset=utf-8" if is_md else (mimetypes.guess_type(target)[0] or "application/octet-stream")
        if ctype.startswith("text/") and "charset" not in ctype:
            ctype += "; charset=utf-8"
        self.send(200, data, ctype)

    def image_store(self, ref, path):
        if not GHE:
            return self.send(404, "그림 저장소를 설정하지 않았다(WEB_SHOW_IMAGE_STORE)\n")
        ctype = mimetypes.guess_type(path)[0] or ""
        if not ctype.startswith("image/") or ".." in path.split("/"):
            return self.send(403, "image-store 의 그림만 받는다\n")
        key = f"{ref}/{path}"
        if key not in IMAGE_CACHE:
            try:
                token = subprocess.run(["gh", "auth", "token", "--hostname", GHE], capture_output=True,
                                       text=True, timeout=5, check=True).stdout.strip()
                req = urllib.request.Request(
                    f"https://{GHE}/api/v3/repos/{IMAGE_STORE}/contents/{urllib.request.quote(path)}"
                    f"?ref={urllib.request.quote(ref)}",
                    headers={"Authorization": f"token {token}", "Accept": "application/vnd.github.raw"})
                with urllib.request.urlopen(req, timeout=10) as r:
                    IMAGE_CACHE[key] = (r.read(), ctype)
            except Exception as ex:  # noqa: BLE001 — 그림 하나 실패는 깨진 그림으로 보이면 충분하다
                return self.send(502, f"image-store 에서 못 받았다: {ex}\n")
        data, ctype = IMAGE_CACHE[key]
        self.send(200, data, ctype)

    def index(self):
        with LOCK:
            items = sorted(REGISTRY.items())
        rows = "".join(
            f'<li><a href="/{html.escape(s)}/">{html.escape(e["entry"])}</a> '
            f'<small>{html.escape(e["root"])}</small></li>' for s, e in items)
        self.send(200, f'<!doctype html><meta charset="utf-8"><meta name="viewport" '
                       f'content="width=device-width, initial-scale=1"><title>web-show</title>'
                       f'<body style="font:15px system-ui;padding:16px"><ul>{rows}</ul>',
                  "text/html; charset=utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--bind", default="0.0.0.0")
    ap.add_argument("files", nargs="*")
    a = ap.parse_args()
    slugs = [register(f) for f in a.files]
    srv = ThreadingHTTPServer((a.bind, a.port), Handler)
    print("READY " + " ".join(slugs), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
