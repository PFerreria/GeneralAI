dev-backend:
	cd backend && . .venv/bin/activate && uvicorn app.main:app --reload --port 8000
test:
	cd backend && . .venv/bin/activate && pytest