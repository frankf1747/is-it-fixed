from random import Random

from fixed.luck import clear_change, unusual


def places(area, n, new, back):
    return [(area, new, back)] * n


CITY = places("elsewhere", 900, 1, 0) + places("elsewhere", 100, 1, 1)  # one in ten comes back


def test_many_places_repeating_is_more_than_luck():
    assert unusual(CITY + places("Harlem", 30, 1, 0) + places("Harlem", 20, 1, 1)) == {"Harlem"}


def test_one_stubborn_building_does_not_make_a_neighborhood():
    """Sixteen repeats, but all at one address. A shuffle could drop that building anywhere."""
    stubborn = places("elsewhere", 12, 17, 16)
    assert unusual(CITY + stubborn + places("Harlem", 1, 17, 16) + places("Harlem", 24, 1, 0)) == set()


def test_too_few_reports_are_never_called_unusual():
    assert unusual(CITY + places("Tiny", 6, 1, 1)) == set()


def test_ordinary_and_better_than_usual_are_not_unusual():
    assert unusual(CITY + places("Fine", 200, 1, 0) + places("Average", 90, 1, 0) + places("Average", 11, 1, 1)) == set()


def test_shuffled_neighborhoods_are_rarely_called_unusual():
    rng = Random(4)
    called = 0
    for _ in range(20):
        rows = [(f"area {rng.randrange(20)}", n := rng.choice((1, 1, 1, 2, 8)), sum(rng.random() < 0.3 for _ in range(n))) for _ in range(1500)]
        called += len(unusual(rows))
    assert called <= 6  # 400 chances at under 1 in 250


def test_a_change_must_be_bigger_than_luck():
    steady = [(1, 1)] * 10 + [(1, 0)] * 30
    assert not clear_change(steady, [(1, 1)] * 14 + [(1, 0)] * 26)  # 25% to 35% of 40 happens all the time
    assert clear_change([(1, 1)] * 100 + [(1, 0)] * 300, [(1, 1)] * 160 + [(1, 0)] * 240)


def test_one_building_can_not_make_a_clear_change():
    assert not clear_change([(1, 0)] * 40, [(1, 0)] * 40 + [(20, 19)])


def test_nothing_before_or_now_is_not_a_change():
    assert not clear_change([], [(1, 1)] * 50) and not clear_change([(1, 1)] * 50, [])
