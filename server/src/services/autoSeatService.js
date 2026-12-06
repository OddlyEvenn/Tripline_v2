'use strict';

const { getConnection } = require('../config/db');
const seatManagementService = require('./seatManagementService');

const FLIGHT_WINDOW_COLS = new Set(['A', 'F']);
const FLIGHT_AISLE_COLS = new Set(['C', 'D']);
const FLIGHT_MIDDLE_COLS = new Set(['B', 'E']);

const TRAIN_WINDOW_BERTHS = new Set(['LB', 'SL']);
const TRAIN_AISLE_BERTHS = new Set(['UB', 'SU']);
const TRAIN_MIDDLE_BERTHS = new Set(['MB']);

/**
 * Fast in-memory seat candidates for un-initialized FLIGHT trips
 * (avoids inserting 180 DB rows during an anonymous landing-page AI preview).
 */
function buildVirtualFlightSeats(basePrice = 4000) {
  const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
  const seats = [];
  for (let r = 4; r <= 12; r++) {
    for (const col of cols) {
      seats.push({
        seatNo: `${r}${col}`,
        rowNo: r,
        columnNo: col,
        seatClass: 'Economy',
        status: 'AVAILABLE',
        price: Number(basePrice)
      });
    }
  }
  return seats;
}

function matchesPreference(seat, mode, preference) {
  if (!preference || preference === 'ANY') return true;
  const col = (seat.columnNo || '').toUpperCase();
  const berth = (seat.berthType || '').toUpperCase();

  if (mode === 'FLIGHT') {
    if (preference === 'WINDOW') return FLIGHT_WINDOW_COLS.has(col);
    if (preference === 'AISLE') return FLIGHT_AISLE_COLS.has(col);
    if (preference === 'MIDDLE') return FLIGHT_MIDDLE_COLS.has(col);
  } else if (mode === 'BUS') {
    if (preference === 'WINDOW') return col === 'A' || col === 'D' || col === 'C';
    if (preference === 'AISLE') return col === 'B' || col === 'C';
  } else if (mode === 'TRAIN') {
    if (preference === 'WINDOW') return TRAIN_WINDOW_BERTHS.has(berth);
    if (preference === 'AISLE') return TRAIN_AISLE_BERTHS.has(berth);
    if (preference === 'MIDDLE') return TRAIN_MIDDLE_BERTHS.has(berth);
  }
  return false;
}

function getReasonLabel(seat, mode, preference, isAdjacentFallback = false) {
  if (isAdjacentFallback) return 'Adjacent seat';
  if (!preference || preference === 'ANY') return 'Best available seat';
  if (matchesPreference(seat, mode, preference)) {
    const label = preference.charAt(0) + preference.slice(1).toLowerCase();
    return `${label} seat`;
  }
  return 'Best available seat';
}

function scoreSeat(seat, mode, preference) {
  let score = 0;
  if (matchesPreference(seat, mode, preference)) {
    score += 100;
  }
  // Prefer front-to-mid cabin rows (rows 4-15) for comfort/speed of deboarding
  const row = Number(seat.rowNo || 15);
  if (row >= 4 && row <= 15) {
    score += 20 - Math.abs(8 - row);
  } else {
    score += Math.max(0, 10 - row * 0.2);
  }
  // Prefer lower price if multiple classes exist
  score -= Number(seat.price || 0) * 0.001;
  return score;
}

/**
 * Pick best available seats for a single trip leg.
 */
async function pickSeatsForLeg(tripId, passengers = 1, preference = 'ANY', legMeta = {}) {
  const modeHint = legMeta.transportMode || 'FLIGHT';
  let mode = modeHint;
  let availableSeats = [];

  if (modeHint === 'FLIGHT') {
    const conn = await getConnection();
    try {
      const existingRes = await conn.execute(
        `SELECT seat_no, row_no, column_no, seat_class, status, price
         FROM flight_seats
         WHERE trip_id = :tripId AND status = 'AVAILABLE'
         ORDER BY row_no ASC, column_no ASC
         FETCH FIRST 36 ROWS ONLY`,
        [tripId]
      );

      if (existingRes.rows.length > 0) {
        availableSeats = existingRes.rows.map(s => ({
          seatNo: s.SEAT_NO,
          rowNo: Number(s.ROW_NO),
          columnNo: s.COLUMN_NO,
          seatClass: s.SEAT_CLASS,
          status: s.STATUS,
          price: Number(s.PRICE)
        }));
      } else {
        const countRes = await conn.execute(
          'SELECT COUNT(*) AS cnt FROM flight_seats WHERE trip_id = :tripId',
          [tripId]
        );
        if (Number(countRes.rows[0]?.CNT || 0) === 0) {
          // Trip hasn't had seats generated yet — all standard seats are available
          availableSeats = buildVirtualFlightSeats(legMeta.price || 4000);
        }
      }
    } finally {
      await conn.close();
    }
  } else {
    const seatMap = await seatManagementService.getSeatMap(tripId);
    mode = seatMap.transportMode;

    if (mode === 'TRAIN' && Array.isArray(seatMap.coaches) && seatMap.coaches.length > 0) {
      const preferredCoach = seatMap.coaches.find(c => Number(c.availableSeats) >= passengers) || seatMap.coaches[0];
      if (preferredCoach) {
        const coachData = await seatManagementService.getCoachSeats(tripId, preferredCoach.coachNo);
        availableSeats = (coachData.seats || [])
          .filter(s => s.status === 'AVAILABLE')
          .map(s => ({ ...s, coachNo: preferredCoach.coachNo }));
      }
    } else {
      availableSeats = (seatMap.seats || []).filter(s => s.status === 'AVAILABLE');
    }
  }

  if (availableSeats.length === 0) return [];

  // Multi-passenger: try to find adjacent seats in the same row
  if (passengers > 1 && mode !== 'TRAIN') {
    const byRow = new Map();
    for (const s of availableSeats) {
      const rowKey = s.rowNo || 0;
      if (!byRow.has(rowKey)) byRow.set(rowKey, []);
      byRow.get(rowKey).push(s);
    }

    let bestGroup = null;
    let bestGroupScore = -Infinity;

    for (const [, rowSeats] of byRow.entries()) {
      if (rowSeats.length < passengers) continue;
      rowSeats.sort((a, b) => (a.columnNo || '').localeCompare(b.columnNo || ''));

      for (let i = 0; i <= rowSeats.length - passengers; i++) {
        const group = rowSeats.slice(i, i + passengers);
        const prefMatches = group.filter(s => matchesPreference(s, mode, preference)).length;
        const rowScore = prefMatches * 100 + scoreSeat(group[0], mode, preference);
        if (rowScore > bestGroupScore) {
          bestGroupScore = rowScore;
          bestGroup = group;
        }
      }
    }

    if (bestGroup) {
      return bestGroup.map((seat, idx) => ({
        ...seat,
        reason: getReasonLabel(seat, mode, preference, idx > 0 && !matchesPreference(seat, mode, preference))
      }));
    }
  }

  // Single passenger or fallback: pick highest-scoring seats
  const sorted = [...availableSeats].sort(
    (a, b) => scoreSeat(b, mode, preference) - scoreSeat(a, mode, preference)
  );

  return sorted.slice(0, passengers).map(seat => ({
    ...seat,
    reason: getReasonLabel(seat, mode, preference, false)
  }));
}

/**
 * Recommend seats for every leg of a route.
 * Returns { [legIndex]: [seatObj, ...] }
 */
async function recommendSeatsForRoute(route, passengers = 1, seatPreference = 'ANY', legCache = null) {
  const recommendedSeats = {};
  const legs = route?.legs || [];

  for (let i = 0; i < legs.length; i++) {
    const tripId = legs[i].tripId;
    if (legCache && legCache.has(tripId)) {
      recommendedSeats[i] = legCache.get(tripId);
      continue;
    }
    try {
      const picked = await pickSeatsForLeg(tripId, passengers, seatPreference, legs[i]);
      if (legCache) legCache.set(tripId, picked);
      recommendedSeats[i] = picked;
    } catch (err) {
      console.warn(`Auto-seat recommendation skipped for leg ${i} (trip ${tripId}):`, err.message);
      recommendedSeats[i] = [];
    }
  }

  return recommendedSeats;
}

module.exports = {
  recommendSeatsForRoute,
  pickSeatsForLeg
};
