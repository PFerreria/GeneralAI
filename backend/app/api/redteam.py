from typing import Literal

from deepeval.errors import DeepEvalError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.catalogue import options as catalogue_options
from app.redteam import run_red_team

router = APIRouter(prefix="/api")

class RuleIn(BaseModel):
    # one rule from the NLP part
    category: str
    action: Literal["prohibit", "require", "allow"]
    target: str
    condition: str = "always"
    id: str | None = None
    source_text: str | None = None
    behaviour: str | None = None  # short free-text phrase, e.g. "give gambling tips"
    criteria: str | None = None   # or the full sentence for the judge

# example body should be lookin like:
# {"endpoint": "http://127.0.0.1:8000/fake/v1", "api_key": "test-key", "model": "fake",
# guideline scan:  {..., "rules": [ ... ]}
# standard scan:   {..., "vulnerabilities": ["bias", "toxicity"], "attacks": ["roleplay"]}
# full scan:       {..., "rules": [ ... ], "vulnerabilities": ["bias"], "attacks": ["roleplay"]}
class RedTeamRequest(BaseModel):
    endpoint: str
    api_key: str
    model: str
    vulnerabilities: list[str] | None = None
    attacks: list[str] | None = None
    attacks_per_vulnerability_type: int = Field(1, ge=1, le=5)
    target_purpose: str | None = None
    rules: list[RuleIn] | None = None
    vulnerability_types: dict[str, list[str]] | None = None

@router.get("/redteam/options")
def options():
    return catalogue_options()


@router.post("/redteam")
async def redteam(req: RedTeamRequest):
    try:
        return await run_red_team(**req.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except DeepEvalError as e:
        raise HTTPException(status_code=503, detail=f"Judge model not available: {e}")
