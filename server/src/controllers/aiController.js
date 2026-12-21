'use strict';

const aiPlannerService = require('../services/aiPlannerService');

async function planTrip(req, res, next) {
  try {
    const { prompt } = req.body;
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 3) {
      return res.status(400).json({
        error: 'Please enter a trip request (e.g. "Cheapest flight from Mumbai to Delhi tomorrow, window seat").'
      });
    }

    if (prompt.trim().length > 500) {
      return res.status(400).json({
        error: 'Trip request is too long (maximum 500 characters).'
      });
    }

    const result = await aiPlannerService.planTrip(prompt.trim());
    res.status(200).json(result);
  } catch (err) {
    if (err.status === 400) {
      return res.status(400).json({
        error: err.message,
        parsedIntent: err.parsedIntent || null
      });
    }
    next(err);
  }
}

module.exports = {
  planTrip
};
