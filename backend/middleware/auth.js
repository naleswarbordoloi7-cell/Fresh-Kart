const { ADMIN_CONFIG } = require('../config');
const { supabase } = require('../supabase');

async function verifyOwner(req, res, next) {
  const authHeader = (req.headers.authorization || '').trim();

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token || !supabase) {
      return res.status(401).json({ success: false, message: 'Unauthorized: Missing Supabase token or config' });
    }
    try {
      const { data, error } = await supabase.auth.getUser(token);
      const userEmail = (data?.user?.email || '').trim().toLowerCase();
      if (error || userEmail !== ADMIN_CONFIG.allowedEmail) {
        return res.status(401).json({ success: false, message: 'Session expired or invalid OTP. Please login with a new Gmail OTP.' });
      }
      req.adminUser = data.user;
      return next();
    } catch (err) {
      return res.status(401).json({ success: false, message: 'Failed to verify Supabase session' });
    }
  }

  // Fallback header check for server-to-server / test scripts only
  const email = (req.headers['x-admin-email'] || '').trim().toLowerCase();
  const pin = (req.headers['x-admin-pin'] || '').trim();
  if (email === ADMIN_CONFIG.allowedEmail && pin && pin === ADMIN_CONFIG.ownerPin) {
    return next();
  }

  return res.status(401).json({ success: false, message: 'Unauthorized: Please login with Owner Gmail OTP' });
}

module.exports = {
  verifyOwner
};
