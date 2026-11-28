"""빠른 환승: 갈아탈 때 몇 번째 칸, 몇 번 문 앞에서 타면 가장 빨리 갈아타는지.

자료: 국토교통부 '철도역 빠른 환승 정보' (data.go.kr에서 받은 CSV → resources/fast_transfer.csv)
CSV 한 줄 = "A노선을 (종착역 쪽으로) 타고 역에 내려서 B노선 (환승이후역 쪽)으로 갈아탈 때 N-M칸 문"

자료가 조금 지저분해서 이렇게 맞춘다
- 노선 이름: '경의중앙' / '경의중앙선', '에버라인' / '용인에버라인' 처럼 달라서 → 끝의 '선', 앞의 '수도권'·'용인' 떼고 비교
- 역 이름: '미금(분당서울대병원)' 처럼 괄호가 붙기도 함 → 괄호 떼고 비교
- 방향(종착역·환승이후역)이 비어 있는 줄도 있음 → 빈 칸은 '상관없음'으로 봄
- 방향이 맞는지는 노선도 연결(subway_map)로 확인: 그 역 쪽으로 가는 중인지 = 그 역까지 남은 정거장 수가 줄어드는지
"""
from __future__ import annotations

import csv
import re
from collections import deque
from functools import lru_cache
from pathlib import Path

from data.subway_map import subway_map

CSV_PATH = Path(__file__).resolve().parent.parent / "resources" / "fast_transfer.csv"


def norm_line(name: str | None) -> str:
    """노선 이름 맞추기: '수인분당선' → '수인분당', '용인에버라인' → '에버라인'"""
    s = re.sub(r"\s+", "", name or "")
    s = re.sub(r"^(수도권|용인)", "", s)
    return s[:-1] if s.endswith("선") and len(s) > 1 else s


def norm_station(name: str | None) -> str:
    """역 이름 맞추기: '미금(분당서울대병원)' → '미금'"""
    return re.sub(r"\(.*?\)|\s+", "", name or "")


@lru_cache(maxsize=1)
def _rows() -> dict:
    """(탄 노선, 역, 갈아탈 노선) → [줄, ...]. 칸·문 번호가 빈 줄은 버림"""
    table: dict = {}
    if not CSV_PATH.exists():
        return table
    with open(CSV_PATH, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            car, door = (r.get("차량순서") or "").strip(), (r.get("차량출입문번호") or "").strip()
            if not car.isdigit() or not door.isdigit():
                continue
            key = (norm_line(r["노선명"]), norm_station(r["역명"]), norm_line(r["환승선명"]))
            table.setdefault(key, []).append({
                "terminal": norm_station(r["종착역명"]),       # 탄 열차가 가는 쪽 끝 역
                "next": norm_station(r["환승이후역명"]),       # 갈아탄 다음 역
                "toward": norm_station(r["환승기점역명"]),     # 갈아탄 열차가 가는 쪽 끝 역
                "car": int(car), "door": int(door),
            })
    return table


@lru_cache(maxsize=1)
def _graphs() -> dict:
    """노선마다 이웃 역 목록: {노선: {역: {이웃역, ...}}}"""
    graphs: dict = {}
    for line in subway_map()["lines"]:
        g = graphs.setdefault(norm_line(line["name"]), {})
        for a, b in line["edges"]:
            a, b = norm_station(a), norm_station(b)
            g.setdefault(a, set()).add(b)
            g.setdefault(b, set()).add(a)
    return graphs


@lru_cache(maxsize=4096)
def _hops(line: str, a: str, b: str) -> int | None:
    """같은 노선에서 a → b 정거장 수 (못 가면 None)"""
    g = _graphs().get(line)
    if not g or a not in g or b not in g:
        return None
    seen, q = {a: 0}, deque([a])
    while q:
        cur = q.popleft()
        if cur == b:
            return seen[cur]
        for nxt in g[cur]:
            if nxt not in seen:
                seen[nxt] = seen[cur] + 1
                q.append(nxt)
    return None


def _direction_ok(line: str, here: str, ahead: str, mark: str) -> bool | None:
    """here → ahead 쪽으로 가는 열차가 mark 역 방향인가?
    True: 맞음 / False: 반대 방향 / None: 알 수 없음(빈 칸이거나 노선도에 없음)"""
    if not mark or mark == here:
        return None
    d_here, d_ahead, d_step = _hops(line, here, mark), _hops(line, ahead, mark), _hops(line, here, ahead)
    if d_here is None or d_ahead is None or d_step is None:
        return None
    # mark가 가는 길 위에 있거나(사이 역) 더 앞쪽에 있으면(종착역) 맞는 방향
    return d_ahead < d_here or d_here + d_ahead == d_step


def find(ride_line: str, came_from: str, station: str, next_line: str, going_to: str) -> dict | None:
    """ride_line을 came_from 쪽에서 타고 와서 station에서 내려, next_line으로 going_to 쪽으로 갈아탈 때 빠른 환승 칸.
    came_from / going_to: 바로 앞·뒤 역이면 가장 정확하지만 탄 역·내릴 역이어도 됨
    반환: {"car": 4, "door": 2} 또는 None (자료 없음)"""
    ride, nxt = norm_line(ride_line), norm_line(next_line)
    st, prev, after = norm_station(station), norm_station(came_from), norm_station(going_to)
    best, best_score = None, -1
    for row in _rows().get((ride, st, nxt), []):
        next_ok = _direction_ok(nxt, st, after, row["next"]) if after else None
        # 갈아탄 다음 역으로 방향을 알 수 있으면 그걸 믿고, 모를 때만 끝 역으로 확인
        # (2호선처럼 동그란 노선은 끝 역 쪽이 어느 쪽인지 헷갈리기 쉬움)
        toward_ok = _direction_ok(nxt, st, after, row["toward"]) if after and next_ok is None else None
        checks = [
            _direction_ok(ride, prev, st, row["terminal"]) if prev else None,
            next_ok,
            toward_ok,
        ]
        if False in checks:      # 반대 방향 줄
            continue
        score = checks.count(True)
        if score > best_score:
            best, best_score = row, score
    return {"car": best["car"], "door": best["door"]} if best else None


def annotate(segments: list[dict]) -> None:
    """경로 구간들 중 갈아타는 구간마다 fastTransfer {car, door}를 붙인다 (자료 없으면 안 붙임)
    i번째 구간(i ≥ 1) = 앞 구간에서 내려 갈아탄 구간. 빠른 환승 칸은 '앞 구간 열차'에서 탈 위치."""
    for i in range(1, len(segments)):
        before, seg = segments[i - 1], segments[i]
        b_stops, s_stops = before.get("stops") or [], seg.get("stops") or []
        came_from = b_stops[-2] if len(b_stops) >= 2 else before.get("from")
        going_to = s_stops[1] if len(s_stops) >= 2 else seg.get("to")
        hit = find(before.get("line"), came_from, seg.get("from"), seg.get("line"), going_to)
        if hit:
            seg["fastTransfer"] = hit
        else:
            seg.pop("fastTransfer", None)
