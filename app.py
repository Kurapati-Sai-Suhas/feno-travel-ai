"""
Feno AI Travel Planner - Flask Backend
RAG Pipeline: Vectorize → FAISS Retrieve → Augment → Generate (Gemini)
"""

import os, json, re, time
from flask import Flask, render_template, request, jsonify, session
from flask_cors import CORS
import pandas as pd
import numpy as np
from sentence_transformers import SentenceTransformer
import faiss
import google.generativeai as genai

app = Flask(__name__)
app.secret_key = os.urandom(24)
CORS(app)

# ─── Load Data ──────────────────────────────────────────────────────────────
DATA_DIR = os.path.join(os.path.dirname(__file__), "data")

destinations_df = pd.read_csv(os.path.join(DATA_DIR, "travel_destinations.csv"))
hotels_df = pd.read_csv(os.path.join(DATA_DIR, "hotels.csv"))
restaurants_df = pd.read_csv(
    os.path.join(DATA_DIR, "zomato.csv"), encoding="latin-1"
)

# ─── STEP 1: VECTORIZATION ──────────────────────────────────────────────────
print("🧠 Loading Sentence Transformer model...")
model = SentenceTransformer("all-MiniLM-L6-v2")

def build_destination_text(row):
    return f"{row['City']}, {row['Country']}: {row['Category']}. Best time: {row['Best_Time_to_Travel']}"

dest_texts = destinations_df.apply(build_destination_text, axis=1).tolist()
dest_labels = destinations_df["City"].tolist()

print("⚡ Building FAISS index...")
embeddings = model.encode(dest_texts, show_progress_bar=False)
embeddings = np.array(embeddings).astype("float32")

# ─── STEP 2: FAISS INDEX ────────────────────────────────────────────────────
dim = embeddings.shape[1]
faiss_index = faiss.IndexFlatL2(dim)
faiss_index.add(embeddings)
print(f"✅ FAISS index ready — {faiss_index.ntotal} destinations indexed")


def semantic_search(query: str, top_k: int = 5) -> list[dict]:
    """FAISS semantic search over destination vectors."""
    q_vec = model.encode([query]).astype("float32")
    distances, indices = faiss_index.search(q_vec, top_k)
    results = []
    for dist, idx in zip(distances[0], indices[0]):
        if idx < len(destinations_df):
            row = destinations_df.iloc[idx]
            results.append({
                "city": row["City"],
                "country": row["Country"],
                "category": row["Category"],
                "best_time": row["Best_Time_to_Travel"],
                "score": float(1 / (1 + dist)),  # similarity score
            })
    return results


def get_hotels_for_city(city: str, budget_per_night: float, top_k: int = 3) -> list[dict]:
    """Get top-rated hotels for a city within budget."""
    city_hotels = hotels_df[hotels_df["City"].str.lower() == city.lower()].copy()
    if city_hotels.empty:
        # Fallback: grab top hotels from any city
        city_hotels = hotels_df.nlargest(top_k, "Rating")
    if budget_per_night > 0:
        city_hotels = city_hotels[city_hotels["Price per Night (USD)"] <= budget_per_night * 1.2]
    if city_hotels.empty:
        city_hotels = hotels_df[hotels_df["City"].str.lower() == city.lower()]
    top = city_hotels.nlargest(top_k, "Rating")
    return top[["Hotel Name", "Type", "Price per Night (USD)", "Rating", "Amenities"]].to_dict("records")


def get_restaurants_for_city(city: str, top_k: int = 3) -> list[dict]:
    """Get top-rated restaurants for a city."""
    city_rest = restaurants_df[restaurants_df["City"].str.lower() == city.lower()].copy()
    if city_rest.empty:
        return []
    top = city_rest.nlargest(top_k, "Aggregate rating")
    return top[["Restaurant Name", "Cuisines", "Average Cost for two", "Aggregate rating"]].to_dict("records")


# ─── STEP 3+4: AUGMENT + GENERATE ──────────────────────────────────────────

# Initialize Gemini Client
genai.configure(api_key=os.environ.get("GEMINI_API_KEY"))

def build_prompt(user_prefs: dict, destinations: list, hotels: list, restaurants: list) -> str:
    """Step 3: Context Augmentation — build the grounded prompt."""
    dest_block = "\n".join([
        f"- {d['city']}, {d['country']} | Vibe: {d['category'][:80]} | Best time: {d['best_time']}"
        for d in destinations
    ])
    hotel_block = "\n".join([
        f"  • {h['Hotel Name']} ({h['Type']}) — ${h['Price per Night (USD)']}/night | ⭐ {h['Rating']} | {h['Amenities'][:60]}"
        for h in hotels
    ])
    rest_block = "\n".join([
        f"  • {r['Restaurant Name']} | {r['Cuisines'][:50]} | Cost for 2: {r.get('Average Cost for two','?')} | ⭐ {r['Aggregate rating']}"
        for r in restaurants
    ]) if restaurants else "  • Local restaurants recommended on-site"

    prompt = f"""You are Feno AI, an expert travel planner. Generate a detailed, enthusiastic, and personalized travel itinerary using ONLY the data provided below. Do NOT invent hotels or restaurants not listed.

═══ USER PREFERENCES ═══
• Destination interest: {user_prefs['query']}
• Duration: {user_prefs['days']} days
• Budget: ${user_prefs['budget']} total (approx ${user_prefs['budget']//user_prefs['days']}/day)
• Travelers: {user_prefs['travelers']}
• Travel style: {user_prefs['style']}
• Special interests: {user_prefs.get('interests', 'General exploration')}

═══ MATCHED DESTINATIONS (from semantic search) ═══
{dest_block}

═══ AVAILABLE HOTELS (real data) ═══
{hotel_block}

═══ AVAILABLE RESTAURANTS (real data) ═══
{rest_block}

═══ YOUR TASK ═══
Create a complete {user_prefs['days']}-day itinerary. Structure your response as valid JSON with this exact schema:

{{
  "destination": "City, Country",
  "trip_title": "Catchy trip name",
  "why_this_destination": "2-3 sentence explanation",
  "budget_breakdown": {{
    "accommodation": number,
    "food": number,
    "activities": number,
    "transport": number,
    "total": number
  }},
  "recommended_hotel": {{
    "name": "from the hotel list above",
    "type": "...",
    "price_per_night": number,
    "rating": number,
    "why_chosen": "reason"
  }},
  "days": [
    {{
      "day": 1,
      "title": "Day title",
      "morning": "Activity description",
      "afternoon": "Activity description",
      "evening": "Activity description",
      "meals": {{"breakfast": "...", "lunch": "...", "dinner": "restaurant from list or local suggestion"}},
      "tips": "Local tip",
      "estimated_spend": number
    }}
  ],
  "packing_list": ["item1", "item2"],
  "local_phrases": [{{"phrase": "...", "meaning": "..."}}],
  "best_time_to_visit": "...",
  "unique_experiences": ["experience1", "experience2"],
  "weather_tip": "...",
  "emergency_info": {{"embassy": "...", "emergency_number": "..."}}
}}

Respond with ONLY the JSON — no markdown, no extra text."""
    return prompt


def generate_itinerary(user_prefs: dict) -> dict:
    """Full RAG pipeline: Search → Augment → Generate."""
    
    # STEP 2: Semantic Retrieval
    query = f"{user_prefs['query']} {user_prefs['style']} {user_prefs.get('interests', '')}"
    matched_destinations = semantic_search(query, top_k=5)
    
    if not matched_destinations:
        return {"error": "No destinations found for your query."}

    # Pick primary destination
    primary = matched_destinations[0]
    city = primary["city"]
    
    # Get hotels and restaurants
    budget_per_night = user_prefs["budget"] / max(user_prefs["days"], 1) * 0.35
    hotels = get_hotels_for_city(city, budget_per_night, top_k=3)
    restaurants = get_restaurants_for_city(city, top_k=4)

    # STEP 3: Context Augmentation
    prompt = build_prompt(user_prefs, matched_destinations[:3], hotels, restaurants)

    # STEP 4: Grounded Generation (Using Gemini)
    ai_model = genai.GenerativeModel('gemini-flash-latest')
    response = ai_model.generate_content(prompt)
    
    raw = response.text.strip()
    # Clean JSON
    raw = re.sub(r"```json\s*", "", raw)
    raw = re.sub(r"```\s*", "", raw)
    
    itinerary = json.loads(raw)
    
    # Inject metadata
    itinerary["_meta"] = {
        "matched_destinations": matched_destinations,
        "pipeline": ["vectorize", "faiss_search", "context_augment", "llm_generate"],
        "model": "Feno AI (Gemini 1.5 Flash + FAISS + Sentence Transformers)",
        "query_used": query,
    }
    
    return itinerary


# ─── ROUTES ────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/generate", methods=["POST"])
def api_generate():
    data = request.get_json()
    required = ["query", "days", "budget", "travelers", "style"]
    for field in required:
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    try:
        data["days"] = int(data["days"])
        data["budget"] = int(data["budget"])
        data["travelers"] = int(data["travelers"])
        
        result = generate_itinerary(data)
        return jsonify(result)
    except json.JSONDecodeError as e:
        return jsonify({"error": f"Failed to parse AI response: {str(e)}"}), 500
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/destinations/search", methods=["GET"])
def api_search():
    """Quick destination search for autocomplete."""
    q = request.args.get("q", "")
    if len(q) < 2:
        return jsonify([])
    results = semantic_search(q, top_k=8)
    return jsonify(results)


@app.route("/api/stats", methods=["GET"])
def api_stats():
    return jsonify({
        "destinations": len(destinations_df),
        "hotels": len(hotels_df),
        "restaurants": len(restaurants_df),
        "countries": destinations_df["Country"].nunique(),
    })


if __name__ == "__main__":
    app.run(debug=True, port=5000)