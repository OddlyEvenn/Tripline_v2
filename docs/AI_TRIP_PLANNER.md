# Implementation Plan: Natural-Language AI Trip Planner + Auto-Seat Selector

> [!NOTE]
> This document outlines the full architecture, backend endpoints, AI orchestration logic, auto-seat matching algorithm, and frontend UI integration for the **Natural-Language AI Trip Planner + Auto-Seat Selector** feature in Tripline. **No code will be modified until you approve this plan.**

---

## 1. Feature Overview & User Flow

### What the User Experiences
1. On the **Landing Page** (accessible **without logging in**), the user sees an **"Ask Tripline AI"** prompt bar with quick-try chips (e.g., *"Cheapest flight from Mumbai to Delhi tomorrow, window seat"* or *"Fastest trip from Ahmedabad to Bengaluru this Friday for 2 passengers"*).
2. The user types any natural-language request and clicks **Plan Trip** — `POST /api/ai/plan-trip` is a **public endpoint** (no auth required) so any visitor can immediately try the AI planner and see live routes + recommended seats.
3. **Backend AI Pipeline** executes in 3 deterministic stages:
   - **Stage 1 — Intent Extraction (Groq API)**: Parses unstructured text into structured parameters (`originCity`, `destinationCity`, `travelDate`, `optimizationMode`, `passengers`, `seatPreference`: `WINDOW` | `AISLE` | `MIDDLE` | `ANY`).
   - **Stage 2 — Graph Routing (`routerService.findRoutes`)**: Runs your existing Schedule-Aware Dijkstra search against live NeonDB inventory so **zero hallucinated flights or prices** are ever returned.
   - **Stage 3 — Auto-Seat Selection (`autoSeatService`)**: For the top recommended route(s), inspects each leg's seat map (lazily generating seats if needed), scores available seats against the user's preference (e.g., `A`/`F` for Window, `C`/`D` for Aisle, adjacent seats if `passengers > 1`), and returns pre-selected seat recommendations.
4. **Frontend Result Card & Login-to-Book Flow**:
   - Displays the AI-picked itinerary, a short human-readable explanation (*"Found a direct IndiGo flight on Nov 28 for ₹4,250 and pre-selected window seat 12A"*), and a **1-click "Book with Recommended Seats"** button.
   - **If already logged in**: Navigates directly to `/booking` with `route`, `recommendedSeats`, and `passengerCount` pre-populated.
   - **If NOT logged in**: Redirects to `/login` with the pending booking state preserved (via React Router `state` + `sessionStorage` backup). Immediately after successful login, `LoginPage.jsx` redirects directly to `/booking` (instead of `/dashboard`) with the AI-recommended route and seats ready for passenger confirmation and Stripe payment.

---

## 2. Backend Architecture (`server/`)

### 2.1 New Files to Create

| File | Responsibility |
| :--- | :--- |
| `server/src/services/aiPlannerService.js` | Calls Groq API (`https://api.groq.com/openai/v1/chat/completions` with `llama-3.3-70b-versatile` and `response_format: { type: "json_object" }`) via Node's built-in `fetch` to parse the user's natural-language query into validated trip parameters; resolves city aliases (e.g., `"Bombay"` → `"Mumbai"`, `"BLR"` → `"Bengaluru"`) against `stationService.getActiveCities()`. |
| `server/src/services/autoSeatService.js` | Given a route's `legs` and `{ passengers, seatPreference }`, fetches/generates seat maps via `seatManagementService` and picks the best available seat(s) per leg (supporting `WINDOW`, `AISLE`, `MIDDLE`, `ANY`, and adjacent-seat grouping for multiple passengers). |
| `server/src/controllers/aiController.js` | Validates `POST /api/ai/plan-trip` request body (`{ prompt }`), invokes `aiPlannerService.planTrip(prompt)`, handles edge cases (missing origin/dest, past dates, no routes found), and returns structured JSON. |
| `server/src/routes/aiRoutes.js` | Express router mounting **public** `POST /plan-trip` (no `protect` middleware so visitors can try it on the landing page without logging in; includes dedicated rate limiting). |

### 2.2 Existing Files to Modify

| File | Change |
| :--- | :--- |
| `server/src/app.js` | Register `app.use('/api/ai', require('./routes/aiRoutes'));`. |
| `server/package.json` | Uses Node 22's built-in `fetch` for Groq REST API so **zero extra npm dependencies** are needed, keeping Render build times fast. |

### 2.3 API Contract: `POST /api/ai/plan-trip`

**Request:**
```json
{
  "prompt": "Cheapest flight from Mumbai to Delhi next Monday, window seat for 2 people"
}
```

**Response (`200 OK`):**
```json
{
  "parsedIntent": {
    "originCity": "Mumbai",
    "destinationCity": "Delhi",
    "travelDate": "2026-12-14",
    "optimizationMode": "CHEAPEST",
    "passengers": 2,
    "seatPreference": "WINDOW"
  },
  "summary": "Found a direct flight from Mumbai to Delhi on Dec 14 for ₹4,150 per passenger with adjacent window + middle seats (14A, 14B) available.",
  "routes": [
    {
      "totalPrice": 4150,
      "totalDurationMinutes": 130,
      "transfers": 0,
      "legs": [ "...standard routerService leg objects..." ],
      "recommendedSeats": {
        "0": [
          { "seatNo": "14A", "seatClass": "Economy", "price": 4150, "reason": "Window seat" },
          { "seatNo": "14B", "seatClass": "Economy", "price": 4150, "reason": "Adjacent to 14A" }
        ]
      }
    }
  ]
}
```

**Fallback / Error Handling:**
- If `GROQ_API_KEY` is missing or Groq times out, fall back gracefully to a deterministic regex/keyword parser (matching cities from NeonDB, relative dates like `"today"`, `"tomorrow"`, `"next friday"`, optimization keywords `"cheap"`, `"fast"`, and seat keywords `"window"`, `"aisle"`), so the feature **never breaks** even without AI quota.
- If no routes match the exact date, automatically suggest the nearest available date or return helpful clarification.

---

## 3. Auto-Seat Selection Algorithm (`autoSeatService.js`)

How seats are scored and selected per `transportMode`:

| Mode | Window Columns | Aisle Columns | Middle / Other |
| :--- | :--- | :--- | :--- |
| **FLIGHT** (A320 3-3: `A B C \| D E F`) | `A`, `F` | `C`, `D` | `B`, `E` |
| **BUS** (2-2 / 2-1) | First & last column (`A`, `D` or `C`) | Inner aisle columns | Remaining |
| **TRAIN** (Berth types) | `LB`, `SL` (Lower / Side Lower) | `UB`, `SU` | `MB` |

**Multi-Passenger Grouping (`passengers > 1`):**
1. Prefer available seats in the **same row** (adjacent columns) containing at least one seat matching `seatPreference` (e.g., `14A` + `14B` for Window).
2. Prefer **front/mid-cabin rows** (rows 4–15) over very back rows when prices are equal.
3. Only selects seats whose status is `AVAILABLE` and not currently locked in Redis (`seatManagementService` status check).
4. **Important**: Seats are **recommended** during search and **locked** in Redis only when the user clicks **"Book with Recommended Seats"** (and is logged in) on `BookingPage.jsx`, preventing anonymous AI searches from locking inventory.

---

## 4. Frontend Architecture (`client/`)

### 4.1 New Files to Create

| File | Responsibility |
| :--- | :--- |
| `client/src/components/AiTripPlanner.jsx` | Sleek, glassmorphic AI prompt bar + animated thinking state + expandable AI result preview card showing parsed intent pills (`Mumbai → Delhi`, `Dec 14`, `Window Seat`, `2 Passengers`), route summary, pre-selected seat badges, and **"Continue to Booking"** / **"View All Results"** actions. |

### 4.2 Existing Files to Modify

| File | Change |
| :--- | :--- |
| `client/src/api/axios.js` | Add `aiApi = { planTrip: (prompt) => api.post('/ai/plan-trip', { prompt }) }`. |
| `client/src/pages/LandingPage.jsx` | Place `<AiTripPlanner />` prominently in the Hero / right-column toggle (tabs: **"AI Concierge ✨"** / **"Classic Search"** inside the search card, or directly above `OffersCarousel`) so any visitor can experience it without logging in. |
| `client/src/pages/LoginPage.jsx` | Read `location.state?.redirectTo` (or `sessionStorage` pending booking fallback) on successful login; if present, redirect straight to `/booking` with `bookingState` (`route`, `recommendedSeats`, `passengerCount`) instead of `/dashboard`. |
| `client/src/pages/SearchResultsPage.jsx` | Allow opening/re-running the AI planner from the results header, or displaying a banner when arriving from an AI search. |
| `client/src/pages/BookingPage.jsx` | Read `state?.route`, `state?.recommendedSeats`, and `state?.passengerCount` from `useLocation()` (with `sessionStorage` fallback after login). Pre-initialize `passengers` array length to `passengerCount` and auto-select + lock `recommendedSeats` when entering Step 1 (`Select Seats`) — with a toast *"AI pre-selected your Window seat(s)"* while still allowing manual changes before Stripe payment. |

---

## 5. Environment Variables Required

| Variable | Where to Add | Purpose |
| :--- | :--- | :--- |
| `GROQ_API_KEY` | Local `.env` & **Render Dashboard → Environment** | Authenticates requests to Groq (`llama-3.3-70b-versatile` for sub-second JSON intent extraction). |

---

## 6. Verification Plan (After Implementation)

1. **Backend Syntax & Unit Checks**:
   - `node --check` on all new/modified server files.
   - Direct test of `POST /api/ai/plan-trip` with multiple prompts:
     - *"Cheapest flight from Mumbai to Delhi tomorrow, window seat"*
     - *"Fastest trip from Ahmedabad to Bengaluru next Friday for 2 passengers, aisle"*
     - Edge case: unknown city / fallback parser when `GROQ_API_KEY` is absent.
2. **Frontend Build & Integration**:
   - `cd client && npm run build` passes with zero errors.
   - Verify clicking **"Book with Recommended Seats"** navigates to `/booking` with `route`, `passengerCount`, and `recommendedSeats` pre-filled.
3. **Deploy**:
   - Commit & push to `main` so Vercel & Render auto-deploy, and add `GROQ_API_KEY` in Render.

---

> [!IMPORTANT]
> **Ready for your approval:** Reply **"Proceed"** (or click the **Proceed** button) if you want me to implement this plan, or let me know any changes you'd like to the UI placement, AI behavior, or seat rules first.
