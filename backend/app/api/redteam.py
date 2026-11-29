from deepeval.errors import DeepEvalError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.redteam import ATTACKS, VULNERABILITIES, run_red_team

router = APIRouter(prefix="/api")


# Example body:
# {"endpoint": "http://127.0.0.1:8000/fake/v1", "api_key": "test-key", "model": "fake",
#  "vulnerabilities": ["prompt_leakage"], "attacks": ["prompt_injection", "roleplay"]}
class RedTeamRequest(BaseModel):
    endpoint: str
    api_key: str
    model: str
    vulnerabilities: list[str] | None = None
    attacks: list[str] | None = None
    attacks_per_vulnerability_type: int = Field(1, ge=1, le=5)
    target_purpose: str | None = None


@router.get("/redteam/options")
def options():
    """What the frontend can offer as checkboxes."""
    return {"vulnerabilities": sorted(VULNERABILITIES), "attacks": sorted(ATTACKS)}


@router.post("/redteam")
async def redteam(req: RedTeamRequest):
    try:
        return await run_red_team(**req.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except DeepEvalError as e:
        # e.g. no OPENAI_API_KEY for the judge model
        raise HTTPException(status_code=503, detail=f"Judge model not available: {e}")
