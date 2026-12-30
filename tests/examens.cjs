// Contrôles de structure hors ligne. La validité médicale relève de la relecture des sources.
const assert = require('node:assert/strict');
const base = require('../data/questions.json');
const { examens, cas, q, sources } = require('../data/examens-avances.json');

const chapitres = new Set(base.chapitres.map(c => c.id));
const ids = new Set(), dossiers = new Set(), propositions = new Set();
const normaliser = s => s.trim().replace(/\s+/gu, ' ').toLowerCase();
const enonces = new Set(Object.values(base.q).map(x => normaliser(x.e)));

function unique(ensemble, valeur, message) {
  assert(!ensemble.has(valeur), message);
  ensemble.add(valeur);
}

function verifierQuestion(id, numero, dossier) {
  unique(ids, id, 'Question réutilisée ' + id);
  const x = q[id];
  assert(x && !base.q[id] && chapitres.has(x.c), id);
  assert.equal(x.x, numero, id);
  assert.equal(x.d, 3, id);
  assert.equal(x.k, dossier, id);
  if (dossier) assert(x.v?.trim(), id);
  assert(x.e.trim(), id);
  unique(enonces, normaliser(x.e), 'Énoncé répété ' + id);
  assert.equal(x.p.length, 5, id);
  const justes = x.p.filter(p => p[1] === 1).length;
  assert(justes > 0, id);
  for (const [texte, vrai, raison, refs] of x.p) {
    assert(texte.trim() && raison.trim() && [0, 1].includes(vrai), id);
    unique(propositions, normaliser(texte), 'Proposition répétée ' + id);
    assert(Array.isArray(refs) && refs.length, id);
    for (const ref of refs) {
      if (Number.isInteger(ref)) {
        assert(ref >= 3 && ref <= 302, 'Page du CNEG hors limites ' + id);
      } else if (/^B\d+$/.test(ref)) {
        assert(+ref.slice(1) <= 986, 'Page du Belmin hors limites ' + id);   // page du PDF
      } else {
        const s = sources[ref] || base.sources[ref];
        assert(s?.e && (s.t || s.court) && new URL(s.u).protocol === 'https:', 'Source incomplète ' + ref + ' ' + id);
      }
    }
  }
}

assert.deepEqual(examens.map(e => e.n), [7, 8, 9, 10, 11]);
for (const cle of Object.keys(sources)) assert(!base.sources[cle], cle);
for (const e of examens) {
  assert(e.avance && e.titre && !base.examens.some(x => x.n === e.n));
  assert.equal(e.a.length + e.b.length, 24);
  assert.equal(e.cas.length, 4);
  for (const id of [...e.a, ...e.b]) verifierQuestion(id, e.n);
  for (const cle of e.cas) {
    unique(dossiers, cle, 'Dossier réutilisé ' + cle);
    assert(cas[cle]?.t && !base.cas[cle], cle);
    const suite = cas[cle].q;
    assert.equal(suite.length, 4);
    for (const id of suite) verifierQuestion(id, e.n, cle);
    assert(q[suite[3]].r?.trim(), 'Synthèse manquante ' + cle);
  }
}
assert.equal(ids.size, Object.keys(q).length);
assert.equal(dossiers.size, Object.keys(cas).length);
console.log('5 examens, %d QCM, %d cas et %d propositions justifiées avec références.', ids.size, dossiers.size, propositions.size);
