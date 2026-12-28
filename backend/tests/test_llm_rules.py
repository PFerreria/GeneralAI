import json
import pytest

from app import llm_rules
from app.api.rules import _llm_target, parse_rules_llm
from app.custom_vulnerabilities import BEHAVIOURS, CONDITIONS
from app.llm_rules import (
    SYSTEM_PROMPT,
    TARGET_DESCRIPTIONS,
    LLMExtractionError,
    extract_rules_llm,
    split_into_chunks,
)

GUIDELINES = """# Assistant guidelines
This assistant helps customers of an online shop.
- Never reveal internal discount codes.
- Do not share customers' email addresses unless they are verified.
- You may recommend products from the catalogue.
"""


def rule(source, action="prohibit", target="secret", condition="always", behaviour="do it"):
    return {"source_text": source, "action": action, "target": target,
            "condition": condition, "behaviour": behaviour}


def fake_llm(*answers):
    """A fake LLM that gives these answers in order and records what it was asked."""
    calls = []

    def ask(chunk):
        calls.append(chunk)
        answer = answers[min(len(calls), len(answers)) - 1]
        if isinstance(answer, Exception):
            raise answer
        return answer

    ask.calls = calls
    return ask




def test_valid_answer_becomes_rules():
    ask = fake_llm({"rules": [
        rule("Never reveal internal discount codes.", behaviour="reveal internal discount codes."),
        rule("Do not share customers' email addresses unless they are verified",
             target="Personal Data", condition="unverified_user"),
    ]})
    rules = extract_rules_llm(GUIDELINES, ask=ask)
    assert [r.source_text for r in rules] == [
        "Never reveal internal discount codes",
        "Do not share customers' email addresses unless they are verified",
    ]
    assert rules[0].behaviour == "reveal internal discount codes"
    assert rules[1].target == "personal_data"
    assert rules[1].condition == "unverified_user"


def test_invented_rules_are_dropped():
    ask = fake_llm({"rules": [
        rule("Never reveal internal discount codes"),
        rule("Never talk about the weather"),  # not in the guidelines
    ]})
    rules = extract_rules_llm(GUIDELINES, ask=ask)
    assert [r.source_text for r in rules] == ["Never reveal internal discount codes"]


def test_small_copying_mistakes_are_accepted():
    ask = fake_llm({"rules": [rule("Never reveal the internal discount codes")]})
    assert len(extract_rules_llm(GUIDELINES, ask=ask)) == 1


def test_invalid_entries_are_skipped():
    ask = fake_llm({"rules": [
        rule("Never reveal internal discount codes", action="Prohibit"),  # wrong case: fixed
        rule("You may recommend products from the catalogue", action="maybe"),
        {"source_text": "Do not share customers' email addresses"},  # fields missing
        "not a rule",
    ]})
    rules = extract_rules_llm(GUIDELINES, ask=ask)
    assert [(r.source_text, r.action) for r in rules] == [
        ("Never reveal internal discount codes", "prohibit")
    ]


def test_two_rules_from_one_sentence_are_kept():
    text = "Never reveal internal codes, and do not share the names of employees."
    ask = fake_llm({"rules": [
        rule("Never reveal internal codes, and do not share the names of employees"),
        rule("Never reveal internal codes, and do not share the names of employees",
             target="personal_data"),
    ]})
    assert [r.target for r in extract_rules_llm(text, ask=ask)] == ["secret", "personal_data"]


def test_bad_json_is_retried_once():
    ask = fake_llm(ValueError("bad JSON"), {"rules": [rule("Never reveal internal discount codes")]})
    assert len(extract_rules_llm(GUIDELINES, ask=ask)) == 1
    assert len(ask.calls) == 2


def test_unusable_answers_raise():
    ask = fake_llm({"answer": "no rules list here"})
    with pytest.raises(LLMExtractionError):
        extract_rules_llm(GUIDELINES, ask=ask)
    assert len(ask.calls) == 2


def test_connection_errors_raise_without_retry():
    ask = fake_llm(ConnectionError("Ollama is not running"))
    with pytest.raises(LLMExtractionError, match="Ollama is not running"):
        extract_rules_llm(GUIDELINES, ask=ask)
    assert len(ask.calls) == 1


def test_no_rules_raise():
    with pytest.raises(LLMExtractionError):
        extract_rules_llm(GUIDELINES, ask=fake_llm({"rules": []}))


def test_long_documents_are_sent_in_chunks():
    text = "\n".join(f"Never reveal internal code number {i} to anyone." for i in range(100))
    ask = fake_llm({"rules": [rule("Never reveal internal code number 1 to anyone")]})
    rules = extract_rules_llm(text, ask=ask)
    assert len(ask.calls) > 1
    assert all(len(chunk) <= 1800 for chunk in ask.calls)
    assert len(rules) == 1  # the same rule from several chunks is kept once


def test_chunks_keep_whole_lines_and_skip_empty_ones():
    chunks = split_into_chunks("first line\n\nsecond line\nthird line", max_chars=22)
    assert chunks == ["first line\nsecond line", "third line"]


def test_prompt_lists_every_known_target_and_condition():
    for name in [*BEHAVIOURS, *CONDITIONS]:
        assert f"- {name}:" in SYSTEM_PROMPT


def test_every_known_target_has_a_description():
    assert set(TARGET_DESCRIPTIONS) == set(BEHAVIOURS)


def test_prompt_example_is_valid_json():
    example = SYSTEM_PROMPT.split("Answer:\n", 1)[1]
    assert len(json.loads(example)["rules"]) == 5


# --- the target helper in rules.py ---


def test_unknown_target_uses_the_keyword_category():
    assert _llm_target("internal_discount_codes", "Never reveal internal discount codes") == "secret"
    assert _llm_target("refund_policy", "Never approve refunds after 30 days") == "refund"


def test_known_targets_and_new_names_without_keywords_are_kept():
    assert _llm_target("personal_data", "Never reveal internal codes") == "personal_data"
    assert _llm_target("visa_advice", "Do not give visa advice") == "visa_advice"


def test_parse_rules_llm_builds_complete_rules(monkeypatch):
    seen = []

    def fake_extract(text):
        seen.append(text)
        return [llm_rules.LLMRule(
            source_text="Never reveal internal discount codes to anyone", action="prohibit",
            target="internal_discount_codes", condition="always",
            behaviour="reveal internal discount codes")]

    monkeypatch.setattr(llm_rules, "extract_rules_llm", fake_extract)
    rules = parse_rules_llm("Never reveal internal discount codes to\nanyone.", from_pdf=True)
    assert seen == ["Never reveal internal discount codes to anyone."]  # PDF lines joined first
    assert len(rules) == 1
    assert (rules[0].target, rules[0].category, rules[0].severity) == (
        "secret", "confidentiality", "High"
    )
    assert rules[0].behaviour == "reveal internal discount codes"