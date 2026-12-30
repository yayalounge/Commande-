// Page du client : sa carte (celle de l'appli YÄYA du gérant), panier, envoi à l'équipe, suivi.
// Rien d'écrit en HTML depuis les données : textContent seulement.
// v3 (27/11/2026) : ce fichier est la source ; la page charge assets/app.js, fabriqué par outils/construire-site.mjs
// (syntaxe compatible avec les vieux iPhone / Android, plus compat.js). Ne pas modifier app.js à la main.
const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
};
// v50 · Dessins (coche, tampons) : du SVG écrit ici, aucune donnée dedans.
const svg = (tag, attrs, ...enfants) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const c in attrs) e.setAttribute(c, attrs[c]);
  enfants.forEach((c) => e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return e;
};
const r2 = (v) => Math.round(v * 100) / 100;
// v44 : espace insécable avant « € » (le prix ne se coupe jamais en fin de ligne).
const euros = (v) => (Number.isInteger(r2(v)) ? String(r2(v)) : r2(v).toFixed(2).replace('.', ',')) + '\u00a0€';
const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// ── Table et appareil ───────────────────────────────────────────────
// Le QR mène à commande.yaya-lounge.fr/?t=12&k=… (k : signature de la table, vérifiée par l'appli du gérant).
const params = new URLSearchParams(location.search);
const table = /^\d{1,3}$/.test(params.get('t') ?? '') ? Number(params.get('t')) : 0;
const k = /^[A-Za-z0-9_-]{12}$/.test(params.get('k') ?? '') ? params.get('k') : '';
let appareil = lire('yaya-appareil', '');
if (!/^[A-Za-z0-9_-]{16,40}$/.test(appareil)) {
  appareil = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[b & 63]).join('');
  ecrire('yaya-appareil', appareil);
}
const jeton = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[b & 63]).join('');
// Numéro d'envoi : le même tant que le panier ne change pas. Si la réponse se perd (réseau), le renvoi rend la
// commande déjà créée au lieu d'en créer une deuxième (gardé aussi si la page est rechargée).
const CLE_ENVOI = `yaya-envoi-${table}`;
// v48 : gardé 1 h (avant 10 min ; l'appli du gérant reconnaît le numéro aussi longtemps que la commande existe).
let incertaine = false; // la réponse du dernier envoi s'est perdue : la commande est peut-être déjà chez l'équipe
let envoiId = (() => { const e = lire(CLE_ENVOI, null); if (!e || Date.now() - e.le > 3600_000 || !/^[A-Za-z0-9_-]{20}$/.test(e.id)) return null; incertaine = !!e.incertaine; return e.id; })();
const PEUT_ETRE = 'Votre commande est peut-être déjà partie. Touchez « Vérifier l’envoi » : elle ne partira jamais deux fois.';

// ── État ────────────────────────────────────────────────────────────
// donnees = { table, etat: {ouvert, soiree, pause}, carte: [{nom, articles: [{n, p, sub, o, photo}]}], options, relecture, limites }
let donnees = null;
let articles = new Map(); // nom → article
const CLE_PANIER = `yaya-panier-${table}`;
// Une ligne : { n, sel: { groupe: choix }, q }. Le prix est recalculé par l'appli du gérant à l'envoi.
let panier = (() => { const p = lire(CLE_PANIER, null); return p && Date.now() - p.le < 3 * 3600_000 && Array.isArray(p.lignes) ? p.lignes : []; })();
let mesCommandes = lire('yaya-commandes', []).filter((c) => c && Date.now() - c.le < 12 * 3600_000);
const sauverPanier = () => { envoiId = null; incertaine = false; ecrire(CLE_ENVOI, null); ecrire(CLE_PANIER, { le: Date.now(), lignes: panier }); };
const peutCommander = () => !!(donnees?.table && donnees.etat.ouvert);
const sauverCommandes = () => ecrire('yaya-commandes', mesCommandes);
const cleLigne = (l) => l.n + '|' + Object.keys(l.sel).filter((g) => !(estMixte(g) && l.sel[g] === NON)).sort().map((g) => g + '=' + l.sel[g]).join('|');

// ── Feuilles du bas (article, panier) ───────────────────────────────
// <dialog> n'existe pas avant iOS 15.4 : même rendu avec un voile maison. La page derrière ne défile plus
// (sinon, sur iPhone, la carte glisse sous la feuille), et on peut fermer en tirant la feuille vers le bas.
const natif = typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function';
const estOuverte = (d) => d.hasAttribute('open');
let figeY = 0;
function figerPage(oui) {
  const b = document.body;
  if (oui && !b.classList.contains('fige')) { figeY = scrollY; b.style.top = `-${figeY}px`; b.classList.add('fige'); }
  if (!oui && b.classList.contains('fige') && !document.querySelector('dialog.feuille[open]')) { b.classList.remove('fige'); b.style.top = ''; scrollTo(0, figeY); }
}
function ouvrirFeuille(d) {
  if (estOuverte(d)) return;
  d.style.transform = '';
  if (natif) d.showModal();
  else {
    d.setAttribute('open', '');
    d.classList.add('repli');
    d.style.zIndex = String(50 + (++ouvrirFeuille.z || (ouvrirFeuille.z = 1))); // la dernière ouverte passe devant
    let v = document.getElementById('voile');
    if (!v) { v = h('div', { id: 'voile', class: 'voile' }); v.addEventListener('click', () => { const o = document.querySelector('dialog.feuille[open]'); if (o) fermerFeuille(o); }); document.body.append(v); }
    v.hidden = false;
  }
  figerPage(true);
}
function fermerFeuille(d) {
  if (!estOuverte(d)) return;
  if (natif && typeof d.close === 'function') d.close();
  else { d.removeAttribute('open'); d.dispatchEvent(new Event('close')); }
  const v = document.getElementById('voile');
  if (v && !document.querySelector('dialog.feuille[open]')) v.hidden = true;
  figerPage(false);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !natif) { const o = document.querySelector('dialog.feuille[open]'); if (o) fermerFeuille(o); } });
// Glisser vers le bas pour fermer (depuis la poignée, ou quand le contenu est en haut).
function glisserPourFermer(d) {
  let y0 = null, dy = 0;
  d.addEventListener('touchstart', (e) => {
    const corps = e.target.closest('.corps');
    if (corps && corps.scrollTop > 0) return;
    if (e.target.closest('button, input, label, a')) return;
    y0 = e.touches[0].clientY; dy = 0; d.style.transition = 'none';
  }, { passive: true });
  d.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    d.style.transform = dy ? `translateY(${dy}px)` : '';
  }, { passive: true });
  d.addEventListener('touchend', () => {
    if (y0 == null) return;
    y0 = null; d.style.transition = '';
    if (dy > 90) fermerFeuille(d); else d.style.transform = '';
  });
}

function toast(texte, duree = 2000) {
  const t = $('#toast');
  // v48 : une feuille ouverte couvre tout le reste ; le message s'affiche donc dedans, pas derrière son voile.
  const f = document.querySelector('dialog.feuille[open]');
  if (t.parentNode !== (f || document.body)) (f || document.body).append(t);
  t.textContent = texte;
  t.classList.add('visible');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('visible'), duree);
}

// Goût mixte (v41) : un groupe « gout2… » est le 2e goût (facultatif, « Non » par défaut) du groupe « gout ».
const NON = 'Non';
const estMixte = (g) => /^gout2/.test(g);
// Boisson comprise de la chicha (v44) : facultative. Un choix « Sans boisson » (en dernier, jamais coché d'office : le client
// choisit sa boisson ou « Sans boisson ») est ajouté côté page ; il n'est jamais envoyé : la ligne part sans ce groupe.
// Même règle que le serveur (optOf, Logique.gs) : un groupe dont l'identifiant commence par « boisson ».
const SANS = 'Sans boisson';
const estBoissonFacultative = (g) => /^boisson/.test(String(g)) && !!donnees.options[g];
// Un choix coché dans ce groupe, « Sans boisson » compris.
const coche = (g) => [...$('#art-groupes').querySelectorAll('input')].some((i) => i.checked && i.dataset.g === g);
const estFacultatif = (g, a) => estMixte(g) || estBoissonFacultative(g, a);
// Détail lisible d'une ligne, comme le ticket de l'appli : « Love 66 + Pomme · Coca » (« Non » n'est pas écrit).
function detailLigne(l) {
  const a = articles.get(l.n), d = [], at = {};
  for (const g of (a ? a.o : Object.keys(l.sel || {}))) {
    const v = l.sel?.[g];
    if (v == null || v === '') continue;
    if (estMixte(g)) { if (v === NON) continue; if (at.gout != null) { d[at.gout] += ' + ' + v; continue; } }
    at[g] = d.length; d.push(v);
  }
  // v44 · chicha sans sa boisson comprise : écrit, pour que le client le voie avant d'envoyer.
  if (a && a.o.some((g) => estBoissonFacultative(g, a) && !l.sel?.[g])) d.push('sans boisson');
  return d.join(' · ');
}
// Prix d'un article avec ses choix (même calcul que priceLine de l'appli : prix + suppléments).
function prixLigne(l) {
  const a = articles.get(l.n);
  if (!a) return 0;
  return r2(a.o.reduce((s, g) => s + (donnees.options[g]?.choices.find((c) => c.n === l.sel[g])?.add ?? 0), a.p));
}
const adds = (g) => { const l = (donnees.options[g]?.choices ?? []).map((c) => +c.add || 0); return l.length ? l : [0]; };
const prixMini = (a) => r2(a.o.reduce((s, g) => s + Math.min(...adds(g)), a.p));
const prixMaxi = (a) => r2(a.o.reduce((s, g) => s + Math.max(...adds(g)), a.p));
const prixAffiche = (a) => (prixMini(a) !== prixMaxi(a) ? `dès ${euros(prixMini(a))}` : euros(prixMini(a)));
// Photos : vignettes JPEG 240 px (photos/mini/, ~6 Ko) dans les lignes et les suggestions ; JPEG 480 px (photos/moyen/,
// ~17 Ko) dans la vitrine et les galeries ; grande photo WebP dans la feuille, JPEG si le téléphone ne lit pas le WebP
// (iPhone < iOS 14). Les tailles se refont avec outils/photos.sh.
const mini = (photo) => photo.replace(/^photos\/(.+)\.webp$/, 'photos/mini/$1.jpg');
const moyen = (photo) => photo.replace(/^photos\/(.+)\.webp$/, 'photos/moyen/$1.jpg');
const grandeJpg = (photo) => photo.replace(/^photos\/(.+)\.webp$/, 'photos/jpg/$1.jpg');
let avisRetrait = '';
// Ce qui a disparu de la carte : le choix retiré (ex. un goût) si l'article existe encore, sinon l'article.
const nomIndisponible = (l) => {
  const a = articles.get(l.n);
  if (!a) return l.n;
  const g = a.o.find((x) => l.sel?.[x] && !donnees.options[x]?.choices.some((c) => c.n === l.sel[x]));
  return g ? l.sel[g] : l.n;
};
const ligneValide = (l) => {
  const a = articles.get(l.n);
  // Goût mixte : une ligne gardée d'avant (sans 2e goût) reste valable, « Non » par défaut comme côté serveur.
  return a && l.q >= 1 && a.o.every((g) => (estFacultatif(g, a) && l.sel?.[g] == null) || donnees.options[g]?.choices.some((c) => c.n === l.sel?.[g])) && Object.keys(l.sel || {}).every((g) => a.o.includes(g));
};

// ── Carte ───────────────────────────────────────────────────────────
// L'appli du gérant met 2 à 5 s à répondre (Google). La dernière carte reçue est gardée sur le téléphone : elle
// s'affiche tout de suite, et la vraie réponse la remplace en silence. Rien ne part sans la réponse fraîche :
// l'appli du gérant revérifie tout (service ouvert, prix, articles) à l'envoi.
const CLE_CARTE = 'yaya-carte';
let fraiche = false;
function carteGardee() {
  const c = lire(CLE_CARTE, null);
  if (!c || Date.now() - c.le > 7 * 86400_000 || !c.donnees?.carte?.length) return null;
  const d = c.donnees;
  return c.t === table && c.k === k ? d : { ...d, table: null };
}
// v41 : assets/depart.js lance l'appel « carte » dès le <head> (avant même app.js). Sa réponse n'est reprise qu'une
// fois ; au moindre souci (réseau, réponse refusée), on refait l'appel normal, avec son message d'erreur.
async function carteDepart() {
  const pre = window.yayaCarte;
  window.yayaCarte = null;
  if (!pre) return api('carte', table, k);
  const r = await pre;
  if (r && r.statut >= 200 && r.statut <= 299 && r.corps && Array.isArray(r.corps.carte)) return r.corps;
  return api('carte', table, k);
}
// v42 · Premier scan : la carte figée du site (assets/carte.json, lancée par depart.js) s'affiche si rien n'est gardé sur
// le téléphone et que Google n'a pas encore répondu. Lecture seule tant que la carte fraîche n'est pas là (voir envoyer).
const carteValide = (d) => !!(d && Array.isArray(d.carte) && d.carte.length && d.options && typeof d.options === 'object' && d.etat);
function carteFigee() {
  const p = window.yayaFigee;
  window.yayaFigee = null;
  if (!p || typeof p.then !== 'function') return;
  p.then((f) => {
    const d = f && f.donnees;
    // v48 : gardée 90 jours (avant : 7, donc morte une semaine après chaque mise en ligne). Affichage seulement : l'envoi attend
    // la carte fraîche, et les prix sont recalculés par l'appli.
    if (donnees || fraiche || !carteValide(d) || Date.now() - (f.le || 0) > 90 * 86400_000) return;
    // La table n'est connue qu'avec la réponse de l'appli (signature vérifiée) : en attendant, celle du QR.
    appliquerCarte({ ...d, table: table && k ? table : null }, true);
  }, () => {});
}
// Durée « carte visible » (ms depuis l'ouverture de la page), envoyée une fois avec la commande suivante.
let vuMs = 0, vuEnvoye = false;
const noterVu = () => { if (!vuMs && typeof performance === 'object' && performance.now) vuMs = Math.round(performance.now()); };
let fraicheLe = 0;   // heure de la dernière carte reçue de l'appli
let lent = false;    // v48 : l'appli ne répond pas (8 s ou échec) : on le dit, au lieu de cases grises ou d'un « réessayez » sans fin
async function chargerCarte() {
  clearTimeout(chargerCarte.t);
  const guet = setTimeout(() => { if (!fraiche) { lent = true; afficherBandeau(); } }, 8000);
  if (!donnees) { const g = carteGardee(); if (g) appliquerCarte(g, true); else carteFigee(); }
  let d;
  try {
    d = await carteDepart();
  } catch (e) {
    clearTimeout(guet);
    if (!fraiche) { lent = true; afficherBandeau(); }
    if (!donnees) $('#carte').replaceChildren(h('p', { class: 'chargement' }, e.message));
    chargerCarte.t = setTimeout(chargerCarte, 8000);
    return;
  }
  // v42 : comparée à ce qui est affiché à l'arrivée (carte gardée ou figée) : redessinée seulement si elle a changé.
  const empreinte = (x) => x && JSON.stringify([x.carte, x.options, x.top, x.assoc, !!x.table, x.etat && x.etat.ouvert]); // + service ouvert : les « + » en dépendent
  const redessiner = empreinte(donnees) !== empreinte(d) || !document.querySelector('.produit');
  clearTimeout(guet);
  fraiche = true; fraicheLe = Date.now(); lent = false;
  document.documentElement.setAttribute('data-carte', 'fraiche');
  ecrire(CLE_CARTE, { le: Date.now(), t: table, k, donnees: d });
  appliquerCarte(d, redessiner);
}
function appliquerCarte(d, redessiner) {
  const avant = donnees && panier.length ? totalPanier() : 0;
  donnees = d;
  let i = 0;
  articles = new Map(donnees.carte.flatMap((c) => c.articles.map((a) => [a.n, { ...a, cat: c.nom, i: i++ }])));
  preparerFormules();
  // v41 : seulement avec la carte fraîche (une carte gardée sur le téléphone peut être périmée dans les deux sens).
  avisRetrait = '';
  if (fraiche) {
    const perdues = incertaine || envoiEnCours ? [] : panier.filter((l) => !ligneValide(l)); // v48 : panier gelé si l'envoi est incertain (v50 : ou en cours, sinon son numéro serait perdu)
    if (perdues.length) {
      panier = panier.filter(ligneValide);
      const noms = [...new Set(perdues.map(nomIndisponible))];
      avisRetrait = (noms.length === 1 ? `${noms[0]} n’est plus disponible` : `${noms.join(', ')} ne sont plus disponibles`) + ' : retiré de votre panier.' + (perdues.some((l) => articles.has(l.n)) ? ' Refaites votre choix.' : '');
      toast(avisRetrait, 5000); sauverPanier();
    }
  }
  if (donnees.table) { $('#table-n').textContent = donnees.table; $('#table-num').hidden = false; }
  afficherBandeau();
  if (redessiner) afficherCarte(); else majBadges();
  if (document.querySelector('.produit')) noterVu();
  afficherBarre();
  afficherSuivi();
  $('#pied').hidden = false;
  if (!fraiche) return;
  // v48 : prix à jour dans le panier ouvert. v50 : il reste où le client l'a fait défiler, et un nouveau total est dit.
  if (redessiner && !envoiEnCours && estOuverte($('#feuille-panier'))) {
    if (!panier.length) fermerFeuille($('#feuille-panier'));
    else {
      const corps = $('#panier-corps'), y = corps.scrollTop;
      afficherPanier(); corps.scrollTop = y;
      if (avisRetrait) $('#panier-erreur').textContent = avisRetrait;
      else if (!incertaine && peutCommander() && totalPanier() !== avant) $('#panier-erreur').textContent = `Un prix a changé : ${euros(totalPanier())} au lieu de ${euros(avant)}. Vérifiez, puis envoyez.`;
    }
  }
  // v48 : une fiche ouverte sur l'ancienne carte est redessinée si le service a ouvert ou fermé entre-temps.
  if (articleOuvert && articles.has(articleOuvert.a.n) && estOuverte($('#feuille-article')) && articleOuvert.peut !== peutCommander()) ouvrirArticle(articleOuvert.a.n);
  // Avant l'ouverture du service ou pendant une pause : on relit la carte de temps en temps pour se débloquer seul.
  if (donnees.table && !donnees.etat.ouvert) chargerCarte.t = setTimeout(chargerCarte, 30000);
}

function afficherBandeau() {
  const b = $('#bandeau'), e = donnees && donnees.etat;
  // Carte gardée sur le téléphone : pas de message tant que l'appli n'a pas répondu (il pourrait être faux).
  const msg = !fraiche ? (lent ? [h('b', {}, 'Connexion lente. '), donnees ? 'La carte se met à jour. Pressé ? Commandez au comptoir.' : 'La carte arrive. Pressé ? Demandez-la au comptoir.'] : null) : !donnees.table
    ? [h('b', {}, 'QR code non reconnu. '), 'Vous pouvez regarder la carte. Pour commander, scannez le QR de votre table ou demandez au comptoir.']
    : e.pause
      ? [h('b', {}, 'Commandes par téléphone en pause. '), 'Commandez au comptoir, on revient vite.']
      : !e.soiree
        ? [h('b', {}, 'Service fermé pour le moment. '), 'Les commandes à table ouvrent quand le service commence. Vous pouvez déjà regarder la carte.']
        : null;
  b.hidden = !msg;
  if (msg) b.replaceChildren(...msg);
  if (donnees) document.body.classList.toggle('lecture', !peutCommander());
}

// v44 · Refonte « donner faim » : une vitrine « À manger » en haut (grandes photos des plats), les rubriques riches en
// photos (plats, desserts, mocktails…) en galerie de cartes, les formules avec leur économie calculée. Rien d'écrit en
// dur : rubriques, photos, prix et formules viennent de la carte du Sheets ; l'ordre des rubriques reste celui du Sheets.
let nbImg = 0; // la première photo de la page part tout de suite, en priorité ; les autres quand elles approchent de l'écran
function photo(src, taille) {
  const i = nbImg++;
  return h('img', { src, alt: '', loading: i < 1 ? null : 'lazy', fetchpriority: i === 0 ? 'high' : null, decoding: 'async', width: taille, height: taille,
    onerror: (e) => { const p = e.target.closest('.produit, .tuile, .relance-art'); if (p) p.classList.add('sans-photo'); e.target.parentNode.remove(); } });
}
const estGalerie = (c) => { const n = c.articles.filter((a) => a.photo).length; return n >= 2 && n * 2 >= c.articles.length && !/chicha|formule|menu/i.test(c.nom); };
function afficherCarte() {
  const nav = $('#rubriques');
  nav.replaceChildren(...donnees.carte.map((c, i) => h('a', { href: `#r${i}` }, c.nom)));
  nav.hidden = donnees.carte.length < 2;
  // v44 : hauteur de l'en-tête lue AVANT d'insérer la carte (calcul de mise en page instantané) ; lue après, elle forçait
  // la mise en page de toute la carte en plus de celle de l'affichage (~150 ms sur un téléphone lent).
  document.documentElement.style.setProperty('--haut-entete', `${$('#entete').offsetHeight}px`);
  nbImg = 0;
  $('#carte').replaceChildren(vitrine(), ...donnees.carte.map((c, i) => {
    const gal = estGalerie(c);
    return h('section', { class: `rubrique${gal ? ' rubrique--galerie' : ''}`, id: `r${i}`, 'aria-labelledby': `t${i}` },
      h('h2', { id: `t${i}` }, c.nom),
      /chicha/i.test(c.nom) ? h('p', { class: 'note' }, 'Réservée aux personnes majeures.') : null,
      gal ? h('div', { class: 'galerie' }, c.articles.map((a) => produit(articles.get(a.n), true))) : c.articles.map((a) => produit(articles.get(a.n))));
  }));
  observerRubriques();
  majBadges();
}

// Ligne de prix : « dès 10 € · boisson comprise » (d'après le nom du groupe de choix), formule : prix séparé barré et économie.
function lignePrix(a) {
  const compris = a.o.map((g) => donnees.options[g]?.label || '').find((l) => /compris/i.test(l) && !norm(a.sub).includes(norm(l)));
  const eco = economie(a);
  return h('div', { class: 'prix' }, prixAffiche(a),
    eco ? [' ', h('s', { class: 'prix-separe', 'aria-label': `au lieu de ${euros(eco.separe)}` }, euros(eco.separe)), ' ', h('span', { class: 'eco' }, `−${euros(eco.gain)}`)] : null,
    compris ? h('span', { class: 'prix-note' }, ' · ' + compris.toLowerCase()) : null);
}
function produit(a, galerie) {
  const detail = a.sub || (a.o.length === 1 ? (donnees.options[a.o[0]]?.choices ?? []).slice(0, 5).map((c) => c.n).join(' · ') : '');
  const F = estFormule(a) ? formules.find((x) => x.F.n === a.n) : null;
  // Formule : les vraies photos des articles qu'elle contient (jamais une photo d'un autre plat à sa place).
  const vus = F ? [...new Set(F.comps.filter((c) => c.n && articles.get(c.n)?.photo).map((c) => c.n))].slice(0, 3) : [];
  const pas = h('div', { class: 'pas' },
    a.o.length ? null : h('button', { class: 'moins', type: 'button', 'aria-label': `Retirer un ${a.n}`, onclick: (e) => { e.stopPropagation(); retirerUn(a.n); } }, '−'),
    h('button', { class: 'ajouter', type: 'button', 'aria-label': `Ajouter ${a.n}`, onclick: (e) => { e.stopPropagation(); ajoutRapide(a.n); } }, '+'));
  const titre = h('h3', {}, a.n, populaire(a.n) ? h('span', { class: 'populaire' }, 'Populaire') : null);
  let el;
  if (galerie) {
    // Galerie : grande photo (480 px, nette sur iPhone), nom, détail, puis prix et « + » sur la même ligne.
    el = h('div', { class: `produit carte-photo${a.photo ? '' : ' sans-photo'}`, onclick: () => ouvrirArticle(a.n) },
      a.photo ? h('div', { class: 'cadre' }, photo(moyen(a.photo), 480)) : null,
      h('div', { class: 'infos' }, titre, detail ? h('p', {}, detail) : null),
      h('div', { class: 'bas' }, lignePrix(a), pas));
  } else {
    // v42 : pas de photo (ou photo introuvable) = pas de vignette du tout, la ligne se met en page sans image.
    el = h('div', { class: `produit${a.photo ? '' : ' sans-photo'}${F ? ' formule' : ''}`, onclick: () => ouvrirArticle(a.n) },
      a.photo ? h('div', { class: 'vignette' }, photo(mini(a.photo), 240)) : null,
      h('div', { class: 'infos' }, titre, detail ? h('p', {}, detail) : null, lignePrix(a),
        vus.length ? h('div', { class: 'formule-photos', 'aria-hidden': 'true' }, vus.map((n) => h('span', {}, photo(mini(articles.get(n).photo), 240)))) : null),
      pas);
  }
  el.dataset.n = a.n;
  return el;
}

function majBadges() {
  const par = new Map();
  for (const l of panier) par.set(l.n, (par.get(l.n) || 0) + l.q);
  for (const b of document.querySelectorAll('.produit')) {
    const n = par.get(b.dataset.n) || 0, btn = b.querySelector('.ajouter'), avecMoins = !!b.querySelector('.moins');
    const etait = b.dataset.q || '0';
    if (etait === String(n)) continue; // rien n'a changé : on ne touche pas au DOM
    b.dataset.q = String(n);
    b.classList.toggle('dedans', n > 0);
    // Avec − : le nombre s'affiche entre − et + ; sinon (options) le bouton rond montre le nombre.
    if (avecMoins) { btn.textContent = '+'; b.querySelector('.pas').dataset.n = n > 0 ? String(n) : ''; }
    else { btn.classList.toggle('dedans', n > 0); btn.textContent = n > 0 ? String(n) : '+'; }
  }
}
// v48 · Panier gelé pendant l'envoi (ce qui part = ce qui est affiché) et tant qu'on ne sait pas si la commande est arrivée
// (la modifier puis la renvoyer en créerait une deuxième).
function panierGele() {
  if (envoiEnCours) { toast('Envoi en cours…'); return true; }
  if (incertaine && panier.length) { toast(PEUT_ETRE, 5000); return true; }
  return false;
}
function retirerUn(n) {
  if (panierGele()) return;
  for (let i = panier.length - 1; i >= 0; i--) if (panier[i].n === n) {
    panier[i].q--;
    if (panier[i].q <= 0) panier.splice(i, 1);
    sauverPanier(); majBadges(); afficherBarre();
    try { navigator.vibrate && navigator.vibrate(8); } catch {}
    return;
  }
}

function allerA(id) {
  const cible = document.getElementById(id), nav = $('#rubriques');
  if (!cible) return;
  if (observerRubriques.activer) observerRubriques.activer(id);
  const y = cible.getBoundingClientRect().top + scrollY - $('#entete').offsetHeight - nav.offsetHeight + 4;
  try { scrollTo({ top: y, behavior: calme() ? 'auto' : 'smooth' }); } catch { scrollTo(0, y); }
}
function observerRubriques() {
  const nav = $('#rubriques');
  const liens = [...nav.querySelectorAll('a')];
  let actifId = '';
  const activer = (id) => {
    if (id === actifId) return;
    actifId = id;
    let actif = null;
    for (const l of liens) { const oui = l.getAttribute('href') === `#${id}`; l.classList.toggle('actif', oui); if (oui) actif = l; }
    if (actif) nav.scrollLeft = actif.offsetLeft - (nav.clientWidth - actif.offsetWidth) / 2;
  };
  // Toucher une rubrique : défilement jusqu'au titre, sous l'en-tête et la barre des rubriques.
  for (const l of liens) l.onclick = (e) => { e.preventDefault(); allerA(l.getAttribute('href').slice(1)); };
  observerRubriques.activer = activer;
  if (observerRubriques.obs) observerRubriques.obs.disconnect();
  if (typeof IntersectionObserver !== 'function') return; // iPhone < iOS 12.2 : pas de suivi de la rubrique
  observerRubriques.obs = new IntersectionObserver((entrees) => {
    for (const e of entrees) if (e.isIntersecting) activer(e.target.id);
  }, { rootMargin: '-35% 0px -60% 0px' });
  document.querySelectorAll('.rubrique').forEach((s) => observerRubriques.obs.observe(s));
}

// ── Suggestions (v3, refaites en v44) : formules, compléments par règles, « Souvent pris avec » en dernier recours ──
// Tout vient de la carte du Sheets (rubriques, groupes de choix, prix) et des ventes réelles (60 jours) : aucun nom
// d'article écrit en dur. Une formule est lue dans sa description (« Yäya Smash, frites, soft ») : chaque élément est soit
// un article de la carte, soit un groupe de choix de la formule (Soft, Dessert, Mocktail, Pâtes). L'appli du gérant
// recalcule tout à l'envoi.
// Règles (v44) : moins mais mieux. Jamais de supplément seul ; une chicha ne déclenche aucune suggestion (93 % des tables
// ne prennent que la chicha et sa boisson : pas de plat ni de mojito) ; un accompagnement (frites) n'appelle pas de dessert
// et n'est pas « en menu » ; un seul complément à la fois : une formule, sinon un dessert après un vrai plat ;
// photo ou rien ; rien n'est ajouté sans un toucher du client ; une seule relance par article, au moment où il l'ajoute.
// Mémorisé (v44) : les calculs de formules comparent des centaines de noms, à chaque affichage de la carte.
const normMemo = new Map();
const norm = (x) => { const k = String(x || ''); let v = normMemo.get(k); if (v == null) { v = normBrut(k); normMemo.set(k, v); } return v; };
const normBrut = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const estFormule = (a) => /formule|menu/i.test(a.cat || '');
const estBoisson = (a) => /boisson|soft|mocktail|smoothie|jus/i.test(a.cat || '');
// v42 : un supplément (« Tête supplémentaire », « Tête Quasar supplémentaire », extra…) n'a de sens qu'ajouté à une
// chicha : jamais proposé seul (souvent pris avec, plus commandés, étiquette Populaire). Il reste commandable sur la carte.
const estSupplement = (a) => !!a && (/suppl[eé]ment|\bsuppl\b|\bextra\b|\ben plus\b/i.test(a.n + ' ' + (a.cat || '')) || (/chicha/i.test(a.cat || '') && /^t[eê]te\b/i.test(a.n)));
const aProposer = (n) => articles.has(n) && !estFormule(articles.get(n)) && !estSupplement(articles.get(n));
let formules = [];
let cotes = new Set();
const estCote = (a) => !!a && [...cotes].some((c) => (' ' + norm(a.n) + ' ').includes(' ' + c + ' '));
// Un article est le « principal » d'une formule s'il en est le premier élément (Yäya Smash : oui ; Frites : non).
const principalDe = (a) => formules.filter((f) => f.comps[0].n === a.n);
function preparerFormules() {
  formules = [];
  for (const F of articles.values()) {
    if (!estFormule(F) || !F.sub) continue;
    const morceaux = F.sub.split(/,|\+|\bet\b/).map((t) => t.trim()).filter(Boolean);
    const comps = morceaux.map((t) => resoudre(t, F)).filter(Boolean);
    if (comps.length === morceaux.length && comps.length >= 2) formules.push({ F, comps });
  }
  preparerCompris();
  // Accompagnements : les éléments d'une formule qui ne sont pas le premier (« Yäya Smash, frites, soft » : frites), et les
  // articles de même nom (« Grandes frites »). Lus dans la carte, jamais écrits en dur.
  cotes = new Set();
  for (const { comps } of formules) comps.slice(1).forEach((c) => { if (c.n) cotes.add(norm(c.n)); });
  const L = lignesUnite();
  for (const f of formules) for (const c of f.comps) Object.assign(c, analyserComp(c, L));
  preparerPopulaires();
}
function resoudre(t, F) {
  const nt = norm(t);
  for (const g of F.o) {
    const G = donnees.options[g]; if (!G) continue;
    const ng = norm(g), nl = norm(G.label);
    if (nl === nt || nl.startsWith(nt + ' ') || ng === nt || ng.startsWith(nt) || nt.startsWith(nl)) return { g, t };
  }
  const L = [...articles.values()].filter((a) => !estFormule(a));
  const a = L.find((x) => norm(x.n) === nt) || L.find((x) => norm(x.sub).startsWith(nt) && nt.length >= 4);
  return a ? { n: a.n, t } : null;
}
// Une unité du panier (article + choix) correspond-elle à un élément de formule ? Rend le choix à présélectionner.
function correspond(comp, l) {
  const a = articles.get(l.n);
  if (!a || estFormule(a)) return null;
  if (comp.n) return l.n === comp.n && !Object.keys(l.sel || {}).length ? { } : null;
  const nl = norm(l.n), vals = Object.values(l.sel || {}).map(norm);
  for (const c of donnees.options[comp.g].choices) {
    const nc = norm(c.n);
    if (nc === nl) return { [comp.g]: c.n };
    if (vals.length && nc === norm(l.n + ' ' + Object.values(l.sel).join(' '))) return { [comp.g]: c.n };
    if (vals.length === 1 && estBoisson(a) && vals[0] === nc) return { [comp.g]: c.n };
    if (!vals.length && a.sub && norm(a.sub).split(' ').includes(nc) && !estBoisson(a)) return { [comp.g]: c.n };
  }
  return null;
}
function suggestionsFormules() {
  const unites = [];
  panier.forEach((l) => { for (let i = 0; i < l.q; i++) unites.push({ l, cle: cleLigne(l), prix: prixLigne(l) }); });
  const prises = new Set(), out = [];
  const essais = formules.map(({ F, comps }) => {
    const pris = new Set(), lien = comps.map((c) => {
      for (let i = 0; i < unites.length; i++) {
        if (pris.has(i)) continue;
        const sel = correspond(c, unites[i].l);
        if (sel) { pris.add(i); return { i, sel }; }
      }
      return null;
    });
    const n = lien.filter(Boolean).length;
    // Il faut un élément « fort » (plat, dessert, mocktail…) : un soft seul ne propose pas une formule.
    const fort = lien.some((x, k) => x && !(comps[k].g && /soft|boisson/i.test(comps[k].g + ' ' + donnees.options[comps[k].g].label)));
    if (!n || !fort || !(lien[0] || n >= comps.length - 1)) return null;
    // Écart juste : le prix de la formule avec les choix déjà faits (Pasta Salmon + 1 € → Duo Pasta : 12 €, soit +3 €), pas son prix mini.
    const selF = Object.assign({}, ...lien.filter(Boolean).map((x) => x.sel));
    const delta = r2(prixLigneMini({ n: F.n, sel: selF }) - lien.reduce((s, x) => s + (x ? unites[x.i].prix : 0), 0));
    if (n === comps.length && delta >= 0) return null; // déjà tout, et la formule ne coûte pas moins : rien à gagner
    return { F, comps, lien, n, complet: n === comps.length, delta };
  }).filter(Boolean).sort((x, y) => (y.complet - x.complet) || (y.n - x.n) || (x.delta - y.delta));
  // v44 · Échelle de formules : une formule déjà prise (Duo Pasta) peut passer à la suivante qui contient les mêmes choix
  // et un élément de plus (Trio Pasta : + dessert). Proposée seulement si elle coûte plus (vrai ajout), jamais en remise.
  unites.forEach((u, i) => {
    const F1 = articles.get(u.l.n);
    if (!F1 || !estFormule(F1)) return;
    const f1 = formules.find((x) => x.F.n === F1.n);
    if (!f1) return;
    const meme = (c, d) => (c.n ? c.n === d.n : c.g === d.g);
    for (const { F, comps } of formules) {
      // La suivante contient tous les éléments de celle-ci (mêmes articles, mêmes groupes de choix), plus d'autres.
      if (F.n === F1.n || comps.length <= f1.comps.length || !f1.comps.every((c) => comps.some((d) => meme(c, d)))) continue;
      const sel = { ...u.l.sel };
      const delta = r2(prixLigneMini({ n: F.n, sel }) - u.prix);
      if (delta <= 0) continue;
      const manque = comps.filter((c) => !f1.comps.some((d) => meme(c, d))).map((c) => c.t.toLowerCase());
      essais.push({ F, comps, lien: [{ i, sel }], n: 1, complet: false, delta, manque, echelle: true });
    }
  });
  const avecChicha = contenuPanier().chicha;
  const estSoftG = (c) => c.g && /soft|boisson/i.test(c.g + ' ' + (donnees.options[c.g]?.label || ''));
  for (const e of essais) {
    const idx = e.lien.filter(Boolean).map((x) => x.i);
    if (idx.some((i) => prises.has(i))) continue;
    // v44 · avec une chicha (boisson comprise), jamais « + soft pour 3 € » : seulement une formule qui ajoute un vrai élément.
    if (avecChicha && !e.echelle) { const m = e.comps.filter((_, k) => !e.lien[k]); if (m.length && m.every(estSoftG)) continue; }
    idx.forEach((i) => prises.add(i));
    e.retirer = idx.map((i) => unites[i].cle);
    e.sel = Object.assign({}, ...e.lien.filter(Boolean).map((x) => x.sel));
    if (!e.echelle) e.manque = e.comps.filter((_, k) => !e.lien[k]).map((c) => c.t.toLowerCase());
    out.push(e);
    if (out.length >= 2) break;
  }
  return out;
}
function retirerLignes(cles) {
  for (const k of cles) {
    const l = panier.find((x) => cleLigne(x) === k);
    if (!l) continue;
    l.q--;
    if (l.q <= 0) panier.splice(panier.indexOf(l), 1);
  }
  sauverPanier(); majBadges(); afficherBarre();
}
// Genres d'articles, lus dans le nom de la rubrique du Sheets (jamais dans le nom de l'article).
const estChicha = (a) => !!a && /chicha/i.test(a.cat || '');
const estDessert = (a) => !!a && /dessert|sucr|gourmand/i.test(a.cat || '');
const estPlat = (a) => !!a && !estFormule(a) && !estBoisson(a) && !estDessert(a) && !estChicha(a) && !estSupplement(a);
const genre = (a) => (estPlat(a) ? 'plat' : estDessert(a) ? 'dessert' : estBoisson(a) ? 'boisson' : estChicha(a) ? 'chicha' : '');
// Boissons comprises avec la chicha : les choix d'un groupe de la chicha dont le nom dit « compris » (« Boisson comprise »).
// Un article l'est aussi si tous les choix de son premier groupe le sont (Softs : Coca, Oasis…).
let compris = new Set();
function preparerCompris() {
  compris = new Set();
  for (const a of articles.values()) if (estChicha(a)) for (const g of a.o) { const G = donnees.options[g]; if (G && /compris/i.test(G.label)) G.choices.forEach((c) => compris.add(norm(c.n))); }
}
const estCompris = (a) => compris.has(norm(a.n)) || (a.o.length > 0 && (donnees.options[a.o[0]]?.choices ?? []).length > 0 && donnees.options[a.o[0]].choices.every((c) => compris.has(norm(c.n))));
// Ventes : rang dans les plus commandés (sinon l'ordre de la carte).
// Hors des plus commandés, un article qui a déjà des ventes (présent dans « souvent pris avec ») passe avant ceux sans vente.
const rang = (n) => { const i = (donnees.top ?? []).indexOf(n); return i >= 0 ? i : (donnees.assoc && n in donnees.assoc ? 20 : 99); };
const parVentes = (L) => L.slice().sort((x, y) => rang(x.n) - rang(y.n) || x.i - y.i);
// « Populaire » : le plus commandé de chaque rubrique (pas un top général dominé par les chichas), jamais un supplément.
let populaires = new Set();
function preparerPopulaires() {
  populaires = new Set();
  const vues = new Set();
  for (const n of donnees.top ?? []) { const a = articles.get(n); if (!a || estSupplement(a) || estCompris(a) || vues.has(a.cat)) continue; vues.add(a.cat); populaires.add(n); }
}
const populaire = (n) => populaires.has(n);
// Lignes « à l'unité » possibles pour un élément de formule : chaque article seul, et chaque choix de ses groupes.
function lignesUnite() {
  const L = [];
  for (const a of articles.values()) {
    if (estFormule(a) || estSupplement(a)) continue;
    L.push({ n: a.n, sel: {} });
    for (const g of a.o) for (const c of donnees.options[g]?.choices ?? []) L.push({ n: a.n, sel: { [g]: c.n } });
  }
  return L;
}
// Prix le plus bas d'une ligne (choix faits + supplément le plus petit des autres groupes).
const prixLigneMini = (l) => { const a = articles.get(l.n); return r2(a.o.reduce((s, g) => s + (l.sel[g] != null ? (donnees.options[g]?.choices.find((c) => c.n === l.sel[g])?.add ?? 0) : Math.min(...adds(g))), a.p)); };
// Pour un élément de formule : son prix séparé le plus bas (ex. « soft » : le soft le moins cher de la carte ; null :
// introuvable) et les genres d'articles qu'il couvre (plat, boisson…). Mêmes règles que correspond(), en un seul passage
// (les noms des choix du groupe sont rangés dans un ensemble : la carte s'affiche sans attendre ce calcul).
function analyserComp(c, L) {
  let separe = null;
  const genres = new Set();
  const noter = (l) => { const x = prixLigneMini(l); if (separe == null || x < separe) separe = x; genres.add(genre(articles.get(l.n))); };
  if (c.n) { if (articles.has(c.n)) noter({ n: c.n, sel: {} }); return { separe, genres }; }
  const noms = new Set((donnees.options[c.g]?.choices ?? []).map((x) => norm(x.n)));
  for (const l of L) {
    const a = articles.get(l.n), v = Object.values(l.sel), b = estBoisson(a);
    if (noms.has(norm(l.n)) || (v.length && noms.has(norm(l.n + ' ' + v.join(' ')))) || (v.length === 1 && b && noms.has(norm(v[0])))
      || (!v.length && a.sub && !b && norm(a.sub).split(' ').some((w) => noms.has(w)))) noter(l);
  }
  return { separe, genres };
}
// Économie honnête d'une formule : la somme des éléments pris séparément au plus bas prix, contre son prix le plus bas.
// Rien si un élément n'a pas de prix séparé ou si la formule ne coûte pas moins.
function economie(F) {
  const f = formules.find((x) => x.F.n === F.n);
  if (!f || f.comps.some((c) => c.separe == null)) return null;
  const separe = r2(f.comps.reduce((s, c) => s + c.separe, 0)), gain = r2(separe - prixMini(F));
  return gain > 0 ? { separe, gain } : null;
}
// Ce que contient déjà le panier (une formule compte pour ses éléments : Menu Smash = plat + boisson).
function contenuPanier(lignes = panier) {
  const g = { plat: false, dessert: false, boisson: false, chicha: false };
  for (const l of lignes) {
    const a = articles.get(l.n);
    if (!a) continue;
    if (estFormule(a)) { const f = formules.find((x) => x.F.n === a.n); if (f) f.comps.forEach((c) => c.genres.forEach((x) => { if (x) g[x] = true; })); continue; }
    if (estChicha(a)) g.chicha = true;
    else if (estBoisson(a)) { if (!estCompris(a)) g.boisson = true; }
    else if (genre(a) && !estCote(a)) g[genre(a)] = true;
  }
  return g;
}
// Complément par règles. Une chicha n'en déclenche aucun à elle seule (aucune règle ne la vise) ; un vrai plat (pas des frites) sans dessert propose un dessert.
// Chacun avec sa raison affichée. Au plus « max » articles.
function suggestionsArticles(max) {
  const dans = new Set(panier.map((l) => l.n)), g = contenuPanier(), tous = [...articles.values()];
  const ok = (a) => a && a.photo && !dans.has(a.n) && aProposer(a.n);
  const regles = [];
  if (g.plat && !g.dessert) regles.push(['Pour finir', tous.filter(estDessert)]);
  const out = [];
  for (const [raison, L] of regles) {
    const a = parVentes(L).find((x) => ok(x) && !out.some((o) => o.a.n === x.n));
    if (a) out.push({ a, raison });
    if (out.length >= max) return out;
  }
  return out;
}
function tuile(a, petite, raison) {
  // v42 : photo s'il y en a une, sinon rien (plus de lettre à la place) ; photo introuvable : le cadre disparaît aussi.
  const F = !petite && principalDe(a).find((f) => economie(f.F));
  return h('div', { class: `tuile${petite ? ' petite' : ' grande'}${a.photo ? '' : ' sans-photo'}`, 'data-n': a.n, onclick: () => ouvrirArticle(a.n) },
    a.photo ? h('div', { class: 'tuile-photo' }, photo(petite ? mini(a.photo) : moyen(a.photo), petite ? 240 : 480)) : null,
    raison ? h('div', { class: 'tuile-raison' }, raison) : null,
    h('div', { class: 'tuile-nom' }, a.n),
    a.photo || !a.sub ? null : h('div', { class: 'tuile-desc' }, a.sub),
    F ? h('div', { class: 'tuile-menu' }, `En ${F.F.n} : ${prixAffiche(F.F)}`) : null,
    h('div', { class: 'tuile-bas' }, h('span', {}, prixAffiche(a)),
      peutCommander() ? h('button', { class: 'ajouter mini-plus', type: 'button', 'aria-label': `Ajouter ${a.n}`, onclick: (e) => { e.stopPropagation(); if (petite) ajouterSuggestion(a.n); else ajoutRapide(a.n); } }, '+') : null));
}
// Vitrine « À manger » (v44) : en haut de la carte, les plats qui ont une photo, en grand, les plus commandés d'abord.
function vitrine() {
  const L = parVentes([...articles.values()].filter((a) => estPlat(a) && a.photo)).slice(0, 6);
  if (L.length < 2) return h('div', { hidden: true });
  const premier = donnees.carte.findIndex((c) => c.articles.some((x) => x.n === L[0].n));
  return h('section', { class: 'vitrine', 'aria-label': 'À manger' },
    h('div', { class: 'vitrine-tete' }, h('h2', {}, 'À manger'),
      premier >= 0 ? h('a', { href: `#r${premier}`, class: 'voir-tout', onclick: (e) => { e.preventDefault(); allerA(`r${premier}`); } }, 'Tout voir') : null),
    h('div', { class: 'vitrine-liste' }, L.map((a) => tuile(a))));
}
// Une suggestion touchée (« + ») : ajoutée comme un article de la carte, sans relance (une seule proposition à la fois).
function ajouterSuggestion(n) {
  const a = articles.get(n);
  if (!peutCommander() || a.o.length) return ouvrirArticle(n);
  if (ajouter(n, 1)) toast(`${a.n} ajouté`);
  if (estOuverte($('#feuille-panier'))) afficherPanier();
}
const texteFormule = (e) => {
  const gain = e.delta < 0 ? `et économisez ${euros(-e.delta)}` : e.delta === 0 ? 'au même prix' : `pour ${euros(e.delta)} de plus`;
  return e.manque.length ? `${e.manque.join(' et ').replace(/^./, (c) => c.toUpperCase())} ${gain}` : `Vous avez déjà tout : économisez ${euros(-e.delta)}`;
};
function blocFormule(e) {
  return h('div', { class: 'offre' },
    h('div', {}, h('span', { class: 'surtitre' }, 'Formule'), h('h3', {}, `Passez en ${e.F.n}`), h('p', {}, texteFormule(e)), e.F.sub ? h('p', { class: 'offre-detail' }, e.F.sub) : null),
    h('button', { class: 'btn btn--plein', type: 'button', onclick: () => { cacherRelance(); ouvrirArticle(e.F.n, { sel: e.sel, retirer: e.retirer }); } }, 'Choisir'));
}
function afficherSuggestions() {
  const z = $('#panier-suggestions');
  if (!z) return;
  if (!panier.length || !peutCommander()) { z.replaceChildren(); return; }
  const F = suggestionsFormules().slice(0, 1), C = F.length ? [] : suggestionsArticles(1);
  z.replaceChildren(...[ // replaceChildren écrirait « null » : les blocs absents sont retirés avant
    ...F.map(blocFormule),
    C.length ? h('div', { class: 'completer' }, h('span', { class: 'surtitre' }, C[0].raison), h('div', { class: 'completer-liste' }, C.map((x) => tuile(x.a, true, '')))) : null].filter(Boolean));
}

// ── Relance au moment de l'ajout (v44) ──────────────────────────────
// Quand le client ajoute un article, une seule proposition s'affiche quelques secondes au-dessus du bouton panier :
// la formule qui le contient (« Passez en Menu Smash : frites et soft pour 6 € de plus »), sinon un complément par
// règle (« Pour finir : Crêpe Oreo »). Une fois par article et par visite ; rien n'est ajouté sans un toucher.
const relancees = new Set();
function cacherRelance() {
  const r = $('#relance');
  if (!r) return;
  clearTimeout(cacherRelance.t);
  r.classList.remove('visible');
  document.body.classList.remove('avec-relance');
}
function relancer(n) {
  if (!peutCommander() || relancees.has(n) || !$('#relance')) return false;
  const a = articles.get(n);
  if (!a || estSupplement(a)) return false;
  const lien = (e) => e.retirer.some((c) => c.split('|')[0] === n);
  const F = suggestionsFormules().find((e) => lien(e) && e.manque.length && e.delta > 0);
  const C = F ? [] : suggestionsArticles(1);
  if (!F && !C.length) return false;
  relancees.add(n);
  const r = $('#relance');
  const fermer = h('button', { class: 'relance-fermer', type: 'button', 'aria-label': 'Non merci', onclick: cacherRelance }, '×');
  if (F) {
    r.replaceChildren(h('div', { class: 'relance-corps' }, h('span', { class: 'surtitre' }, `${a.n} ajouté`), h('b', {}, `Passez en ${F.F.n}`), h('span', {}, texteFormule(F))),
      h('button', { class: 'btn btn--plein', type: 'button', onclick: () => { cacherRelance(); ouvrirArticle(F.F.n, { sel: F.sel, retirer: F.retirer }); } }, 'Choisir'), fermer);
  } else {
    const b = C[0].a;
    r.replaceChildren(h('div', { class: 'relance-art', onclick: () => { cacherRelance(); ouvrirArticle(b.n); } },
      b.photo ? h('span', { class: 'relance-photo' }, photo(mini(b.photo), 240)) : null,
      h('div', { class: 'relance-corps' }, h('span', { class: 'surtitre' }, `${a.n} ajouté · ${C[0].raison}`), h('b', {}, b.n), h('span', { class: 'relance-prix' }, prixAffiche(b)))),
      h('button', { class: 'ajouter mini-plus', type: 'button', 'aria-label': `Ajouter ${b.n}`, onclick: () => { cacherRelance(); ajouterSuggestion(b.n); } }, '+'), fermer);
  }
  r.classList.remove('visible'); void r.offsetWidth; r.classList.add('visible');
  document.body.classList.add('avec-relance');
  clearTimeout(cacherRelance.t);
  cacherRelance.t = setTimeout(cacherRelance, 9000);
  return true;
}

// ── Panier ──────────────────────────────────────────────────────────
const nbArticles = () => panier.reduce((s, l) => s + l.q, 0);
const totalPanier = () => r2(panier.reduce((s, l) => s + prixLigne(l) * l.q, 0));

function ajouter(n, q, sel = {}) {
  if (panierGele()) return false;
  const lim = donnees.limites;
  if (nbArticles() + q > lim.articles) { toast(`${lim.articles} articles au plus par commande`); return false; }
  const ligne = { n, sel, q };
  const meme = panier.find((l) => cleLigne(l) === cleLigne(ligne));
  if (!meme && panier.length >= lim.lignes) { toast('Panier plein : envoyez d’abord cette commande'); return false; }
  if (meme && meme.q + q > lim.quantite) { toast(`${lim.quantite} au plus du même article`); return false; }
  if (meme) meme.q += q;
  else panier.push(ligne);
  sauverPanier();
  majBadges();
  afficherBarre(true);
  rebond(n);
  navigator.vibrate?.(12);
  return true;
}

// v42 · retour visuel : la ligne (et la tuile) de l'article ajouté rebondit, le bouton panier aussi (afficherBarre).
function rebond(n) {
  for (const el of document.querySelectorAll('.produit, .tuile')) {
    if ((el.dataset.n || '') !== n) continue;
    el.classList.remove('ajoute'); void el.offsetWidth; el.classList.add('ajoute');
  }
}
function ajoutRapide(n) {
  const a = articles.get(n);
  if (!peutCommander() || a.o.length) return ouvrirArticle(n);
  if (ajouter(n, 1) && !relancer(n)) toast(`${a.n} ajouté`);
}

function afficherBarre(secoue = false) {
  const n = nbArticles();
  const barre = $('#barre');
  barre.classList.toggle('visible', n > 0 && peutCommander());
  document.body.classList.toggle('avec-barre', n > 0 && peutCommander());
  $('#compte').textContent = n;
  $('#total-barre').textContent = euros(totalPanier());
  if (secoue) { barre.classList.remove('secoue'); void barre.offsetWidth; barre.classList.add('secoue'); }
}

// Feuille d'un article : un choix par groupe d'options (obligatoires, sauf le goût mixte et la boisson comprise de la chicha), quantité.
let articleOuvert = null;
// Pourquoi on ne peut pas commander. v48 : sur une carte gardée, on ne sait pas encore : jamais « ouvre à 17 h » en plein service.
const pourquoiPas = () => (!fraiche ? 'La carte se met à jour, un instant…' : !donnees?.table ? 'Pour commander, scannez le QR code de votre table.' : donnees.etat.pause ? 'Commandes par QR en pause : commandez au comptoir.' : 'Les commandes ouvrent avec la soirée, à partir de 17 h.');
// opts.sel : choix déjà faits (passage en formule) ; opts.retirer : lignes du panier (clés) remplacées par la formule,
// retirées seulement quand la formule est vraiment ajoutée (fermer la feuille ne fait rien perdre).
function ouvrirArticle(n, opts = {}) {
  const a = articles.get(n);
  articleOuvert = { a, q: 1, retirer: opts.retirer || null, peut: peutCommander() };
  const img = $('#art-photo');
  img.hidden = !a.photo;
  // v44 : la photo moyenne (déjà vue dans la carte, donc en cache) s'affiche tout de suite, la grande la remplace une fois arrivée.
  if (a.photo) {
    img.onerror = () => { if (img.src.indexOf('/moyen/') < 0 && !img.src.endsWith('.jpg')) img.src = moyen(a.photo); else img.hidden = true; };
    img.src = moyen(a.photo);
    const grande = new Image(), voulue = a.photo;
    grande.onload = () => { if (articleOuvert && articleOuvert.a.photo === voulue) img.src = grande.src; };
    grande.onerror = () => { if (!grande.src.endsWith('.jpg')) grande.src = grandeJpg(voulue); };
    grande.src = voulue;
  }
  $('#art-nom').replaceChildren(a.n, h('span', { class: 'prix-titre' }, prixAffiche(a)));
  $('#art-desc').textContent = a.sub ?? '';
  const peut = peutCommander();
  // v44 : l'article existe aussi en formule moins chère que ses éléments séparés : une seule proposition, avec l'économie.
  const fo = peut && !estFormule(a) && !opts.retirer ? principalDe(a).filter((f) => economie(f.F)).sort((x, y) => prixMini(x.F) - prixMini(y.F))[0] : null;
  $('#art-offre').hidden = !fo;
  if (fo) {
    const eco = economie(fo.F);
    $('#art-offre').replaceChildren(h('div', {}, h('span', { class: 'surtitre' }, 'Aussi en formule'), h('b', {}, `${fo.F.n} · ${prixAffiche(fo.F)}`),
      h('p', {}, `${fo.F.sub} : ${euros(eco.gain)} de moins qu’à l’unité`)),
      h('button', { class: 'btn', type: 'button', onclick: () => ouvrirArticle(fo.F.n) }, 'Voir'));
  }
  $('#art-groupes').replaceChildren(...a.o.filter((g) => donnees.options[g]).map((g, i) => {
    const grp = donnees.options[g], sans = estBoissonFacultative(g, a);
    const choix = sans ? [...grp.choices, { n: SANS }] : grp.choices;
    const seul = choix.length === 1;
    return h('fieldset', {},
      h('legend', { class: 'surtitre' }, estFacultatif(g, a) ? `${grp.label} · facultatif` : grp.label),
      h('div', { class: 'puces' }, choix.map((c) => h('label', {},
        h('input', { type: 'radio', name: `g${i}`, value: c.n, 'data-g': g, checked: seul || (opts.sel && opts.sel[g] === c.n) || (estMixte(g) && !(opts.sel && opts.sel[g]) && c.n === NON) || (sans && opts.sel && Object.keys(opts.sel).length > 0 && !opts.sel[g] && c.n === SANS), disabled: !peut }),
        h('span', {}, c.add ? [`${c.n} `, h('b', { class: 'prix-plus' }, `+${euros(c.add)}`)] : c.n)))));
  }));
  majMixte();
  $('#art-qte').textContent = '1';
  // v44.1 : sans soirée ouverte (ou QR en pause, ou sans table), on le dit au lieu de ne montrer que « Fermer ».
  $('#art-erreur').textContent = peut ? '' : pourquoiPas();
  $('#art-ajouter').hidden = !peut;
  $('#form-article').querySelector('.ligne-quantite').hidden = !peut;
  majPrixFeuille();
  const corps = $('#form-article'); corps.scrollTop = 0;
  ouvrirFeuille($('#feuille-article'));
}
// v50 · Il manque un choix : on y va (sur un petit écran il est sous le bas de la feuille).
function montrerGroupe(g) {
  const i = [...$('#art-groupes').querySelectorAll('input')].find((x) => x.dataset.g === g), f = i && i.closest('fieldset'), c = $('#form-article');
  if (f) c.scrollTop += f.getBoundingClientRect().top - c.getBoundingClientRect().top - 12;
}
function choixFeuille() {
  const sel = {};
  for (const i of $('#art-groupes').querySelectorAll('input:checked')) if (i.value !== SANS) sel[i.dataset.g] = i.value;
  return sel;
}
function majPrixFeuille() {
  const { a, q } = articleOuvert;
  const sel = choixFeuille(), complet = a.o.every((g) => sel[g] || (estBoissonFacultative(g, a) && coche(g)));
  $('#art-ajouter').textContent = complet ? `Ajouter · ${euros(prixLigne({ n: a.n, sel, q }) * q)}` : 'Ajouter';
}
// Goût mixte : le goût déjà choisi n'est pas proposé en 2e goût.
function majMixte() {
  if (!peutCommander()) return;
  const g1 = choixFeuille().gout;
  for (const i of $('#art-groupes').querySelectorAll('input')) {
    if (!estMixte(i.dataset.g)) continue;
    i.disabled = i.value === g1; i.classList.toggle('pris', i.disabled);
    if (i.disabled && i.checked) { i.checked = false; const non = $('#art-groupes').querySelector(`input[data-g="${i.dataset.g}"][value="${NON}"]`); if (non) non.checked = true; }
  }
}
$('#art-groupes').addEventListener('change', () => { $('#art-erreur').textContent = ''; majMixte(); majPrixFeuille(); });
$('#art-moins').onclick = () => { articleOuvert.q = Math.max(1, articleOuvert.q - 1); $('#art-qte').textContent = articleOuvert.q; majPrixFeuille(); };
$('#art-plus').onclick = () => { articleOuvert.q = Math.min(donnees.limites.quantite, articleOuvert.q + 1); $('#art-qte').textContent = articleOuvert.q; majPrixFeuille(); };
$('#art-fermer').onclick = () => fermerFeuille($('#feuille-article'));
$('#art-ajouter').onclick = () => {
  const { a, q } = articleOuvert;
  const sel = choixFeuille();
  const manque = a.o.find((g) => !sel[g] && !(estBoissonFacultative(g, a) && coche(g)));
  if (manque) { $('#art-erreur').textContent = estBoissonFacultative(manque, a) ? `${donnees.options[manque].label} : choisissez-la, ou «\u00a0${SANS}\u00a0».` : `Choisissez : ${donnees.options[manque].label.toLowerCase()}.`; montrerGroupe(manque); return; }
  const mixte = a.o.find((g) => estMixte(g) && sel[g] !== NON && sel[g] === sel.gout);
  if (mixte) { $('#art-erreur').textContent = 'Mixte : choisissez 2 goûts différents.'; return; }
  const retirer = articleOuvert.retirer;
  if (ajouter(a.n, q, sel)) {
    if (retirer) { retirerLignes(retirer); }
    fermerFeuille($('#feuille-article'));
    if (retirer || estOuverte($('#feuille-panier')) || !relancer(a.n)) toast(retirer ? `Passé en ${a.n}` : `${q} × ${a.n} ajouté${q > 1 ? 's' : ''}`);
    if (retirer && estOuverte($('#feuille-panier'))) afficherPanier();
  }
};

const texteEnvoyer = () => (incertaine ? 'Vérifier l’envoi' : panier.length ? `Envoyer · ${euros(totalPanier())}` : 'Envoyer la commande');
function afficherPanier() {
  $('#panier-erreur').textContent = '';
  $('#panier-lignes').replaceChildren(...panier.map((l, i) => {
    const choix = detailLigne(l);
    return h('div', { class: 'ligne-panier' },
      h('div', {}, h('h3', {}, l.n), choix ? h('div', { class: 'details' }, choix) : null, h('div', { class: 'montant' }, euros(prixLigne(l) * l.q))),
      h('div', { class: 'quantite' },
        h('button', { type: 'button', 'aria-label': `Retirer un ${l.n}`, onclick: () => changerQte(i, -1) }, l.q === 1 ? '×' : '−'),
        h('output', {}, l.q),
        h('button', { type: 'button', 'aria-label': `Ajouter un ${l.n}`, onclick: () => changerQte(i, 1) }, '+')));
  }));
  $('#panier-total').textContent = euros(totalPanier());
  $('#envoyer').disabled = !panier.length || !peutCommander();
  $('#envoyer').textContent = texteEnvoyer();
  if (incertaine) $('#panier-erreur').textContent = PEUT_ETRE;
  else if (panier.length && !peutCommander()) $('#panier-erreur').textContent = pourquoiPas();
  afficherSuggestions();
}
function changerQte(i, d) {
  if (panierGele()) return;
  const l = panier[i];
  if (d > 0 && l.q >= donnees.limites.quantite) return toast(`${donnees.limites.quantite} au plus du même article`);
  if (d > 0 && nbArticles() >= donnees.limites.articles) return toast(`${donnees.limites.articles} articles au plus par commande`);
  l.q += d;
  if (l.q <= 0) panier.splice(i, 1);
  sauverPanier(); majBadges(); afficherBarre();
  if (!panier.length) return fermerFeuille($('#feuille-panier'));
  afficherPanier();
}
// v50 · Panier ouvert sur une carte de plus d'une minute : relue en arrière-plan pendant que le client regarde (jamais au moment d'envoyer).
let relecture = null;
function ouvrirPanier() {
  afficherPanier(); ouvrirFeuille($('#feuille-panier'));
  if (fraiche && !relecture && Date.now() - fraicheLe > 60_000) relecture = chargerCarte().then(() => { relecture = null; });
}
$('#ouvrir-panier').onclick = () => { if (envoiEnCours) return toast('Envoi en cours…'); cacherRelance(); ouvrirPanier(); };
$('#panier-fermer').onclick = () => fermerFeuille($('#feuille-panier'));
for (const d of document.querySelectorAll('dialog.feuille')) {
  d.addEventListener('click', (e) => { if (e.target === d) fermerFeuille(d); });
  d.addEventListener('close', () => figerPage(false)); // Échap ou retour Android sur un <dialog> natif
  glisserPourFermer(d);
}

let envoiEnCours = false;
// v50 : dès « Envoyer », le panier se ferme et l'écran d'envoi (scène, voir plus bas) prend la place de la future confirmation.
// « Envoyée » ne s'affiche qu'avec la réponse du serveur. En cas de souci, la scène s'efface et le panier se rouvre avec le
// message. La pastille « Envoi… » (v41) ne se voit que si le client descend dans la carte pendant ce temps.
function pastilleEnvoi(oui) {
  const p = $('#pastille');
  if (!oui) return afficherPastille();
  p.hidden = false;
  p.className = 'pastille-suivi pastille-suivi--nouvelle envoi';
  p.onclick = null;
  p.replaceChildren(h('span', { class: 'point', 'aria-hidden': 'true' }), h('b', {}, 'Envoi…'));
}
function rouvrirPanier() {
  if (estOuverte($('#feuille-panier'))) return;
  afficherPanier();
  ouvrirFeuille($('#feuille-panier'));
}
// v48 · réponse perdue : on redemande tout seul, 2 fois, avec le même numéro (l'appli rend la commande déjà créée, jamais une 2e).
async function commander(envoi) {
  for (let essai = 0; ; essai++) {
    try { return await api('commander', envoi, appareil); }
    catch (e) {
      if (e.code !== 'reseau' || essai >= 2) throw e;
      incertaine = true;
      ecrire(CLE_ENVOI, { id: envoiId, le: lire(CLE_ENVOI, {}).le || Date.now(), incertaine }); // page fermée pendant l'attente : le numéro et l'état restent
      await new Promise((ok) => setTimeout(ok, 1500 * (essai + 1)));
    }
  }
}
async function envoyer() {
  if (envoiEnCours || !panier.length) return;
  if (!peutCommander()) { $('#panier-erreur').textContent = pourquoiPas(); return; } // v48 : service fermé panier ouvert
  // v42 : jamais d'envoi sur une carte gardée ou figée (prix, service ouvert) : on attend la réponse de l'appli.
  if (!fraiche) return toast('La carte se met à jour, réessayez dans un instant.', 2500);
  envoiEnCours = true;
  const bouton = $('#envoyer');
  bouton.disabled = true;
  $('#panier-erreur').textContent = '';
  if (estOuverte($('#feuille-panier'))) { fermeParEnvoi = true; fermerFeuille($('#feuille-panier')); }
  const vu = totalPanier(), y0 = scrollY, debut = Date.now();
  try { montrerEnvoi(); } catch {} // un dessin raté sur un vieux téléphone n'empêche jamais l'envoi
  let envoye = false;
  try {
    if (!envoiId) envoiId = jeton();
    ecrire(CLE_ENVOI, { id: envoiId, le: lire(CLE_ENVOI, null)?.le || Date.now(), incertaine: true }); // onglet fermé pendant l'envoi : « Vérifier l'envoi » au retour
    const envoyees = panier.map((l) => ({ n: l.n, sel: { ...l.sel }, q: l.q }));
    // v50 · « attendu » : le total affiché. L'appli refuse (409, « prix ») s'il a changé : plus besoin de relire la carte avant d'envoyer.
    const envoi = { t: donnees.table, k, envoi: envoiId, lines: envoyees, attendu: vu };
    if (!vuEnvoye && vuMs) envoi.vu = vuMs;
    const { commande } = await commander(envoi);
    envoye = true;
    if (envoi.vu) vuEnvoye = true;
    panier = [];
    sauverPanier(); majBadges(); afficherBarre();
    mesCommandes = [{ id: commande.id, le: Date.now(), t: table, lignes: envoyees }, ...mesCommandes.filter((c) => c.id !== commande.id)].slice(0, 12);
    sauverCommandes();
    const reste = calme() ? 0 : SCENE_MIN - (Date.now() - debut);
    if (reste > 0) await new Promise((fin) => setTimeout(fin, reste)); // réponse immédiate : la scène ne clignote pas
    navigator.vibrate?.([20, 40, 20]);
    afficherSuivi([commande], commande.id);
    // v50 : la confirmation est en haut de la page, sous l'en-tête : on y va, et elle est lue à voix haute (lecteur d'écran).
    // Le message flottant ne sert plus qu'au prix changé.
    $('#toast').classList.remove('visible'); // « … ajouté » encore affiché : il couvrirait la carte de fidélité
    if (Math.abs(commande.total - vu) > 0.005) toast(`Commande n° ${commande.numero} envoyée. Total : ${euros(commande.total)} (un prix a changé).`, 6000);
    else if (TEXTES[commande.statut]) $('#annonce').textContent = `${TEXTES[commande.statut][2]} : n° ${commande.numero}, table ${commande.table || table}. ${phrase(commande)}`;
    scrollTo(0, 0);
    suivre();
  } catch (e) {
    // v48 · réponse perdue (réseau, ou appli débordée) : la commande est peut-être créée. Panier gelé, même numéro au prochain envoi.
    incertaine = e.code === 'reseau' || (incertaine && !(e.statut >= 400 && e.statut < 500 && e.statut !== 429) && e.code !== 'pause');
    if (e.code === 'prix' && !incertaine) envoiId = null; // rien n'a été créé : le prochain appui est un nouvel envoi
    ecrire(CLE_ENVOI, envoiId && { id: envoiId, le: lire(CLE_ENVOI, null)?.le || Date.now(), incertaine });
    retirerEnvoi(y0);
    rouvrirPanier();
    $('#panier-erreur').textContent = incertaine ? PEUT_ETRE : e.message;
    if (['bloque', 'table_bloquee'].includes(e.code)) { panier = []; sauverPanier(); majBadges(); afficherBarre(); afficherPanier(); $('#panier-erreur').textContent = e.message; }
    if (['panier', 'prix', 'ferme', 'pause', 'table'].includes(e.code)) chargerCarte().then(() => {
      if (!estOuverte($('#feuille-panier'))) return;
      if (!panier.length) return fermerFeuille($('#feuille-panier'));
      afficherPanier(); $('#panier-erreur').textContent = avisRetrait || e.message;
    });
  } finally {
    pastilleEnvoi(false);
    envoiEnCours = false;
    bouton.classList.remove('en-cours');
    bouton.textContent = texteEnvoyer();
    bouton.hidden = false;
    if (!envoye) bouton.disabled = !panier.length || !peutCommander();
  }
}
$('#envoyer').onclick = envoyer;
// Fermeture faite par l'envoi : l'événement « close » (asynchrone sur <dialog>) ne doit pas effacer un écran rouvert aussitôt.
let fermeParEnvoi = false;
$('#feuille-panier').addEventListener('close', () => { if (fermeParEnvoi) { fermeParEnvoi = false; return; } $('#envoyer').hidden = false; $('#panier-total').parentElement.hidden = false; $('#panier-erreur').textContent = ''; });

// ── Suivi des commandes de ce téléphone ─────────────────────────────
const TEXTES = {
  nouvelle: ['En attente', 'Envoyée. L’équipe va la valider.', 'Commande envoyée'],
  validee: ['Acceptée', 'Validée par l’équipe, en préparation.', 'Commande acceptée'],
  servie: ['Servie', 'Bonne dégustation. Vous réglez au comptoir.', 'Commande servie'],
  reglee: ['Réglée', 'Merci et à bientôt.', 'Commande réglée'],
  refusee: ['Refusée', 'L’équipe n’a pas pu la prendre. Un serveur passe vous voir, ou venez au comptoir.', 'Commande refusée'],
};
let suivies = [];
const FIDELITE = $('#pied a')?.href || 'https://fidelite.kerrolabs.fr/c/yaya-lounge'; // même lien que le pied de page
const dejaVues = new Set(); // l'animation d'entrée seulement la première fois (le suivi se redessine toutes les 10 s)
const ATTENTE_LONGUE = 5 * 60_000;
// Mesurée avec l'heure du téléphone (envoi enregistré ici), pas celle de Google : un téléphone mal réglé ne doit
// pas afficher « faites signe à un serveur » dès l'envoi.
const attendDepuis = (c) => { const m = mesCommandes.find((x) => x.id === c.id); return m ? Date.now() - m.le : 0; };
// « Recommander » : les lignes envoyées depuis ce téléphone, encore à la carte (sinon le bouton n'apparaît pas).
const aRecommander = (c) => (mesCommandes.find((m) => m.id === c.id)?.lignes ?? []).filter((l) => articles.size && ligneValide(l));
function recommander(c) {
  const lignes = aRecommander(c);
  let n = 0;
  for (const l of lignes) if (ajouter(l.n, l.q, { ...l.sel })) n++;
  if (n) ouvrirPanier();
}
// ── v50 · Après la commande : confirmation, carte de fidélité, « Commander autre chose » ──
// Trois blocs gardés d'un affichage à l'autre (le suivi est relu toutes les 5 s) : mis à jour sur place, jamais recréés,
// donc l'animation ne se coupe pas et ne se rejoue pas. Elle n'est lancée que par envoyer(), après la réponse du serveur
// (classe « anime ») ; sans cette classe (page rouverte, mouvements réduits), l'état final est affiché directement.
const message = (c) => (c.statut === 'nouvelle' && attendDepuis(c) > ATTENTE_LONGUE ? 'Toujours en attente ? Faites signe à un serveur.' : c.statut === 'refusee' && donnees && donnees.etat && !donnees.etat.ouvert && !donnees.etat.pause ? 'Le service est terminé : la commande n’a pas été prise.' : TEXTES[c.statut][1]);
const phrase = (c) => message(c).replace(/^Envoyée\. /, ''); // le titre le dit déjà
const contenu = (c) => [c.lignes.map((l) => `${l.q}\u00a0×\u00a0${l.n}${l.d?.length ? ` (${l.d.join(', ')})` : ''}`).join(', ') + ' · ', h('b', { class: 'prix-suivi' }, euros(c.total))];
const boutonRecommander = (c) => (['validee', 'servie', 'refusee'].includes(c.statut) && peutCommander() && aRecommander(c).length
  ? h('button', { class: 'btn recommander', type: 'button', onclick: () => recommander(c) }, c.statut === 'refusee' ? 'Modifier et renvoyer' : 'Recommander la même chose') : null);
const trait = (cls, d, plus) => svg('path', { class: cls, d, pathLength: 100, ...plus });
// Une chicha au trait (repère 220 × 210, axe x = 110) : la même dans l'écran d'envoi et à la 10e place de la carte de fidélité.
// « nom » : identifiant du halo de braise, un par dessin.
const dessinChicha = (nom) => svg('g', { class: 'chicha' },
  svg('radialGradient', { id: nom }, svg('stop', { offset: 0, 'stop-color': '#f0a35e', 'stop-opacity': 0.75 }), svg('stop', { offset: 0.45, 'stop-color': '#e8853f', 'stop-opacity': 0.22 }), svg('stop', { offset: 1, 'stop-color': '#e8853f', 'stop-opacity': 0 })),
  svg('ellipse', { class: 'halo', cx: 110, cy: 101, rx: 34, ry: 20, fill: `url(#${nom})` }),
  svg('path', { class: 'fin', d: 'M116 155C138 150 158 160 160 179S174 205 185 190 184 154 189 132' }), // tuyau
  svg('path', { class: 'embout', d: 'M189 132L191.5 112' }),
  svg('path', { d: 'M91 108H129M93 108C93 117 103 119 105 126H115C117 119 127 117 127 108' }), // tête plate
  svg('path', { d: 'M80 129.5H140C132 135.5 88 135.5 80 129.5' }), // plateau
  svg('path', { d: 'M107 134V141C102 144 102 148 107 151V160M113 134V141C118 144 118 148 113 151V160' }), // colonne
  svg('path', { d: 'M101.5 160H118.5M103 160C103 171 86 175 84 190C83 201 89 207 96 207H124C131 207 137 201 136 190C134 175 117 171 117 160' }), // vase
  svg('path', { class: 'fin eau', d: 'M84.5 188.5C93 185.5 100 191 110 188.5S127 186 135.5 188.5' }),
  svg('g', { class: 'bulles' }, svg('circle', { class: 'bulle u1', cx: 104, cy: 201, r: 1.7 }), svg('circle', { class: 'bulle u2', cx: 113, cy: 202, r: 2.2 }), svg('circle', { class: 'bulle u3', cx: 119, cy: 200, r: 1.4 })),
  svg('g', { class: 'braises' }, svg('rect', { x: 95.5, y: 99.5, width: 8.5, height: 6.5, rx: 1.8 }), svg('rect', { x: 105.75, y: 98.5, width: 8.5, height: 7.5, rx: 1.8 }), svg('rect', { x: 116, y: 99.5, width: 8.5, height: 6.5, rx: 1.8 })));
// Ruban de fumée : quelques lignes entre deux courbes, qui partent du même point.
const courbe = (a, b, t) => { const B = b.match(/-?[\d.]+/g); let i = 0; return a.replace(/-?[\d.]+/g, (x) => String(r2(+x + (B[i++] - x) * t))); };
const ruban = (cls, a, b) => svg('g', { class: cls }, ...[0, 1, 2, 3, 4].map((i) => trait(`brin b${i}`, courbe(a, b, i / 4), { stroke: 'url(#fumee)' })));
// L'anneau est un fil de fumée : il sort du foyer, s'enroule et se ferme (tracé seulement, voir « ferme » dans le style).
const embleme = () => svg('svg', { class: 'embleme', viewBox: '0 0 220 210', 'aria-hidden': 'true', focusable: 'false' },
  svg('linearGradient', { id: 'fumee', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 96, x2: 0, y2: 0 }, svg('stop', { offset: 0, 'stop-color': '#f2f1ee', 'stop-opacity': 0.25 }), svg('stop', { offset: 0.25, 'stop-color': '#f2f1ee' }), svg('stop', { offset: 0.6, 'stop-color': '#f2f1ee', 'stop-opacity': 0.8 }), svg('stop', { offset: 1, 'stop-color': '#f2f1ee', 'stop-opacity': 0 })),
  svg('g', { class: 'fumee' },
    ruban('r1', 'M110 96C111 82 88 78 93 59S123 41 115 23 95 8 101 -6', 'M110 96C109 82 106 74 114 58S146 44 141 25 128 8 137 -4'),
    ruban('r2', 'M110 96C109 84 130 79 126 61S95 44 102 25 122 9 116 -6', 'M110 96C111 83 114 76 107 60S74 46 78 27 92 9 82 -4')),
  dessinChicha('braise'),
  svg('circle', { class: 'souffle', cx: 110, cy: 48, r: 29 }),
  trait('anneau', 'M110 97C112 89 97 77 110 77A29 29 0 1 0 110 19A29 29 0 1 0 110 77'),
  trait('coche', 'M97.5 49L106.5 58L123.5 39.5'));
// Un seul bloc du début à la fin : écran d'envoi (« attente »), puis confirmation (« phare ») sans rien recréer.
let scene = null; // l'envoi en cours, tant que le serveur n'a pas répondu
let phare = null; // la confirmation : { id, bloc, maj }
function blocCommande() {
  const titre = h('h3', {}), ref = h('p', { class: 'phare-ref' }), liste = h('p', { class: 'phare-lignes' }), etat = h('span', {}), texte = h('p', {}), instant = h('p', {}), pied = h('div', {});
  const bloc = h('article', { class: 'suivi-carte grande' }, embleme(), titre, ref, liste, h('div', { class: 'phare-etat' }, instant, etat, texte), pied);
  const ecrit = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const contient = (c) => { const n = contenu(c); if (liste.textContent !== n.map((x) => x.textContent || x).join('')) liste.replaceChildren(...n); };
  return { id: null, bloc,
    attendre(lignes, total, verif) {
      bloc.classList.add('attente'); etat.hidden = texte.hidden = true;
      ecrit(titre, verif ? 'On vérifie votre envoi' : 'Envoi de votre commande'); ecrit(ref, `Table ${table}`); contient({ lignes, total });
      ecrit(instant, 'Un instant, on la transmet à l’équipe.');
    },
    patienter() { ecrit(instant, 'C’est un peu long ce soir. Gardez la page ouverte, on s’en occupe.'); return instant.textContent; },
    maj(c) {
      this.id = c.id; bloc.id = `suivi-${c.id}`; etat.hidden = texte.hidden = false; instant.hidden = true;
      bloc.classList.remove('attente'); bloc.classList.add('phare');
      ecrit(ref, `N° ${c.numero} · Table ${c.table || table} · ${heure(c.creeLe)}`); contient(c);
      ecrit(titre, TEXTES[c.statut][2]); ecrit(etat, TEXTES[c.statut][0]); ecrit(texte, phrase(c));
      etat.className = `pastille pastille--${c.statut}`;
      const b = boutonRecommander(c);
      if (!b !== !pied.firstChild) pied.replaceChildren(...(b ? [b] : []));
    } };
}
const SCENE_MIN = 700, SCENE_LONGUE = 6000; // ms : la scène ne clignote pas ; au-delà de 6 s, on rassure
function montrerEnvoi() {
  scene = blocCommande();
  scene.attendre(panier.map((l) => ({ q: l.q, n: l.n, d: detailLigne(l).split(' · ').filter(Boolean) })), totalPanier(), incertaine);
  $('#suivi').classList.add('plein'); // la scène remplit l'écran : rien ne saute quand la confirmation arrive
  $('#toast').classList.remove('visible');
  afficherSuivi();
  surveillerPhare(scene.bloc, true);
  scrollTo(0, 0);
  $('#annonce').textContent = 'Envoi de votre commande.';
  clearTimeout(montrerEnvoi.t);
  montrerEnvoi.t = setTimeout(() => { if (scene) $('#annonce').textContent = scene.patienter(); }, SCENE_LONGUE);
}
// Erreur, pause, refus ou réponse perdue : la scène s'efface et la page revient où elle était.
function retirerEnvoi(y0) {
  if (!scene) return;
  const enHaut = scrollY < 5;
  clearTimeout(montrerEnvoi.t);
  scene = null; surveillerPhare(null);
  $('#suivi').classList.remove('plein'); $('#annonce').textContent = '';
  afficherSuivi();
  if (enHaut) scrollTo(0, y0);
}
// Confirmation à l'écran : la pastille du bas dirait la même chose par-dessus les boutons, elle attend qu'on descende.
let phareVu = null;
function surveillerPhare(bloc, neuf) {
  if (phareVu) phareVu.disconnect();
  phareVu = null;
  document.body.classList.toggle('phare-visible', !!bloc && neuf);
  if (!bloc || typeof IntersectionObserver !== 'function') return document.body.classList.remove('phare-visible');
  phareVu = new IntersectionObserver((e) => document.body.classList.toggle('phare-visible', e[e.length - 1].isIntersecting), { rootMargin: '-90px 0px 0px 0px' });
  phareVu.observe(bloc);
}

// Carte de fidélité : à 10 tampons, une chicha tête plate offerte (la vedette) ; à 5, un soft ou une tête. Le premier (« pour cette visite, dès 10 € ») ne s'imprime qu'à partir de 10 € commandés ici ;
// en dessous, une jauge et ce qu'il manque. La page ne sait pas ce qu'il y a sur la carte du client ni ce qu'il paie au
// comptoir : elle ne parle que des commandes passées ici. Jamais en double avec le merci « addition réglée ».
const SEUIL_TAMPON = 10;
let fidelite = null;  // { bloc, maj }
let imprime = false;  // tampon déjà tombé sous les yeux du client : une seule fois
// Commandé depuis ce téléphone, à cette table, pendant cette visite : refusées et annulées (« refusee » aussi) exclues.
const totalVisite = (commandes, miennes, t) => r2(commandes.filter((c) => c.statut !== 'refusee' && c.table === t && miennes.some((m) => m.id === c.id)).reduce((s, c) => s + c.total, 0));
const etatTampon = (total) => { const manque = Math.max(0, r2(SEUIL_TAMPON - total)); return { manque, reste: r2(manque * 100 / SEUIL_TAMPON), texte: manque ? `Encore ${euros(manque)} et votre tampon est gagné` : '1 tampon à demander en réglant' }; };
// Neuf places, puis la chicha offerte en grand à la 10e.
function dessinTampons() {
  const X = (i) => 24 + 48 * (i % 3), Y = (i) => 26 + 50 * Math.floor(i / 3), rond = (i) => svg('circle', { class: 'rond', cx: X(i), cy: Y(i), r: 20 });
  const place = (i) => svg('g', {}, rond(i), svg('text', { x: X(i), y: Y(i) + 5.3, 'text-anchor': 'middle' }, String(i + 1)));
  return svg('svg', { class: 'tampons', viewBox: '0 0 300 158', 'aria-hidden': 'true', focusable: 'false' },
    rond(0), svg('text', { class: 'un', x: 24, y: 31.3, 'text-anchor': 'middle' }, '1'),
    svg('path', { class: 'jauge', d: 'M24 6A20 20 0 1 1 24 46A20 20 0 1 1 24 6', pathLength: 100, 'stroke-dashoffset': 104 }),
    ...[1, 2, 3].map(place),
    svg('circle', { class: 'rond cinq', cx: 72, cy: 76, r: 20 }),
    svg('path', { class: 'cadeau', transform: 'translate(-200 42.5)', d: 'M263 27H281V32H263ZM264.5 32H279.5V40H264.5ZM272 27V40M272 27C266 27 264.5 20 268.5 20S272 27 272 27C272 27 271.5 20 275.5 20S278 27 272 27' }),
    ...[5, 6, 7, 8].map(place),
    svg('circle', { class: 'dix', cx: 227, cy: 75, r: 66 }), svg('circle', { class: 'dix-fin', cx: 227, cy: 75, r: 61.5 }),
    svg('path', { class: 'eclat', d: 'M227 141A66 66 0 1 1 227 9A66 66 0 1 1 227 141', pathLength: 100 }),
    svg('g', { transform: 'translate(116 -52.5) scale(.83)' }, dessinChicha('braise-dix')),
    svg('g', { class: 'badge' }, svg('circle', { cx: 227, cy: 141, r: 15 }), svg('text', { x: 227, y: 146.6, 'text-anchor': 'middle' }, '10')),
    svg('circle', { class: 'onde', cx: 24, cy: 26, r: 20 }),
    // Le Ä du logo (assets/logo.svg), dans un double cercle, posé un peu de travers comme un vrai tampon.
    svg('g', { class: 'tampon' }, svg('circle', { cx: 24, cy: 26, r: 20 }), svg('circle', { class: 'fin', cx: 24, cy: 26, r: 16.8 }),
      svg('path', { transform: 'translate(24 26.5) scale(.0213) translate(-994.5 -254)', d: 'M632 700 922.7 0H1065.700L1357 700H1205.900L964.5 79.800H1022L780.7 700ZM775.6 547.8 813.7 429H1152.200L1190.9 547.800ZM979.6-112.600a78.5 78.5 0 1 0-157 0a78.5 78.5 0 1 0 157 0M1166.5-112.600a78.5 78.5 0 1 0-157 0a78.5 78.5 0 1 0 157 0' })));
}
const texteCarte = () => (lire('yaya-fidelite', 0) ? 'Ma carte de fidélité' : 'Prendre ma carte gratuite'), carteVue = () => ecrire('yaya-fidelite', 1);
function carteFidelite() {
  const dessin = dessinTampons(), jauge = dessin.querySelector('.jauge'), dit = h('p', { class: 'cette-visite' }, '\u00a0');
  // Jamais ouverte depuis ce téléphone : on invite à la prendre (Rayane, 29/12 : plus de cartes).
  const lien = h('a', { class: 'btn btn--plein btn--large', href: FIDELITE, target: '_blank', rel: 'noopener', onclick: carteVue }, texteCarte());
  const bloc = h('aside', { class: 'suivi-fidelite en-cours', 'aria-label': 'Carte de fidélité' }, h('span', { class: 'surtitre' }, 'Carte de fidélité YÄYA'),
    h('p', { class: 'promesse' }, h('span', {}, '10 tampons ='), ' ', h('b', {}, '1 chicha offerte')), dessin, dit, lien,
    h('p', { class: 'regle' }, h('span', {}, '1 tampon par visite, dès 10 € d’achats.'), ' ', h('span', {}, 'À 5 tampons : un soft ou une tête offerts.'), ' ', h('span', {}, 'À 10 tampons : une chicha tête plate offerte.')));
  // secondaire : « Commander autre chose » est mis en avant à sa place (il manque quelque chose pour le tampon).
  const maj = (total, anime, secondaire) => {
    const { manque, reste, texte } = etatTampon(total);
    if (dit.textContent !== texte) dit.textContent = texte;
    bloc.classList.toggle('en-cours', manque > 0);
    lien.classList.toggle('btn--plein', !secondaire);
    if (anime && (manque || !imprime)) { bloc.classList.add('anime'); void bloc.offsetWidth; } // la jauge part d'où elle était
    if (!manque) imprime = true;
    jauge.setAttribute('stroke-dashoffset', reste);
  };
  // Pendant l'envoi : le lien attend la réponse (ouvrir un autre onglet pourrait la couper).
  const attendre = (oui) => { bloc.classList.toggle('attente', oui); if (oui) lien.setAttribute('tabindex', '-1'); else lien.removeAttribute('tabindex'); };
  return { bloc, maj, attendre };
}

// « Commander autre chose » : retour à la carte, même table. Deux idées au plus, avec les règles du panier (après un vrai
// plat seulement, jamais après une chicha seule ; photo ou rien) : à boire s'il n'y a rien à boire, un dessert s'il n'y en a pas.
let encore = null; // { cle, bloc }
function suggestionsApres() {
  const lignes = mesCommandes.filter((m) => suivies.some((c) => c.id === m.id && c.statut !== 'refusee')).flatMap((m) => m.lignes ?? []);
  const g = contenuPanier(lignes), pris = new Set(lignes.map((l) => l.n));
  const boit = g.boisson || g.chicha || lignes.some((l) => { const a = articles.get(l.n); return a && estBoisson(a); });
  if (!g.plat) return [];
  return [[!boit, 'À boire', estBoisson], [!g.dessert, 'Pour finir', estDessert]].map(([oui, raison, genreOk]) => {
    const a = oui && parVentes([...articles.values()].filter(genreOk)).find((x) => x.photo && !pris.has(x.n) && aProposer(x.n));
    return a ? { a, raison } : null;
  }).filter(Boolean);
}
function blocEncore() {
  const L = suggestionsApres(), cle = phare.id + L.map((x) => '|' + x.a.n + prixAffiche(x.a)).join('');
  if (encore && encore.cle === cle) return encore.bloc;
  encore = { cle, bloc: h('div', { class: 'encore' },
    h('button', { class: 'btn btn--large', type: 'button', onclick: retourCarte }, 'Commander autre chose'),
    L.map(({ a, raison }) => h('div', { class: 'encore-ligne', onclick: () => ouvrirArticle(a.n) },
      h('span', { class: 'relance-photo' }, photo(mini(a.photo), 240)),
      h('div', { class: 'relance-corps' }, h('span', { class: 'surtitre' }, raison), h('b', {}, a.n), h('span', { class: 'relance-prix' }, prixAffiche(a))),
      h('button', { class: 'ajouter mini-plus', type: 'button', 'aria-label': `Ajouter ${a.n}`, onclick: (e) => { e.stopPropagation(); ajouterSuggestion(a.n); } }, '+')))) };
  return encore.bloc;
}
function retourCarte() {
  const c = $('#carte'), y = c.getBoundingClientRect().top + scrollY - $('#entete').offsetHeight - $('#rubriques').offsetHeight;
  c.setAttribute('tabindex', '-1');
  try { c.focus({ preventScroll: true }); } catch {}
  try { scrollTo({ top: y, behavior: calme() ? 'auto' : 'smooth' }); } catch { scrollTo(0, y); }
}
// Pose les blocs voulus sans jamais détacher ceux qui sont déjà en place (détacher relancerait leur animation).
function poser(zone, blocs) {
  for (const e of [...zone.children]) if (!blocs.includes(e)) e.remove();
  let ici = zone.firstChild;
  for (const b of blocs) if (b === ici) ici = ici.nextSibling; else zone.insertBefore(b, ici);
}
const calme = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function afficherSuivi(commandes, neuve) {
  if (commandes) suivies = [...commandes, ...suivies.filter((s) => !commandes.some((c) => c.id === s.id))].sort((a, b) => b.creeLe.localeCompare(a.creeLe));
  const envoyee = neuve && scene; // la scène d'envoi devient la confirmation, sur place
  if (neuve) { scene = null; clearTimeout(montrerEnvoi.t); }
  const visibles = suivies.filter((c) => TEXTES[c.statut] && c.statut !== 'reglee').slice(0, 4);
  const s = $('#suivi');
  // v48 · Addition réglée : un merci et la carte de fidélité, dès que plus rien n'est en cours (avant : la commande disparaissait sans un mot).
  const merci = !scene && !suivies.some((c) => ['nouvelle', 'validee', 'servie'].includes(c.statut)) && suivies.some((c) => c.statut === 'reglee');
  const lu = !neuve && scrollY > 0 && !document.body.classList.contains('fige') ? 1 : null, haut0 = lu == null ? 0 : $('#carte').getBoundingClientRect().top;
  s.hidden = !visibles.length && !merci && !scene;
  document.body.classList.toggle('en-envoi', !!scene);
  const enTete = !scene && !merci && visibles[0] && visibles[0].statut !== 'refusee' ? visibles[0] : null; // refusée en dernier : carte simple, pas de confirmation
  let bouge = false;
  if (scene) phare = null;
  else if (!enTete) { if (phare) surveillerPhare(null); phare = null; s.classList.remove('plein'); }
  else {
    if (!phare || phare.id !== enTete.id) {
      const anime = enTete.id === neuve && !calme();
      phare = (enTete.id === neuve && envoyee) || blocCommande();
      phare.maj(enTete);
      if (anime) phare.bloc.classList.add('anime');
      dejaVues.add(enTete.id);
      surveillerPhare(phare.bloc, enTete.id === neuve);
      bouge = anime;
      if (anime) setTimeout(() => { for (const e of s.querySelectorAll('.anime')) e.classList.remove('anime'); }, 3000);
    }
    phare.maj(enTete);
  }
  const montrer = !!scene || (!merci && visibles.some((c) => c.statut !== 'refusee'));
  if (montrer && !fidelite) fidelite = carteFidelite();
  const autre = montrer && phare && peutCommander() ? blocEncore() : null, total = totalVisite(suivies, mesCommandes, table), avance = autre && total < SEUIL_TAMPON;
  if (autre) autre.firstChild.classList.toggle('btn--plein', avance);
  poser(s, [...(merci ? [h('article', { class: 'suivi-carte merci' },
    h('h3', {}, 'Merci et à bientôt.'),
    h('p', {}, 'Votre addition est réglée. Pensez à faire tamponner votre carte de fidélité au comptoir.'),
    h('a', { class: 'btn recommander', href: FIDELITE, rel: 'noopener', onclick: carteVue }, texteCarte()))] : []), ...(scene ? [scene.bloc] : []), ...visibles.map((c) => {
    if (c === enTete) return phare.bloc;
    const entre = !dejaVues.has(c.id); dejaVues.add(c.id);
    return h('article', { class: `suivi-carte${entre ? ' entre' : ''}`, id: `suivi-${c.id}` },
      h('header', {}, h('h3', {}, `Commande n° ${c.numero} · ${heure(c.creeLe)}`), h('span', { class: `pastille pastille--${c.statut}` }, TEXTES[c.statut][0])),
      h('p', {}, message(c)),
      h('p', {}, contenu(c)), boutonRecommander(c));
  }), ...(montrer ? [fidelite.bloc] : []), ...(autre ? [autre] : [])]);
  if (montrer) { fidelite.attendre(!!scene); if (!scene || total) fidelite.maj(total, bouge, avance); }
  if (lu != null) { const d = $('#carte').getBoundingClientRect().top - haut0; if (Math.abs(d) > 1 && haut0 < innerHeight / 3) scrollBy(0, d); }
  afficherPastille();
}
// Pastille fixe en bas de l'écran : la dernière commande en cours, toujours visible, même en bas de la carte.
function afficherPastille() {
  if (scene) return pastilleEnvoi(true);
  const c = suivies.find((x) => x.statut === 'nouvelle' || x.statut === 'validee');
  const p = $('#pastille');
  p.hidden = !c;
  if (!c) return;
  const longue = c.statut === 'nouvelle' && attendDepuis(c) > ATTENTE_LONGUE;
  p.className = `pastille-suivi pastille-suivi--${c.statut}${longue ? ' longue' : ''}`;
  p.replaceChildren(h('span', { class: 'point', 'aria-hidden': 'true' }),
    h('span', {}, `Commande n° ${c.numero} · `, h('b', {}, longue ? 'faites signe à un serveur' : c.statut === 'nouvelle' ? 'en attente' : 'acceptée')));
  p.onclick = () => document.getElementById(`suivi-${c.id}`)?.scrollIntoView({ behavior: calme() ? 'auto' : 'smooth', block: 'center' });
}
async function suivre() {
  clearTimeout(suivre.t);
  if (!mesCommandes.length || !table || !k) return;
  try {
    const { commandes, etat } = await api('suivi', mesCommandes.map((c) => c.id), table, k);
    const avant = new Map(suivies.map((c) => [c.id, c.statut]));
    afficherSuivi(commandes);
    for (const c of commandes) if (avant.has(c.id) && avant.get(c.id) !== c.statut && c.statut !== 'reglee') {
      toast(`Commande n° ${c.numero} : ${TEXTES[c.statut][0].toLowerCase()}`);
      navigator.vibrate?.(c.statut === 'validee' ? [30, 60, 30] : 30);
      const p = $('#pastille'); p.classList.remove('change'); void p.offsetWidth; p.classList.add('change');
    }
    // L'équipe a mis les QR en pause, ou le service a fini : la page se remet en lecture seule.
    if (etat && donnees && (etat.ouvert !== donnees.etat.ouvert)) { donnees.etat = etat; afficherBandeau(); afficherBarre(); afficherSuivi(); if (!etat.ouvert) chargerCarte.t = setTimeout(chargerCarte, 30000); }
    if (!commandes.some((c) => c.statut === 'nouvelle' || c.statut === 'validee')) {
      // v48 : servie, pas encore réglée : une relecture par minute, page visible, pour afficher le merci.
      if (commandes.some((c) => c.statut === 'servie') && !document.hidden) suivre.t = setTimeout(suivre, 60000);
      return;
    }
  } catch {}
  // v41 : toutes les 5 s tant qu'une commande attend l'équipe, puis plus lentement (acceptée, servie).
  const attend = suivies.some((c) => c.statut === 'nouvelle');
  if (!document.hidden) suivre.t = setTimeout(suivre, attend ? 5000 : (donnees?.relecture ?? 10) * 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { suivre(); if (donnees && donnees.table && !envoiEnCours && (!peutCommander() || Date.now() - fraicheLe > 300_000)) chargerCarte(); } });

chargerCarte();
suivre();

// v44 · Service worker (sw.js, fabriqué par outils/construire-site.mjs) : page, script, style, police et photos gardés
// sur le téléphone, version par version ; un client qui revient ne retélécharge rien. Jamais les appels à Google.
// Sans service worker (vieux téléphones, navigation privée) : rien ne change.
try {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const inscrire = () => navigator.serviceWorker.register('sw.js').catch(() => {});
    if (document.readyState === 'complete') inscrire(); else addEventListener('load', inscrire);
  }
} catch {}
