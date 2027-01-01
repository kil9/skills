---
name: agy
description: 작업·자문·리뷰를 agy(Antigravity CLI)에 맡기고 결과를 받아 판단한다. 사용자가 `/agy` 를 적었거나 agy 에 맡기라고 했을 때만 부른다.
argument-hint: "맡길 일 — 생략하면 직전 대화에서 낸 계획·변경의 리뷰"
---

agy 는 내 대화를 모르는 **일회성 위임** 상대다. 결과를 받아 내가 판단해 전달한다. 사용자가 그 세션에서 직접
이어 갈 일이면 이 스킬이 아니라 `/spin-off agy <작업>` 이다.

회사 코드는 넘기지 않는다 — 내용이 Google 로 간다.

## 1. 모드

- **읽기 전용(기본)** — 자문·리뷰·조사.
- **쓰기** — 사용자가 구현이나 수정을 맡기라고 했을 때만. 같은 워킹트리를 내가 동시에 고치지 않고, 대상 저장소가
  dirty 면 `git worktree` 로 떼어 준다. agy 에는 커밋·push 를 시키지 않는다.

## 2. 프롬프트

파일로 쓴다(세션 scratchpad). 목표·제약, 읽을 파일의 절대경로, 원하는 답의 모양, 완료 조건을 담는다. diff 리뷰면
diff 를 파일로 떠서 그 경로를 준다 — 읽기 전용에서는 agy 가 `git diff` 를 못 돌린다. 범위가 좁은 리뷰·조사면
"지정한 파일 외에는 읽지 마라" 를 명시해 불필요한 파일 탐색을 막는다.

## 3. 실행

background Bash 로 대상 저장소에서 돌리고 내 일을 이어 간다.

```bash
AGY=$(command -v agy || cygpath -u "$LOCALAPPDATA/agy/bin/agy.exe")
# 읽기 전용
"$AGY" --settings '{"permissions":{"allow":["read_file(*)"],"deny":["write_file(*)","command(*)"]}}' \
  --print-timeout 15m --output-format json -p "$(cat prompt.md)" </dev/null >out.json 2>err.txt
# 쓰기
"$AGY" --dangerously-skip-permissions --print-timeout 30m --output-format json -p "$(cat prompt.md)" </dev/null >out.json 2>err.txt
```

- 답은 `.response`, 이어 묻기는 `--conversation <.conversation_id>`.
- 권한 옵션 없이 `-p` 만 쓰면 파일 읽기도 자동 거부돼 답이 빈다(1.6.7 실측). `--mode plan` 도 같다.
- 작은 리뷰·조사는 `--effort low` 를 붙인다 — 기본 추론 강도는 파일 하나 리뷰에도 ~80초 이상 걸리고, `--effort low` 로
  ~21초(`--effort medium` ~33초)까지 줄어든다(1.6.7 실측). 깊은 설계·디버깅만 기본값이나 `medium` 을 쓴다.
- 모델은 기본값을 쓴다. 사용자가 고르면 `agy models` 의 id 를 `--model` 로 준다.
- `authentication required`·`sign in` 이면 재시도하지 않고 사용자에게 `agy login` 을 안내한다.

## 4. 결과

`.status` 가 `SUCCESS` 이고 `.response` 가 비어 있지 않은지 본다. 지적은 코드로 확인한 것만 받아들이고, 쓰기였으면
diff 를 직접 읽고 검증한 뒤 내가 커밋한다. 사용자에게는 agy 의 답이라는 것과 받아들인 것·버린 것을 나눠 알린다.
