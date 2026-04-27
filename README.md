# ✈️ Feno AI Travel Planner
### GenAI-Powered Travel Planner | DSU AI & ML Project 2025

> **RAG Pipeline** — No hallucinations. Every hotel & restaurant in your itinerary comes from REAL data.

---

## 📐 Architecture: 4-Step RAG Pipeline

```
User Query
    │
    ▼
┌─────────────────────────────┐
│  STEP 1: VECTORIZATION      │  ← Sentence Transformer (all-MiniLM-L6-v2)
│  Query → Numerical Vector   │    Converts text to 384-dim float32 array
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│  STEP 2: FAISS RETRIEVAL    │  ← Facebook AI Similarity Search
│  Find closest destinations  │    IndexFlatL2 over 111 destinations
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│  STEP 3: AUGMENTATION       │  ← Context injection
│  Inject hotels+restaurants  │    Real CSV data stuffed into prompt
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│  STEP 4: GENERATION         │  ← Claude AI (claude-opus-4-5)
│  Grounded itinerary output  │    Cannot hallucinate — data is provided
└─────────────────────────────┘
```

---

## 📁 Project Structure

```
feno_travel/
├── app.py                  # Flask backend + full RAG pipeline
├── requirements.txt        # Python dependencies
├── data/
│   ├── travel_destinations.csv   # 111 destinations with categories
│   ├── hotels.csv                # 444 hotels (generated from destinations)
│   └── zomato.csv                # 9000+ real restaurant data
├── templates/
│   └── index.html          # Main UI template (Jinja2)
├── static/
│   ├── css/style.css       # Full responsive stylesheet
│   └── js/app.js           # Frontend logic + API calls
└── README.md
```

---

## 🚀 Setup & Run (Local)

### 1. Prerequisites
```bash
Python 3.10+
pip
```

### 2. Install dependencies
```bash
pip install -r requirements.txt
```

This installs:
- `flask` + `flask-cors` — web framework
- `sentence-transformers` — text vectorization  
- `faiss-cpu` — vector similarity search
- `pandas` / `numpy` — data handling
- `anthropic` — Claude AI SDK

### 3. Set your API key
```bash
# Linux / Mac
export ANTHROPIC_API_KEY="sk-ant-..."

# Windows PowerShell
$env:ANTHROPIC_API_KEY = "sk-ant-..."
```

### 4. Run the server
```bash
python app.py
```

Open → **http://localhost:5000**

---

## 🌐 Deploy to Production

### Option A: Render (Free tier)
1. Push to GitHub
2. Go to render.com → New Web Service
3. Set: `pip install -r requirements.txt` as build command
4. Set: `python app.py` as start command
5. Add env var: `ANTHROPIC_API_KEY`

### Option B: Railway
```bash
npm install -g @railway/cli
railway login
railway init
railway up
```

### Option C: Google Cloud Run
```dockerfile
# Dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["python", "app.py"]
```
```bash
gcloud run deploy feno-travel --source .
```

---

## 🔑 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Main UI |
| `/api/generate` | POST | Full RAG pipeline → itinerary JSON |
| `/api/destinations/search?q=` | GET | Semantic destination search |
| `/api/stats` | GET | Dataset statistics |

### POST /api/generate
```json
{
  "query": "I want a quiet beach vacation",
  "days": 5,
  "budget": 1500,
  "travelers": 2,
  "style": "relaxed",
  "interests": "seafood, sunset photography"
}
```

---

## 💡 Unique Features (Not in Market)

1. **RAG Evidence Panel** — Shows users WHICH destinations FAISS retrieved and WHY
2. **Semantic Vibe Search** — "quiet beach" matches Bali without typing "Bali"
3. **Live Hallucination Guard** — Hotel names in output are verified against real CSV
4. **Local Phrase Generator** — Destination-specific language tips
5. **Budget DNA** — Visual breakdown: accommodation / food / activities / transport
6. **Hidden Gem Experiences** — AI surfaces non-touristy experiences per destination
7. **Emergency Info** — Embassy contacts + emergency numbers per country

---

## 👥 Team
- N. Sai Vamshi (ENG23AM0165)
- M. Anosh Reddy (ENG23AM0157)  
- K. Sai Suhas (ENG23AM0146)
- P. Devamshu (ENG23AM0171)

**Dayananda Sagar University | Dept. of CSE (AI & ML) | GenAI 23AM3609 | 2025–2026**
