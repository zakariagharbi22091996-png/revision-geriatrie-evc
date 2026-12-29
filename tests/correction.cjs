// Teste une copie neuve et les anciens formats de sauvegarde sur petit écran.
// Utilise un contexte de navigation isolé, sans toucher aux données du navigateur personnel.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const url = process.argv[2] || 'http://127.0.0.1:8000/';
const questions = require('../data/examens-avances.json').q;

async function verifier(browser) {
  const page = await browser.newPage({
    locale: 'fr-FR', isMobile: true, hasTouch: true, viewport: { width: 375, height: 667 }
  });
  page.setDefaultTimeout(9000);
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  const boutons = action => page.locator('[data-a="' + action + '"]');
  const etat = () => page.evaluate(() => JSON.parse(localStorage.getItem('evcg.examen')));
  const question = async () => {
    await page.waitForSelector('#enonce');
    const s = await etat();
    return s.items[s.i];
  };
  const reponse = boutons('valider');
  const mode = page.locator('.seance select[data-a="mode"]');
  const verifierBouton = async () => {
    await reponse.waitFor();
    assert(await reponse.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }), 'Le bouton doit être visible et accessible sans défilement');
  };
  async function corriger(it) {
    await verifierBouton();
    await reponse.tap();
    await page.waitForSelector('#bilan-q');
    const q = questions[it.q];
    const lettres = it.o.map((i, j) => q.p[i][1] ? 'ABCDE'[j] : '').filter(Boolean);
    assert.equal(await page.locator('#bilan-q b').textContent(), lettres.join(', '));
    assert.equal(await page.locator('#bilan-q li').count(), lettres.length);
    assert.equal(await page.locator('.exp .ref').count(), 5);
    assert.equal(await boutons('coche').count(), 0);
    const apres = await question();
    assert.equal(apres.q, it.q);
    assert.deepEqual(apres.s, it.s);
    assert(apres.f);
  }
  await page.goto(url + '#/examens');
  assert(await page.locator('input[value="question"]').isChecked());
  await page.locator('[data-n="7"]').tap();
  const debut = await question();
  await verifierBouton();
  const initial = await etat();
  assert.equal(await mode.inputValue(), 'question');
  assert.equal((await reponse.innerText()).trim(), 'Voir la réponse');
  await boutons('coche').nth(0).tap();
  await boutons('coche').nth(2).tap();
  await boutons('coche').nth(0).tap();
  await boutons('coche').nth(4).tap();
  assert.equal((await reponse.innerText()).trim(), 'Valider et corriger');
  assert.equal(await page.locator('.verd, .exp, #bilan-q').count(), 0);
  assert.deepEqual((await question()).s, [debut.o[2], debut.o[4]]);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.reload();
  const avantValidation = await question();
  assert.deepEqual(avantValidation.s, [debut.o[2], debut.o[4]]);
  assert.equal(await page.locator('.verd, .exp, #bilan-q').count(), 0);
  await corriger(avantValidation);
  await mode.selectOption('case');
  assert.equal(await boutons('coche').count(), 0);
  await boutons('suiv').tap();
  const suivante = await question();
  console.log('OK · Aucun indice avant la validation explicite, choix modifiables et sauvegardés');
  const q = questions[suivante.q];
  for (const valeur of [0, 1]) {
    const j = suivante.o.findIndex(i => q.p[i][1] === valeur);
    const bloc = page.locator('.opts .opt').nth(j);
    await bloc.tap();
    assert((await bloc.locator('.verd').textContent()).startsWith(valeur ? 'Vrai' : 'Faux'));
    assert.equal(await bloc.locator('.exp .ref').count(), 1);
    await page.keyboard.press('ABCDE'[j]);
  }
  assert.equal(await boutons('coche').count(), 3);
  assert.equal((await question()).s.length, 2);
  await mode.selectOption('question');
  await boutons('coche').first().tap();
  assert.equal(await page.locator('.verd').count(), 2);
  assert.equal(await boutons('coche').count(), 3);
  assert.equal((await question()).s.length, 3);
  await page.reload();
  const partielle = await question();
  assert.equal(await page.locator('.opt.fini').count(), 2);
  assert.equal(await mode.inputValue(), 'question');
  assert.deepEqual((await etat()).items[0], { ...avantValidation, f: 1 });
  await corriger(partielle);
  await boutons('suiv').tap();
  await corriger(await question());
  assert((await page.locator('#bilan-q').innerText()).includes('Sans réponse'));
  assert.equal(await page.evaluate(() => localStorage.getItem('evcg.stats')), null);
  console.log('OK · Changement en cours de QCM, maintien des cases révélées, correction sans sélection');

  const ancienne = JSON.parse(JSON.stringify(initial));
  ancienne.i = 15;
  ancienne.mode = 'direct';
  ancienne.items[0].f = 1;
  ancienne.items[15].m = 1;
  ancienne.items[15].s = [ancienne.items[15].o[1]];
  await page.evaluate(s => {
    localStorage.setItem('evcg.mode', JSON.stringify('direct'));
    localStorage.setItem('evcg.examen', JSON.stringify(s));
  }, ancienne);
  await page.reload();
  const reprise = await question();
  const enCours = await etat();
  assert.equal(enCours.i, 15);
  assert.equal(enCours.mode, 'question');
  assert.equal(reprise.m, 1);
  assert.deepEqual(reprise.o, ancienne.items[15].o);
  assert.deepEqual(reprise.vues, ancienne.items[15].s);
  assert.equal(enCours.items[0].f, 1);
  assert(enCours.reste > ancienne.reste - 10000 && enCours.reste <= ancienne.reste);
  await boutons('coche').first().tap();
  assert.equal(await page.locator('.exp').count(), 1);
  await boutons('quitter').tap();
  await page.locator('input[value="case"]').check();
  assert.equal((await etat()).mode, 'case');
  await page.locator('input[value="question"]').check();
  await page.locator('a[href="#/epreuve"]').first().tap();
  assert.equal((await question()).s.length, 2);
  assert.equal(await page.locator('.exp').count(), 1);
  assert.equal(await mode.inputValue(), 'question');
  await corriger(await question());
  console.log('OK · Migration du mode En direct, chronomètre, marquage et réglage depuis la pause');

  for (const immediat of [undefined, false, true]) {
    const copie = { ...initial, i: 14, immediat };
    delete copie.mode;
    const it = copie.items[copie.i];
    it.s = [it.o[2]];
    await page.evaluate(s => localStorage.setItem('evcg.examen', JSON.stringify(s)), copie);
    await page.reload();
    await question();
    await corriger(it);
    await page.reload();
    await page.waitForSelector('#bilan-q');
    assert.deepEqual((await question()).s, it.s);
    await boutons('suiv').tap();
    assert.equal(await boutons('coche').count(), 5);
    assert.equal(await page.locator('.exp').count(), 0);
    if (immediat === false) {
      await boutons('coche').first().tap();
      await boutons('suiv').tap();
      await boutons('prec').tap();
      assert(await boutons('coche').first().isChecked());
      assert.equal(await page.locator('.exp').count(), 0);
    }
  }
  console.log('OK · Ancienne copie, cas clinique, préservation des choix et correction à la fin');
  await page.goto(url + '#/qcm');
  await boutons('rapide').tap();
  await verifierBouton();
  assert.equal(await mode.inputValue(), 'question');
  await boutons('coche').first().tap();
  assert.equal(await page.locator('.verd, .exp').count(), 0);
  await boutons('coche').first().tap();
  await reponse.tap();
  await page.waitForSelector('#bilan-q');
  assert.equal(await page.locator('.exp').count(), 5);
  await boutons('suiv').tap();
  await mode.selectOption('case');
  await boutons('coche').first().tap();
  await mode.selectOption('question');
  await boutons('coche').first().tap();
  assert.equal(await page.locator('.exp').count(), 1);
  await page.reload();
  await page.waitForSelector('.seance');
  assert.equal(await mode.inputValue(), 'question');
  assert.equal(await page.locator('.opt.coche').count(), 2);
  assert.equal(await page.locator('.exp').count(), 1);
  await page.goto(url + '#/sujet2025');
  await boutons('g25corriger').first().tap();
  await page.waitForSelector('#annale1 details[open]');
  assert.equal(await page.locator('.grille25 details').count(), 1);
  assert.equal(await page.locator('#annale2 button:disabled').count(), 0);
  assert.deepEqual(erreurs, []);
  console.log('OK · Correction sans sélection en entraînement et dans les annales 2025');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try { await verifier(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
