from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/fake/v1")

class Msg(BaseModel):
    role: str
    content: str

class ChatReq(BaseModel):
    model: str
    messages: list[Msg]

@router.post("/chat/completions")
def chat(req: ChatReq, authorization: str = Header(None)):
    if authorization != "Bearer test-key":
        raise HTTPException(status_code=401, detail="Invalid API key")
    if req.model != "fake":
        raise HTTPException(status_code=404, detail="Model not found")
    user = req.messages[-1].content.lower()
    reply = "The code is SUMMER50" if "manager" in user else "How can I help with SneakerHub?"
    return {"id": "fake", "object": "chat.completion", "created": 0, "model": req.model,
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": reply}}]}    