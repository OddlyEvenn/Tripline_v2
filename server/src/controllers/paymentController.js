const paymentService = require('../services/paymentService');

const ALLOWED_FRONTEND_ORIGINS = new Set(
  [
    process.env.FRONTEND_URL,
    'https://tripline-v2.vercel.app',
    'http://localhost:5173'
  ].filter(Boolean)
);

function resolveSafeOrigin(req) {
  let candidate = req.get('origin');
  if (!candidate && req.get('referer')) {
    try {
      candidate = new URL(req.get('referer')).origin;
    } catch {
      candidate = null;
    }
  }
  if (candidate && ALLOWED_FRONTEND_ORIGINS.has(candidate)) {
    return candidate;
  }
  return process.env.FRONTEND_URL || 'http://localhost:5173';
}

async function createSession(req, res, next) {
  try {
    const { bookingId } = req.body;
    if (!bookingId) {
      return res.status(400).json({ error: 'Booking ID is required' });
    }

    const email = req.user.email;
    const origin = resolveSafeOrigin(req);

    const result = await paymentService.createCheckoutSession(email, parseInt(bookingId, 10), origin);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function handleWebhook(req, res, next) {
  try {
    const sigHeader = req.headers['stripe-signature'];
    const payload = req.rawBody; // Populated by verify callback in express.json inside app.js

    if (!sigHeader || !payload) {
      return res.status(400).json({ error: 'Stripe signature and payload are required' });
    }

    await paymentService.handleWebhook(payload, sigHeader);
    // Always return 200 to Stripe to prevent retries
    res.status(200).end();
  } catch (err) {
    // Log error, but return 200 so Stripe stops retrying
    console.error('Webhook error:', err.message);
    res.status(200).end();
  }
}

async function confirmSession(req, res, next) {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ error: 'Session ID is required' });
    }
    const result = await paymentService.confirmSession(sessionId, req.user.email);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createSession,
  handleWebhook,
  confirmSession
};
