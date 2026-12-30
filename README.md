# Révision gériatrie, EVC voie interne

Site de révision pour l'épreuve de gériatrie du 12 janvier 2027 (40 QCM en 2 heures).

**[Ouvrir les examens](https://zakariagharbi22091996-png.github.io/revision-geriatrie-evc/#/examens)** · [Accueil](https://zakariagharbi22091996-png.github.io/revision-geriatrie-evc/)

## Contenu du site

- 35 fiches : 17 suivent les chapitres du livre du CNEG (*Gériatrie*, 5e édition, 2021), 1 viennent de *Gériatrie pour le praticien* (Belmin, Chassagne et Friocourt, 3e édition, 2019), 14 viennent de sources officielles et 3 portent sur l'actualité 2026.
- 937 QCM corrigés proposition par proposition. Chaque réponse renvoie à une page d'un des deux livres ou à une source officielle. L'ordre des réponses change à chaque passage.
- 12 examens blancs de 40 questions, sans question commune, et un examen surprise, au [barème publié par le CNG pour 2026](https://www.cng.sante.fr/documents/bareme-qcm-evc-2026) : la série initiale (1 à 6), les cinq examens avancés (7 à 11) et l'examen transversal (12).
- 188 de ces questions viennent d'une banque préparée avec ChatGPT : chaque proposition a été vérifiée dans les livres ou les textes officiels, et corrigée si besoin. La liste des corrections est sur le site.
- Une page « Ce qui peut tomber cette année » : douze sujets d'actualité, chacun avec sa source. C'est un pari argumenté, pas une fuite.
- Un corrigé argumenté du QCM de 2025, question par question ou à la fin. Il n'est pas officiel : le CNG n'en publie pas. Les réponses discutables sont signalées. La page Annales renvoie aux [documents officiels du CNG](https://www.cng.sante.fr/session-evc-2026).
- Une page Bibliographie : les deux livres, leur sommaire, et un lecteur qui ouvre ton propre PDF à la page citée. Le PDF reste sur ton appareil.

Les textes sont originaux. Les livres, les sujets du CNG et leurs questions ne sont pas reproduits ici.

Aucun compte, aucune donnée envoyée : la progression et les PDF choisis restent dans le navigateur. Le site fonctionne hors connexion après chargement complet.

## Choisir quand afficher le corrigé

Le menu **Correction** au-dessus de la question permet de changer de mode en pleine séance. La copie, la position, les réponses, le marquage et le temps restant sont conservés. Le choix reste mémorisé pour les séances suivantes du même type.

- **Après validation** est le mode par défaut en examen et en entraînement. Cocher et décocher librement, puis appuyer sur **Valider et corriger** pour afficher les bonnes réponses, les cinq explications, les sources et les points.
- **Case par case** corrige et verrouille uniquement les nouvelles cases cochées. On peut continuer à répondre aux autres propositions.
- **À la fin** permet d’avancer avec **Suivante** sans dévoiler le corrigé. Seules les questions dont on demande expressément la correction sont verrouillées avant la remise de la copie.

Les anciennes séances « En direct » reprennent en mode **Après validation**. Les cases dont le corrigé était déjà visible et les questions validées restent verrouillées. Pour révéler le corrigé sans cocher de case, **Voir la réponse** reste disponible et la question vaut alors zéro.

## Les cinq examens avancés

Chaque examen de la série 7 à 11 propose 24 QCM isolés et 4 cas cliniques progressifs de 4 questions. Les 1 000 propositions sont commentées et renvoient à une page du manuel du CNEG ou à une publication de la HAS. Chaque cas se termine par une synthèse. Ils ont été écrits avec ChatGPT le 28 décembre 2026. Leurs propositions ont été vérifiées une par une le 30 décembre 2026, dans le livre et les textes officiels. Les corrections sont listées sur le site.

Les simulations s’inspirent du QCM et du blanc de 2025, de la voie externe de 2023 à 2025, du manuel et de la banque d’entraînement du site. Les cas sont fictifs et les corrections sont pédagogiques, sans validation officielle.

## Limites

Outil de révision personnel, rédigé avec une IA et sans relecture par un médecin, sans lien avec les auteurs des livres, leur éditeur ni le CNG. En cas de doute, les livres et les recommandations officielles font foi. Pour signaler une erreur, donner l'identifiant affiché sous la question (par exemple `c12-05`).

## Pour le développement

Le contrôle de structure des cinq examens avancés se lance avec `node tests/examens.cjs`. Il vérifie la composition des sujets, les identifiants, les doublons et la présence des références.

Le test mobile de la correction utilise Chrome et `playwright-core`. Après avoir installé ce module, lancer `node tests/correction.cjs http://127.0.0.1:8000/` en adaptant l’URL au serveur du site. Il vérifie notamment les copies sauvegardées avant l’ajout de la correction immédiate.

Police : Atkinson Hyperlegible Next (licence OFL, voir `assets/fonts`). Lecture des PDF : pdf.js de Mozilla (licence Apache 2.0, voir `assets/pdfjs`).
