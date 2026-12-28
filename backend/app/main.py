import os

os.environ.setdefault("DEEPTEAM_TELEMETRY_OPT_OUT", "YES")
os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "1")

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import connect, fake_target, redteam, rules

load_dotenv()

app = FastAPI(title="General AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(connect.router)
if os.getenv("ENABLE_FAKE_TARGET", "1") == "1":  # set to 0 once you only test real targets
    app.include_router(fake_target.router)
app.include_router(redteam.router)
app.include_router(rules.router)

@app.get("/api/health")
def health():
    return {"status": "ok"}