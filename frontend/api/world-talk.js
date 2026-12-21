/**
 * Vercel serverless route for Open World talk lines.
 * Served at /api/world-talk. Same body cap and rate limit as the other creators.
 */

const { createApiHandler } = require('../server/vercel-api')

const handler = createApiHandler('talk')
handler.maxDuration = 15
module.exports = handler
