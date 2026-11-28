"""빠른 환승 (국토교통부 CSV) 찾기"""
from data import fast_transfer
from data.fast_transfer import find, norm_line, norm_station


def test_이름_맞추기():
    assert norm_line("수인분당선") == norm_line("수인분당") == "수인분당"
    assert norm_line("용인에버라인") == norm_line("에버라인")
    assert norm_station("미금(분당서울대병원)") == "미금"


def test_타고_온_방향에_따라_칸이_달라짐():
    # 대곡: 경의중앙선 → 3호선. 용산 쪽에서 오면(문산행) 4-2, 문산 쪽에서 오면(용산행) 5-3
    assert find("경의중앙선", "능곡", "대곡", "3호선", "화정") == {"car": 4, "door": 2}
    assert find("경의중앙선", "곡산", "대곡", "3호선", "화정") == {"car": 5, "door": 3}


def test_자료_없으면_None():
    assert find("2호선", "역삼", "강남", "9호선", "신논현") is None


def test_경로에_붙이기():
    segs = [
        {"line": "경의중앙선", "from": "홍대입구", "to": "대곡", "stops": ["홍대입구", "능곡", "대곡"]},
        {"line": "3호선", "from": "대곡", "to": "대화", "stops": ["대곡", "화정", "대화"]},
    ]
    fast_transfer.annotate(segs)
    assert "fastTransfer" not in segs[0]
    assert segs[1]["fastTransfer"] == {"car": 4, "door": 2}


def test_동그란_2호선으로_갈아타기():
    # 사당: 4호선(불암산행) → 2호선 방배 쪽 = 10-4. 반대(오이도행)로 오면 1-1
    assert find("4호선", "남태령", "사당", "2호선", "방배") == {"car": 10, "door": 4}
    assert find("4호선", "총신대입구(이수)", "사당", "2호선", "방배") == {"car": 1, "door": 1}
