const jwt = require('jsonwebtoken');
const { query } = require('../database/db');

/**
 * Verify JWT and attach user to req.user
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const result = await query(
      'SELECT id, player_id, full_name, phone_number, email, role, account_status, self_excluded FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    const user = result.rows[0];

    if (user.account_status === 'banned') {
      return res.status(403).json({ success: false, message: 'Account is banned' });
    }

    if (user.account_status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Account is suspended' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired' });
    }
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

/**
 * Role-based authorization middleware factory.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Insufficient permissions' });
    }
    next();
  };
};

/**
 * Check if user is admin or superadmin
 */
const isAdmin = authorize('admin', 'superadmin');

/**
 * Check if user is agent, admin, or superadmin
 */
const isAgent = authorize('agent', 'admin', 'superadmin');

module.exports = { authenticate, authorize, isAdmin, isAgent };
