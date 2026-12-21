const popularRoutesService = require('../services/popularRoutesService');

async function getPopularRoutes(req, res, next) {
  try {
    const rawLimit = parseInt(req.query.limit, 10);
    const limit = Number.isInteger(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 10;
    const result = await popularRoutesService.getPopularRoutes(limit);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getPopularRoutes
};
