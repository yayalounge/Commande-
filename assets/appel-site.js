// Page client (commande.yaya-lounge.fr) → moteur dans l'appli Google du gérant (doPost de son Apps Script).
// POST en text/plain : pas de pré-vol CORS ; Google répond par une redirection lisible (Access-Control-Allow-Origin *).
// Chaque réponse est { statut, corps }, comme une réponse HTTP.
// v3 : délai maximal (réseau du salon qui coupe) ; l'envoi garde son numéro, un nouvel essai ne fait jamais de doublon.
const API = document.querySelector('meta[name="yaya-api"]').content;
const DELAI_API = 25000;
async function api(fonction, ...args) {
  let r;
  const stop = typeof AbortController === 'function' ? new AbortController() : null;
  let minuterie;
  try {
    const appel = fetch(API, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ yayaCmd: fonction, args }), redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop ? stop.signal : undefined });
    const delai = new Promise((_, ko) => { minuterie = setTimeout(() => { if (stop) stop.abort(); ko(new Error('délai')); }, DELAI_API); });
    const rep = await Promise.race([appel, delai]);
    r = await Promise.race([rep.json(), delai]);
  } catch {
    throw Object.assign(new Error('Le réseau ne répond pas. Réessayez dans un instant.'), { code: 'reseau', statut: 0 });
  } finally {
    clearTimeout(minuterie);
  }
  const { statut = 0, corps = {} } = r || {};
  if (statut < 200 || statut > 299) throw Object.assign(new Error(corps.message || 'Connexion impossible. Réessayez.'), { code: corps.erreur, statut });
  return corps;
}
