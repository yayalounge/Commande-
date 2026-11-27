// Compléments pour les vieux téléphones (iPhone iOS 11 à 13, vieux Android) : seulement ce que la page utilise et
// qui manque à ces navigateurs. Ajouté en tête de assets/app.js par outils/construire-site.mjs.
(function () {
  var protos = [typeof Element !== 'undefined' && Element.prototype, typeof Document !== 'undefined' && Document.prototype, typeof DocumentFragment !== 'undefined' && DocumentFragment.prototype];
  protos.forEach(function (p) {
    if (!p || p.replaceChildren) return;
    p.replaceChildren = function () {
      while (this.lastChild) this.removeChild(this.lastChild);
      if (arguments.length) this.append.apply(this, arguments);
    };
  });
  if (!Array.prototype.flat) {
    Array.prototype.flat = function (d) {
      d = d === undefined ? 1 : Math.floor(d);
      return d < 1 ? Array.prototype.slice.call(this) : Array.prototype.reduce.call(this, function (a, x) { return a.concat(Array.isArray(x) ? x.flat(d - 1) : x); }, []);
    };
  }
  if (!Array.prototype.flatMap) {
    Array.prototype.flatMap = function (f, t) { return Array.prototype.map.call(this, f, t).flat(); };
  }
  if (!Object.fromEntries) {
    Object.fromEntries = function (it) { var o = {}; Array.from(it).forEach(function (kv) { o[kv[0]] = kv[1]; }); return o; };
  }
})();
