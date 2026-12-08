/* Yäya · départ rapide (v41, carte figée v42). Lancé dans le <head>, avant app.js : l'appel « carte » part tout de suite, pendant que
   la page et app.js se chargent. app.js reprend la réponse (window.yayaCarte) ; si elle manque, il refait l'appel.
   ES5 volontairement : lisible par tous les vieux téléphones, sans compilation. */
(function () {
  try {
    var m = document.querySelector('meta[name="yaya-api"]');
    if (!m || typeof fetch !== 'function' || typeof URLSearchParams !== 'function') return;
    var q = new URLSearchParams(location.search), t = q.get('t') || '', k = q.get('k') || '';
    var table = /^\d{1,3}$/.test(t) ? Number(t) : 0, cle = /^[A-Za-z0-9_-]{12}$/.test(k) ? k : '';
    var stop = typeof AbortController === 'function' ? new AbortController() : null;
    var minuterie = setTimeout(function () { if (stop) stop.abort(); }, 25000);
    window.yayaCarte = fetch(m.content, {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ yayaCmd: 'carte', args: [table, cle] }),
      redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop ? stop.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (r) { clearTimeout(minuterie); return r; }, function () { clearTimeout(minuterie); return null; });
  } catch (e) { window.yayaCarte = null; }
  // v42 · Premier scan (aucune carte gardée sur ce téléphone) : la carte figée du site (assets/carte.json, recopiée
  // depuis l'appli par outils/carte-figee.mjs à chaque mise en ligne) arrive en ~0,2 s, bien avant Google (2 à 6 s).
  // Elle ne sert qu'à afficher : l'envoi attend toujours la carte fraîche, et l'appli du gérant recalcule les prix.
  try {
    var g = null;
    try { g = JSON.parse(localStorage.getItem('yaya-carte')); } catch (e) { g = null; }
    if (!(g && g.donnees && g.donnees.carte && g.donnees.carte.length && Date.now() - g.le <= 7 * 86400000) && typeof fetch === 'function') {
      window.yayaFigee = fetch('assets/carte.json', { credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })['catch'](function () { return null; });
    }
  } catch (e) { window.yayaFigee = null; }
})();
