'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const aiController = require('../controllers/aiController');

const router = express.Router();

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many AI trip planning requests, please try again shortly.' }
});

// Public endpoint so visitors can try the AI Trip Planner on the Landing Page without logging in
router.post('/plan-trip', aiLimiter, aiController.planTrip);

module.exports = router;
