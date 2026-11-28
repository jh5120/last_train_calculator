# 역 출구: 카카오 검색 결과에서 그 역의 '지하철출구'만 골라 번호순으로
from data.kakao_client import parse_exits


def doc(name, category="교통,수송 > 지하철,전철 > 지하철출구", x="126.92", y="37.55"):
    return {"place_name": name, "category_name": category, "x": x, "y": y}


def test_parse_exits_keeps_only_station_exits_in_order():
    docs = [
        doc("홍대입구역 2호선 9번출구", x="126.925"),
        doc("G car zone 홍대입구역 9번출구", category="교통,수송 > 카셰어링 > G car zone"),   # 출구 아님
        doc("홍대입구역 공항철도 3번출구"),
        doc("홍대입구역 2호선 9번출구", x="126.999"),   # 같은 번호는 처음 것만
        doc("합정역 2호선 2번출구"),                     # 다른 역
    ]
    exits = parse_exits(docs, "홍대입구")
    assert [e["no"] for e in exits] == [3, 9]
    assert exits[1]["name"] == "홍대입구역 9번 출구" and exits[1]["lng"] == 126.925
