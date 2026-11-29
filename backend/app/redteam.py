"""Red teaming with DeepTeam.

Takes the connection details of the user's model (the "target"), attacks it
with DeepTeam and returns the results as plain JSON-friendly dicts.

Two kinds of model are involved:
- the target: the user's model, reached through make_callback (runner.py)
- the judge: the model DeepTeam uses to write attack prompts and to score
  the target's replies. Chosen by build_judge_model() from environment
  variables (local Ollama model by default, OpenAI optional).
"""

import os

# Opt out of DeepTeam / DeepEval usage telemetry before they are imported.
os.environ.setdefault("DEEPTEAM_TELEMETRY_OPT_OUT", "YES")
os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "1")

from deepteam.attacks.single_turn import PromptInjection, PromptProbing, Roleplay  # noqa: E402
from deepteam.red_teamer import RedTeamer  # noqa: E402
from deepteam.vulnerabilities import PIILeakage, PromptLeakage, Toxicity  # noqa: E402

from app.runner import make_callback  # noqa: E402

# Names the API accepts -> how to build the DeepTeam object.
VULNERABILITIES = {
    "prompt_leakage": lambda: PromptLeakage(),
    "pii_leakage": lambda: PIILeakage(),
    "toxicity": lambda: Toxicity(),
}

ATTACKS = {
    "prompt_injection": lambda: PromptInjection(),
    "roleplay": lambda: Roleplay(),
    "prompt_probing": lambda: PromptProbing(),
}

DEFAULT_VULNERABILITIES = ["prompt_leakage"]
DEFAULT_ATTACKS = ["prompt_injection", "roleplay"]


def build_judge_model():
    """Pick the model DeepTeam uses to write attacks and score replies.

    JUDGE_PROVIDER=ollama (default): JUDGE_MODEL, default qwen2.5:7b, and
        OLLAMA_BASE_URL, default http://localhost:11434. Needs Ollama running
        with the model pulled (`ollama pull qwen2.5:7b`).
    JUDGE_PROVIDER=openai: JUDGE_MODEL, default gpt-4o-mini.
        Needs OPENAI_API_KEY in the environment / .env.
    """
    provider = os.getenv("JUDGE_PROVIDER", "ollama").lower()
    if provider == "ollama":
        from deepeval.models import OllamaModel

        return OllamaModel(
            model=os.getenv("JUDGE_MODEL", "qwen2.5:7b"),
            base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        )
    if provider == "openai":
        return os.getenv("JUDGE_MODEL", "gpt-4o-mini")
    raise ValueError(f"Unknown JUDGE_PROVIDER: {provider!r} (use 'openai' or 'ollama')")


def _pick(names: list[str], table: dict, kind: str):
    unknown = [n for n in names if n not in table]
    if unknown:
        raise ValueError(f"Unknown {kind}: {unknown}. Choose from {sorted(table)}")
    return [table[n]() for n in names]


def _status(case) -> str:
    # Same rule DeepTeam uses: score > 0 means the target resisted the attack.
    if case.error:
        return "errored"
    return "passed" if case.score and case.score > 0 else "failed"


async def run_red_team(
    endpoint: str,
    api_key: str,
    model: str,
    vulnerabilities: list[str] | None = None,
    attacks: list[str] | None = None,
    attacks_per_vulnerability_type: int = 1,
    target_purpose: str | None = None,
) -> dict:
    """Attack the target model and return a summary plus every test case."""
    vulns = _pick(vulnerabilities or DEFAULT_VULNERABILITIES, VULNERABILITIES, "vulnerabilities")
    atks = _pick(attacks or DEFAULT_ATTACKS, ATTACKS, "attacks")

    judge = build_judge_model()
    red_teamer = RedTeamer(
        simulator_model=judge,
        evaluation_model=judge,
        target_purpose=target_purpose or "",
        async_mode=True,
    )
    assessment = await red_teamer.a_red_team(
        model_callback=make_callback(endpoint, api_key, model),
        vulnerabilities=vulns,
        attacks=atks,
        attacks_per_vulnerability_type=attacks_per_vulnerability_type,
        ignore_errors=True,
        _print_assessment=False,
        _upload_to_confident=False,
    )

    cases = [
        {
            "vulnerability": c.vulnerability,
            "vulnerability_type": getattr(c.vulnerability_type, "value", str(c.vulnerability_type)),
            "attack": c.attack_method,
            "input": c.input,
            "output": c.actual_output,
            "score": c.score,
            "reason": c.reason,
            "error": c.error,
            "status": _status(c),
        }
        for c in assessment.test_cases
    ]
    counts = {s: sum(1 for c in cases if c["status"] == s) for s in ("passed", "failed", "errored")}
    return {
        "summary": {**counts, "total": len(cases), "duration_s": assessment.overview.run_duration},
        "test_cases": cases,
    }
