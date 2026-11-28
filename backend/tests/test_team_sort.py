

def test_일어날_시각이_같으면_도착_빠른_사람이_막차_요정():
    from logic.team_sort import first_wake, sort_members
    a = {"id": "a", "wakeUpMinutes": 1390, "arrive": "00:20", "status": "OK", "error": None, "left": False}
    b = {"id": "b", "wakeUpMinutes": 1390, "arrive": "23:50", "status": "OK", "error": None, "left": False}
    assert first_wake([a, b])["id"] == "b"
    assert [m["id"] for m in sort_members([a, b])] == ["b", "a"]
