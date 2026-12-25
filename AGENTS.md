# AGENTS.md — kil9/skills

공개 개인 스킬 repo. 개요·스킬 목록·설치는 README.md 에 있고, 여기는 스킬을 고칠 때 지킬 규약만 둔다.
`herdr-app/`(Herdr 데스크톱 앱 mod)도 이 repo 에 있다 — 아래 'herdr-app' 절.

## 스킬을 만들거나 고치기 전에

- `claude/skills/skill-creator/SKILL.md` 를 먼저 읽는다 — 호출 형태, description 과 그 상한(한 스킬 250자,
  kil9 스킬 repo 합계 9,000자 안팎), 정보 위계, 분할.
- `disable-model-invocation: true` 를 걸지 않는다(kil9 전역 규칙 §22). 부작용이 큰 스킬도 모델 호출을 열고
  description 끝에 "사용자가 `/x` 를 적었거나 직접 요청했을 때만 부른다." 를 적는다.
- 두 스킬 이상에 같은 절차를 복사하지 않는다 — `claude/skills/references/` 로 끌어올린다(README '구조').

## 노출 정책 (PUBLIC)

- 사내 도메인·사내 계정 ID·장비명·사내 조직/저장소 경로·사내 서비스 이름을 넣지 않는다. 사내 값이 필요하면
  설정 파일이나 환경변수로 받는다(예: web-show 의 그림 저장소).
- `githooks/pre-push`(`tests/check-private-identifiers.sh`)가 머신 로컬 패턴 파일로 push 를 막는다. 기능상 꼭
  필요한 줄은 그 줄에 `private-ok` 를 적는다. 패턴 파일이 없는 머신에서는 검사가 SKIP 하니 직접 살핀다.
- 사내 서비스에 결합된 스킬은 kil9/skills-naver(사내 공용)나 개인 업무 repo 에 둔다. kil9-design-style 의 `log.md` 에도
  여기에는 개인 작업 화면만 적고, 사내 서비스 화면은 skills-naver 의 `design-log/` 에 적는다.
- 비밀번호·API 키·토큰 평문은 두지 않는다.

## herdr-app

- 스킬 규칙(SKILL.md 형식·description 상한·codex 링크·`check-skill-refs.sh`)은 이 폴더에 걸지 않는다. 노출 정책은 같다.
- mod·lib 코드에 체크아웃 경로(`$HOME/...`)를 쓰지 않는다. 바깥 스크립트·명령은 설정(`CONFIG`)으로 받는다 —
  `herdr-app/tests/test_install.py` 의 PortableModsTest 가 막는다. 개인 mod·키 배치는 이 repo 밖에 두고
  설정의 `extraMods`·`keys` 로 얹는다.
- 고친 뒤 `python3 herdr-app/tests/test_install.py`(verify.sh 가 함께 돌린다). 설치·설정 형식은 `herdr-app/README.md`.

## 고친 뒤

- `bash tests/verify.sh` — bash -n·shellcheck·스크립트 테스트·참조 경로·사내 식별자 검사. shellcheck 가 없는
  머신(Windows)에서는 그 줄에서 멈추니 POSIX 머신에서 돌린다.
- 이 repo 에서 커밋하고 모든 리모트로 push 한다.
