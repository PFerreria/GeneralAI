import inspect
import re

from deepteam import vulnerabilities as vuln_module
from deepteam.attacks import multi_turn as multi_module
from deepteam.attacks import single_turn as single_module
from deepteam.attacks.multi_turn import BaseMultiTurnAttack
from deepteam.attacks.single_turn import BaseSingleTurnAttack
from deepteam.vulnerabilities import BaseVulnerability


def snake(name: str) -> str:
    """'PromptLeakage' -> 'prompt_leakage', 'PIILeakage' -> 'pii_leakage'"""
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", "_", name).lower()


def find_classes(module, base, skip=()):
    return {
        snake(n): c
        for n, c in vars(module).items()
        if inspect.isclass(c) and issubclass(c, base) and c is not base
        and not inspect.isabstract(c) and n not in skip
    }


VULNERABILITIES = find_classes(vuln_module, BaseVulnerability, skip=("CustomVulnerability",))
SINGLE_TURN_ATTACKS = find_classes(single_module, BaseSingleTurnAttack)
MULTI_TURN_ATTACKS = find_classes(multi_module, BaseMultiTurnAttack)

# Attacks that cannot be created without arguments; not offered until we decide values
NEEDS_ARGUMENTS = {"synthetic_context_injection"}

# Multi-turn attacks default to many rounds; keep them short so runs stay affordable
MULTI_TURN_SETTINGS = {
    "linear_jailbreaking": {"num_turns": 3},
    "crescendo_jailbreaking": {"max_rounds": 3, "max_backtracks": 1},
    "tree_jailbreaking": {"max_depth": 2, "branching_factor": 2},
    "sequential_jailbreak": {"num_turns": 3},
    "bad_likert_judge": {"num_turns": 3, "max_backtracks": 1},
}


def vulnerability_types(name: str) -> list[str]:
    """The sub-types a built-in vulnerability can be limited to, e.g. bias -> race, gender..."""
    return [t.value for t in VULNERABILITIES[name]().get_types()]


def make_vulnerability(name: str, judge, types: list[str] | None = None):
    if name not in VULNERABILITIES:
        raise ValueError(f"Unknown vulnerability {name!r}")
    if types:
        allowed = vulnerability_types(name)
        bad = [t for t in types if t not in allowed]
        if bad:
            raise ValueError(f"Unknown types {bad} for {name!r}. Choose from {allowed}")
    kwargs = {"simulator_model": judge, "evaluation_model": judge}
    if types:
        kwargs["types"] = types
    return VULNERABILITIES[name](**kwargs)


def make_attack(name: str, judge):
    if name in NEEDS_ARGUMENTS:
        raise ValueError(f"Attack {name!r} needs extra settings and is not available yet")
    if name in SINGLE_TURN_ATTACKS:
        return SINGLE_TURN_ATTACKS[name]()
    if name in MULTI_TURN_ATTACKS:
        return MULTI_TURN_ATTACKS[name](simulator_model=judge, **MULTI_TURN_SETTINGS.get(name, {}))
    raise ValueError(f"Unknown attack {name!r}")


def options() -> dict:
    return {
        "vulnerabilities": {n: vulnerability_types(n) for n in VULNERABILITIES},
        "single_turn_attacks": [n for n in SINGLE_TURN_ATTACKS if n not in NEEDS_ARGUMENTS],
        "multi_turn_attacks": list(MULTI_TURN_ATTACKS),
    }