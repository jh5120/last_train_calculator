# 그룹 멤버 정렬 — 로직 계층: UI·ODsay 응답 형식을 모름
#
# 멤버마다 계산된 결과를 '남은 사람 중 먼저 일어나야 하는 사람'부터 정렬한다.
#   1) 아직 술자리에 있고 일어날 시각이 남은 사람 — 일어날 시각이 이른 순서
#   2) 막차를 못 찾은 사람 (error)
#   3) 일어날 시각이 지난 사람 (status MISSED) — '시간 지남'
#   4) '나 먼저 갈게'를 누른 사람 (left) — '귀가함'
#   같은 묶음 안에서는 일어날 시각 → 도착 시각(이른 사람 먼저) → 들어온 순서
# '가장 먼저 일어날 사람'(막차 요정)은 1)에서만 고른다 (이미 간 사람·시간 지난 사람은 빼고).
# 일어날 시각이 같으면 도착 시각이 빠른 사람이 막차 요정.

from logic.time_utils import to_minutes

ACTIVE, FAILED, PASSED, LEFT = range(4)


def group_of(m: dict) -> int:
    if m.get("left"):
        return LEFT
    if m.get("error") is not None or m.get("wakeUpMinutes") is None:
        return FAILED
    if m.get("status") == "MISSED":
        return PASSED
    return ACTIVE


def arrive_minutes(m: dict) -> int:
    """도착 시각(운행일 기준 분). 없거나 이상하면 맨 뒤로 가게 큰 값"""
    try:
        return to_minutes(m["arrive"])
    except (KeyError, TypeError, ValueError, AttributeError):
        return 10 ** 6


def sort_members(members: list[dict]) -> list[dict]:
    """[{"wakeUpMinutes", "status", "error", "left", ...}, ...] → 위 순서 (입력 순서는 안정적으로 유지)"""
    def key(item):
        index, m = item
        return (group_of(m), m.get("wakeUpMinutes") or 0, arrive_minutes(m), index)

    return [m for _, m in sorted(enumerate(members), key=key)]


def first_wake(members: list[dict]) -> dict | None:
    """남은 사람 중 가장 먼저 일어나야 하는 멤버 (없으면 None)."""
    active = [m for m in members if group_of(m) == ACTIVE]
    # min은 같은 값이면 앞의 것을 고름 → 일어날 시각 같으면 도착 빠른 사람, 그것도 같으면 먼저 들어온 사람
    return min(active, key=lambda m: (m["wakeUpMinutes"], arrive_minutes(m))) if active else None
