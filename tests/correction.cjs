// Teste une copie neuve et les deux anciens formats de sauvegarde sur petit écran.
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
  const reponse = page.getByRole('button', { name: 'Voir la réponse', exact: true });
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
  await page.locator('[data-n="7"]').tap();
  const debut = await question();
  await verifierBouton();
  const initial = await etat();
  const q = questions[debut.q];
  for (const valeur of [0, 1]) {
    const j = debut.o.findIndex(i => q.p[i][1] === valeur);
    const bloc = page.locator('.opts .opt').nth(j);
    await bloc.tap();
    assert((await bloc.locator('.verd').textContent()).startsWith(valeur ? 'Vrai' : 'Faux'));
    assert.equal(await bloc.locator('.exp .ref').count(), 1);
    await page.keyboard.press('ABCDE'[j]);
  }
  assert.equal(await boutons('coche').count(), 3);
  assert.equal((await question()).s.length, 2);
  await page.reload();
  const partielle = await question();
  assert.equal(await page.locator('.opt.fini').count(), 2);
  await corriger(partielle);
  await boutons('suiv').tap();
  await corriger(await question());
  assert((await page.locator('#bilan-q').innerText()).includes('Sans réponse'));
  assert.equal(await page.evaluate(() => localStorage.getItem('evcg.stats')), null);
  console.log('OK · Retour immédiat par choix, sélection multiple, reprise et correction sans réponse');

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
  await reponse.tap();
  await page.waitForSelector('#bilan-q');
  assert.equal(await page.locator('.exp').count(), 5);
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
