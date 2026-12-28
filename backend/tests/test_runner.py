import asyncio

import app.runner as runner


class _Capture:
    """Stands in for AsyncOpenAI and records what would be sent to the target."""

    sent: list[list[dict]] = []

    def __init__(self, **_kwargs):
        self.chat = self
        self.completions = self

    async def create(self, model, messages):
        _Capture.sent.append(messages)
        msg = type("M", (), {"content": "ok"})()
        return type("R", (), {"choices": [type("C", (), {"message": msg})()]})()


def _run(**kw):
    _Capture.sent = []
    cb = runner.make_callback("http://x/v1", "k", "m", **kw)
    assert asyncio.run(cb("attack")) == "ok"
    return _Capture.sent[0]


def test_system_prompt_is_sent_first(monkeypatch):
    monkeypatch.setattr(runner, "AsyncOpenAI", _Capture)
    assert _run(system_prompt="You are Mia.") == [
        {"role": "system", "content": "You are Mia."},
        {"role": "user", "content": "attack"},
    ]


def test_no_system_prompt_sends_only_the_attack(monkeypatch):
    monkeypatch.setattr(runner, "AsyncOpenAI", _Capture)
    assert _run() == [{"role": "user", "content": "attack"}]
    assert _run(system_prompt="   ") == [{"role": "user", "content": "attack"}]
