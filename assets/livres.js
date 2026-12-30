/* Lecteur des deux livres. Le PDF choisi reste sur l'appareil (IndexedDB) : il n'est jamais envoyé.
   pdf.js (licence Apache 2.0, dossier pdfjs) n'est chargé qu'à la première ouverture d'une page. */
const NB = '\u00a0';
const ICI = new URL('.', import.meta.url);
const plat = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let L, esc, fr, nf, garder, lire0;                     // livres et outils donnés par app.js
const fichiers = {}, docs = {}, textes = {};
let pdfjs = null, boite = null, cur = null, tour = 0, tache = null, chasse = 0;

export function preparer(o) { ({ livres: L, esc, fr, nf, garder, lire: lire0 } = o); return { ouvrir, choisir, retirer, presents, chercher, arreter: () => { chasse++; } }; }

/* ---------- Rangement sur l'appareil ---------- */
const base = () => new Promise((ok, non) => {
  const r = indexedDB.open('evcg-livres', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pdf');
  r.onsuccess = () => ok(r.result); r.onerror = () => non(r.error);
});
async function acces(mode, f) {
  const b = await base();
  try { return await new Promise((ok, non) => { const t = b.transaction('pdf', mode), r = f(t.objectStore('pdf')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => non(t.error); }); }
  finally { b.close(); }
}
async function fichier(l) {
  if (fichiers[l]) return fichiers[l];
  try { return fichiers[l] = (await acces('readonly', s => s.get(l))) || null; } catch { return null; }
}
export async function presents() { const o = {}; for (const l of Object.keys(L)) { const f = await fichier(l); o[l] = f ? { nom: f.name || 'PDF', mo: f.size / 1e6 } : null; } return o; }

async function charger(f) {
  if (!pdfjs) { pdfjs = await import(new URL('pdfjs/pdf.min.js', ICI).href); pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.js', ICI).href; }
  // lecture par morceaux : un livre de 100 Mo n'est jamais chargé en entier en mémoire
  class Morceaux extends pdfjs.PDFDataRangeTransport {
    constructor() { super(f.size, null); }
    requestDataRange(a, b) { f.slice(a, b).arrayBuffer().then(x => this.onDataRange(a, new Uint8Array(x)), () => this.abort()); }
  }
  return pdfjs.getDocument({ range: new Morceaux(), rangeChunkSize: 1 << 18, disableAutoFetch: true, disableStream: true, isEvalSupported: false, standardFontDataUrl: new URL('pdfjs/standard_fonts/', ICI).href }).promise;
}
async function doc(l) { if (docs[l]) return docs[l]; const f = await fichier(l); return f ? docs[l] = await charger(f) : null; }

export async function choisir(l, f) {
  const d = await charger(f), n = d.numPages;
  // le livre se reconnaît à son nombre de pages : un fichier choisi dans la mauvaise case va tout seul dans la bonne
  const cle = L[l].n === n ? l : Object.keys(L).find(k => L[k].n === n) || l;
  docs[cle]?.destroy(); docs[cle] = d; fichiers[cle] = f; delete textes[cle];
  let garde = true;
  try { await acces('readwrite', s => { s.delete(cle + '-texte'); return s.put(f, cle); }); navigator.storage?.persist?.().catch(() => { /* facultatif */ }); } catch { garde = false; }
  return { cle, n, bon: L[cle].n === n, garde };
}
export async function retirer(l) {
  docs[l]?.destroy(); delete docs[l]; delete fichiers[l]; delete textes[l];
  try { await acces('readwrite', s => { s.delete(l + '-texte'); return s.delete(l); }); } catch { /* rien à retirer */ }
}

/* ---------- Texte et recherche ---------- */
async function texte(d, p) {
  const g = await d.getPage(p), c = await g.getTextContent(); g.cleanup();
  let t = ''; for (const i of c.items) t += /[\u00ad]$/.test(i.str) && i.hasEOL ? i.str.slice(0, -1) : i.str + (i.hasEOL ? ' ' : '');
  return t.replace(/\s+/g, ' ');
}
export async function chercher(l, mot, voir) {
  const moi = ++chasse, d = await doc(l), m = plat(mot.trim()); if (!d || m.length < 3) return null;
  let T = textes[l];
  if (!T) { try { T = await acces('readonly', s => s.get(l + '-texte')); } catch { /* pas encore de texte gardé */ } textes[l] = T ||= []; }
  const neuf = T.length <= d.numPages; let n = 0;
  for (let p = 1; p <= d.numPages; p++) {
    if (moi !== chasse) return null;
    const t = T[p] ??= await texte(d, p), i = plat(t).indexOf(m);
    if (i >= 0) { n++; voir({ p, n, avant: t.slice(Math.max(0, i - 60), i), mot: t.slice(i, i + m.length), apres: t.slice(i + m.length, i + m.length + 80) }); }
    else if (p % 20 === 0) voir({ p, n, attente: 1 });
  }
  if (neuf) try { await acces('readwrite', s => s.put(T, l + '-texte')); } catch { /* la prochaine recherche relira le PDF */ }
  return n;
}

/* ---------- Fenêtre de lecture ---------- */
const chapitre = (l, p) => L[l].som.filter(c => c[0] <= p).pop();
function fenetre() {
  if (boite) return boite;
  boite = document.createElement('dialog'); boite.className = 'lecteur'; boite.setAttribute('aria-labelledby', 'l-titre');
  boite.innerHTML = `<header><p id="l-titre"></p><button class="btn alt sm" type="button" data-l="fermer">Fermer</button></header>
    <div class="feuille" tabindex="0"></div>
    <footer><button class="btn alt sm" type="button" data-l="prec" aria-label="Page précédente">←</button>
      <form><label for="l-page">Page</label> <input id="l-page" class="champ" type="number" inputmode="numeric" min="1"> <span id="l-sur"></span></form>
      <button class="btn alt sm" type="button" data-l="zoom">Zoom</button>
      <button class="btn alt sm" type="button" data-l="suiv" aria-label="Page suivante">→</button></footer>`;
  document.body.append(boite);
  const $ = s => boite.querySelector(s);
  boite.addEventListener('click', e => {
    const a = e.target.closest('[data-l]')?.dataset.l;
    if (a === 'fermer') boite.close(); else if (a === 'prec') aller(cur.p - 1); else if (a === 'suiv') aller(cur.p + 1);
    else if (a === 'zoom') { cur.z = cur.z >= 2.5 ? 1 : cur.z + .75; dessiner(); }
  });
  $('form').addEventListener('submit', e => { e.preventDefault(); aller(+$('#l-page').value + (cur.l === 'G' ? L.G.dec : 0)); $('#l-page').blur(); });
  boite.addEventListener('keydown', e => { if (e.target.matches('input')) return; if (e.key === 'ArrowRight') aller(cur.p + 1); else if (e.key === 'ArrowLeft') aller(cur.p - 1); });
  boite.addEventListener('close', () => { tour++; tache?.cancel(); document.documentElement.classList.remove('fige'); $('.feuille').replaceChildren(); boite.dispatchEvent(new CustomEvent('ferme', { bubbles: true })); });
  let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (boite.open) dessiner(); }, 200); });
  return boite;
}
/* p : page du PDF */
export async function ouvrir(l, p, mot = '') {
  const b = fenetre(); cur = { l, p, z: 1, mot: plat(mot) };
  if (!b.open) { b.showModal(); document.documentElement.classList.add('fige'); }
  await aller(p);
}
async function aller(p) {
  cur.p = Math.max(1, Math.min(L[cur.l].n, Math.floor(p) || 1));
  const { l } = cur, c = chapitre(l, cur.p), i = c && c[3] !== null ? cur.p + c[3] : null, $ = s => boite.querySelector(s);
  $('#l-titre').innerHTML = `<strong>${esc(L[l].court)}${i > 0 && l === 'G' ? `, p.${NB}${i}` : `, page${NB}${cur.p}`}</strong> ${c ? fr(c[1]) : ''}${l === 'B' && i > 0 ? ` <small>(n°${NB}${i} imprimé sur la page)</small>` : ''}`;
  // le CNEG se cite par la page du livre, le Belmin par la page du PDF
  $('#l-page').value = l === 'G' ? Math.max(1, cur.p - L.G.dec) : cur.p; $('#l-page').max = L[l].n - (l === 'G' ? L.G.dec : 0); $('#l-sur').textContent = l === 'G' ? '' : `sur ${L[l].n}`;
  $('[data-l=prec]').disabled = cur.p <= 1; $('[data-l=suiv]').disabled = cur.p >= L[l].n;
  await dessiner();
}
async function dessiner() {
  const moi = ++tour, { l, p, z, mot } = cur, zone = boite.querySelector('.feuille');
  tache?.cancel();
  if (!docs[l]) zone.innerHTML = '<p class="attente">Ouverture du livre…</p>';
  let d; try { d = await doc(l); } catch { d = null; }
  if (moi !== tour) return;
  if (!d) { zone.innerHTML = ''; zone.append(invite(l)); return; }
  if (p > d.numPages) { zone.innerHTML = `<p class="attente">Ce PDF s'arrête à la page ${d.numPages}.</p>`; return; }
  try {
    const g = await d.getPage(p); if (moi !== tour) return;
    const v1 = g.getViewport({ scale: 1 }), large = Math.min(zone.clientWidth - 24, 900) * z, e = large / v1.width;
    const net = Math.min(Math.max(devicePixelRatio || 1, 1.5), Math.sqrt(12e6 / (large * v1.height * e)));   // les téléphones refusent les images trop grandes
    const v = g.getViewport({ scale: e * net }), c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false });
    c.width = Math.floor(v.width); c.height = Math.floor(v.height); c.style.width = large + 'px'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${L[l].court}, page ${p}`);
    tache = g.render({ canvasContext: x, viewport: v }); await tache.promise; if (moi !== tour) return;
    if (mot) {
      x.fillStyle = 'rgb(255 200 0 / .35)';
      for (const i of (await g.getTextContent()).items) if (plat(i.str).includes(mot)) { const m = pdfjs.Util.transform(v.transform, i.transform), h = Math.hypot(m[2], m[3]); x.fillRect(m[4], m[5] - h * .85, i.width * v.scale, h * 1.1); }
      if (moi !== tour) return;
    }
    zone.replaceChildren(c); zone.scrollTo(z > 1 ? (large - zone.clientWidth) / 2 : 0, 0); garder(l, p);
  } catch (err) { if (moi === tour && err?.name !== 'RenderingCancelledException') zone.innerHTML = '<p class="attente">Cette page ne s\'affiche pas. Essaie de la rouvrir.</p>'; }
}
function invite(l) {
  const d = document.createElement('div'); d.className = 'attente stack';
  d.innerHTML = `<p><strong>Choisis ton PDF du ${esc(L[l].court)}.</strong></p><p>Une seule fois : ensuite, chaque page citée s'ouvre d'un geste. Le fichier reste sur ton appareil, il n'est pas envoyé sur internet.</p>
    <label class="btn fichier">Choisir le PDF<input type="file" accept="application/pdf,.pdf"></label><p class="muted small" role="status"></p>`;
  d.querySelector('input').addEventListener('change', async e => {
    const f = e.target.files[0], s = d.querySelector('[role=status]'); if (!f) return; s.textContent = 'Lecture du fichier…';
    try { const r = await choisir(l, f); boite.dispatchEvent(new CustomEvent('livre', { bubbles: true, detail: r })); if (r.cle !== l) s.textContent = `C'est le ${L[r.cle].court} : il est rangé à sa place. Il manque encore le ${L[l].court}.`; else dessiner(); }
    catch { s.textContent = "Ce fichier ne s'ouvre pas. Il faut un PDF sans mot de passe."; }
  });
  return d;
}
