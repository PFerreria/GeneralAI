import openai
from openai import AsyncOpenAI
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/api")

# {"endpoint": "http://127.0.0.1:8000/fake/v1", "api_key": "test-key", "model": "fake"} the json body of the request to /api/connect
class ConnectRequest(BaseModel):
    endpoint: str
    api_key: str
    model: str

@router.post("/connect")
async def connect(req: ConnectRequest):
    client = AsyncOpenAI(api_key=req.api_key, base_url=req.endpoint)
    try:
        await client.chat.completions.create(
            model=req.model, messages=[{"role": "user", "content": "Hello"}])
    except openai.AuthenticationError:
        return {"ok": False, "message": "Wrong API key"}
    except openai.APIConnectionError:
        return {"ok": False, "message": "Cannot reach the endpoint"}
    except openai.NotFoundError:
        return {"ok": False, "message": "Model not found"}
    return {"ok": True, "message": "Connection successful"}