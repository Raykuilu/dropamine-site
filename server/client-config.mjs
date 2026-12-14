// GET /client/config (14/12) : valeurs que l'appli relit toutes les 6 h, modifiables par /admin/settings sans nouvelle version.
// Entiers dans lib.SETTINGS_RANGE (clientPause, clientEvery, clientVisible, clientFlush) ; textes vérifiés ici.
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
// le lien ne peut mener qu'au site ou au dépôt public (l'appli refuse aussi tout le reste)
export function downloadOk(v) {
  let u; try { u = new URL(v); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || String(v).length > 300) return false;
  return u.hostname === 'dropamine.app' || (u.hostname === 'github.com' && /^\/Raykuilu\/dropamine-site(\/|$)/.test(u.pathname));
}
const version = v => VERSION.test(v), text = v => v.length <= 300 && !/[\u0000-\u001f<>]/.test(v);
const CHECK = { clientMin: version, clientLatest: version, clientUrl: downloadOk, clientMsgFr: text, clientMsgEn: text };
// → { error } ou { value } ; texte vide : retour à la valeur par défaut
export function checkClientSettings(body) {
  const value = {};
  for (const [k, ok] of Object.entries(CHECK)) {
    const v = body?.[k]; if (v == null) continue;
    if (typeof v !== 'string' || (v !== '' && !ok(v))) return { error: k };
    value[k] = v;
  }
  return { value };
}
export const CLIENT_DEFAULTS = { version: '0.1.0', url: 'https://dropamine.app/', every: 10, visible: 60, flush: 30 };
export function clientConfig(s) {
  const D = CLIENT_DEFAULTS, fr = s?.clientMsgFr || '', en = s?.clientMsgEn || '';
  return { minVersion: s?.clientMin || D.version, latestVersion: s?.clientLatest || D.version, downloadUrl: s?.clientUrl || D.url, uploadEveryMin: s?.clientEvery ?? D.every,
    pause: s?.clientPause === 1, message: fr || en ? { fr: fr || en, en: en || fr } : null, visibleInMin: s?.clientVisible ?? D.visible };
}
