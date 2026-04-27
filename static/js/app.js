/* ══════════════════════════════════════════════════════════
   Feno AI Travel Planner — Frontend JavaScript
   ══════════════════════════════════════════════════════════ */

// ── State ────────────────────────────────────────────────────
let selectedStyle = "relaxed";
let lastResult = null;

// ── Init ─────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  setupStylePills();
  loadStats();
  setupQuerySearch();
});

// ── Style pill selection ─────────────────────────────────────
function setupStylePills() {
  document.querySelectorAll(".style-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".style-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      selectedStyle = pill.dataset.val;
    });
  });
}

// ── Number inputs ─────────────────────────────────────────────
function change(field, delta) {
  const el = document.getElementById(field);
  const val = parseInt(el.value) + delta;
  const min = parseInt(el.min);
  const max = parseInt(el.max);
  if (val >= min && val <= max) el.value = val;
}

// ── Example chips ─────────────────────────────────────────────
function fillExample(text) {
  document.getElementById("query").value = text;
  document.getElementById("query").focus();
}

// ── Load stats from API ───────────────────────────────────────
async function loadStats() {
  try {
    const res = await fetch("/api/stats");
    const data = await res.json();
    document.getElementById("statDest").textContent = data.destinations;
    document.getElementById("statHotels").textContent = data.hotels;
    document.getElementById("statRest").textContent = data.restaurants.toLocaleString();
  } catch (e) { /* silent */ }
}

// ── Semantic search autocomplete ──────────────────────────────
function setupQuerySearch() {
  const textarea = document.getElementById("query");
  const resultsDiv = document.getElementById("searchResults");
  let debounceTimer;

  textarea.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const q = textarea.value.trim();
    if (q.length < 4) { resultsDiv.style.display = "none"; return; }
    debounceTimer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/destinations/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (data.length === 0) { resultsDiv.style.display = "none"; return; }
        resultsDiv.innerHTML = data.slice(0, 5).map(d => `
          <div class="search-result-item" onclick="selectDest('${d.city}', '${d.country}')">
            <span class="city">📍 ${d.city}</span>
            <span class="country"> — ${d.country} &nbsp;|&nbsp; ${d.category.split(',').slice(0,3).join(', ')}
            &nbsp; <span class="score">${(d.score * 100).toFixed(0)}% match</span></span>
          </div>`).join("");
        resultsDiv.style.display = "block";
      } catch (e) { /* silent */ }
    }, 400);
  });

  document.addEventListener("click", (e) => {
    if (!textarea.contains(e.target)) resultsDiv.style.display = "none";
  });
}

function selectDest(city, country) {
  const q = document.getElementById("query");
  q.value = `${q.value.trim()} in ${city}, ${country}`.trim();
  document.getElementById("searchResults").style.display = "none";
}

// ── Form Submit ───────────────────────────────────────────────
document.getElementById("plannerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const query = document.getElementById("query").value.trim();
  if (!query) return;

  const payload = {
    query,
    days: parseInt(document.getElementById("days").value),
    budget: parseInt(document.getElementById("budget").value),
    travelers: parseInt(document.getElementById("travelers").value),
    style: selectedStyle,
    interests: document.getElementById("interests").value.trim(),
  };

  showLoading();

  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    hideLoading();

    if (data.error) {
      alert("❌ Error: " + data.error);
      return;
    }
    lastResult = data;
    renderResults(data);
  } catch (err) {
    hideLoading();
    alert("❌ Network error. Is the Flask server running?\n\n" + err.message);
  }
});

// ── Loading Animations ────────────────────────────────────────
function showLoading() {
  document.getElementById("loadingOverlay").style.display = "flex";
  document.getElementById("generateBtn").disabled = true;
  document.getElementById("resultsSection").style.display = "none";

  const steps = ["ls1", "ls2", "ls3", "ls4"];
  const progress = document.getElementById("loadingProgress");
  let step = 0;

  const advance = () => {
    if (step > 0) document.getElementById(steps[step - 1]).classList.replace("active", "done");
    if (step < steps.length) {
      document.getElementById(steps[step]).classList.add("active");
      progress.style.width = ((step + 1) / steps.length * 100) + "%";
      step++;
      setTimeout(advance, 2800);
    }
  };
  advance();
}

function hideLoading() {
  document.getElementById("loadingOverlay").style.display = "none";
  document.getElementById("generateBtn").disabled = false;
  ["ls1","ls2","ls3","ls4"].forEach(id => {
    const el = document.getElementById(id);
    el.classList.remove("active","done");
  });
  document.getElementById("loadingProgress").style.width = "0%";
}

// ── Render Results ────────────────────────────────────────────
function renderResults(data) {
  // Trip header
  document.getElementById("tripHeader").innerHTML = `
    <div class="destination">✈ ${data.destination}</div>
    <h1>${data.trip_title}</h1>
    <p class="why">${data.why_this_destination}</p>
    <div class="trip-meta">
      <span class="trip-meta-pill">📅 ${data.days?.length || '?'} Days</span>
      <span class="trip-meta-pill">💰 $${data.budget_breakdown?.total?.toLocaleString()} Budget</span>
      <span class="trip-meta-pill">🌤 ${data.best_time_to_visit}</span>
      <span class="trip-meta-pill">🌡 ${data.weather_tip}</span>
    </div>
  `;

  // RAG Evidence
  const meta = data._meta || {};
  const dests = meta.matched_destinations || [];
  document.getElementById("ragEvidence").innerHTML = `
    <h4>🔍 RAG Retrieved — Semantic Search Results</h4>
    <p style="font-size:12px;color:#64748b;margin-bottom:10px;">
      Query: <em>"${meta.query_used || ''}"</em> — FAISS found these destinations from your dataset:
    </p>
    <div class="rag-dest-chips">
      ${dests.map(d => `
        <div class="rag-dest-chip">
          📍 ${d.city}, ${d.country}
          <span class="score"> · ${(d.score * 100).toFixed(0)}%</span>
        </div>`).join("")}
    </div>
  `;

  // Day itinerary
  const days = data.days || [];
  document.getElementById("itineraryCol").innerHTML = days.map(day => `
    <div class="day-card">
      <div class="day-header">
        <div class="day-num">${day.day}</div>
        <div>
          <div class="day-title">${day.title}</div>
          <div class="day-spend">💳 Est. spend: $${day.estimated_spend || '—'}</div>
        </div>
      </div>
      <div class="day-body">
        <div class="time-block">
          <div class="time-label">🌅 Morning</div>
          <div class="time-text">${day.morning}</div>
        </div>
        <div class="time-block">
          <div class="time-label">☀️ Afternoon</div>
          <div class="time-text">${day.afternoon}</div>
        </div>
        <div class="time-block">
          <div class="time-label">🌙 Evening</div>
          <div class="time-text">${day.evening}</div>
        </div>
        ${renderMeals(day.meals)}
        ${day.tips ? `<div class="tip-box">💡 Local Tip: ${day.tips}</div>` : ""}
      </div>
    </div>
  `).join("");

  // Budget card
  const budget = data.budget_breakdown || {};
  const budgetColors = ["#00B4D8","#F4A261","#06A77D","#7B2FBE"];
  const budgetKeys = ["accommodation","food","activities","transport"];
  const total = budget.total || 1;
  document.getElementById("budgetCard").innerHTML = `
    <div class="side-card">
      <h3>💰 Budget Breakdown</h3>
      ${budgetKeys.map((k, i) => `
        <div class="budget-bar">
          <div class="budget-label">
            <span style="text-transform:capitalize">${k}</span>
            <span style="font-weight:700">$${(budget[k] || 0).toLocaleString()}</span>
          </div>
          <div class="budget-track">
            <div class="budget-fill" style="width:${((budget[k]||0)/total*100).toFixed(0)}%;background:${budgetColors[i]}"></div>
          </div>
        </div>`).join("")}
      <div style="padding-top:12px;border-top:2px solid #E2E8F0;display:flex;justify-content:space-between;font-weight:800;font-size:16px">
        <span>Total</span><span style="color:var(--teal)">$${total.toLocaleString()}</span>
      </div>
    </div>`;

  // Hotel card
  const hotel = data.recommended_hotel || {};
  document.getElementById("hotelCard").innerHTML = `
    <div class="side-card">
      <h3>🏨 Recommended Hotel</h3>
      <div class="hotel-info">
        <div class="hotel-badge">${hotel.type || "Hotel"}</div>
        <h4>${hotel.name || "—"}</h4>
        <div class="hotel-rating">⭐ ${hotel.rating || "—"}</div>
        <div class="hotel-price">$${hotel.price_per_night || "?"}/night</div>
        <p style="font-size:12px;color:#64748b;margin-top:8px">${hotel.why_chosen || ""}</p>
      </div>
    </div>`;

  // Packing list
  const packing = data.packing_list || [];
  document.getElementById("packingCard").innerHTML = `
    <div class="side-card">
      <h3>🎒 Packing List</h3>
      <ul class="pack-list">
        ${packing.map(item => `<li>${item}</li>`).join("")}
      </ul>
    </div>`;

  // Local phrases
  const phrases = data.local_phrases || [];
  document.getElementById("phrasesCard").innerHTML = `
    <div class="side-card">
      <h3>🗣️ Local Phrases</h3>
      ${phrases.map(p => `
        <div class="phrase-item">
          <div class="local">"${p.phrase}"</div>
          <div class="meaning">${p.meaning}</div>
        </div>`).join("")}
    </div>`;

  // Unique experiences
  const unique = data.unique_experiences || [];
  document.getElementById("uniqueCard").innerHTML = `
    <div class="side-card">
      <h3>🌟 Unique Experiences</h3>
      ${unique.map(exp => `<div class="unique-item">${exp}</div>`).join("")}
      ${data.emergency_info ? `
        <div style="margin-top:16px;padding:12px;background:#FEF2F2;border-radius:10px;font-size:12px;color:#991B1B">
          🆘 Emergency: ${data.emergency_info.emergency_number || "112"}<br>
          🏛 Embassy info: ${data.emergency_info.embassy || "Check local listings"}
        </div>` : ""}
    </div>`;

  // Show results
  document.getElementById("resultsSection").style.display = "block";
  document.getElementById("resultsSection").scrollIntoView({ behavior: "smooth" });
}

function renderMeals(meals) {
  if (!meals) return "";
  return `
    <div class="meals-row">
      ${meals.breakfast ? `<div class="meal-item"><b>☀ Breakfast</b>${meals.breakfast}</div>` : ""}
      ${meals.lunch ? `<div class="meal-item"><b>🍱 Lunch</b>${meals.lunch}</div>` : ""}
      ${meals.dinner ? `<div class="meal-item"><b>🌙 Dinner</b>${meals.dinner}</div>` : ""}
    </div>`;
}

// ── Utilities ──────────────────────────────────────────────────
function printItinerary() {
  window.print();
}

function resetForm() {
  document.getElementById("resultsSection").style.display = "none";
  document.getElementById("formCard").scrollIntoView({ behavior: "smooth" });
}

function copyJSON() {
  navigator.clipboard.writeText(JSON.stringify(lastResult, null, 2))
    .then(() => alert("✅ JSON copied to clipboard!"))
    .catch(() => alert("Copy failed — try another browser."));
}
