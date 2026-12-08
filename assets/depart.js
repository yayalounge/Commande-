/* Yäya · départ rapide (v41). Lancé dans le <head>, avant app.js : l'appel « carte » part tout de suite, pendant que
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
})();
