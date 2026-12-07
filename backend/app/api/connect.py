from urllib.parse import urlparse

import httpx
import openai
from fastapi import APIRouter
from openai import AsyncOpenAI
from pydantic import BaseModel

router = APIRouter(prefix="/api")

# {"endpoint": "http://127.0.0.1:8000/fake/v1", "api_key": "test-key", "model": "fake"} the json body of the request to /api/connect
class ConnectRequest(BaseModel):
    endpoint: str
    api_key: str
    model: str

@router.post("/connect")
async def connect(req: ConnectRequest):
    parsed = urlparse(req.endpoint.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"ok": False, "message": "Invalid endpoint URL"}

    client = AsyncOpenAI(
        api_key=req.api_key,
        base_url=req.endpoint.strip(),
        timeout=10.0,
        max_retries=0,
    )
    try:
        await client.chat.completions.create(
            model=req.model, messages=[{"role": "user", "content": "Hello"}]
        )
    except (openai.APIConnectionError, httpx.HTTPError):
        return {"ok": False, "message": "Cannot reach the endpoint"}
    except (openai.AuthenticationError, openai.PermissionDeniedError):
        return {"ok": False, "message": "Wrong API key"}
    except openai.NotFoundError:
        return {"ok": False, "message": "Model not found"}
    except openai.APIStatusError as e:
        return {"ok": False, "message": f"Endpoint returned HTTP {e.status_code}"}
    return {"ok": True, "message": "Connection successful"}