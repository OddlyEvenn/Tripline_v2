'use strict';

const stationService = require('./stationService');
const routerService = require('./routerService');
const autoSeatService = require('./autoSeatService');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'openai/gpt-oss-20b';

let cachedCities = null;
let citiesCachedAt = 0;
const CITIES_CACHE_TTL_MS = 10 * 60 * 1000;

async function getCachedActiveCities() {
  if (cachedCities && Date.now() - citiesCachedAt < CITIES_CACHE_TTL_MS) {
    return cachedCities;
  }
  cachedCities = await stationService.getActiveCities();
  citiesCachedAt = Date.now();
  return cachedCities;
}

// Common city aliases & IATA codes mapped to canonical DB city names
const CITY_ALIASES = {
  delhi: 'New Delhi',
  del: 'New Delhi',
  ndls: 'New Delhi',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  bom: 'Mumbai',
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  maa: 'Chennai',
  kolkata: 'Kolkata',
  calcutta: 'Kolkata',
  ccu: 'Kolkata',
  goa: 'Vasco da Gama',
  goi: 'Vasco da Gama',
  ahmedabad: 'Ahmedabad',
  amd: 'Ahmedabad',
  pune: 'Pune',
  pnq: 'Pune',
  jaipur: 'Jaipur',
  jai: 'Jaipur',
  kochi: 'Kochi',
  cochin: 'Kochi',
  cok: 'Kochi',
  lucknow: 'Lucknow',
  lko: 'Lucknow',
  varanasi: 'Varanasi',
  vns: 'Varanasi',
  srinagar: 'Srinagar',
  sxr: 'Srinagar',
  leh: 'Leh',
  ixl: 'Leh',
  amritsar: 'Amritsar',
  atq: 'Amritsar',
  chandigarh: 'Chandigarh',
  ixc: 'Chandigarh',
  indore: 'Indore',
  idr: 'Indore',
  bhopal: 'Bhopal',
  bho: 'Bhopal',
  patna: 'Patna',
  pat: 'Patna',
  guwahati: 'Guwahati',
  gau: 'Guwahati',
  'port blair': 'Port Blair',
  ixz: 'Port Blair'
};

function formatDateYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolve any city string / alias against active DB cities.
 */
function resolveCity(rawCity, activeCities) {
  if (!rawCity) return null;
  const cleaned = rawCity.trim().toLowerCase();

  if (CITY_ALIASES[cleaned]) {
    const mapped = CITY_ALIASES[cleaned];
    if (activeCities.includes(mapped)) return mapped;
  }

  const exact = activeCities.find(c => c.toLowerCase() === cleaned);
  if (exact) return exact;

  if (cleaned.length < 3) return null;

  const partial = activeCities.find(
    c => c.toLowerCase().includes(cleaned) || cleaned.includes(c.toLowerCase())
  );
  return partial || null;
}

/**
 * Deterministic fallback parser when GROQ_API_KEY is missing or Groq fails.
 */
function fallbackParsePrompt(prompt, activeCities) {
  const lower = prompt.toLowerCase();
  const today = new Date();
  let travelDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1); // default tomorrow

  if (lower.includes('today')) {
    travelDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  } else if (lower.includes('tomorrow')) {
    travelDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  } else {
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    for (let i = 0; i < weekdays.length; i++) {
      if (lower.includes(weekdays[i])) {
        const diff = (i - today.getDay() + 7) % 7 || 7;
        travelDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff);
        break;
      }
    }
  }

  let optimizationMode = 'BALANCED';
  if (/cheap|budget|low|lowest|affordable|save/.test(lower)) optimizationMode = 'CHEAPEST';
  else if (/fast|quick|shortest|earliest|direct/.test(lower)) optimizationMode = 'FASTEST';

  let seatPreference = 'ANY';
  if (lower.includes('window')) seatPreference = 'WINDOW';
  else if (lower.includes('aisle')) seatPreference = 'AISLE';
  else if (lower.includes('middle')) seatPreference = 'MIDDLE';

  let passengers = 1;
  const paxMatch = lower.match(/(\d+)\s*(?:people|passengers?|persons?|tickets?|seats?|adults?|travellers?|travelers?)/);
  if (paxMatch) {
    passengers = Math.min(6, Math.max(1, parseInt(paxMatch[1], 10)));
  }

  // Match cities by position in prompt ("from X to Y")
  const candidates = [];
  const searchableTerms = [
    ...activeCities.map(c => ({ term: c.toLowerCase(), city: c })),
    ...Object.entries(CITY_ALIASES)
      .filter(([, canonical]) => activeCities.includes(canonical))
      .map(([alias, canonical]) => ({ term: alias, city: canonical }))
  ];

  for (const { term, city } of searchableTerms) {
    const idx = lower.search(new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
    if (idx !== -1 && !candidates.some(c => c.city === city)) {
      candidates.push({ idx, city });
    }
  }
  candidates.sort((a, b) => a.idx - b.idx);

  return {
    originCity: candidates[0]?.city || null,
    destinationCity: candidates[1]?.city || null,
    travelDate: formatDateYMD(travelDate),
    optimizationMode,
    passengers,
    seatPreference
  };
}

/**
 * Extract structured trip intent using Groq LLM with deterministic fallback.
 */
async function extractTripIntent(prompt, activeCities) {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    console.warn('[AIPlanner] GROQ_API_KEY not set — using deterministic fallback parser.');
    return { ...fallbackParsePrompt(prompt, activeCities), parserUsed: 'fallback' };
  }

  const todayStr = formatDateYMD(new Date());
  const systemPrompt = `You are Tripline's travel intent parser.
Today's date is ${todayStr}.
Available Indian cities in our network: ${activeCities.join(', ')}.
City aliases: Bombay=Mumbai, Delhi=New Delhi, Bangalore=Bengaluru, Goa=Vasco da Gama, Cochin=Kochi, Calcutta=Kolkata, Madras=Chennai.

Extract the user's travel request into a strict JSON object with these exact keys:
- "originCity": string or null (must match one of the Available Indian cities exactly)
- "destinationCity": string or null (must match one of the Available Indian cities exactly)
- "travelDate": string in "YYYY-MM-DD" format (resolve relative dates like "tomorrow", "next Friday", "this weekend" relative to ${todayStr}; default to tomorrow if no date given)
- "optimizationMode": one of "CHEAPEST", "FASTEST", "BALANCED" (default "BALANCED")
- "passengers": integer from 1 to 6 (default 1)
- "seatPreference": one of "WINDOW", "AISLE", "MIDDLE", "ANY" (default "ANY")

Return ONLY valid JSON.`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
        max_tokens: 220
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Groq HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    if (!rawContent) throw new Error('Empty Groq response');

    const parsed = JSON.parse(rawContent);
    const originCity = resolveCity(parsed.originCity, activeCities);
    const destinationCity = resolveCity(parsed.destinationCity, activeCities);

    // Ensure travelDate is valid and not in the past
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let travelDateObj = parsed.travelDate ? new Date(`${parsed.travelDate}T00:00:00`) : null;
    if (!travelDateObj || isNaN(travelDateObj.getTime()) || travelDateObj < today) {
      travelDateObj = new Date(today.getTime() + 86400000); // tomorrow
    }

    const validModes = new Set(['CHEAPEST', 'FASTEST', 'BALANCED']);
    const validPrefs = new Set(['WINDOW', 'AISLE', 'MIDDLE', 'ANY']);

    return {
      originCity,
      destinationCity,
      travelDate: formatDateYMD(travelDateObj),
      optimizationMode: validModes.has(parsed.optimizationMode) ? parsed.optimizationMode : 'BALANCED',
      passengers: Math.min(6, Math.max(1, parseInt(parsed.passengers, 10) || 1)),
      seatPreference: validPrefs.has(parsed.seatPreference) ? parsed.seatPreference : 'ANY',
      parserUsed: 'groq'
    };
  } catch (err) {
    console.warn('[AIPlanner] Groq extraction failed, using fallback parser:', err.message);
    return { ...fallbackParsePrompt(prompt, activeCities), parserUsed: 'fallback' };
  }
}

/**
 * Full AI Trip Planner pipeline:
 * 1. Parse natural-language prompt -> structured intent
 * 2. Run Schedule-Aware Dijkstra search on NeonDB
 * 3. Auto-select best seats for top routes
 */
async function planTrip(prompt) {
  const activeCities = await getCachedActiveCities();
  const intent = await extractTripIntent(prompt, activeCities);

  if (!intent.originCity || !intent.destinationCity) {
    const err = new Error(
      !intent.originCity && !intent.destinationCity
        ? 'Could not identify origin and destination cities. Try e.g. "Cheapest flight from Mumbai to Delhi tomorrow, window seat".'
        : `Could not identify the ${!intent.originCity ? 'departure' : 'destination'} city. Please include both cities (e.g. "Mumbai to Delhi").`
    );
    err.status = 400;
    err.parsedIntent = intent;
    throw err;
  }

  if (intent.originCity === intent.destinationCity) {
    const err = new Error('Origin and destination cities must be different.');
    err.status = 400;
    err.parsedIntent = intent;
    throw err;
  }

  const routes = await routerService.findRoutes({
    originCity: intent.originCity,
    destinationCity: intent.destinationCity,
    travelDate: intent.travelDate,
    optimizationMode: intent.optimizationMode,
    maxHops: 2
  });

  if (!routes || routes.length === 0) {
    return {
      parsedIntent: intent,
      summary: `No routes found from ${intent.originCity} to ${intent.destinationCity} around ${intent.travelDate}. Try another date or nearby hub.`,
      routes: []
    };
  }

  // Enrich top 2 routes with auto-selected seats (sequentially with shared leg cache to avoid duplicate seat generation)
  const topRoutes = routes.slice(0, 2);
  const legCache = new Map();
  const enrichedRoutes = [];
  for (const route of topRoutes) {
    const recommendedSeats = await autoSeatService.recommendSeatsForRoute(
      route,
      intent.passengers,
      intent.seatPreference,
      legCache
    );
    enrichedRoutes.push({ ...route, recommendedSeats });
  }

  const best = enrichedRoutes[0];
  const leg0Seats = best.recommendedSeats?.[0] || [];
  const seatText = leg0Seats.length > 0
    ? ` with recommended seat${leg0Seats.length > 1 ? 's' : ''} ${leg0Seats.map(s => s.seatNo).join(', ')}`
    : '';
  const hopText = best.transfers === 0 ? 'direct' : `${best.transfers}-stop`;
  const summary = `Found a ${hopText} ${intent.optimizationMode.toLowerCase()} option from ${intent.originCity} to ${intent.destinationCity} on ${intent.travelDate} for ₹${Number(best.totalPrice).toLocaleString('en-IN')}${seatText}.`;

  return {
    parsedIntent: intent,
    summary,
    routes: enrichedRoutes
  };
}

module.exports = {
  planTrip,
  extractTripIntent,
  fallbackParsePrompt
};
