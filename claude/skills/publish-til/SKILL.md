---
description: (사외용) 준비된 정적 콘텐츠를 공개 GitHub `kil9/til` 에 새 페이지로 추가·push 해 GitHub Pages 로 배포한다. "TIL 올려줘 / 이거 공개 페이지로" 라고 할 때. 사내는 /publish-naver 다.
allowed_tools: [Bash, Read, Edit, Write, Glob, Grep, AskUserQuestion, WebFetch]
---

호출: `/publish-til [<slug>]`

인자가 kebab-case 슬러그면 새 페이지명으로 쓴다. 인자가 없거나 슬러그 형식이 아니면(주제 설명문 등) §1 대로 스스로 정하고, 설명문은 글감으로도 쓴다. 페이지는 날짜 아티클이면 `<현재연도>/<slug>/`, 화자 소개·아카이브 같은 비-날짜 상설 페이지면 `p/<slug>/` 에 놓인다(TASK-40 재편, t/ 래퍼 제거). 이 스킬의 기본 대상은 날짜 아티클이다.

---

## 사전 지식 (저장소 사실)

- 저장소 경로: 기본 `~/work/kil9/til`. 무인 워처처럼 격리 클론을 쓰는 호출은 `TIL_PUBLISH_REPO`의 절대경로가 우선한다. origin = github.com 의 `kil9/til` — **PUBLIC 저장소**다. push 하는 순간 전부 공개되며, 되돌려도 히스토리에 남는다.
- 기본 브랜치: `main`. 단일 브랜치.
- 호스팅: GitHub Pages 가 `main` 브랜치 루트를 그대로 서빙한다(별도 빌드 없음). **push 만으로 몇십 초 뒤 자동 반영** — 명시적 deploy 단계가 없다.
- URL: 아티클 `https://kil9.github.io/til/<YYYY>/<slug>/`, 지원 페이지 `https://kil9.github.io/til/p/<slug>/` (루트 갤러리: `https://kil9.github.io/til/`). 구 평면 URL(`/til/<slug>/`)은 `404.html` 리다이렉트 맵이 새 경로로 넘긴다.
- 배치: 날짜 아티클은 `<현재연도>/<slug>/`, 비-날짜 상설 페이지는 `p/<slug>/`. 루트에는 `<연도>/`·`p/`·`backlog/` 와 루트 파일만 둔다(TASK-40).
- 슬러그 명명: 자유 슬러그(kebab-case: 소문자·숫자·하이픈). `<연도>/` 로 이미 시간 분리되므로 슬러그에 `2026-` 연도 접두사를 새로 붙이지 않는다. 슬러그·경로는 URL 에 영구히 박힌다.
- **상세 런북은 저장소의 `AGENTS.md`(퍼블리시 런북 섹션)가 정본이다.** 콘텐츠 재조립(claude.ai artifact 의 프레임 런타임 제거, standalone 골격)·갤러리 카드 형식(`data-date`/`data-topic`, `Published · N` 카운트)·README 표 형식은 그쪽을 따른다. 이 스킬과 런북이 어긋나면 저장소 AGENTS.md 가 우선.

---

## 0. 프리플라이트 (Bash 호출 1회)

이 스킬 디렉터리의 `til-preflight.sh` 를 실행한다. 경로·origin(`kil9/til`; 구명 `kil9/docs`
리다이렉트면 set-url 자동 갱신)·`main` 브랜치·clean tree 를 일괄 검증하고, 슬러그를 인자로 주면
형식·충돌 검사까지 수행한다. 개별 git 명령으로 따로 확인하지 않는다.

```
bash ~/.claude/skills/publish-til/til-preflight.sh [<slug>]
```

- exit 1: 전제 불충족 — 출력을 근거로 중단한다(경로 없음이면 사용자에게 클론 위치를 묻는다).
- exit 3: 슬러그 경로(`<연도>/<slug>/`·`p/<slug>/`·구 루트 중 하나) 이미 존재 — 덮어쓰기 금지 원칙대로 사용자에게 물은 뒤에만 진행한다.
- 통과 후 `cd "${TIL_PUBLISH_REPO:-$HOME/work/kil9/til}"` 하고, 그 저장소의 `AGENTS.md` 퍼블리시 런북을 읽어 둔다(이후 단계의 정본). `TIL_PUBLISH_REPO`가 있으면 작업·커밋·push 전부 그 클론 안에서 수행하고 기본 클론으로 돌아가지 않는다.

---

## 1. 슬러그 결정 (묻지 않는다)

- 인자가 kebab-case(소문자·숫자·하이픈) 슬러그면 그대로 쓴다.
- 인자가 없거나 슬러그 형식이 아니면(주제 설명문 등) **콘텐츠 주제를 파악해 kebab-case 슬러그를 스스로 정한다** — 후보를 물어보지 않는다. 인자가 주제 설명문이면 그 문장 자체를 콘텐츠 요구사항(글감)으로 삼는다. `<연도>/` 가 시간을 분리하므로 연도 접두사는 붙이지 않는다.
- 충돌 검사는 그대로다. §0 프리플라이트에 슬러그를 넘겼으면 끝났고, 스스로 정한 슬러그는 `til-preflight.sh <slug>` 재실행으로 확인한다. **exit 3(이미 존재)일 때만** 사용자에게 묻는다 — 다른 슬러그로 갈지, 덮어쓸지. 덮어쓰기는 명시적으로 원할 때만 진행한다.
- 정한 슬러그는 §7 최종 보고에서 알린다.

---

## 2. 콘텐츠 소스 확보

`AskUserQuestion` 으로 어떤 콘텐츠를 publish 할지 묻는다. 옵션은 다음 형태로 제시하되, Other 로 자유 입력을 허용한다.

- 단일 HTML 파일을 `index.html` 로 배치 (예: `/tmp/draft.html`)
- claude.ai artifact URL — `WebFetch` 로 가져와 저장소 런북대로 프레임 런타임 제거·standalone 재조립 (`curl` 은 SPA 셸/403 이라 쓰지 않는다)
- 디렉터리 전체를 그대로 복사 (안에 `index.html` 필수)
- 빈 템플릿만 생성하고 사용자가 이후 직접 채움

### 2-1. 보안 사전 점검 (public — 사내용보다 엄격)

게시 전에 다음 패턴을 grep 으로 점검한다. 하나라도 발견되면 해당 라인을 보여 주고 `AskUserQuestion` 으로 진행 여부를 묻는다. 사용자가 명시적으로 OK 하면 계속, 아니면 중단한다.

- `(?i)token|secret|password|api[_-]?key|bearer\s+[A-Za-z0-9]`
- **직장·내부 흔적 전부**: 회사 내부 도메인(비 github.com git 호스트 등 — 머신 로컬 `~/.claude/private-domains.txt` 가 있으면 그 패턴도 함께 grep), 내부 저장소·이슈 참조(GHE 링크, `repo#issue` 표기), 내부 호스트명, 사설 IP.
- `mailto:`·이메일 주소·개인 식별정보.
- 외부 리소스 의존(CDN `script`/`link`/`img src="http…"`) — 자체 완결 원칙 위반이므로 인라인 또는 `data:` URI 로 교체하거나 사용자 확인.
- 저작권·초상권이 걸린 콘텐츠(방송 캡처·팬아트 등)는 공개 게시 전 사용자 확인을 받는다.
  예외: 제품 소개 글에 출처를 밝혀 넣는 제조사 공식 제품 사진은 묻지 않는다 — 오히려 기본으로 넣는다(저장소 AGENTS.md §2-1).

---

## 2-2. 시각 자료 보강

**무엇을 어떻게 그릴지는 저장소 `AGENTS.md` §2-1(시각 자료)이 정본이다.** 표/차트/인포그래픽 우선,
인라인 SVG + CSS 변수로 다크모드 대응, 외부 차트 라이브러리 금지, 삽화는 페이지당 1-2장,
WebP(1440px·q75) base64 `data:` URI 임베드, `figure.illust`+`alt`+`figcaption` 마크업 등.
여기 옮겨 적지 않는다 — §0 에서 읽어 둔 그 문서를 따른다(중복하면 드리프트가 난다).

이 스킬이 정본인 것은 아래 둘뿐이다.

- 차트를 그리기 전에 `dataviz` 스킬을 읽는다.
- **Claude 는 래스터 이미지를 직접 생성하지 못하므로 삽화 생성은 반드시 codex 에 위임한다**(이 머신에 `codex` CLI 설치됨, `image_generation` feature stable — `codex features list` 로 확인 가능). 그 호출 레시피가 아래이며, 저장소 `AGENTS.md` §2-1 도 레시피는 이 절을 가리킨다(서로 반대 방향을 가리키지 않도록 주의).

### 삽화 생성 레시피

삽화를 넣기로 했으면 [`references/illustration.md`](references/illustration.md) 를 펴고 그 프롬프트로 codex 에 위임한다. 생성된 PNG 를 페이지에 넣는 방법(리사이즈·WebP 압축·base64 임베드·마크업)은 저장소 `AGENTS.md` §2-1 을 따른다.

---

## 2-3. 한국어 퇴고

본문을 다 쓴 뒤, §3 배치 전에 `korean-polish` 스킬을 Skill 도구로 불러 그 §7(게시 전 퇴고)로 거른다. 공개 글이라 1000자를 넘지 않아도 L2(낭독 검수 서브에이전트 포함)로 올린다. 대상은 본문·화자(TIL봇) 코멘트·그림 캡션·표·차트 라벨처럼 독자가 읽는 한국어 전부이고, 수치·고유명사·인용·코드는 그대로 둔다. 사용자가 직접 쓴 문장(본인 글, 대화에서 받아 그대로 옮긴 문장)은 고치지 않고 제외 목록으로 넘긴다. korean-polish 철칙 8(여러 곳에 나오는 용어 교체는 사용자에게 묻기)은 이 스킬의 무질문 원칙에 따라 묻지 않고, 바꾸지도 않은 채 §7 에 후보로만 적는다.

- 완료 기준: korean-polish 가 정한 `퇴고 L2 · 고친 곳 N · 변경률 약 M%` 한 줄이 나왔고, 그 줄을 §7 최종 보고에 싣는다.
- 건너뛰는 경우: 이미 퇴고를 거친 `/start-topic` 초안을 그대로 옮길 때, 사용자가 원문 그대로 올리라고 했을 때. 건너뛰었으면 §7 에 그렇다고 적는다.
- 배경: 2026-11-30 RSA 아티클이 이 단계 없이 게시돼 사후에 퇴고했다.

---

## 3. 배치

날짜 아티클은 `<현재연도>/<slug>/index.html`, 비-날짜 지원 페이지는 `p/<slug>/index.html` 로 저장한다(연도 dir 이 없으면 만든다). 결과 파일이 `<!doctype html>` 로 시작하고, 외부 의존 없이 단일 파일로 열리며, `prefers-color-scheme` 다크 폴백이 있는지 확인한다. 스타일 없는 콘텐츠는 런북 §2 의 **공통 셸**(미니멀 무채색+블루 액센트)로 감싼다. 자체 스타일 artifact 페이지라도 **favicon·OG 메타 블록·Cloudflare beacon**(전부 런북 §2 템플릿에 포함)은 반드시 넣는다 — beacon 은 외부 리소스 금지 원칙의 유일한 예외.

---

## 4. 목록 갱신 (둘 다)

한 줄 제목은 **스스로 정한다** — 묻지 않는다. 루트 갤러리에 이미 있는 제목들의 결(길이·어투)을 따르고, 슬러그를 케이스만 바꾼 것보다 내용을 드러내는 쪽을 고른다. 정한 제목은 §7 에서 알린다.

- 루트 `index.html`: 갤러리 카드를 **최신이 위로** 추가하고 `Published · N` 카운트를 증가시킨다. 카드에 `data-date="YYYY-MM-DDTHH:MM"`(퍼블리시 시각까지 포함 — `.date` 표시 텍스트는 JS 가 이 값으로 덮어쓴다)·`data-topic="<주제키>"`(영문 kebab-case) 를 반드시 넣는다. `.tag` 는 한국어 `<칩 라벨> · <세부 주제>` 형식이고, **칩 라벨은 한 단어여야 한다** — 칩은 `.tag` 를 `·` 로 split 한 첫 세그먼트라 칩 이름에 `·` 를 넣으면 잘린다. **주제 분류에 하위 호환은 없다**: 균형이 깨지면 기존 카드의 분류도 확인 없이 재조정하고 결과만 보고한다(기준값·분할 트리거는 저장소 AGENTS.md §4-1 이 정본).
- `README.md`: "퍼블리시된 페이지" 표 **맨 위**에 행을 추가한다 (날짜 · 제목 · `[/<YYYY>/<slug>/](https://kil9.github.io/til/<YYYY>/<slug>/)`; 지원 페이지면 `p/<slug>/`). 갤러리와 동일한 **최신이 위** 정렬 — 갤러리는 JS 가 `data-date` 로 알아서 정렬하지만 README 는 정적이라 손으로 지켜야 한다.
- 루트 `index.html` 갤러리 카드의 `href` 도 새 경로(`./<YYYY>/<slug>/` 또는 `./p/<slug>/`)로 넣는다.
- `404.html` 의 리다이렉트 맵(`map` 객체)에 `"<slug>":"<새 경로>"` 항목을 추가해 둔다(구 슬러그 진실원본).

---

## 5. 검증 (Bash 호출 1회)

이 스킬 디렉터리의 `til-verify.sh` 로 doctype·favicon(`rel="icon"`)·`og:title`·Cloudflare
beacon·갤러리 카드/README 행의 새 경로 참조 일관성을 일괄 확인한다. FAIL 항목이 있으면 보정
후 재실행한다. 인자는 슬러그가 아니라 **새 상대경로**다.

마지막 항목은 impeccable 디자인 가드다(til repo TASK-114). **새 페이지 디렉터리만** `npx impeccable
detect` 로 보고 failures 가 하나라도 있으면 FAIL 이다 — 기존 발행물은 이관 당시의 자체 스타일을
그대로 두기로 했으므로(TASK-113 triage) 전체를 걸지 않는다. advisory(em-dash 등)는 detect 가
exit code 에 반영하지 않아 발행을 막지 않는다. 규칙 waive 목록의 정본은 repo 의
`.impeccable/config.json`(커밋됨)이고, 시각 규칙 정본은 repo 루트 `DESIGN.md` 다. 도구를 실행할 수
없는 환경(미설치·네트워크 실패)에서는 `skip:` 을 찍고 넘어간다 — 품질 게이트라 발행을 막지 않되
조용히 통과시키지도 않는다.

```
bash ~/.claude/skills/publish-til/til-verify.sh <YYYY>/<slug>   # 지원 페이지면 p/<slug>
```

- 빌드·테스트 없음(정적 파일). 로컬 미리보기(`python3 -m http.server`)는 사용자가 요청할 때만.
- base64 이미지 임베드 뒤에는 data URI가 든 HTML 본문이나 전체 `git diff`를 터미널에 출력하지 않는다. 변경 확인은 `git status --short`·`git diff --stat`·경로 한정 grep으로 하고, HTML 내용을 봐야 하면 data URI 값을 짧은 placeholder로 치환해 출력한다. 큰 바이너리 문자열을 모델 컨텍스트에 다시 넣는 것은 검증이 아니다.

---

## 6. 커밋 · 푸시 (자동)

`AskUserQuestion` 없이 즉시 진행한다. 연결된 backlog 태스크가 있으면 상태·AC·notes를 같은 커밋에 포함한다(저장소 커밋 규칙).

```bash
git add <YYYY>/<slug> index.html README.md 404.html   # 지원 페이지면 p/<slug>
git commit -m "[publish] <slug> 페이지 추가 — <한 줄 제목>"
git push origin main
```

- 커밋 이메일은 저장소 로컬 설정(public 프라이버시용 noreply)을 그대로 쓴다 — 별도 설정하지 않는다.
- 푸시 실패 시 즉시 중단하고 마지막 출력을 사용자에게 보여 준다.

---

## 7. 최종 보고

- 신규 디렉터리 경로와 커밋 SHA
- **스스로 정한 슬러그와 한 줄 제목**(사용자가 고르지 않았으므로 무엇으로 박혔는지 명시한다)
- §2-3 퇴고 한 줄(건너뛰었으면 그 사유), 보류한 용어 교체 후보
- **URL: `https://kil9.github.io/til/<YYYY>/<slug>/`** (지원 페이지면 `https://kil9.github.io/til/p/<slug>/`)
- GitHub Pages 는 push 후 몇십 초 뒤 자동 반영된다는 안내(첫 빌드는 조금 더 걸릴 수 있음). 필요하면 `gh api repos/kil9/til/pages --jq '.status'` 로 상태 확인.

---

## 자율 실행 규칙

- §0(전제 불충족), §1(슬러그 충돌), §2(소스 선택이 애매할 때), §2-1(보안 의심) 외에는 사용자에게 묻지 않는다. **슬러그와 한 줄 제목은 스스로 정한다.** §6 커밋·푸시는 자동 진행한다.
- 이 저장소는 public 이다 — 판단이 애매하면 가장 보수적인 선택(중단·질문)을 한다.
- 본 스킬은 새 페이지 추가 전용이다. 기존 페이지 수정·삭제는 다루지 않는다.
- 작업 기록은 게시 대상 저장소의 backlog 규칙을 따른다. 다른 저장소의 태스크는 이번 게시와 연결된 경우에만 갱신한다.
