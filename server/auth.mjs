import crypto from 'node:crypto';

const SESSION_TTL_HOURS = 24 * 7;

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, expires_at)
    VALUES (?, ?, ?)
  `).run(userId, tokenHash, expiresAt);

  return { token, expiresAt };
}

export function getUserFromRequest(db, req) {
  const authHeader = req.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || req.headers['x-session-token'];
  if (!token) return null;

  const tokenHash = hashToken(String(token));
  const row = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.phone, u.role, u.preferred_lang, u.is_active,
           s.expires_at, r.id AS reseller_id, r.business_name, r.slug AS reseller_slug
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN resellers r ON r.owner_user_id = u.id
    WHERE s.token_hash = ?
  `).get(tokenHash);

  if (!row || !row.is_active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return row;
}

export function requireAuth(db) {
  return (req, res, next) => {
    const user = getUserFromRequest(db, req);
    if (!user) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }
    req.user = user;
    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ status: 'error', message: 'Insufficient permissions.' });
    }
    next();
  };
}

// Simple in-memory rate limiter for auth and payment endpoints
export function createRateLimiter({ windowMs = 60_000, max = 30 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (entry.count >= max) {
      return res.status(429).json({
        status: 'error',
        message: 'Too many requests. Please wait a moment and try again.',
      });
    }
    entry.count += 1;
    next();
  };
}
