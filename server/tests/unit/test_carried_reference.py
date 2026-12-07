from relay.services.carried import label, reference_counts


def test_labels():
    assert [label(n) for n in (0, 1, 2, 3, 7)] == ["NEW", "CARRIED 1×", "CARRIED 2×", "STUCK 3×", "STUCK 7×"]


def test_run_counts_consecutive_open_handovers():
    history = [{1: "open"}, {1: "open", 2: "open"}, {1: "open", 2: "open"}]
    assert reference_counts(history) == {1: 3, 2: 2}


def test_missing_or_done_breaks_the_run():
    history = [{1: "open"}, {}, {1: "open"}, {1: "open", 2: "done"}, {1: "open", 2: "open"}]
    assert reference_counts(history) == {1: 3, 2: 1}


def test_done_actions_are_not_carried():
    assert reference_counts([{1: "open"}, {1: "done"}]) == {}


def test_as_of_an_earlier_handover():
    history = [{1: "open"}, {1: "open"}, {}]
    assert reference_counts(history, as_of=1) == {1: 2}
    assert reference_counts(history) == {}


def test_empty_history():
    assert reference_counts([]) == {}
