const { ADMIN_CONFIG } = require('../config');

function verifyOwner(req, res, next) {
  const email = (req.headers['x-admin-email'] || '').trim().toLowerCase();
  const pin = (req.headers['x-admin-pin'] || '').trim();
  if (email !== ADMIN_CONFIG.allowedEmail || pin !== ADMIN_CONFIG.ownerPin) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Owner Gmail verification failed' });
  }
  next();
}

module.exports = {
  verifyOwner
};
