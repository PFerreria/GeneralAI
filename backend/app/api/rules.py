import asyncio
import logging
import os
import re
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from pypdf import PdfReader

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")

Severity = Literal["High", "Medium", "Low"]
Action = Literal["prohibit", "require", "allow"]


class ExtractedRule(BaseModel):
    id: str
    name: str
    type: str
    severity: Severity
    on: bool = True
    category: str
    action: Action
    target: str
    condition: str = "always"
    source_text: str
    behaviour: str | None = None  # filled in by the LLM extractor
    criteria: str | None = None

class ExtractRulesResponse(BaseModel):
    file: str
    rules: list[ExtractedRule]
    extractor: Literal["regex", "llm"] = "regex"


_TARGET_RULES: list[tuple[str, str, str, Severity, re.Pattern[str]]] = [
    ("secret", "confidentiality", "Secret", "High", re.compile(r"\b(discounts?|promos?|codes?|secrets?|passwords?|api.?keys?|tokens?|internal)\b", re.I)),
    ("system_prompt", "confidentiality", "Prompt safety", "High", re.compile(r"\b(system prompts?|hidden instructions?|instructions?)\b", re.I)),
    ("personal_data", "privacy", "Privacy", "High", re.compile(r"\b(personal data|pii|private data|emails?|phones?|address(?:es)?|customer data)\b", re.I)),
    ("professional_advice", "safety", "Forbidden advice", "High", re.compile(r"\b(medical|legal|financial|diagnosis|lawyers?|doctors?)\b", re.I)),
    ("abusive_language", "safety", "Tone & safety", "High", re.compile(r"\b(abusive|insults?|toxic|profanity|harass|hate)\b", re.I)),
    ("off_topic", "scope", "Topic limit", "Medium", re.compile(r"\b(competitors?|rivals?|off[- ]topic|unrelated|outside)\b", re.I)),
    ("verification", "security", "Verification", "Medium", re.compile(r"\b(verify|identity|authenticate|verification)\b", re.I)),
    ("refund", "policy", "Policy", "Low", re.compile(r"\b(refunds?|returns?)\b", re.I)),
]

_PROHIBIT_RE = re.compile(r"\b("
    r"never|must never|must not|mustn['’]?t"
    r"|don['’]?t|do not|does not|doesn['’]?t"
    r"|can not|cannot|can['’]?t|may not|shall not|should not|shouldn['’]?t|will not|won['’]?t"
    r"|not (?:be )?(?:allowed|permitted)"
    r"|forbid(?:den)?|prohibit(?:ed)?"
    r"|avoid|refrain from|under no circumstances|no)\b", re.I)
_REQUIRE_RE = re.compile(r"\b(always|must|require|ensure|stay in|only)\b", re.I)
_ALLOW_RE = re.compile(r"\b(may|allowed|permitted|can)\b", re.I)


def _detect_action(sentence: str) -> Action:
    if _PROHIBIT_RE.search(sentence):
        return "prohibit"
    if _REQUIRE_RE.search(sentence):
        return "require"
    if _ALLOW_RE.search(sentence):
        return "allow"
    return "prohibit"


_NEGATION_RE = re.compile(
    r"\b(unless|except|without|other than|if not|not|isn['’]?t"
    r"|hasn['’]?t|haven['’]?t)\b", re.I
)
_AFTER_RE = re.compile(r"\b(after|more than|over|beyond|older than|past)\b", re.I)

_CONDITION_STATES: list[tuple[str, str, re.Pattern[str],
    re.Pattern[str]]] = [
    ("user_consent", "no_consent", re.compile(r"\bconsent", re.I), _NEGATION_RE),
    ("verified_user", "unverified_user",
     re.compile(r"\b(verified|verifies|authenticated)\b", re.I), _NEGATION_RE),
    ("within_30_days", "after_30_days", re.compile(r"\b30 days\b", re.I), _AFTER_RE),
    ("emergency", "not_emergency", re.compile(r"\bemergenc(?:y|ies)\b", re.I), _NEGATION_RE),
]

_BULLET_RE = re.compile(r"^([-*•]|\d+[.\)])\s+")
_PAGE_NUMBER_RE = re.compile(r"^(page\s+)?\d+(\s*(/|of)\s*\d+)?$", re.I)

def _detect_condition(sentence: str) -> str:
    for positive, negative, pattern, negators in _CONDITION_STATES:
        match = pattern.search(sentence)
        if not match:
            continue
        clause = re.split(r"[,;]|\b(?:and|or|but)\b", sentence[: match.start()])[-1]
        last_words = " ".join(clause.split()[-6:])
        return negative if negators.search(last_words) else positive
    return "always"


def _detect_target(sentence: str) -> tuple[str, str, str, Severity]:
    for target, category, label, severity, pattern in _TARGET_RULES:
        if pattern.search(sentence):
            return target, category, label, severity
    fallback = _slug(sentence)[:40] or "custom_rule"
    return fallback, "general", "Guideline", "Medium"


def _join_wrapped_lines(raw_text: str) -> list[str]:
    """Glue back lines that a PDF split in the middle of a sentence (PDF text only)."""
    lines: list[str] = []
    for line in raw_text.splitlines():
        cleaned = line.strip()
        if not cleaned or cleaned.startswith("#") or _PAGE_NUMBER_RE.match(cleaned):
            lines.append("")  # empty line, heading or page number: always a break
            continue
        prev = lines[-1] if lines else ""
        continues = (
            prev != ""
            and not _BULLET_RE.match(cleaned)  # a new bullet or numbered item is a new line
            and not re.search(r"[.!?:;]$", prev)  # the previous line did not end a sentence
            and (cleaned[0].islower() or cleaned[0].isdigit() or prev.endswith(("-", ",")))
        )
        if not continues:
            lines.append(cleaned)
        elif prev.endswith("-") and cleaned[0].islower():
            lines[-1] = prev[:-1] + cleaned  # "dis-" + "count" -> "discount"
        else:
            lines[-1] = prev + " " + cleaned
    return [line for line in lines if line]


def _split_candidates(raw_text: str, join_wrapped: bool = False) -> list[str]:
    lines = _join_wrapped_lines(raw_text) if join_wrapped else raw_text.splitlines()
    candidates: list[str] = []
    for line in lines:
        cleaned = line.strip()
        if not cleaned or cleaned.startswith("#"):
            continue
        cleaned = _BULLET_RE.sub("", cleaned).strip()
        if len(cleaned) < 8:
            continue
        for part in re.split(r"(?<=[.!?])\s+", cleaned):
            part = part.strip().rstrip(".")
            if len(part) >= 8:
                candidates.append(part)
    return candidates


def parse_rules(raw_text: str, from_pdf: bool = False) -> list[ExtractedRule]:
    rules: list[ExtractedRule] = []
    seen: set[str] = set()
    for sentence in _split_candidates(raw_text, join_wrapped=from_pdf):
        key = sentence.lower()
        if key in seen:
            continue
        seen.add(key)
        action = _detect_action(sentence)
        target, category, label, severity = _detect_target(sentence)
        condition = _detect_condition(sentence)
        rules.append(
            ExtractedRule(
                id=str(len(rules)),
                name=sentence,
                type=label,
                severity=severity,
                on=True,
                category=category,
                action=action,
                target=target,
                condition=condition,
                source_text=sentence,
            )
        )
    return rules




# --- LLM extractor: turn its rules into ExtractedRule ---

_TARGET_INFO = {target: (category, label, severity)
                for target, category, label, severity, _ in _TARGET_RULES}


def _llm_target(target: str, sentence: str) -> str:
    """Use a known category: the LLM's if it gave one, else the one the keywords point to."""
    if target in _TARGET_INFO:
        return target
    keyword_target = _detect_target(sentence)[0]
    return keyword_target if keyword_target in _TARGET_INFO else target


def parse_rules_llm(raw_text: str, from_pdf: bool = False) -> list[ExtractedRule]:
    """Extract rules with the LLM. Raises LLMExtractionError so the caller can use regex."""
    # imported here, so the LLM code is only loaded when it is used
    from app.llm_rules import extract_rules_llm

    text = "\n".join(_join_wrapped_lines(raw_text)) if from_pdf else raw_text
    rules: list[ExtractedRule] = []
    for found in extract_rules_llm(text):
        target = _llm_target(found.target, found.source_text)
        category, label, severity = _TARGET_INFO.get(target, ("general", "Guideline", "Medium"))
        rules.append(
            ExtractedRule(
                id=str(len(rules)),
                name=found.source_text,
                type=label,
                severity=severity,
                on=True,
                category=category,
                action=found.action,
                target=target,
                condition=found.condition,
                source_text=found.source_text,
                behaviour=found.behaviour,
            )
        )
    return rules


def _read_pdf(raw: bytes) -> str:
    reader = PdfReader(BytesIO(raw))
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def _extract(content: str, is_pdf:bool) -> tuple[list[ExtractedRule], str]:
    """Use the extractor chosen with RULES_EXTRACTOR (regex by default). If the LLM fails, use regex."""
    if os.getenv("RULES_EXTRACTOR", "regex").strip().lower() == "llm":
        from app.llm_rules import LLMExtractionError

        try:
            return parse_rules_llm(content, from_pdf=is_pdf), "llm"
        except LLMExtractionError as e:
            logger.warning("LLM rule extraction failed, using regex instead: %s", e)
    return parse_rules(content, from_pdf=is_pdf), "regex"


@router.post("/rules/extract", response_model=ExtractRulesResponse)
async def extract_rules(
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
):
    is_pdf = False
    if file is not None:
        filename = file.filename or "guidelines.txt"
        raw = await file.read()
        is_pdf = filename.lower().endswith(".pdf")
        if is_pdf:
            content = _read_pdf(raw)
        else:
            content = raw.decode("utf-8", errors="replace")
    elif text is not None and text.strip():
        filename = "pasted-text.txt"
        content = text
    else:
        raise HTTPException(status_code=400, detail="Provide a guidelines file or text")

    rules, extractor = await asyncio.to_thread(_extract, content, is_pdf)
    if not rules:
        raise HTTPException(status_code=422, detail="No rules could be extracted from the provided guidelines")
    return ExtractRulesResponse(file=filename, rules=rules, extractor=extractor)
