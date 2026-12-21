// k9 다이얼로그를 한 번에 하나만 띄운다(task-589). 같은 mod 를 다시 여는 것은 0.1.11 부터 앱이 토글(닫기)로
// 처리하지만(herdr-app #155), 다른 k9 다이얼로그 위에 F12·F3 등을 누르면 여전히 겹쳐 뜬다. mod 쪽에는 열린
// overlay 목록 API 가 없으므로 shared 잠금
// {id, mod} 으로 막는다 — init 은 동기로 돌아 거의 동시에 연 둘 중 먼저 init 한 쪽이 잠금을 쥔다.
//
// 잠금을 남이 쥐고 있으면 init 안에서 **곧바로** 닫는다. 확인(exec)을 기다리며 빈 다이얼로그로 두면 그 수십 ms
// 동안 다이얼로그가 창 전체를 어둡게 해서, 키를 누르고 있으면 리피트마다 화면이 깜박였다(task-589 1차 구현).
//
// shared 는 앱을 다시 켜도 남아 앱이 죽어 close() 를 못 탄 잠금이 남을 수 있다. 그 확인은 닫힌 뒤의 정리
// 단계(View 의 async close(cx), 최대 250ms 를 기다려 준다)에서 `herdr-app status` 로 한다 — 실측 약 40ms 이고
// 이때 목록에는 자기 자신이 이미 빠져 있다. k9 다이얼로그가 하나도 없으면 잠금을 풀고 다시 연다. status 를
// 못 읽어도 연다: 키가 영영 안 먹는 것보다 한 번 겹치는 편이 낫다. init 에서 닫은 뒤 then 으로 확인하면 안 된다
// — overlay 가 닫히면 그 mod 의 비동기 작업이 취소된다(실측). 키 리피트마다 프로세스를 띄우지 않게 확인은
// 1초에 한 번으로 줄인다.
// 원본은 kil9/skills herdr-app/lib — herdr-app/install.py 가 모든 mod 폴더에 복사한다.

import { exec, run, props, shared, setShared, closeOverlay } from "herdr";

const LOCK = "k9.dialog";
const CHECK_EVERY_MS = 1000;
// 서로 막는 다이얼로그. 열리자마자 닫히는 동작용 mod(k9-vial·k9-claude-tab 등)는 넣지 않는다.
export const DIALOGS = ["k9-keys", "k9-goto", "k9-preview"];

// 이 다이얼로그를 띄워도 되면 true. false 면 이미 닫았으니 init 의 나머지(부수효과·포커스)를 건너뛰고,
// render 는 빈 div 를, close() 는 checkStaleLock() 을 돌려준다.
// herdr-app check 처럼 props 가 없을 때는 막지 않는다.
export function claimDialog(mod) {
  const id = props()?.overlay;
  if (!id) return true;
  const held = shared(LOCK);
  if (!held || !held.id || held.id === id) {
    setShared(LOCK, { id, mod });
    return true;
  }
  closeOverlay(id);
  return false;
}

// 막혀 닫힌 사본의 close() 에서 돌려준다. 잠금 주인이 실제로 없으면 잠금을 풀고 다시 연다.
export async function checkStaleLock(mod) {
  const held = shared(LOCK);
  if (!held?.id) return;
  // 마지막 확인 시각은 잠금 값에 둔다 — localStorage 는 mod 사본마다 따로라 매번 새 사본인 이 경로에선 못 쓴다.
  const now = Date.now();
  if (now - (held.checked ?? 0) < CHECK_EVERY_MS) return;
  setShared(LOCK, { ...held, checked: now });
  let open = null;
  try {
    const r = await exec("herdr-app", ["status"]);
    open = JSON.parse(r.stdout).overlays;
  } catch {}
  if (Array.isArray(open) && open.some((name) => DIALOGS.includes(name))) return;
  if (shared(LOCK)?.id !== held.id) return;
  setShared(LOCK, null);
  run("mod.open", { name: mod });
}

// 다이얼로그가 닫힐 때(스스로 닫든 Esc·바깥 클릭이든 앱 종료든) 부른다. 남의 잠금은 건드리지 않는다.
export function releaseDialog() {
  const id = props()?.overlay;
  if (id && shared(LOCK)?.id === id) setShared(LOCK, null);
}
