"""난관 · 해결 덱에서 되풀이해 쓴 그림 부품 예. make-slides 덱의 content/dNN.py 에 복사해 쓴다(deck 부품 위에 얹은 것).

같은 대상은 덱 내내 같은 부품으로 그린다(SKILL.md '같은 대상은 같은 그림 모양').
  server()   처리 중 · 여유를 네모 칸으로 채운 상자. 동시 처리량 · 기준선(mark)을 같이 보인다
  queue()    대기열. 주황 네모 줄
  timeline() 시간 흐름. 구간 막대와 시점(세로 점선)
  stacked()  실측 시계열을 두 층(예: 처리 중 / 대기)으로 쌓은 영역 그래프 + 기준선
좌표는 svg(1100, h) viewBox 기준. 작은 상자에 server() 를 넣을 때는 per_row × (s + gap) + 24 ≤ w 를 지킨다.
"""
from deck import line, path, rect, txt


def slots(x, y, total, filled, per_row=16, s=14, gap=4, mark=None):
    """네모 칸 total 개, 앞 filled 개는 채움. mark 번째 칸 앞에 세로 기준선."""
    o = []
    for i in range(total):
        r, c = divmod(i, per_row)
        o.append(rect(x + c * (s + gap), y + r * (s + gap), s, s, "solid" if i < filled else "plain", rx=2))
    if mark is not None:
        r, c = divmod(mark, per_row)
        mx = x + c * (s + gap) - gap / 2
        o.append(path(f"M{mx},{y + r * (s + gap) - 5} L{mx},{y + r * (s + gap) + s + 5}", "acc"))
    return "".join(o)


def server(x, y, w, h, name, total, filled, per_row=16, sub="", cls="", mark=None, s=14):
    """서버(레플리카) 하나. 이름이 없으면 칸을 위로 붙인다. 범례는 장에 '■ 처리 중 □ 여유' 한 줄로."""
    o = [rect(x, y, w, h, cls, rx=8)]
    if name:
        o.append(txt(x + 12, y + 22, name, "b"))
    if sub:
        o.append(txt(x + w - 12, y + 22, sub, "sm", "end"))
    top = 36 if name or sub else 12
    o.append(slots(x + 12, y + top, total, filled, per_row, s=s, gap=max(2, s // 4), mark=mark))
    return "".join(o)


def queue(x, y, n, s=14, gap=4, cls="warn"):
    return "".join(rect(x + i * (s + gap), y, s, s, cls, rx=2) for i in range(n))


def timeline(events, total, unit="분", x0=60, x1=1060, y=110):
    """events = [(시작, 끝, 라벨, cls, 줄)]. 끝 == 시작이면 그 시점에 세로 점선과 빨간 라벨. 줄 0 이 위.
    맨 오른쪽 라벨은 잘리기 쉬우니 total 을 마지막 시점보다 넉넉히 둔다."""
    o = [line(x0, y, x1, y, "grid")]
    for t in range(0, total + 1, max(1, total // 10)):
        X = x0 + t / total * (x1 - x0)
        o += [line(X, y - 4, X, y + 4, "grid"), txt(X, y + 22, f"{t}{unit}", "sm", "middle")]
    for a, b, lab, cls, row in events:
        X0, X1 = x0 + a / total * (x1 - x0), x0 + b / total * (x1 - x0)
        yy = 14 + row * 44
        if b > a:
            o += [rect(X0, yy, max(X1 - X0, 3), 30, cls), txt((X0 + X1) / 2, yy + 20, lab, "sm", "middle")]
        else:
            o += [path(f"M{X0},{yy} L{X0},{y}", "bad", dash=True), txt(X0 + 6, yy + 12, lab, "sm badt")]
    return "".join(o)


def yaxis(x0, x1, y0, y1, ymax, ticks, unit):
    o = [line(x0, y1, x1, y1, "grid")]
    for t in ticks:
        yy = y1 - t / ymax * (y1 - y0)
        o += [line(x0, yy, x1, yy, "grid"), txt(x0 - 8, yy + 5, str(t), "sm", "end")]
    o.append(txt(x0 - 8, y0 - 12, unit, "sm", "end"))
    return "".join(o)


def stacked(lower, upper, labels, threshold=None, ymax=60, h=300, x0=70, x1=880, ticks=(0, 20, 40, 60), unit="건"):
    """lower(아래 층) 위에 upper 를 쌓은 영역 그래프. labels = [(x 인덱스, 글자)] 가로축.
    다른 양을 한 축에 겹쳐 그리지 말고 합이 의미 있는 두 층만 쌓는다(오독 방지, SKILL.md '그림은 난관 하나만')."""
    n = len(lower)
    y0, y1 = 30, h - 40
    X = lambda i: x0 + i / (n - 1) * (x1 - x0)
    Y = lambda v: y1 - min(v, ymax) / ymax * (y1 - y0)
    top = [a + b for a, b in zip(lower, upper)]
    poly = lambda lo, hi, cls: (f'<polygon class="bx {cls}" points="' + " ".join(f"{X(i):.1f},{Y(hi[i]):.1f}" for i in range(n))
                                + " " + " ".join(f"{X(i):.1f},{Y(lo[i]):.1f}" for i in reversed(range(n))) + '"/>')
    o = [yaxis(x0, x1, y0, y1, ymax, ticks, unit), poly(lower, top, "warn"), poly([0] * n, lower, "solid")]
    if threshold is not None:
        v, lab = threshold
        o += [path(f"M{x0},{Y(v):.1f} L{x1},{Y(v):.1f}", "acc", dash=True), txt(x1 + 8, Y(v) + 5, lab, "sm acct")]
    o += [txt(X(i), y1 + 22, lab, "sm", "middle") for i, lab in labels]
    return "".join(o)
