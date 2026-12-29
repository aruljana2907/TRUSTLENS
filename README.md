# 🔍 TRUSTLENS

**TRUSTLENS** is an explainable misinformation-investigation platform. It takes user-provided text or URLs, extracts claims, retrieves supporting/refuting evidence, verifies source independence, checks for manipulative techniques, and presents an explainable Trust Score with an interactive evidence graph.

- **AI Text Indicators (Stylometric Heuristics):** Surfaces deterministic stylistic patterns commonly associated with AI-generated writing (`POST /text/ai-indicators` — sentence-length uniformity, contraction usage, formulaic transition density, and repetitive sentence openers) with an explicit disclaimer that these are heuristic indicators, not a classifier or proof of AI authorship.

---

## 📁 Project Structure (Step 1)

```text
TRUSTLENS/
├── .gitignore              # Ignores sensitive .env files and virtual environments
├── README.md               # Project documentation and quickstart instructions
└── backend/
    ├── .env.example        # Template for necessary API keys (Gemini, Tavily)
    ├── main.py             # FastAPI entry point with CORS & /health endpoint
    └── requirements.txt    # Python dependencies (FastAPI, Uvicorn, etc.)
```

---

## 🚀 Quickstart Guide (Running the Backend)

Follow these simple steps in your terminal (PowerShell or Command Prompt on Windows).

### 1. Open Terminal and Navigate to Backend
```powershell
cd backend
```

### 2. Create and Activate a Virtual Environment
A virtual environment keeps your project dependencies isolated from other Python projects.

- **Create the environment:**
  ```powershell
  python -m venv .venv
  ```

- **Activate the environment (Windows PowerShell):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  ```
  *(If PowerShell gives an execution policy error, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` and then run the activate command again).*

- *(Alternative for Windows Command Prompt - cmd.exe):*
  ```cmd
  .\.venv\Scripts\activate.bat
  ```

### 3. Install Dependencies
Install the required packages:
```powershell
pip install -r requirements.txt
```

### 4. Set Up Environment File
Create a `.env` file from the provided template:
- On PowerShell:
  ```powershell
  Copy-Item .env.example .env
  ```
- On CMD:
  ```cmd
  copy .env.example .env
  ```
*(You can fill in your API keys in `.env` later as we implement upcoming steps).*

### 5. Start the FastAPI Development Server
Run the application using Uvicorn with auto-reload:
```powershell
uvicorn main:app --reload
```

---

## 🧪 Testing the Health Endpoint

Once the server is running, open your web browser or use curl:

1. **Interactive API Docs (Swagger UI):**
   [http://localhost:8000/docs](http://localhost:8000/docs)
   - Click on `GET /health` -> **Try it out** -> **Execute**.
   - You should receive a `200 OK` with response `{"status": "ok"}`.

2. **Direct Health Check Endpoint:**
   [http://localhost:8000/health](http://localhost:8000/health)
   - Returns:
     ```json
     {
       "status": "ok"
     }
     ```

3. **Welcome Endpoint:**
   [http://localhost:8000/](http://localhost:8000/)
