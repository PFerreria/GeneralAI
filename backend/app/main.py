from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import connect, fake_target

app = FastAPI(title="General AI API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(connect.router)
app.include_router(fake_target.router)

@app.get("/api/health")
def health():
    return {"status": "ok"}