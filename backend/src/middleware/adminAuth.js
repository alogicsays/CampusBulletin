import { env } from '../config/env.js';
export function adminAuth(req, res, next) {
  if (req.get('x-admin-key') !== env.adminKey) return res.status(401).json({ error: 'Administrator authentication required.' });
  next();
}
