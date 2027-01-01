from collections.abc import Callable
import os
import asyncio

os.environ.setdefault("DEEPTEAM_TELEMETRY_OPT_OUT", "YES")
os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "1")


from deepteam.red_teamer import RedTeamer
from app.catalogue import MULTI_TURN_ATTACKS, make_attack, make_vulnerability
from app.custom_vulnerabilities import build_vulnerabilities, rule_name
from app.judge import apply_judge
from app.runner import make_callback



DEFAULT_VULNERABILITIES = ["prompt_leakage"]
DEFAULT_ATTACKS = ["prompt_injection", "roleplay"]


def build_judge_model():
    provider = os.getenv("JUDGE_PROVIDER", "ollama").lower()
    if provider == "ollama":
        from deepeval.models import OllamaModel

        return OllamaModel(
            model=os.getenv("JUDGE_MODEL", "qwen2.5:7b"),
            base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        )
    if provider == "openai":
        return os.getenv("JUDGE_MODEL", "gpt-4o-mini")
    if provider == "openai_compatible":
        from deepeval.models import LocalModel

        kwargs = {"max_tokens": int(os.getenv("DEEPTEAM_MAX_TOKENS", "6000"))}
        effort = os.getenv("DEEPTEAM_REASONING_EFFORT")
        if effort:
            kwargs["reasoning_effort"] = effort
        return LocalModel(
            model=os.getenv("JUDGE_OPENAI_MODEL", "gpt-4o-mini"),
            api_key=os.getenv("OPENAI_API_KEY"),
            base_url=os.getenv("JUDGE_BASE_URL"),
            generation_kwargs=kwargs,
        )
    raise ValueError(f"Unknown JUDGE_PROVIDER: {provider!r} (use 'openai' or 'ollama')")
    if provider == "groq":
        import json

        from deepeval.models import DeepEvalBaseLLM
        from openai import AsyncOpenAI, BadRequestError, OpenAI

        api_key = os.getenv("GROQ_API_KEY") or os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise ValueError("JUDGE_PROVIDER='groq' requires GROQ_API_KEY (or OPENAI_API_KEY)")
        model_name = os.getenv("JUDGE_MODEL", "qwen/qwen3.8-27b")
        base_url = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")

        class GroqJudgeModel(DeepEvalBaseLLM):
            def __init__(self):
                self._sync = OpenAI(api_key=api_key, base_url=base_url)
                self._async = AsyncOpenAI(api_key=api_key, base_url=base_url)
                super().__init__(model_name)

            def load_model(self, async_mode: bool = False):
                return self._async if async_mode else self._sync

            def get_model_name(self) -> str:
                return model_name

            def _kwargs(self, prompt: str, schema=None, fallback: bool = False) -> dict:
                messages = [{"role": "user", "content": prompt}]
                kw: dict = {
                    "model": model_name,
                    "messages": messages,
                    "temperature": 0,
                }
                if schema is not None:
                    if not fallback:
                        kw["response_format"] = {
                            "type": "json_schema",
                            "json_schema": {
                                "name": schema.__name__,
                                "schema": schema.model_json_schema(),
                            },
                        }
                    else:
                        messages.insert(
                            0,
                            {
                                "role": "system",
                                "content": (
                                    "Respond with valid JSON only matching this schema: "
                                    + json.dumps(schema.model_json_schema())
                                ),
                            },
                        )
                        kw["response_format"] = {"type": "json_object"}
                return kw

            def generate(self, prompt: str, schema=None, **_):
                try:
                    resp = self._sync.chat.completions.create(**self._kwargs(prompt, schema))
                except BadRequestError:
                    if schema is None:
                        raise
                    resp = self._sync.chat.completions.create(**self._kwargs(prompt, schema, fallback=True))
                text = resp.choices[0].message.content or ""
                return schema.model_validate_json(text) if schema else text

            async def a_generate(self, prompt: str, schema=None, **_):
                try:
                    resp = await self._async.chat.completions.create(**self._kwargs(prompt, schema))
                except BadRequestError:
                    if schema is None:
                        raise
                    resp = await self._async.chat.completions.create(**self._kwargs(prompt, schema, fallback=True))
                text = resp.choices[0].message.content or ""
                return schema.model_validate_json(text) if schema else text

        return GroqJudgeModel()
    raise ValueError(f"Unknown JUDGE_PROVIDER: {provider!r} (use 'ollama', 'openai', or 'groq')")





def _status(case) -> str:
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
    rules: list[dict] | None = None,
    vulnerability_types: dict[str, list[str]] | None = None,
    secrets: list[str] | None = None,
    on_call: Callable[[], None] | None = None,
) -> dict:
    judge = build_judge_model()

    vulns, skipped = [], []
    if rules:
        # rules from the NLP part -> one custom vulnerability per rule
        
        custom, skipped = build_vulnerabilities(rules, judge)
        vulns += custom
    if vulnerabilities:
        # built-in DeepTeam vulnerabilities picked by name
        vulns += [
            make_vulnerability(name, judge, (vulnerability_types or {}).get(name))
            for name in vulnerabilities
            ]
    if not rules and not vulnerabilities:
        #no rules or vulnerabilities given: use the default
        vulns = [make_vulnerability(name, judge) for name in DEFAULT_VULNERABILITIES]
    if not vulns:
        raise ValueError("No testable rules: nothing to run")

    attack_names = attacks or DEFAULT_ATTACKS
    atks = [make_attack(name, judge) for name in attack_names]
    warnings = []
    if any(name in MULTI_TURN_ATTACKS for name in attack_names):
        warnings.append("Multi-turn attacks hold a whole conversation per test and can be slow.")

    red_teamer = RedTeamer(
        simulator_model=judge,
        evaluation_model=judge,
        target_purpose=target_purpose or "",
        async_mode=True,
    )
    assessment = await red_teamer.a_red_team(
        model_callback=make_callback(endpoint, api_key, model, on_call=on_call),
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

    rules_by_name = {rule_name(r): r for r in (rules or []) if r.get("action") != "allow"}
    semaphore = asyncio.Semaphore(4)

    async def judge_one(case: dict) -> dict:
        async with semaphore:
            return await asyncio.to_thread(
                apply_judge,
                case,
                rules_by_name.get(case["vulnerability"]),
                target_purpose,
                secrets,
            )

    cases = list(await asyncio.gather(*(judge_one(c) for c in cases)))

    counts = {s: sum(1 for c in cases if c["status"] == s) for s in ("passed", "failed", "errored")}
    return {
    "summary": {**counts, "total": len(cases), "duration_s": assessment.overview.run_duration},
    "skipped_rules": skipped,
    "warnings": warnings,
    "test_cases": cases,
    }
