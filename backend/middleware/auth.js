const { ADMIN_CONFIG } = require('../config');
const { verifyAdminSession } = require('../db');

async function verifyOwner(req, res, next) {
  const authHeader = (req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Please login with Owner Gmail OTP' });
  }

  try {
    const isValid = await verifyAdminSession(ADMIN_CONFIG.allowedEmail, token);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Session expired or invalid OTP. Please login with a new Gmail OTP.' });
    }
    req.adminUser = { email: ADMIN_CONFIG.allowedEmail };
    return next();
  } catch (err) {
    console.error('Admin session verification error:', err);
    return res.status(500).json({ success: false, message: 'Unable to verify admin session.' });
  }
}

module.exports = {
  verifyOwner
};
