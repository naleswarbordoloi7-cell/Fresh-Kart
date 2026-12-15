const crypto = require('crypto');
const { ADMIN_CONFIG } = require('../config');

const SESSION_TTL_SECONDS = 8 * 60 * 60;

function hashValue(value) {
  return crypto.createHash('sha256').update(value).digest();
}

function verifyAdminPassword(password) {
  const expectedPassword = process.env.ADMIN_PASSWORD || '';
  if (!expectedPassword || typeof password !== 'string') return false;
  return crypto.timingSafeEqual(hashValue(expectedPassword), hashValue(password));
}

function createAdminSessionToken(email) {
  const secret = process.env.ADMIN_SESSION_SECRET || '';
  if (Buffer.byteLength(secret) < 32) {
    throw new Error('ADMIN_SESSION_SECRET must contain at least 32 bytes.');
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    email,
    issuedAt,
    expiresAt: issuedAt + SESSION_TTL_SECONDS
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyAdminSessionToken(token) {
  const secret = process.env.ADMIN_SESSION_SECRET || '';
  if (Buffer.byteLength(secret) < 32 || typeof token !== 'string') return false;

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;

  const expectedSignature = crypto.createHmac('sha256', secret).update(parts[0]).digest();
  const suppliedSignature = Buffer.from(parts[1], 'base64url');
  if (suppliedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(suppliedSignature, expectedSignature)) {
    return false;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch (err) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);
  return payload.email === ADMIN_CONFIG.allowedEmail &&
    Number.isSafeInteger(payload.issuedAt) &&
    Number.isSafeInteger(payload.expiresAt) &&
    payload.issuedAt <= now &&
    payload.expiresAt > now &&
    payload.expiresAt - payload.issuedAt <= SESSION_TTL_SECONDS;
}

function verifyOwner(req, res, next) {
  const authHeader = (req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyAdminSessionToken(token)) {
    return res.status(401).json({ success: false, message: 'Admin session expired. Please sign in again.' });
  }

  req.adminUser = { email: ADMIN_CONFIG.allowedEmail };
  return next();
}

module.exports = {
  verifyOwner,
  verifyAdminPassword,
  createAdminSessionToken
};
