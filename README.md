# TRUSTLENS

An explainable misinformation-investigation platform. It takes text, a URL or an image, extracts claims, gathers web evidence, analyses sources and manipulation tactics, and produces an explainable Trust Score with an evidence graph.

## Features
- Claim extraction and classification (Google Gemini)
- Web evidence retrieval and stance analysis (Tavily + Gemini)
- Source credibility and echo-chamber detection
- Manipulation tactic detection
- URL article extraction with SSRF protection
- Image text extraction and metadata inspection
- Claim mutation comparison
- AI text indicators: stylometric heuristics only, not proof of AI authorship

## Tech stack
FastAPI (Python) backend; React, Vite and Tailwind CSS frontend.

## Run locally (Windows PowerShell)
You need Python, Node.js, a Gemini API key and a Tavily API key.

Backend:
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # then add your API keys
uvicorn main:app --reload
```

Frontend (second terminal):
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5173. API docs are at http://localhost:8000/docs.
