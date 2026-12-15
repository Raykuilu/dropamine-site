// 16/12 (CHEF, icône admin option B) : icônes de l'appli admin servies par l'API, sans session, en liste fermée.
// Fichiers dans server/admin-icons/ (versionnés) ; nom suffixé « -b1 » : un nouveau dessin = un nouveau nom (cache cassé).
// Le site (dropamine.app/icons) ne change pas.
import { readFileSync } from 'node:fs';

export const ADMIN_ICONS = {
  'admin-icon-192-b1.png': 'image/png',
  'admin-icon-512-b1.png': 'image/png',
  'admin-icon-maskable-512-b1.png': 'image/png',
  'admin-apple-touch-icon-b1.png': 'image/png',
  'admin-favicon-32-b1.png': 'image/png',
  'admin-favicon-16-b1.png': 'image/png',
  'admin-favicon-b1.ico': 'image/x-icon',
};
export const ADMIN_ICONS_PATH = /^\/admin\/icons\/([a-z0-9-]{1,40}\.(?:png|ico))$/;

// route(req, res, url) → true si la requête est une icône (servie ou 404), false sinon
export function makeAdminIcons({ dir = new URL('./admin-icons/', import.meta.url), read = readFileSync } = {}) {
  const cache = new Map();
  const get = name => {
    if (!cache.has(name)) { try { cache.set(name, read(new URL(name, dir))); } catch { cache.set(name, null); } }
    return cache.get(name);
  };
  return function route(req, res, url) {
    if (!url.pathname.startsWith('/admin/icons/')) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' }); res.end(); return true; }
    const m = url.pathname.match(ADMIN_ICONS_PATH), type = m && ADMIN_ICONS[m[1]], body = type && get(m[1]);
    if (!body) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('introuvable'); return true; }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  };
}
