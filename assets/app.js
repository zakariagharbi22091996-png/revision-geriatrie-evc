/* Révision gériatrie EVC : fiches, QCM au barème officiel, examens blancs. Aucune donnée ne quitte l'appareil. */
(() => {
'use strict';

/* ---------- Outils ---------- */
const ICI = document.currentScript.src;
const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NB = '\u00a0';
const fr = s => esc(s)
  .replace(/ ([:;?!»%])/g, NB + '$1').replace(/« /g, '«' + NB)
  .replace(/(\d) (?=(?:mmHg|mmol|µmol|mg|µg|g|kg|ml|mL|dL|L|cm|mm|m|ans|mois|jours|semaines|heures|h|min|minutes|secondes|s|kcal|UI|points?)(?![\p{L}]))/gu, '$1' + NB)
  .replace(/([≥≤<>]|&lt;|&gt;) (?=\d)/g, '$1' + NB)
  .replace(/(\d) (?=\d{3}(?!\d))/g, '$1' + NB);
const nf = (x, d = 0) => Number(x).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pl = (n, un, plus) => `${nf(n)}${NB}${n > 1 ? plus : un}`;
const plat = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const melange = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LET = 'abcde';
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('evcg.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('evcg.' + k, JSON.stringify(v)); } catch { /* stockage indisponible : la séance reste en mémoire */ } }
};

/* ---------- État ---------- */
let DB, FI, AN, VE;
let stats = LS.get('stats', {});   // par question : n essais, p points, x maximum, k réussites de suite, e à revoir, m propositions déjà vues
let hist = LS.get('hist', []);     // examens et séances terminés
let faits = LS.get('plan', {});
let enc = { exam: LS.get('examen', null), train: LS.get('seance', null) };   // un examen en cours survit à un entraînement
let ses = null;                     // séance affichée
let g25 = LS.get('grille2025', {});
let lus = LS.get('lus', {});        // dernière page ouverte de chaque livre
let minuteur = null;
const modes = {
  question: ['Après validation', 'Coche et décoche librement. « Valider et corriger » affiche ensuite le corrigé des cinq propositions.'],
  case: ['Case par case', 'Chaque nouvelle case cochée est aussitôt corrigée et verrouillée. Tu peux en cocher plusieurs.'],
  fin: ['À la fin', 'Avance avec « Suivante » pour garder les corrigés pour la fin. Tu peux aussi corriger une seule question sur demande.']
};
const modeValide = (type, valeur) => Object.hasOwn(modes, valeur) && (valeur !== 'fin' || type === 'exam');
const modeSeance = s => modeValide(s.type, s.mode) ? s.mode : s.type === 'exam' && s.immediat === false ? 'fin' : 'question';
const preference = type => {
  if (enc[type]) return modeSeance(enc[type]);
  const m = type === 'exam' ? LS.get('mode', LS.get('immediat', true) ? 'question' : 'fin') : LS.get('modeQcm', 'question');
  return modeValide(type, m) ? m : 'question';
};

const EPREUVE = [2027, 0, 12];
const DUREE = 7200e3;
const CLES = { exam: 'examen', train: 'seance' }, ROUTES = { exam: '#/epreuve', train: '#/seance' };
const sauver = () => LS.set(CLES[ses.type], ses);
const chap = id => DB.chapitres.find(c => c.id === id);
const joursAvant = () => { const n = new Date(); return Math.round((Date.UTC(...EPREUVE) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5); };

/* ---------- Barème officiel EVC 2026 ---------- */
function note(q, ordre, sel) {
  const max = ordre.filter(i => q.p[i][1]).length;
  if (!sel.length) return { pts: 0, max };
  let b = 0;
  for (const i of ordre) b += q.p[i][1] ? (sel.includes(i) ? 1 : -.25) : (sel.includes(i) ? -.5 : 0);
  return { pts: Math.max(0, b), max };
}
const total = items => items.reduce((t, it) => { const n = note(DB.q[it.q], it.o, it.s); t.pts += n.pts; t.max += n.max; if (n.pts === n.max) t.plein++; if (!it.s.length) t.vide++; return t; }, { pts: 0, max: 0, plein: 0, vide: 0 });
const sur20 = t => t.max ? t.pts / t.max * 20 : 0;

/* ---------- Tirages ---------- */
function tirer(id) {
  const q = DB.q[id], n = q.p.length, vu = stats[id]?.m || 0;
  const idx = [...Array(n).keys()];
  if (n <= 5) return melange(idx);
  for (let k = 0; k < 60; k++) {
    // les propositions jamais montrées passent devant, le hasard fait le reste
    const s = idx.map(i => [((vu >> i) & 1) * .7 + Math.random(), i]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]);
    if (s.some(i => q.p[i][1])) return melange(s);
  }
  return melange([idx.find(i => q.p[i][1]), ...idx.filter(i => i !== idx.find(j => q.p[j][1])).slice(0, 4)]);
}
const compo = e => [...e.a, ...e.cas.flatMap(k => DB.cas[k].q), ...e.b];
// une copie compte pour un examen si elle partage au moins la moitié de ses questions actuelles ; une vieille copie sans détail compte aussi
const memeExam = (h, e) => !h.qs || compo(e).filter(id => h.qs.includes(id)).length >= 20;
const ancien = h => { const e = h.type === 'exam' && DB.examens.find(x => x.n === h.ex); return !!e && !memeExam(h, e); };
let exFaits = null;   // examens faits, recalculés quand l'historique change
const examFait = n => (exFaits ??= new Set(DB.examens.filter(e => hist.some(h => h.type === 'exam' && h.ex === e.n && memeExam(h, e))).map(e => e.n))).has(n);
const libre = q => !q.x || examFait(q.x);
function blocs(filtre) {
  const out = [], vus = new Set();
  for (const [id, q] of Object.entries(DB.q)) {
    if (!filtre(q, id)) continue;
    if (!q.k) out.push([id]);
    else if (!vus.has(q.k)) { vus.add(q.k); out.push(DB.cas[q.k].q); }
  }
  return out;
}
// les questions d'un même cas restent ensemble, dans l'ordre du cas
function grouper(ids) {
  const out = [], par = {};
  for (const id of ids) { const k = DB.q[id].k; if (!k) out.push([id]); else if (par[k]) par[k].push(id); else out.push(par[k] = [id]); }
  for (const b of out) if (b.length > 1) { const o = DB.cas[DB.q[b[0]].k].q; b.sort((x, y) => o.indexOf(x) - o.indexOf(y)); }
  return out;
}
// jamais vue, puis ratée, puis réussie ; à égalité, les questions d'approfondissement passent après les autres
const rang = b => Math.min(...b.map(id => (!stats[id] ? 0 : stats[id].e ? 1 : 2) + (DB.q[id].z ? .5 : 0)));
function choisir(bs, n, hasard) {
  const a = melange(bs); if (!hasard) a.sort((x, y) => rang(x) - rang(y));
  const out = []; let c = 0;
  for (const b of a) { if (c >= n) break; if (b.length > 1 && c + b.length > n + 1) continue; out.push(b); c += b.length; }
  return melange(out).flat();
}
function surprise() {
  const dispo = blocs(libre), out = { iso: [], cas: [] }; let nc = 0; const vusCh = new Set();
  for (const b of melange(dispo.filter(b => b.length > 1)).sort((x, y) => rang(x) - rang(y))) {
    const c = DB.q[b[0]].c; if (vusCh.has(c) || nc + b.length > 15) continue;
    vusCh.add(c); out.cas.push(b); nc += b.length; if (nc >= 12) break;
  }
  const par = {}; for (const b of melange(dispo.filter(b => b.length === 1)).sort((x, y) => rang(x) - rang(y))) (par[DB.q[b[0]].c] ??= []).push(b[0]);
  const tot = DB.chapitres.reduce((s, c) => s + (c.w || .5), 0), pris = {};
  for (const id of out.cas.flat()) pris[DB.q[id].c] = (pris[DB.q[id].c] || 0) + 1;
  const poids = c => Math.max(.05, 40 * (chap(c).w || .5) / tot - (pris[c] || 0));   // part visée du thème, moins ce qui est déjà pris
  while (out.iso.length < 40 - nc) {
    const ids = Object.keys(par).filter(c => par[c].length); if (!ids.length) break;
    let t = ids.reduce((s, c) => s + poids(c), 0) * Math.random(), pick = ids[0];
    for (const c of ids) { t -= poids(c); if (t <= 0) { pick = c; break; } }
    out.iso.push(par[pick].shift()); pris[pick] = (pris[pick] || 0) + 1;
  }
  const m = Math.ceil(out.iso.length / 2);
  return [...out.iso.slice(0, m), ...out.cas.flat(), ...out.iso.slice(m)];
}
const item = id => ({ q: id, o: tirer(id), s: [], f: 0, m: 0 });
function lancer(s) {
  const correction = preference(s.type);
  ses = enc[s.type] = { i: 0, duree: 0, mode: correction, ...s };
  sauver(); aller(ROUTES[s.type]);
}
function lancerExamen(n, chrono) {
  const e = DB.examens.find(x => x.n === n);
  const ids = n === 'S' ? surprise() : e.fixe ? compo(e) : [...melange(e.a), ...melange(e.cas).flatMap(c => DB.cas[c].q), ...melange(e.b)];
  lancer({ type: 'exam', ex: n, titre: n === 'S' ? 'Examen surprise' : e.titre || `Examen blanc ${n}`, items: ids.map(item), reste: chrono ? DUREE : null });
}
function memoriser(it) {
  const n = note(DB.q[it.q], it.o, it.s), plein = n.pts === n.max;
  const s = stats[it.q] || { n: 0, p: 0, x: 0, k: 0, e: 0, m: 0 };
  s.n++; s.p += n.pts; s.x += n.max; s.k = plein ? s.k + 1 : 0;
  if (!plein) s.e = 1; else if (s.k >= 2) s.e = 0;
  for (const i of it.o) s.m |= 1 << i;
  stats[it.q] = s; LS.set('stats', stats);
}
const aRevoir = () => Object.keys(stats).filter(id => stats[id].e && DB.q[id] && libre(DB.q[id]));
function clore() {
  if (!ses) return;
  if (ses.type === 'exam') ses.items.forEach(memoriser);
  const items = ses.items.filter(it => ses.type === 'exam' || it.f), t = total(items);
  const h = { id: Date.now(), type: ses.type, ex: ses.ex ?? null, titre: ses.titre, note: +sur20(t).toFixed(4), pts: t.pts, max: t.max, plein: t.plein, n: items.length, dur: Math.round(ses.duree / 1000), items };
  if (h.type === 'exam') { h.qs = items.map(it => it.q); h.immediat = modeSeance(ses) !== 'fin' || items.some(it => it.f || it.vues?.length); }
  hist.unshift(h); exFaits = null;
  // on garde tout l'historique des notes, le détail des 25 dernières séances
  hist.forEach((x, i) => { if (i > 24) delete x.items; });
  LS.set('hist', hist); LS.set(CLES[ses.type], null); enc[ses.type] = null; ses = null;
  aller('#/resultat/' + h.id, true);
}

/* ---------- Morceaux d'interface ---------- */
// p : page du livre pour le CNEG, page du PDF pour le Belmin
const pageLivre = (l, p, txt, cl = 'pg') => `<button class="${cl}" type="button" data-a="page" data-l="${l}" data-p="${p}" aria-label="Ouvrir le ${DB.livres[l].court}, page ${p}">${txt}</button>`;
const refs = r => {
  const a = Array.isArray(r) ? r : [r], s = a.filter(x => typeof x === 'string' && DB.sources[x]);
  const out = [], liste = (l, nom, ps) => { if (ps.length) out.push(`<span>${nom} p.${NB}${ps.map(p => pageLivre(l, p, p)).join(', ')}</span>`); };
  liste('G', 'CNEG', a.filter(x => typeof x === 'number')); liste('B', 'Belmin', a.filter(x => /^B\d+$/.test(x)).map(x => +x.slice(1)));
  for (const k of s) out.push(`<a href="${esc(DB.sources[k].u)}" target="_blank" rel="noopener">${[DB.sources[k].e, DB.sources[k].court || DB.sources[k].n, DB.sources[k].d].filter(Boolean).map(esc).join(', ')}</a>`);
  return out.length ? `<span class="ref">(${out.join(' ; ')})</span>` : '';
};
const barre = r => `<div class="barre" role="img" aria-label="${nf(r * 100)} % de réussite"><span style="width:${(r * 100).toFixed(1)}%"></span></div>`;
const reussite = f => { let p = 0, x = 0, v = 0, n = 0; for (const [id, q] of Object.entries(DB.q)) { if (!f(q)) continue; n++; const s = stats[id]; if (s) { v++; p += s.p; x += s.x; } } return { n, v, r: x ? p / x : null }; };
function grille(items, { titre = '', etat = '', lien = false, corrige = false } = {}) {
  const li = [];
  for (let k = 0; k < Math.max(40, items?.length || 0); k++) {
    const it = items?.[k], c = [];
    for (let j = 0; j < 5; j++) {
      const i = it?.o[j]; let cl = '';
      if (it && i !== undefined) { const v = DB.q[it.q].p[i][1], s = it.s.includes(i); cl = corrige ? (v ? (s ? 'ok' : 'miss') : (s ? 'ko' : '')) : (s ? 'on' : ''); }
      c.push(`<i class="${cl}"></i>`);
    }
    const dedans = `<span>${k + 1}</span>${c.join('')}`;
    li.push(`<li>${lien && it ? `<button class="g" type="button" data-a="voir" data-k="${k}" aria-label="Voir la question ${k + 1}">${dedans}</button>` : `<div class="g">${dedans}</div>`}</li>`);
  }
  return `<div class="sheet"><header><span>${titre}</span><span>${etat}</span></header><ol class="grid40"${lien ? '' : ' aria-hidden="true"'}>${li.join('')}</ol></div>`;
}
const CLE = `<div class="key"><span><i class="ok"></i>Bonne réponse cochée</span><span><i class="miss"></i>Bonne réponse oubliée</span><span><i class="ko"></i>Cochée à tort</span></div>`;

/* Correction d'une question */
function bilanQuestion(it) {
  const q = DB.q[it.q], n = note(q, it.o, it.s);
  const justes = it.o.flatMap((i, j) => q.p[i][1] ? [[LET[j].toUpperCase(), q.p[i][0]]] : []);
  return `<div class="bilan-q" id="bilan-q" tabindex="-1">
    <span>${justes.length > 1 ? 'Bonnes réponses' : 'Bonne réponse'} · <b>${justes.map(p => p[0]).join(', ')}</b></span>
    <strong>${!it.s.length ? 'Sans réponse' : n.pts === n.max ? 'Tout juste !' : 'À revoir'} · ${nf(n.pts, n.pts % 1 ? 2 : 0)} / ${n.max}</strong>
    <ul>${justes.map(([lettre, texte]) => `<li><strong>${lettre}.</strong> ${fr(texte)}</li>`).join('')}</ul>
  </div>`;
}
function proposition(it, i, j) {
  const [texte, vrai, raison, source] = DB.q[it.q].p[i];
  const coche = it.s.includes(i);
  const bulle = `<span class="bub">${LET[j].toUpperCase()}</span><span class="txt">${fr(texte)}</span>`;
  if (it.vues?.includes(i)) {
    return `<div class="opt coche fini ${vrai ? 'v' : 'f'}" tabindex="-1">
      ${bulle}<span class="verd">${vrai ? 'Vrai · +1' : 'Faux · −0,5'}</span>
      <span class="exp">${fr(raison)} ${refs(source)}</span></div>`;
  }
  return `<label class="opt${coche ? ' coche' : ''}"><input type="checkbox" data-a="coche" data-i="${i}" ${coche ? 'checked' : ''}>${bulle}</label>`;
}
function correction(it, { titre = '' } = {}) {
  const q = DB.q[it.q], n = note(q, it.o, it.s), c = chap(q.c);
  return `${titre}<div class="opts">${it.o.map((i, j) => {
    const [t, v, e, r] = q.p[i], s = it.s.includes(i);
    const verd = v ? (s ? 'Vrai, coché : +1' : it.s.length ? 'Vrai, oublié : −0,25' : 'Vrai, oublié') : (s ? 'Faux, coché : −0,5' : 'Faux, non coché');
    return `<div class="opt fini ${v ? 'v' : 'f'} ${s ? 'coche' : ''}"><span class="bub">${LET[j].toUpperCase()}</span><span class="txt">${fr(t)}</span><span class="verd">${verd}</span><span class="exp">${fr(e)} ${refs(r)}</span></div>`;
  }).join('')}</div>
  <div class="note retenir"><p><span class="pts-q">${nf(n.pts, n.pts % 1 ? 2 : 0)}</span> sur ${pl(n.max, 'point', 'points')}</p>${q.r ? `<p style="margin-top:8px"><strong>À retenir.</strong> ${fr(q.r)}</p>` : ''}</div>
  <p class="idq">Question ${esc(it.q)}, <a href="#/fiche/${q.c}">fiche « ${fr(c.titre)} »</a>${q.a?.length ? `. ${q.x >= 7 ? 'Thème apparenté' : 'Thème déjà tombé'} : ${fr(q.a.join(' ; '))}` : ''}</p>`;
}
function contexte(items, k) {
  const q = DB.q[items[k].q]; if (!q.k) return q.v ? `<div class="vig"><p>${fr(q.v)}</p></div>` : '';
  const av = DB.cas[q.k].q.slice(0, DB.cas[q.k].q.indexOf(items[k].q)).map(id => DB.q[id].v).filter(Boolean);
  const suite = k > 0 && DB.q[items[k - 1].q].k === q.k && !!q.v;   // la question précédente vient du même cas : le lecteur a déjà le début
  const rappel = av.length ? `<details class="vig"${suite ? '' : ' open'}><summary>Début du cas${suite ? ` : ${fr(av[0].split(' ').slice(0, 7).join(' '))}…` : ''}</summary>${av.map(v => `<p>${fr(v)}</p>`).join('')}</details>` : '';
  return rappel + (q.v ? `<div class="vig"><p>${fr(q.v)}</p></div>` : '');
}

/* ---------- Pages ---------- */
const V = {};

V.accueil = () => {
  const j = joursAvant(), nbQ = Object.keys(DB.q).length, tout = reussite(() => true), rev = aRevoir().length;
  const enCours = enc.exam, der = hist.find(h => h.type === 'exam' && h.items);
  const suivant = DB.examens.find(e => !examFait(e.n));
  const g = enCours ? grille(enCours.items, { titre: esc(enCours.titre), etat: `question ${enCours.i + 1} sur ${enCours.items.length}` })
    : der ? grille(der.items, { titre: esc(der.titre), etat: `${nf(der.note, 1)}/20`, corrige: true })
      : grille(null, { titre: 'Examen blanc 1', etat: 'à faire' });
  const auj = new Date().toLocaleDateString('sv-SE');
  const k0 = Math.max(0, DB.plan.findIndex(p => p.d >= auj));
  const ligne = (p, k) => `<li class="${p.d === auj ? 'now' : ''} ${faits[p.d] ? 'fait' : ''}"><input type="checkbox" id="plan${k}" data-a="plan" data-d="${p.d}" ${faits[p.d] ? 'checked' : ''}><label class="d" for="plan${k}">${new Date(p.d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</label><span class="t">${p.t.map(([x, l]) => l ? `<a href="${l}">${fr(x)}</a>` : fr(x)).join(', ')}</span></li>`;
  const bloc = DB.plan.slice(k0, k0 + 3), reste = DB.plan.filter((p, k) => k < k0 || k >= k0 + 3);
  return `
  <section class="hero"><div class="wrap">
    <div>
      <h1>Gériatrie, EVC voie interne</h1>
      <p class="lead">Mardi 12 janvier 2027, de 10${NB}h à 12${NB}h. 40 QCM à 5 propositions, en 2 heures.</p>
      <p class="jours">${j > 0 ? `<b>${j}</b> <span>${j > 1 ? 'jours' : 'jour'} pour réviser</span>` : j === 0 ? '<b>Jour J</b>' : '<span>Épreuve passée</span>'}</p>
      <div class="row">
        ${enc.exam || enc.train ? `<a class="btn" href="${ROUTES[enc.exam ? 'exam' : 'train']}">Reprendre : ${esc((enc.exam || enc.train).titre)}</a>` : suivant ? `<button class="btn" type="button" data-a="examen" data-n="${suivant.n}">Commencer : ${esc(suivant.titre || `examen blanc ${suivant.n}`)}</button>` : `<button class="btn" type="button" data-a="examen" data-n="S">Tirer un examen surprise</button>`}
        <a class="btn alt" href="#/fiches">Lire les fiches</a>
      </div>
      <p class="small" style="margin-top:16px"><a href="#/examens">Examens 7 à 11 · Niveau avancé</a> · Par défaut, la correction apparaît quand tu valides le QCM.</p>
    </div>
    <div>${g}${!enCours && der ? CLE : ''}</div>
  </div></section>

  ${DB.attente ? `<section class="band" style="padding-bottom:0"><div class="wrap"><p class="note"><strong>Première version.</strong> ${pl(DB.chapitres.length, 'fiche prête', 'fiches prêtes')}, encore ${nf(DB.attente)} à venir, avec d'autres examens blancs et le corrigé du QCM 2025. La suite arrive ici, à la même adresse : il suffira de recharger la page. Ta progression est gardée.</p></div></section>` : ''}

  ${DB.actu ? `<section class="band"><div class="wrap"><div class="note maj row between"><p style="flex:1 1 320px"><strong>L'actualité qui peut tomber.</strong> ${fr(DB.actu.accroche)}</p><a class="btn" href="#/actu">Voir les sujets</a></div></div></section>` : ''}

  ${VE ? `<section class="band"><div class="wrap"><div class="note row between"><p style="flex:1 1 320px"><strong>Tes questions ChatGPT sont vérifiées.</strong> ${fr(VE.accroche)}</p><a class="btn" href="#/verif">Voir les corrections</a></div></div></section>` : ''}

  <section class="band"><div class="wrap trio">
    <div><b>${nf(tout.v)}<span class="muted" style="font-size:.5em"> / ${nf(nbQ)}</span></b><span>questions déjà vues</span></div>
    <div><b>${tout.r === null ? '–' : nf(tout.r * 100) + NB + '%'}</b><span>des points obtenus</span></div>
    <div><b>${nf(rev)}</b><span>${rev ? '<a href="#/qcm" data-a="revoir">questions à revoir</a>' : 'question à revoir'}</span></div>
  </div></section>

  <section class="band"><div class="wrap">
    <h2>Le plan jusqu'au 12 janvier</h2>
    <p class="muted" style="margin:10px 0 16px">Les chapitres les plus tombés passent en premier. Compte environ deux heures par jour.</p>
    <ol class="plan">${bloc.map((p) => ligne(p, DB.plan.indexOf(p))).join('')}</ol>
    <details><summary class="link">Voir les autres jours</summary><ol class="plan">${reste.map(p => ligne(p, DB.plan.indexOf(p))).join('')}</ol></details>
  </div></section>

  <section class="band"><div class="wrap deux">
    <div class="stack">
      <h2>Comment on est noté</h2>
      <p>Barème publié par le CNG pour les QCM de la voie interne 2026, appliqué ici à chaque question.</p>
      <div class="scroll"><table>
        <thead><tr><th>Proposition</th><th class="num">Cochée</th><th class="num">Non cochée</th></tr></thead>
        <tbody><tr><td>Vraie</td><td class="num">+1</td><td class="num">−0,25</td></tr><tr><td>Fausse</td><td class="num">−0,5</td><td class="num">0</td></tr></tbody>
      </table></div>
      <p>Une question ne descend jamais sous 0. Une copie notée 6/20 ou moins est éliminée. ${refs(['cng-bareme-2026', 'cng-session-2026'])}</p>
      <p class="muted small">Le CNG ne détaille pas le passage à la note sur 20. Ici : points obtenus ÷ points possibles × 20.</p>
    </div>
    <div class="stack">
      <h2>Ce que ça change le jour J</h2>
      <p><strong>Ne laisse aucune question vide.</strong> Rien coché vaut 0, et le minimum est déjà 0 : répondre ne peut pas coûter de points.</p>
      <p><strong>Dans le doute, coche dès 3 chances sur 10.</strong> Cocher rapporte en moyenne 1,5${NB}p − 0,5 ; ne pas cocher coûte 0,25${NB}p, où p est la chance que la proposition soit vraie. Cocher devient gagnant au-dessus de 29${NB}%.</p>
      <p><strong>Trois minutes par question.</strong> 40 questions en 120 minutes, avec des cas cliniques enchaînés : garde du temps pour eux.</p>
    </div>
  </div></section>

  <section class="band"><div class="wrap">
    <h2 style="margin-bottom:16px">Les chapitres</h2>
    ${listeChapitres()}
  </div></section>`;
};

// [titre long, chapitres, titre court] ; un groupe vide n'est pas affiché
const groupes = () => [['Dans le CNEG', c => c.groupe === 'livre', 'Chapitres du CNEG'], ['Dans le Belmin', c => c.groupe === 'belmin', 'Chapitres du Belmin'], ['Actualité 2026', c => c.groupe === 'actu', 'Actualité 2026'], ["Hors des livres, d'après les sources officielles", c => c.groupe === 'hors', 'Hors des livres']]
  .map(([t, f, c]) => [t, DB.chapitres.filter(f), c]).filter(g => g[1].length);
function listeChapitres() {
  const l = c => {
    const s = reussite(q => q.c === c.id && libre(q));
    return `<li><a class="ligne" href="#/fiche/${c.id}"><span class="n">${esc(c.num)}</span><span><span class="tt">${fr(c.titre)}</span><span class="ss">${c.pages ? `p.${NB}${c.pages[0]} à ${c.pages[1]}, ` : ''}${s.v} question${s.v > 1 ? 's' : ''} vue${s.v > 1 ? 's' : ''} sur ${s.n}${s.r !== null ? `, ${nf(s.r * 100)}${NB}% des points` : ''}</span></span>${c.tombe ? `<span class="tag">${c.tombe} en 2025</span>` : '<span></span>'}</a></li>`;
  };
  return `${groupes().map(([t, a], k) => `<h3 style="margin:${k ? 30 : 0}px 0 8px">${t}</h3><ul class="lignes">${a.map(l).join('')}</ul>`).join('')}
  <p class="muted small" style="margin-top:12px">« 5 en 2025 » : nombre de questions du vrai QCM de gériatrie 2025 rattachées à ce chapitre.</p>`;
}

V.fiches = () => `
  <section class="tete"><div class="wrap"><h1>Fiches</h1><p>Chaque ligne renvoie à la page du livre ou à sa source officielle.</p>
  <div class="row"><label class="skip" for="cherche">Chercher dans les fiches</label><input class="champ" id="cherche" type="search" placeholder="Chercher : hypotension orthostatique, Lewy, APA…" autocomplete="off" style="max-width:560px">${DB.actu ? '<a class="btn alt" href="#/actu">Actualité 2026</a>' : ''}</div></div></section>
  <section class="band"><div class="wrap" id="res">${listeChapitres()}</div></section>`;

function chercher(txt) {
  const k = plat(txt.trim()), res = $('#res'); if (!res) return;
  if (k.length < 3) { res.innerHTML = listeChapitres(); return; }
  const mots = k.split(/\s+/), out = [];
  for (const f of FI) {
    const pts = [...f.essentiel, ...f.sections.flatMap(s => s.p.map(p => [p[0], p[1], s.t])), ...f.chiffres.map(c => [`${c[0]} : ${c[1]}`, c[2], 'Chiffres']), ...f.pieges.map(p => [p[0], p[1], 'Pièges'])];
    for (const p of pts) { const t = plat(p[0] + ' ' + (p[2] || '')); if (mots.every(m => t.includes(m))) out.push([f.id, p]); }
  }
  const surl = t => { const n = plat(t), marques = []; for (const m of mots) { let i = -1; while ((i = n.indexOf(m, i + 1)) >= 0) marques.push([i, i + m.length]); } marques.sort((a, b) => a[0] - b[0]); let r = '', pos = 0; for (const [a, b] of marques) { if (a < pos) continue; r += fr(t.slice(pos, a)) + '<mark>' + esc(t.slice(a, b)) + '</mark>'; pos = b; } return r + fr(t.slice(pos)); };
  res.innerHTML = `<p class="muted" role="status">${out.length ? pl(out.length, 'ligne trouvée', 'lignes trouvées') : 'Rien trouvé. Essaie un seul mot, ou sans abréviation.'}</p><ul class="lignes" style="margin-top:12px">${out.slice(0, 80).map(([id, p]) => `<li><a class="ligne" href="#/fiche/${id}"><span class="n">${esc(chap(id).num)}</span><span><span>${surl(p[0])}</span><span class="ss">${fr(chap(id).titre)}</span></span><span></span></a></li>`).join('')}</ul>`;
}

V.fiche = id => {
  const f = FI.find(x => x.id === id), c = chap(id); if (!f || !c) return introuvable();
  const k = DB.chapitres.indexOf(c), av = DB.chapitres[k - 1], ap = DB.chapitres[k + 1], n = reussite(q => q.c === id && libre(q)).n;
  const pts = (a, cl = '') => `<ul class="pts ${cl}">${a.map(p => `<li>${fr(p[0])} ${refs(p[1])}</li>`).join('')}</ul>`;
  const som = [], h = t => { som.push(t); return `<h2 id="s${som.length - 1}">${fr(t)}</h2>`; };
  const corps = `
    ${f.maj?.length ? `<div class="note maj" style="margin-bottom:34px"><h3>Changé depuis le livre</h3><ul class="pts" style="margin-top:8px">${f.maj.map(m => `<li><strong>${fr(m.s)}.</strong> Dans le livre : ${fr(m.livre)} ${refs(m.p)} Aujourd'hui : ${fr(m.now)} ${refs(m.src)}</li>`).join('')}</ul></div>` : ''}
    ${h("L'essentiel")}${pts(f.essentiel, 'ess')}
    ${f.sections.map(s => h(s.t) + pts(s.p)).join('')}
    ${f.tableaux.map(t => `${h(t.t)}<div class="scroll"><table class="pile"><thead><tr>${t.c.map(x => `<th>${fr(x)}</th>`).join('')}</tr></thead><tbody>${t.l.map(r => `<tr>${r.map((x, i) => `<td data-l="${esc(t.c[i])}">${fr(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p style="margin-top:6px">${refs(t.r)}</p>`).join('')}
    ${f.chiffres.length ? `${h('Chiffres à connaître')}<dl class="chif">${f.chiffres.map(x => `<div><dt>${fr(x[0])}</dt><dd>${fr(x[1])} ${refs(x[2])}</dd></div>`).join('')}</dl>` : ''}
    ${f.pieges.length ? h('Pièges') + pts(f.pieges, 'pieg') : ''}
    ${f.annales?.length ? `${h('Déjà tombé')}<ul class="pts">${f.annales.map(a => `<li>${fr(a)}</li>`).join('')}</ul>` : ''}`;
  return `
  <section class="tete"><div class="wrap">
    <p class="muted" style="margin:0 0 8px">${c.groupe === 'livre' ? `CNEG, chapitre ${c.num}, pages ${c.pages[0]} à ${c.pages[1]}` : c.groupe === 'actu' ? 'Actualité 2026, sources officielles' : c.groupe === 'belmin' ? fr(c.belmin) : 'Hors des livres, sources officielles'}</p>
    <h1>${fr(c.titre)}</h1>
    <div class="row noprint">${n ? `<button class="btn" type="button" data-a="chapitre" data-c="${id}">S'entraîner : ${pl(n, 'question', 'questions')}</button>` : ''}<button class="btn alt" type="button" data-a="imprimer">Imprimer</button></div>
    <details class="noprint somm"><summary class="link">Sommaire de la fiche</summary><ol>${som.map((t, i) => `<li><button class="link" type="button" data-a="vers" data-k="s${i}">${fr(t)}</button></li>`).join('')}</ol></details>
  </div></section>
  <article class="band"><div class="wrap"><div class="lecture">
    ${corps}
    <div class="actions noprint" style="margin-top:44px">${av ? `<a class="btn alt" href="#/fiche/${av.id}">Précédente : ${fr(av.court || av.titre)}</a>` : '<span></span>'}${ap ? `<a class="btn alt" href="#/fiche/${ap.id}">Suivante : ${fr(ap.court || ap.titre)}</a>` : ''}</div>
  </div></div></article>`;
};

function choixCorrection(type) {
  const actif = preference(type);
  return `<label class="choix-mode">Correction
    <select data-a="mode" data-type="${type}">${Object.entries(modes).filter(([m]) => modeValide(type, m)).map(([m, [nom]]) =>
      `<option value="${m}" ${m === actif ? 'selected' : ''}>${nom}</option>`).join('')}</select>
  </label>`;
}

V.qcm = () => {
  const rev = aRevoir().length, choix = LS.get('choix', { ch: [], n: 20, h: 0 });
  const puce = c => `<label class="puce"><input type="checkbox" name="ch" value="${c.id}" ${choix.ch.includes(c.id) ? 'checked' : ''}><span>${fr(c.court || c.titre)}</span></label>`;
  return `
  <section class="tete"><div class="wrap"><h1>S'entraîner</h1>
    ${choixCorrection('train')}
    <p class="small" id="aide-mode">${modes[preference('train')][1]}</p>
    <div class="row">${enc.train ? '<a class="btn" href="#/seance">Reprendre ma séance</a>' : ''}<button class="btn" type="button" data-a="rapide">20 questions au hasard</button><button class="btn alt" type="button" data-a="revoir" ${rev ? '' : 'disabled'}>Revoir mes erreurs (${nf(rev)})</button><button class="btn alt" type="button" data-a="cas">Cas cliniques</button>${relues().length ? `<button class="btn alt" type="button" data-a="relues">Questions ChatGPT corrigées (${nf(relues().flat().length)})</button>` : ''}</div></div></section>
  <section class="band"><form class="wrap stack" id="reglages">
    <fieldset style="margin-bottom:28px"><legend><label for="mot">Un mot précis</label></legend><input class="champ" id="mot" name="mot" type="search" placeholder="lithium, zona, Lewy, escarre…" autocomplete="off" style="max-width:420px"></fieldset>
    ${groupes().map(([, a, t], k) => `<fieldset${k ? ' style="margin-top:28px"' : ''}><legend>${t}</legend><div class="puces">${a.map(puce).join('')}</div></fieldset>`).join('')}
    <fieldset style="margin-top:28px"><legend>Nombre de questions</legend><div class="puces">${[10, 20, 40].map(n => `<label class="puce"><input type="radio" name="n" value="${n}" ${choix.n === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
    <fieldset style="margin-top:28px"><legend>Ordre</legend><div class="puces"><label class="puce"><input type="radio" name="h" value="0" ${choix.h ? '' : 'checked'}><span>Jamais vues d'abord</span></label><label class="puce"><input type="radio" name="h" value="1" ${choix.h ? 'checked' : ''}><span>Au hasard</span></label></div></fieldset>
    <div class="row" style="margin-top:28px"><button class="btn" type="submit">Commencer</button><span class="muted" id="dispo" role="status"></span></div>
    <p class="muted small">Sans chapitre coché, toutes les questions sont prises. Les questions des examens blancs restent cachées ici tant que l'examen n'a pas été fait.${Object.values(DB.q).some(q => q.z) ? ' « Pour aller plus loin » signale une question plus théorique, tirée après les autres.' : ''}</p>
  </form></section>`;
};
const relues = () => blocs(q => libre(q) && q.o);
function lireReglages() { const f = new FormData($('#reglages')); return { ch: f.getAll('ch'), n: +f.get('n') || 20, h: +f.get('h') || 0, mot: plat(f.get('mot') || '').trim() }; }
// un cas clinique est gardé en entier dès qu'une de ses questions contient le mot
const aMot = (b, mot) => !mot || b.some(id => { const q = DB.q[id], t = plat([q.e, q.v, q.r, q.th, ...q.p.map(p => p[0])].join(' ')); return mot.split(/\s+/).every(m => t.includes(m)); });
const choisis = r => blocs(q => libre(q) && (!r.ch.length || r.ch.includes(q.c))).filter(b => aMot(b, r.mot));
function majDispo() { const r = lireReglages(), n = choisis(r).flat().length; $('#dispo').textContent = pl(n, 'question disponible', 'questions disponibles'); }
function entrainer(bs, n, titre, h) { const ids = choisir(bs, n, h); if (ids.length) lancer({ type: 'train', titre, items: ids.map(item) }); }

V.seance = () => vueSeance('train');
V.epreuve = () => vueSeance('exam');
function vueSeance(type) {
  ses = enc[type];
  if (!ses) return `<section class="band"><div class="wrap stack"><h1>Aucune séance en cours</h1><p>Choisis un entraînement ou un examen blanc.</p><div class="row"><a class="btn" href="#/qcm">S'entraîner</a><a class="btn alt" href="#/examens">Examens blancs</a></div></div></section>`;
  const it = ses.items[ses.i], q = DB.q[it.q], ex = ses.type === 'exam', der = ses.i === ses.items.length - 1;
  const rythme = modeSeance(ses), differe = rythme === 'fin';
  const indication = rythme !== 'case' && it.vues?.length
    ? 'Les cases déjà corrigées restent verrouillées. Tu peux modifier les autres jusqu’à la validation.'
    : modes[rythme][1];
  const sousTitre = q.k ? `Cas clinique, question ${DB.cas[q.k].q.indexOf(it.q) + 1} sur ${DB.cas[q.k].q.length}` : '';
  return `
  <div class="sbar"><div class="wrap"><span><b>${ses.i + 1}</b> / ${ses.items.length} <span class="muted small">${esc(ses.titre)}</span></span><span class="row">${ex ? '<span class="chrono" id="chrono"></span>' : ''}<button class="link" type="button" data-a="quitter">${ex ? 'Pause' : 'Arrêter'}</button></span></div></div>
  <div class="wrap seance">
    ${choixCorrection(type)}
    ${sousTitre || q.z ? `<p class="tag" style="margin-bottom:12px">${sousTitre || 'Pour aller plus loin'}</p>` : ''}
    ${contexte(ses.items, ses.i)}
    <h2 class="enonce" id="enonce">${fr(q.e)}</h2>
    ${it.f ? correction(it, { titre: bilanQuestion(it) }) : `
      <p class="indication small muted">${indication}</p>
      <div class="opts" role="group" aria-labelledby="enonce">${it.o.map((i, j) => proposition(it, i, j)).join('')}</div>
      <div class="valider-q">
        <button class="btn${differe ? ' alt' : ''}" type="button" data-a="valider" aria-describedby="effet-correction">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg><span id="action-correction">${libelleCorrection(it)}</span>
        </button>
        <p id="effet-correction" class="small muted">${effetCorrection(it)}</p>
      </div>`}
    ${ex || it.f ? `<div class="actions">
      ${ex ? `<button class="btn alt" type="button" data-a="prec" ${ses.i ? '' : 'disabled'}>Précédente</button>
        <button class="btn alt" type="button" data-a="marque" aria-pressed="${!!it.m}">${it.m ? 'Marquée' : 'Marquer'}</button>
        ${!it.f && !differe
          ? `<button class="btn alt passer" type="button" data-a="${der ? 'fin' : 'suiv'}" ${it.s.length ? 'hidden' : ''}>${der ? 'Terminer' : 'Passer'}</button>`
          : `<button class="btn" type="button" data-a="${der ? 'fin' : 'suiv'}">${der ? 'Terminer' : 'Suivante'}</button>`}`
      : `<span></span><button class="btn" type="button" data-a="${der ? 'clore' : 'suiv'}">${der ? 'Voir le bilan' : 'Question suivante'}</button>`}
    </div>` : ''}
    <div id="confirme"></div>
    ${ex ? `<details style="margin-top:30px"><summary class="link">Toutes les questions</summary>
      <p class="small muted">✓ indique une question déjà corrigée.</p>
      <div class="palette" style="margin-top:8px">${ses.items.map((x, k) => `<button type="button" data-a="saut" data-k="${k}" class="${x.s.length ? 'rep' : ''} ${k === ses.i ? 'ici' : ''} ${x.m ? 'mq' : ''}" aria-label="Question ${k + 1}${x.s.length ? ', répondue' : ', sans réponse'}${x.f ? ', corrigée' : ''}${x.m ? ', marquée' : ''}">${k + 1}${x.f ? '✓' : ''}</button>`).join('')}</div><div class="row" style="margin-top:16px"><button class="btn alt sm" type="button" data-a="fin">Terminer l'examen</button></div></details>` : ''}
  </div>`;
}

const libelleCorrection = it => it.s.length ? 'Valider et corriger' : 'Voir la réponse';
const effetCorrection = it => it.s.length ? 'Affiche les 5 explications et fige tes choix.' : 'Sans sélection, cette question vaudra 0 point.';
V.examens = () => {
  const mode = preference('exam');
  const ligne = (n, titre, texte) => {
    const tous = hist.filter(x => x.type === 'exam' && x.ex === n), h = tous.filter(x => !ancien(x)), cours = enc.exam?.ex === n;
    if (tous.length && !h.length) texte = `Nouvelles questions. Note à la version précédente : <a href="#/resultat/${tous[0].id}">${nf(tous[0].note, 1)}/20</a>`;
    return `<li><div class="ligne"><span class="n">${n === 'S' ? '?' : n}</span><span><span class="tt">${titre}</span><span class="ss">${h.length ? `${h.length > 1 ? 'Dernière note' : 'Note'} : <a href="#/resultat/${h[0].id}">${nf(h[0].note, 1)}/20</a>${h.length > 1 ? `, meilleure : ${nf(Math.max(...h.map(x => x.note)), 1)}/20` : ''}` : texte}</span></span><span class="row">${cours ? '<a class="btn sm" href="#/epreuve">Reprendre</a>' : `<button class="btn sm ${h.length ? 'alt' : ''}" type="button" data-a="examen" data-n="${n}">${h.length ? 'Refaire' : 'Commencer'}</button>`}</span></div></li>`;
  };
  return `
  <section class="tete reglages-exam"><div class="wrap"><h1>Examens blancs</h1><p>40 QCM en 2 heures · <a href="${esc(DB.sources['cng-bareme-2026'].u)}" target="_blank" rel="noopener">Barème du CNG 2026</a></p>
    ${enc.exam ? `<div class="note row between" style="margin-top:16px"><strong>${esc(enc.exam.titre)} · Question ${enc.exam.i + 1} sur ${enc.exam.items.length}</strong><a class="btn sm" href="#/epreuve">Reprendre</a></div>` : ''}
    <div class="modes">
    <fieldset><legend>${enc.exam ? 'Correction de la copie en cours et des suivantes' : 'Quand afficher la correction ?'}</legend>
      <div class="puces">${Object.entries(modes).map(([m, [nom]]) => `<label class="puce"><input type="radio" name="mode" data-a="mode" value="${m}" ${mode === m ? 'checked' : ''}><span>${nom}</span></label>`).join('')}</div>
      <p class="small" id="aide-mode">${modes[mode][1]}</p>
    </fieldset>
    <div class="temps"><label><input type="checkbox" id="chr" ${LS.get('chrono', 1) ? 'checked' : ''} data-a="chr"> Chronomètre de 2 heures</label>
      <p class="small">Le temps ne s’écoule que pendant l’épreuve affichée.</p></div>
    </div>
  </div></section>
  <section class="band catalogue"><div class="wrap">
    <h2>Niveau avancé</h2>
    <p class="muted" style="margin-top:6px">24 QCM isolés et 4 cas de 4 questions par examen, écrits avec ChatGPT le 28 décembre. Chaque réponse cite une page du livre ou un texte officiel. Tout a été vérifié le 30 décembre : <a href="#/verif">voir les corrections</a>.</p>
    <details class="origine"><summary class="link">D’où viennent ces cinq sujets ?</summary>
      <p>Les situations cliniques sont fictives. Les questions s’inspirent du QCM et du blanc du CNG de 2025, des sujets de la voie externe de 2023 à 2025 et du manuel <em>Gériatrie</em> du CNEG (5ᵉ édition, 2021). Certaines propositions reprennent la banque d’entraînement du site.</p>
      <p>Le sujet de gériatrie de la session 2026 n’était pas publié le 28 décembre 2026. Les corrections sont pédagogiques et ne constituent pas un corrigé officiel. <a href="#/annales">Consulter les annales du CNG</a></p>
    </details>
    <ul class="lignes">${DB.examens.filter(e => e.avance).map(e => ligne(e.n, `Examen blanc ${e.n}`, `${fr(e.titre)} · ${new Set(compo(e).map(i => DB.q[i].c)).size} thèmes`)).join('')}</ul>
    ${DB.examens.some(e => e.fixe) ? `<h2 style="margin:36px 0 12px">Tes 40 questions, vérifiées</h2>
    <ul class="lignes">${DB.examens.filter(e => e.fixe).map(e => ligne(e.n, e.titre, fr(e.texte))).join('')}</ul>` : ''}
    <h2 style="margin:36px 0 12px">Série initiale et examen surprise</h2>
    <ul class="lignes">
    ${DB.examens.filter(e => !e.avance && !e.fixe).map(e => ligne(e.n, `Examen blanc ${e.n}`, `${e.a.length + e.b.length} questions isolées, ${pl(e.cas.length, 'cas clinique', 'cas cliniques')}, ${new Set(compo(e).map(i => DB.q[i].c)).size} thèmes sur ${DB.chapitres.length}`)).join('')}
    ${ligne('S', 'Examen surprise', 'Tiré au hasard à chaque fois, avec un poids par thème inspiré des sujets récents')}
  </ul>
  <p class="muted small" style="margin-top:14px">Les questions se débloquent dans l'entraînement après l'examen. À chaque essai, l'ordre des réponses change. Les cinq propositions des examens avancés restent les mêmes.</p>
  ${hist.length ? `<h2 style="margin:44px 0 12px">Mes résultats</h2><div class="scroll"><table><thead><tr><th>Date</th><th>Séance</th><th class="num">Questions</th><th class="num">Note</th></tr></thead><tbody>${hist.slice(0, 40).map(h => `<tr><td>${new Date(h.id).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</td><td>${h.items ? `<a href="#/resultat/${h.id}">${esc(h.titre)}</a>` : esc(h.titre)}${h.immediat ? ' · correction immédiate' : ''}${ancien(h) ? ' (version précédente)' : ''}</td><td class="num">${h.n}</td><td class="num">${nf(h.note, 1)}/20</td></tr>`).join('')}</tbody></table></div><button class="link" type="button" data-a="effacer">Effacer toute ma progression</button><div id="confirme"></div>` : ''}
  </div></section>`;
};

V.resultat = id => {
  const h = hist.find(x => x.id === +id); if (!h) return introuvable();
  const par = {}; (h.items || []).forEach(it => { const c = DB.q[it.q]?.c; if (!c) return; const n = note(DB.q[it.q], it.o, it.s); par[c] ??= { p: 0, x: 0, n: 0 }; par[c].p += n.pts; par[c].x += n.max; par[c].n++; });
  const lignes = Object.entries(par).sort((a, b) => a[1].p / a[1].x - b[1].p / b[1].x);
  const ko = (h.items || []).filter(it => { const n = note(DB.q[it.q], it.o, it.s); return n.pts < n.max; });
  const m = Math.floor(h.dur / 60), d = m >= 60 ? `${Math.floor(m / 60)}${NB}h${NB}${String(m % 60).padStart(2, '0')}` : `${m}${NB}min`;
  return `
  <section class="hero"><div class="wrap">
    <div><h1 style="font-size:clamp(24px,3.6vw,34px)">${esc(h.titre)}</h1>
      ${h.immediat ? '<span class="tag pen">Correction immédiate</span>' : ''}
      <p class="score" style="margin-top:14px">${nf(h.note, 1)}<small> / 20</small></p>
      <p class="lead">${nf(h.pts, h.pts % 1 ? 2 : 0)} points sur ${nf(h.max)}. ${pl(h.plein, 'question parfaite', 'questions parfaites')} sur ${h.n}, en ${d}.</p>
      ${h.type === 'exam' ? `<p class="muted" style="margin-top:10px">En « tout ou rien » (question juste seulement si tout est juste) : ${nf(h.plein / h.n * 20, 1)}/20.</p>` : ''}
      ${h.type === 'exam' ? `<p style="margin-top:10px">${h.note <= 6 ? 'Sous la barre : 6/20 ou moins est éliminatoire.' : h.note < 10 ? 'Au-dessus de la note éliminatoire (6/20), sous la moyenne.' : 'Au-dessus de la moyenne.'}</p>` : ''}
      <div class="row">${ko.length ? `<button class="btn" type="button" data-a="refaire" data-id="${h.id}">Refaire les ${ko.length} ratées</button>` : ''}<a class="btn alt" href="#/${h.type === 'exam' ? 'examens' : 'qcm'}">${h.type === 'exam' ? 'Autres examens' : 'Nouvel entraînement'}</a></div>
    </div>
    <div>${h.items && h.type === 'exam' ? grille(h.items, { titre: 'Ma copie', etat: 'touche un numéro', corrige: true, lien: true }) + CLE : ''}</div>
  </div></section>
  ${lignes.length ? `<section class="band"><div class="wrap"><h2 style="margin-bottom:12px">À reprendre en premier</h2><ul class="parch">${lignes.map(([c, x]) => `<li><a href="#/fiche/${c}">${fr(chap(c).titre)}</a><span style="text-align:right">${nf(x.p / x.x * 100)}${NB}%</span>${barre(x.p / x.x)}</li>`).join('')}</ul></div></section>` : ''}
  ${h.items ? `<section class="band"><div class="wrap" style="max-width:800px"><h2>Correction</h2>${h.items.map((it, k) => `<div class="corr" id="q${k}">${contexte(h.items, k)}<h3 class="enonce">${k + 1}. ${fr(DB.q[it.q].e)}</h3>${correction(it)}</div>`).join('')}</div></section>` : ''}`;
};

V.actu = () => {
  const a = DB.actu; if (!a) return introuvable();
  const n = blocs(q => libre(q) && chap(q.c).groupe === 'actu').flat().length;
  const boutons = s => (s.ch || []).filter(chap).map((c, k) => `<a class="btn sm ${k ? 'alt' : ''}" href="#/fiche/${c}">Fiche « ${fr(chap(c).court || chap(c).titre)} »</a>`).join('');
  return `
  <section class="tete"><div class="wrap"><h1>Ce qui peut tomber cette année</h1><p>${fr(a.intro)}</p>
    ${n ? `<div class="row"><button class="btn" type="button" data-a="actu">S'entraîner sur l'actualité (${pl(n, 'question', 'questions')})</button></div>` : ''}</div></section>
  <article class="band"><div class="wrap"><div class="lecture">
    <div class="note"><h3>${fr(a.preuve.t)}</h3><ul class="pts" style="margin-top:8px">${a.preuve.l.map(p => `<li>${fr(p[0])} ${refs(p[1])}</li>`).join('')}</ul><p style="margin-top:8px">${fr(a.preuve.fin)}</p></div>
    ${a.sujets.map((s, k) => `<h2>${k + 1}. ${fr(s.t)}</h2><p class="muted">${fr(s.w)}</p><ul class="pts ess" style="margin-top:8px">${s.l.map(p => `<li>${fr(p)}</li>`).join('')}</ul><p style="margin-top:6px">${refs(s.r)}</p><div class="row" style="margin-top:12px">${boutons(s)}</div>`).join('')}
  </div></div></article>`;
};

V.annales = () => {
  const c25 = AN.corrige || [];
  return `
  <section class="tete"><div class="wrap"><h1>Annales</h1><p>Les vrais sujets publiés par le CNG, et ce qui y est tombé.</p>${c25.length ? '<div class="row"><a class="btn" href="#/sujet2025">Faire le vrai QCM 2025</a></div>' : ''}</div></section>
  <section class="band"><div class="wrap">
    <h2 style="margin-bottom:12px">Documents officiels</h2>
    <ul class="lignes">${AN.docs.map(d => `<li><a class="ligne" style="grid-template-columns:minmax(0,1fr)" href="${esc(d.u)}" target="_blank" rel="noopener"><span><span class="tt">${fr(d.t)}</span><span class="ss">${fr(d.d)}</span></span></a></li>`).join('')}</ul>
    <h2 style="margin:44px 0 8px">Ce qui tombe</h2>
    ${DB.actu ? '<p style="margin-bottom:12px"><a href="#/actu">Et cette année ? Les sujets d\'actualité qui peuvent tomber.</a></p>' : ''}
    <p class="muted" style="margin-bottom:12px">Thèmes relevés dans les sujets de gériatrie 2023, 2024 et 2025, du plus fréquent au moins fréquent. « QCM 2025 » est le vrai QCM de la voie interne. « 2023 », « 2024 » et « 2025 » seuls désignent les questions ouvertes de la voie externe, « pratiques » ses cas cliniques.</p>
    <div class="scroll"><table class="pile dense"><thead><tr><th>Thème</th><th>Où</th><th>Fiche</th></tr></thead><tbody>${AN.themes.map(t => `<tr><td data-l="Thème"><strong>${fr(t.th)}</strong></td><td data-l="Où">${fr(t.ou.join(' ; '))}</td><td data-l="Fiche">${chap(t.ch) ? `<a href="#/fiche/${t.ch}">${fr(chap(t.ch).court || chap(t.ch).titre)}</a>` : '<span class="muted">Fiche à venir</span>'}</td></tr>`).join('')}</tbody></table></div>
    ${AN.hors?.length ? `<h2 style="margin:44px 0 8px">Tombé, mais absent d'ici</h2><p class="muted">Ni le livre ni ces fiches ne traitent ces thèmes. À revoir ailleurs.</p><ul class="pts" style="margin-top:8px">${AN.hors.map(h => `<li><strong>${fr(h[0])}</strong> : ${fr(h[1])}</li>`).join('')}</ul>` : ''}
  </div></section>`;
};

V.sujet2025 = () => {
  if (!AN.corrige?.length) return introuvable();
  const fini = !!g25.fini, r = g25.r || {};
  let pts = 0, max = 0;
  const noteQ = c => { const s = r[c.n] || [], v = c.p.filter(p => p[1] === 1).map(p => p[0]); if (!s.length) return [0, v.length]; let b = 0; for (const p of c.p) { if (p[1] === null) continue; b += p[1] ? (s.includes(p[0]) ? 1 : -.25) : (s.includes(p[0]) ? -.5 : 0); } return [Math.max(0, b), v.length]; };
  AN.corrige.forEach(c => { const [a, b] = noteQ(c); pts += a; max += b; });
  const SUR = { haute: '', moyenne: '<span class="tag">à discuter</span>', faible: '<span class="tag ko">incertain</span>' };
  return `
  <section class="tete"><div class="wrap"><h1>Le vrai QCM 2025</h1>
    <p>Ouvre le sujet officiel, réponds ici, puis corrige. Le CNG ne publie pas de corrigé : celui-ci est une proposition argumentée, avec ses sources. Les points discutables sont signalés.</p>
    <div class="row"><a class="btn" href="${esc(AN.sujet2025)}" target="_blank" rel="noopener">Sujet officiel (ZIP du CNG)</a></div>
    <p class="small muted">Dans le ZIP : dossier 76, fichier « CF-76-Gériatrie-QCM-EVC-2025.pdf ».</p></div></section>
  <section class="band"><div class="wrap" style="max-width:860px">
    ${fini ? `<div class="note" style="margin-bottom:24px"><p class="score" style="font-size:56px">${nf(max ? pts / max * 20 : 0, 1)}<small> / 20</small></p><p>${nf(pts, pts % 1 ? 2 : 0)} points sur ${max}, d'après le corrigé proposé. Cercle plein vert : bien coché. Pointillés verts : à cocher. Plein rouge : à ne pas cocher. Petits points : à discuter, sans effet sur la note.</p></div>` : ''}
    ${fini ? '' : '<p class="muted small" style="margin-bottom:16px">« Voir la réponse » corrige et verrouille uniquement la ligne choisie. Sans sélection, elle vaudra 0 point. Tu peux aussi garder les corrections pour la fin.</p>'}
    <ol class="grille25">${AN.corrige.map(c => {
      const s = r[c.n] || [], vu = fini || g25.vu?.includes(c.n);
      return `<li id="annale${c.n}" style="border-top:1px solid var(--line);padding:14px 0"><div class="row between"><span><strong>Q${c.n}.</strong> ${fr(c.th)} ${vu ? SUR[c.sur] || '' : ''}</span><span class="row" role="group" aria-label="Réponses à la question ${c.n}">${[...LET].map(l => { const p = c.p.find(x => x[0] === l), v = p?.[1], on = s.includes(l); return `<button type="button" class="bub" style="width:44px;height:44px;cursor:pointer;${vu ? (v === null ? `border:3px dotted var(--ink);background:${on ? 'var(--line)' : 'none'}` : v ? (on ? 'background:var(--ok);color:var(--paper);border-color:var(--ok)' : 'border:3px dashed var(--ok);background:none') : on ? 'background:var(--ko);color:var(--paper);border-color:var(--ko)' : 'background:none') : on ? 'background:var(--pen);color:var(--pen-on);border-color:var(--pen)' : 'background:none'}" data-a="g25" data-q="${c.n}" data-l="${l}" aria-pressed="${on}" ${vu ? 'disabled' : ''}>${l}</button>`; }).join('')}</span></div>
      ${vu ? `<details ${fini ? '' : 'open'} style="margin-top:6px"><summary class="link">Corrigé proposé · ${c.p.filter(p => p[1] === 1).map(p => p[0].toUpperCase()).join(', ') || 'à discuter'}</summary><ul class="pts">${c.p.map(p => `<li><strong>${p[0]}, ${p[1] === null ? 'à discuter' : p[1] ? 'vrai' : 'faux'}.</strong> ${fr(p[2])} ${refs(p[3])}</li>`).join('')}</ul>${c.note ? `<p class="note" style="margin-top:8px">${fr(c.note)}</p>` : ''}<p style="margin-top:8px"><a href="#/fiche/${c.ch}">Fiche « ${fr(chap(c.ch)?.titre || '')} »</a></p></details>` : `<button type="button" class="btn alt sm" data-a="g25corriger" data-q="${c.n}" aria-label="Voir la réponse à la question ${c.n}">Voir la réponse</button>`}</li>`;
    }).join('')}</ol>
    <div class="row" style="margin-top:24px">${fini ? '<button class="btn alt" type="button" data-a="g25vide">Recommencer</button>' : '<button class="btn" type="button" data-a="g25fin">Terminer et corriger toute la copie</button>'}</div>
  </div></section>`;
};

/* Bibliographie : les deux livres, leur sommaire, et le PDF de l'utilisateur ouvert à la bonne page */
let lecteur = null, presents = {};
const livres = () => lecteur ??= import(new URL('livres.js', ICI).href).then(m => m.preparer({ livres: DB.livres, esc, fr, nf, garder(l, p) { lus[l] = p; LS.set('lus', lus); } })).catch(e => { lecteur = null; throw e; });
const cite = l => Object.values(DB.q).filter(q => q.p.some(p => p[3].some(x => l === 'G' ? typeof x === 'number' : /^B\d+$/.test(x)))).length;
const lignesSom = (l, mot) => {
  const L = DB.livres[l], k = plat(mot || '').trim(), num = /^\d+$/.test(k), li = L.som.filter(c => !k || (num ? c[2] === +k : k.split(/\s+/).every(m => plat(c[1]).includes(m))));
  return li.length ? li.map(c => `<li><span class="n">${c[2]}</span><span>${fr(c[1])}${c[4].filter(chap).map(id => ` <a class="small" href="#/fiche/${id}">fiche ${esc(chap(id).court || chap(id).titre)}</a>`).join(',')}</span>${pageLivre(l, l === 'G' ? c[0] - L.dec : c[0], `p.${NB}${l === 'G' ? c[0] - L.dec : c[0]}`, 'link')}</li>`).join('') : '<li><span></span><span class="muted">Aucun chapitre avec ce mot dans son titre.</span></li>';
};
function sommaire(l, mot) { $('#som-' + l).innerHTML = lignesSom(l, mot); $(`[data-a="fouiller"][data-l="${l}"]`).hidden = plat(mot).trim().length < 3; }
const boutonsLivre = l => presents[l]
  ? `<div class="row">${pageLivre(l, lus[l] ? (l === 'G' ? lus[l] - DB.livres.G.dec : lus[l]) : 1, lus[l] ? `Reprendre p.${NB}${l === 'G' ? lus[l] - DB.livres.G.dec : lus[l]}` : 'Ouvrir', 'btn')}<button class="btn alt" type="button" data-a="retirer" data-l="${l}">Retirer</button></div><p class="muted small">Ton PDF est rangé sur cet appareil : ${esc(presents[l].nom)}, ${nf(presents[l].mo)}${NB}Mo.</p>`
  : `<div class="row"><label class="btn fichier">Choisir mon PDF<input type="file" accept="application/pdf,.pdf" data-pdf="${l}"></label></div><p class="muted small" role="status" id="etat-${l}">À faire une fois. Le fichier reste sur ton appareil, il n'est pas envoyé.</p>`;
async function etatLivres() { try { presents = await (await livres()).presents(); } catch { presents = {}; } for (const l of Object.keys(DB.livres)) { const z = $('#pdf-' + l); if (z) z.innerHTML = boutonsLivre(l); } }
V.biblio = () => {
  const ed = {}; for (const s of Object.values(DB.sources)) (ed[s.e] ??= []).push(s);
  const autres = Object.entries(ed).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'fr'));
  return `
  <section class="tete"><div class="wrap"><h1>Bibliographie</h1><p>Les deux livres de base. Choisis tes PDF une fois : ensuite, un clic sur une page citée ouvre le livre au bon endroit.</p></div></section>
  <section class="band"><div class="wrap deux">${Object.entries(DB.livres).map(([l, L]) => `
    <article class="livre">
      <div class="dos dos-${l}" aria-hidden="true"><b>${esc(L.court)}</b><span>${L.an}</span></div>
      <div class="stack"><h2>${fr(L.titre)}</h2>
        <p>${fr(L.par)}. ${L.ed}, ${fr(L.editeur)}, ${L.an}.<br><span class="muted small">ISBN ${L.isbn}. ${nf(L.n)} pages dans le PDF. ${nf(cite(l))} questions du site s'appuient dessus.</span></p>
        ${L.note ? `<p class="note small">${fr(L.note)}</p>` : ''}
        <div id="pdf-${l}" class="stack">${boutonsLivre(l)}</div>
      </div>
      <div class="som"><label for="cs-${l}"><b>Sommaire</b></label>
        <input class="champ" id="cs-${l}" type="search" data-som="${l}" placeholder="Chapitre, numéro ou mot" autocomplete="off">
        <button class="link" type="button" data-a="fouiller" data-l="${l}" hidden>Chercher ce mot dans tout le livre</button>
        <div id="trouve-${l}" aria-live="polite"></div>
        <ul class="chaps" id="som-${l}">${lignesSom(l, '')}</ul></div>
    </article>`).join('')}</div></section>
  <section class="band"><div class="wrap"><h2>Textes officiels et recommandations</h2>
    <p class="muted" style="margin:10px 0 14px">${pl(Object.keys(DB.sources).length, 'document cité', 'documents cités')} dans les fiches et les corrections, surtout pour ce qui a changé depuis les livres.</p>
    ${autres.map(([e, a]) => `<details class="srcs"><summary><b>${fr(e)}</b> <span class="muted">(${a.length})</span></summary><ul class="pts">${a.map(s => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${fr(s.t)}</a>${s.d ? `, ${esc(s.d)}` : ''}</li>`).join('')}</ul></details>`).join('')}
  </div></section>`;
};
V.verif = () => {
  if (!VE) return introuvable();
  const TYPE = { faux: ['Réponse fausse', 'ko'], perime: ['Dépassé', 'ko'], sans_preuve: ['Sans preuve, remplacée', 'ko'], ambigu: ['Ambiguë, reformulée', ''], note: ['Explication corrigée', ''], page: ['Page corrigée', 'pen'] };
  return `
  <section class="tete"><div class="wrap"><h1>Tes questions ChatGPT, vérifiées</h1><p>${fr(VE.intro)}</p><div class="row"><a class="btn" href="#/examens">Faire l'examen corrigé</a>${relues().length ? '<button class="btn alt" type="button" data-a="relues">S\'entraîner sur les autres</button>' : ''}</div></div></section>
  <section class="band"><div class="wrap trio">${VE.bilan.map(b => `<div><b>${esc(b[0])}</b><span>${fr(b[1])}</span></div>`).join('')}</div></section>
  <section class="band"><div class="wrap"><div class="lecture">
    ${VE.points.map(p => `<h2>${fr(p.t)}</h2><ul class="pts">${p.l.map(x => `<li>${fr(x)}</li>`).join('')}</ul>`).join('')}
    ${VE.blocs.map(b => `<h2>${fr(b.t)}</h2><p class="muted">${fr(b.s)}</p>${b.q.map(q => `<div class="vq"><h3>${fr(q.n)}</h3><p>${fr(q.e)}</p><ul class="pts">${q.c.map(c => `<li><span class="tag ${TYPE[c[1]][1]}">${c[0]}. ${TYPE[c[1]][0]}</span> ${fr(c[2])}</li>`).join('')}${q.r ? `<li>${fr(q.r)}</li>` : ''}</ul></div>`).join('')}`).join('')}
  </div></div></section>`;
};

const introuvable = () => `<section class="band"><div class="wrap stack"><h1>Page introuvable</h1><p>Ce lien ne mène à rien ici.</p><a class="btn" href="#/">Retour à l'accueil</a></div></section>`;

/* ---------- Navigation ---------- */
function aller(h, remplace) { if (location.hash === h) return rendre(); if (remplace) { history.replaceState(null, '', h); rendre(); } else location.hash = h; }
const TITRES = { fiches: 'Fiches', qcm: 'S\'entraîner', seance: 'Entraînement', epreuve: 'Examen blanc', examens: 'Examens blancs', resultat: 'Résultat', annales: 'Annales', sujet2025: 'QCM 2025', actu: 'Actualité 2026', biblio: 'Bibliographie', verif: 'Questions ChatGPT vérifiées' };
let derniere = null, tic = 0;
function rendre(garde) {
  clearInterval(minuteur);
  const [p, arg] = location.hash.replace(/^#\/?/, '').split('/'), nom = p || 'accueil';
  main.innerHTML = (Object.hasOwn(V, nom) ? V[nom] : introuvable)(arg);
  document.title = (TITRES[nom] || (nom === 'fiche' && chap(arg)?.titre) || 'Révision gériatrie EVC') + (TITRES[nom] || nom === 'fiche' ? ', gériatrie EVC' : '');
  const enSeance = (nom === 'seance' || nom === 'epreuve') && !!ses;
  const onglet = { fiche: 'fiches', seance: 'qcm', epreuve: 'examens', resultat: 'examens', sujet2025: 'annales', actu: 'fiches', verif: 'examens' }[nom] || nom;
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === onglet ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.body.classList.toggle('en-seance', enSeance);
  if (nom === 'qcm') majDispo();
  if (nom === 'biblio') etatLivres();
  if (enSeance) { tic = Date.now(); battre(); minuteur = setInterval(battre, 1000); }
  if (!garde) { scrollTo(0, 0); if (derniere !== null) main.focus({ preventScroll: true }); }
  derniere = nom;
}
function battre() {
  if (!ses) return;
  const t = Date.now(), dt = t - tic; tic = t; ses.duree += dt;
  if (ses.reste !== null && ses.reste !== undefined) ses.reste = Math.max(0, ses.reste - dt);
  if (Math.floor(ses.duree / 5000) !== Math.floor((ses.duree - dt) / 5000)) sauver();
  const el = $('#chrono'); if (!el) return;
  if (typeof ses.reste !== 'number') { el.textContent = 'sans chrono'; return; }
  const r = Math.ceil(ses.reste / 1000);
  el.textContent = `${Math.floor(r / 3600)}:${String(Math.floor(r % 3600 / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
  el.classList.toggle('court', r < 600);
  if (!r) clore();
}
function bouger(k) { ses.i = Math.max(0, Math.min(ses.items.length - 1, k)); sauver(); rendre(); }
function demander(txt, oui, action, extra = '') {
  const z = $('#confirme'); if (!z) return;
  z.innerHTML = `<div class="note stack" style="margin-top:22px" role="alertdialog" aria-label="Confirmation"><p>${txt}</p><div class="row"><button class="btn sm" type="button" data-a="${action}" ${extra}>${oui}</button><button class="btn alt sm" type="button" data-a="non">Annuler</button></div></div>`;
  z.scrollIntoView({ block: 'nearest' }); z.querySelector('button').focus();
}

/* ---------- Actions ---------- */
const A = {
  examen(b) {
    const n = b.dataset.n === 'S' ? 'S' : +b.dataset.n;
    if (enc.exam) { confirmeRemplace = () => lancerExamen(n, LS.get('chrono', 1)); return remplacer(b); }
    lancerExamen(n, LS.get('chrono', 1));
  },
  remplace() { const f = confirmeRemplace; confirmeRemplace = null; f?.(); },
  chr(b) { LS.set('chrono', b.checked ? 1 : 0); },
  mode(b) {
    const type = b.dataset.type || 'exam', m = b.value;
    if (!modeValide(type, m)) return;
    LS.set(type === 'exam' ? 'mode' : 'modeQcm', m);
    if (enc[type]) {
      enc[type].mode = m;
      LS.set(CLES[type], enc[type]);
    }
    if (b.closest('.seance')) {
      rendre(true);
      $('.choix-mode select')?.focus({ preventScroll: true });
    } else {
      $('#aide-mode').textContent = modes[m][1];
    }
  },
  rapide() { entrainer(blocs(libre), 20, 'Entraînement'); },
  cas() { entrainer(blocs(q => libre(q) && q.k), 12, 'Cas cliniques'); },
  actu() { entrainer(blocs(q => libre(q) && chap(q.c).groupe === 'actu'), 40, 'Actualité 2026'); },
  revoir() { entrainer(grouper(aRevoir()), 20, 'Mes erreurs'); },
  chapitre(b) { entrainer(blocs(q => libre(q) && q.c === b.dataset.c), 20, chap(b.dataset.c).court || chap(b.dataset.c).titre); },
  refaire(b) { const h = hist.find(x => x.id === +b.dataset.id); const ids = h.items.filter(it => { const n = note(DB.q[it.q], it.o, it.s); return n.pts < n.max; }).map(it => it.q); lancer({ type: 'train', titre: 'Mes erreurs', items: grouper(ids).flat().map(item) }); },
  imprimer() { window.print(); },
  relues() { entrainer(relues(), 20, 'Questions ChatGPT corrigées'); },
  async page(b) { const l = b.dataset.l, p = +b.dataset.p; try { (await livres()).ouvrir(l, l === 'G' ? p + DB.livres.G.dec : p, b.dataset.mot); } catch { alert('Le lecteur ne se charge pas. Vérifie la connexion, puis réessaie.'); } },
  async retirer(b) { await (await livres()).retirer(b.dataset.l); etatLivres(); },
  async fouiller(b) {
    const l = b.dataset.l, mot = $('#cs-' + l).value.trim(), z = $('#trouve-' + l), li = [];
    if (!presents[l]) { z.innerHTML = '<p class="muted small">Choisis d\'abord ton PDF, juste au-dessus.</p>'; return; }
    z.innerHTML = '<p class="muted small">Recherche dans le livre…</p><ul class="chaps"></ul>'; const ul = $('ul', z), etat = $('p', z);
    const n = await (await livres()).chercher(l, mot, r => {
      if (r.attente) { etat.textContent = `Page ${r.p} sur ${DB.livres[l].n}, ${pl(r.n, 'page trouvée', 'pages trouvées')}`; return; }
      if (r.n > 150) return;
      const p = l === 'G' ? r.p - DB.livres.G.dec : r.p; ul.insertAdjacentHTML('beforeend', `<li><span></span><span class="small">…${esc(r.avant)}<mark>${esc(r.mot)}</mark>${esc(r.apres)}…</span>${pageLivre(l, p, `p.${NB}${p}`, 'link').replace('data-a=', `data-mot="${esc(mot)}" data-a=`)}</li>`);
    }).catch(() => -1);
    if (n !== null && z.isConnected) etat.textContent = n < 0 ? 'La recherche a échoué.' : n ? `« ${mot} » : ${pl(n, 'page', 'pages')}${n > 150 ? ', les 150 premières ici' : ''}.` : `« ${mot} » n'est pas dans ce livre.`;
  },
  coche(b) {
    const it = ses.items[ses.i], i = +b.dataset.i, direct = modeSeance(ses) === 'case' && b.checked;
    if (it.f || it.vues?.includes(i)) return;
    $('#confirme')?.replaceChildren();
    it.s = b.checked ? [...new Set([...it.s, i])] : it.s.filter(x => x !== i);
    // Changer le mode ne révèle jamais un choix antérieur et ne déverrouille pas une réponse vue.
    if (direct) (it.vues ??= []).push(i);
    sauver();
    const opt = b.closest('.opt');
    $('#action-correction').textContent = libelleCorrection(it);
    $('#effet-correction').textContent = effetCorrection(it);
    const passer = $('.passer');
    if (passer) passer.hidden = !!it.s.length;
    if (!direct) { opt.classList.toggle('coche', b.checked); return; }
    // Garder les quatre autres choix disponibles et le même ordre de lettres.
    const j = it.o.indexOf(i), groupe = opt.parentElement;
    opt.outerHTML = proposition(it, i, j);
    const retour = groupe.children[j];
    retour.focus({ preventScroll: true });
    retour.scrollIntoView({ block: 'nearest' });
  },
  valider() {
    const it = ses.items[ses.i];
    if (it.f) return;
    it.f = 1;
    // Pour les examens, seule la remise de la copie alimente les statistiques.
    if (ses.type === 'train') memoriser(it);
    sauver(); rendre(true);
    const bilan = $('#bilan-q');
    if (!bilan) return;
    const enonce = $('#enonce');
    const cible = enonce.offsetHeight + 280 < window.innerHeight ? enonce : bilan;
    cible.scrollIntoView({ block: 'start' });
    bilan.focus({ preventScroll: true });
  },
  suiv() { bouger(ses.i + 1); }, prec() { bouger(ses.i - 1); }, saut(b) { bouger(+b.dataset.k); },
  marque() { const it = ses.items[ses.i]; it.m = it.m ? 0 : 1; sauver(); rendre(true); },
  fin() { const v = ses.items.filter(x => !x.s.length).length; demander(v ? `Il reste ${pl(v, 'question sans réponse', 'questions sans réponse')}. Une question vide vaut 0.` : 'Toutes les questions ont une réponse.', "Terminer et voir ma note", 'clore'); },
  clore() { clore(); },
  quitter() { if (ses.type === 'exam') { sauver(); aller('#/examens'); } else if (ses.items.some(x => x.f)) clore(); else { ses = enc.train = null; LS.set('seance', null); aller('#/qcm'); } },
  non() { $('#confirme').innerHTML = ''; confirmeRemplace = null; document.querySelectorAll('.rempl').forEach(x => x.remove()); },
  vers(b) { const x = document.getElementById(b.dataset.k); if (!x) return; x.scrollIntoView({ block: 'start' }); x.tabIndex = -1; x.focus({ preventScroll: true }); },
  voir(b) { $('#q' + b.dataset.k)?.scrollIntoView({ block: 'start' }); },
  plan(b) { faits[b.dataset.d] = b.checked ? 1 : 0; LS.set('plan', faits); b.closest('li').classList.toggle('fait', b.checked); },
  effacer() { demander('Effacer les notes, les questions vues et les erreurs sur cet appareil ? On ne peut pas revenir en arrière.', 'Tout effacer', 'effacerOui'); },
  effacerOui() { stats = {}; hist = []; exFaits = null; faits = {}; ses = null; enc = { exam: null, train: null }; g25 = {}; ['stats', 'hist', 'plan', 'seance', 'examen', 'grille2025', 'choix', 'lus'].forEach(k => { try { localStorage.removeItem('evcg.' + k); } catch { /* rien à effacer */ } }); rendre(); },
  g25corriger(b) {
    const n = +b.dataset.q;
    if (g25.fini || g25.vu?.includes(n)) return;
    (g25.vu ??= []).push(n); LS.set('grille2025', g25); rendre(true);
    const ligne = $('#annale' + n); ligne.scrollIntoView({ block: 'start' });
    $('summary', ligne).focus({ preventScroll: true });
  },
  g25(b) { if (g25.fini || g25.vu?.includes(+b.dataset.q)) return; g25.r ??= {}; const s = g25.r[b.dataset.q] ??= [], l = b.dataset.l; g25.r[b.dataset.q] = s.includes(l) ? s.filter(x => x !== l) : [...s, l]; LS.set('grille2025', g25); rendre(true); $(`[data-a="g25"][data-q="${b.dataset.q}"][data-l="${l}"]`)?.focus({ preventScroll: true }); },
  g25fin() { g25.fini = 1; LS.set('grille2025', g25); rendre(); },
  g25vide() { g25 = {}; LS.set('grille2025', g25); rendre(); }
};
let confirmeRemplace = null;
function remplacer(b) {
  document.querySelectorAll('.rempl').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'note stack rempl'; d.style.marginTop = '14px'; d.setAttribute('role', 'alertdialog');
  d.innerHTML = `<p>« ${esc(enc.exam.titre)} » est en cours. En commencer un autre l'abandonne.</p><div class="row"><button class="btn sm" type="button" data-a="remplace">Commencer quand même</button><a class="btn alt sm" href="#/epreuve">Reprendre celui en cours</a></div>`;
  (b.closest('li') || b.closest('.row')).after(d); d.querySelector('button').focus();
}

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.matches('input, select')) return; if (b.tagName === 'A') e.preventDefault(); A[b.dataset.a]?.(b); });
document.addEventListener('livre', () => etatLivres());
document.addEventListener('change', async e => {
  const b = e.target, l = b.dataset?.pdf; if (!l || !b.files[0]) return;
  const s = $('#etat-' + l); s.textContent = 'Lecture du fichier…';
  try {
    const r = await (await livres()).choisir(l, b.files[0]); await etatLivres();
    const z = $('#pdf-' + r.cle), L = DB.livres[r.cle], dit = [];
    if (r.cle !== l) dit.push(`C'était le ${L.court} : il est rangé ici.`);
    if (!r.bon) dit.push(`Ce PDF a ${nf(r.n)} pages au lieu de ${nf(L.n)} : les renvois peuvent tomber à côté.`);
    if (!r.garde) dit.push("Ton navigateur refuse de le garder : il faudra le choisir de nouveau la prochaine fois.");
    if (dit.length) z?.insertAdjacentHTML('beforeend', `<p class="note small" role="status">${fr(dit.join(' '))}</p>`);
  } catch { s.textContent = "Ce fichier ne s'ouvre pas. Il faut un PDF sans mot de passe."; b.value = ''; }
});
document.addEventListener('change', e => { const b = e.target; if (b.matches('input[data-a], select[data-a]')) A[b.dataset.a]?.(b); if (b.closest('#reglages')) majDispo(); });
document.addEventListener('input', e => { if (e.target.id === 'cherche') chercher(e.target.value); else if (e.target.id === 'mot') majDispo(); else if (e.target.dataset.som) sommaire(e.target.dataset.som, e.target.value); });
document.addEventListener('submit', e => { if (e.target.id !== 'reglages') return; e.preventDefault(); const r = lireReglages(), { mot, ...garde } = r; LS.set('choix', garde); entrainer(choisis(r), r.n, mot ? `« ${$('#mot').value.trim()} »` : r.ch.length === 1 ? (chap(r.ch[0]).court || chap(r.ch[0]).titre) : 'Entraînement', r.h); });
document.addEventListener('keydown', e => {
  if (!ses || !/^#\/(seance|epreuve)/.test(location.hash) || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input[type=search], select') || $('dialog[open]')) return;
  const it = ses.items[ses.i], k = /^[1-5]$/.test(e.key) ? +e.key - 1 : LET.indexOf(e.key.toLowerCase());
  if (k >= 0 && e.key.length === 1 && !it.f) { const c = document.querySelectorAll('.opts .opt')[k]?.querySelector('input'); if (c) { c.checked = !c.checked; A.coche(c); } e.preventDefault(); }
  else if (e.key === 'Enter' && !e.target.closest('button, a, summary')) {
    const b = (modeSeance(ses) !== 'fin' && $('.valider-q button')) || [...document.querySelectorAll('.actions .btn')].pop();
    if (!e.repeat) b?.click();
    e.preventDefault();
  }
  else if (ses.type === 'exam' && e.key === 'ArrowRight' && ses.i < ses.items.length - 1) {
    if (e.repeat) return;
    A.suiv();
  }
  else if (ses.type === 'exam' && e.key === 'ArrowLeft' && ses.i) A.prec();
});
addEventListener('hashchange', () => { confirmeRemplace = null; rendre(); });

/* ---------- Démarrage ---------- */
Promise.all(['questions', 'fiches', 'annales', 'verif', 'examens-avances'].map(f => fetch(`data/${f}.json`).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); })))
  .then(([d, f, a, v, avances]) => {
    d.examens.push(...avances.examens);
    for (const cle of ['q', 'cas', 'sources']) Object.assign(d[cle], avances[cle]);
    d.examens.sort((x, y) => x.n - y.n);
    DB = d; FI = f; AN = a; VE = v;
    // une séance qui cite une question retirée depuis serait inutilisable
    const casse = l => l?.some(it => !DB.q[it.q] || it.o.some(i => !DB.q[it.q].p[i]));
    for (const t of ['exam', 'train']) {
      const s = enc[t];
      if (casse(s?.items)) { enc[t] = null; LS.set(CLES[t], null); continue; }
      // La version 3 révélait chaque case par défaut. Conserver ces corrections,
      // puis attendre la validation pour les autres cases de la même question.
      if (s?.mode === 'direct') {
        for (const it of s.items) if (!it.f && it.s.length) it.vues = [...it.s];
        s.mode = 'question';
        LS.set(CLES[t], s);
      }
    }
    hist.forEach(h => { if (h.type === 'exam' && h.items) h.qs ??= h.items.map(it => it.q); if (casse(h.items)) delete h.items; });
    rendre();
  })
  .catch(() => { main.innerHTML = '<div class="wrap load stack"><h1>Chargement impossible</h1><p>Vérifie la connexion, puis recharge la page.</p><button class="btn" type="button" onclick="location.reload()">Recharger</button></div>'; });
if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* le site marche aussi sans */ }));
})();
