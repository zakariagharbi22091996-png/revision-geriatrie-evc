# Révision gériatrie, EVC voie interne

Site de révision pour l'épreuve de gériatrie du 12 janvier 2027 (40 QCM en 2 heures).

**[Ouvrir les examens](https://zakariagharbi22091996-png.github.io/revision-geriatrie-evc/#/examens)** · [Accueil](https://zakariagharbi22091996-png.github.io/revision-geriatrie-evc/)

## Choisir quand afficher le corrigé

Le menu **Correction** au-dessus de la question permet de changer de mode en pleine séance. La copie, la position, les réponses, le marquage et le temps restant sont conservés. Le choix reste mémorisé pour les séances suivantes du même type.

- **Après validation** est le mode par défaut en examen et en entraînement. Cocher et décocher librement, puis appuyer sur **Valider et corriger** pour afficher les bonnes réponses, les cinq explications, les sources et les points.
- **Case par case** corrige et verrouille uniquement les nouvelles cases cochées. On peut continuer à répondre aux autres propositions.
- **À la fin** permet d’avancer avec **Suivante** sans dévoiler le corrigé. Seules les questions dont on demande expressément la correction sont verrouillées avant la remise de la copie.

Les anciennes séances « En direct » reprennent en mode **Après validation**. Les cases dont le corrigé était déjà visible et les questions validées restent verrouillées. Pour révéler le corrigé sans cocher de case, **Voir la réponse** reste disponible et la question vaut alors zéro.

## Les cinq examens avancés

Chaque examen de la série 7 à 11 propose 24 QCM isolés et 4 cas cliniques progressifs de 4 questions. Les 1 000 propositions sont commentées et renvoient à une page du manuel *Gériatrie* du CNEG (5ᵉ édition, Elsevier Masson, 2021) ou à une publication de la HAS. Chaque cas se termine par une synthèse.

Au 28 décembre 2026, l’épreuve de gériatrie de la session 2026 est [prévue le 12 janvier 2027](https://www.cng.sante.fr/media/4485). Les simulations s’inspirent du QCM et du blanc de 2025, de la voie externe de 2023 à 2025, du manuel et de la banque d’entraînement du site. Elles utilisent le [barème 2026 du CNG](https://www.cng.sante.fr/documents/bareme-qcm-evc-2026). Les cas sont fictifs et les corrections sont pédagogiques, sans validation officielle.

## Contenu du site

- 34 fiches, dont les 17 chapitres du manuel, 14 thèmes complémentaires et 3 fiches d’actualité 2026.
- Une sélection argumentée de douze sujets d’actualité avec leurs sources.
- 734 QCM corrigés, 11 examens blancs de 40 questions et un examen surprise. L’ordre des réponses change à chaque passage.
- Une grille de correction du QCM 2025, question par question ou à la fin. Les points discutables sont signalés. La page Annales renvoie aux [documents officiels du CNG](https://www.cng.sante.fr/session-evc-2026).

La progression reste dans le navigateur, sans compte. Le site fonctionne hors connexion après chargement complet.

Outil de révision personnel, sans lien avec le CNEG ni le CNG. En cas de doute, le livre et les recommandations officielles font foi. Pour signaler une erreur, donner l'identifiant affiché sous la question (par exemple `c12-05`).

La police est Atkinson Hyperlegible Next (licence OFL, voir `assets/fonts`).

Le contrôle de structure des cinq examens se lance avec `node tests/examens.cjs`. Il vérifie la composition des sujets, les identifiants, les doublons et la présence des références. Une relecture médicale reste nécessaire pour valider le fond.

Le test mobile de la correction utilise Chrome et `playwright-core`. Après avoir installé ce module, lancer `node tests/correction.cjs http://127.0.0.1:8000/` en adaptant l’URL au serveur du site. Il vérifie notamment les copies sauvegardées avant l’ajout de la correction immédiate.
