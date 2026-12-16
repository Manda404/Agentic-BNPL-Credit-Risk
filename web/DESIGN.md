# DESIGN.md : BNPL Risk Platform

Statut : **direction « Salle des marchés, à l'encre verte »** (sombre d'abord) validée le
2026-12-13. Elle remplace « Registre », jugée trop sommaire. Un thème clair équivalent est fourni.
Les choix d'accessibilité de « Registre » sont conservés :
- focus visible ;
- annonces `aria-live` limitées ;
- notes au clavier ;
- mouvement réduit ;
- contrastes AA.

## Ce que l'interface doit faire

Un analyste crédit pose une question. Des agents travaillent, puis la réponse arrive avec des
chiffres sourcés. L'interface doit :

1. rendre chaque chiffre **vérifiable en un geste** : un survol mène à sa note, et la note
   mène à l'étape d'agent qui l'a produite ;
2. **montrer le travail des agents tel qu'il a eu lieu** : étapes réelles, durées mesurées,
   aucune étape inventée ;
3. ne jamais afficher un chiffre inventé. Une tuile sans donnée est vide, et une démonstration
   est étiquetée comme telle.

Le seul élément remarquable est **le chiffre vert souligné et sa pastille de note**. Tout le
reste se tait.

## Couleurs

| Rôle | Sombre (défaut) | Clair | Usage |
|---|---|---|---|
| `--bg` | `#0B1016` | `#F6F8FA` | fond |
| `--bg-2` | `#0E151D` | `#EEF2F5` | rail, colonne Sources, panneau droit de connexion |
| `--surface` | `#111821` | `#FFFFFF` | cartes |
| `--surface-on` | `#17202B` | `#E9EFF4` | surface active (rail sélectionné, survol) |
| `--line` | `#1C2631` | `#E1E7ED` | séparateurs |
| `--line-card` | `#222D3A` | `#D5DDE5` | bord des cartes |
| `--line-field` | `#566577` ⚠ | `#7C8999` | bord des champs (voir la note) |
| `--text` | `#E6EBF1` | `#0F1720` | texte |
| `--text-soft` | `#C3CCD6` | `#33404E` | texte de la réponse |
| `--text-2` | `#9AA7B6` | `#4A5868` | secondaire |
| `--text-3` | `#7F8C9B` | `#5F6C7B` | tertiaire, axes, métadonnées |
| `--accent` | `#34D399` | `#047857` | actions, chiffres sourcés, succès |
| `--on-accent` | `#04281C` | `#FFFFFF` | texte sur accent |
| `--pill` | `#13261F` | `#DDF3EA` | pastille de note inactive (texte `--accent`) |
| `--note-on` | `#12201B` | `#ECF8F2` | fond de la note active |
| `--risk` | `#F2786D` | `#C0362C` | à risque, défauts, barres SHAP qui montent, erreurs |
| `--on-risk` | `#2B0B08` | `#FFFFFF` | texte sur risque |
| `--threshold` | `#E8B04B` | `#9A6700` | seuil, valeur simulée |
| `--blue` | `#6E9BE0` | `#2F62B8` | SHAP qui baisse, courbe « remboursées » |
| `--link` | `#8FB4EC` | `#1F5FBF` | liens |

**Contrastes mesurés** :
- sombre : texte 15,9:1 ; `--text-3` sur carte 5,2:1, et 4,8:1 sur `--surface-on` ;
  accent sur carte 9,3:1 ; `--on-accent` sur accent 8,2:1 ; risque 6,5:1 ; ambre 9,1:1 ;
  bleu 6,3:1 ; lien 8,4:1 ;
- clair : texte 17:1 ; tertiaire ≥ 4,6:1 partout ; accent 5,5:1, et 4,7:1 sur `--pill` ;
  risque 5,5:1 ; ambre 4,9:1 ; bleu 5,9:1.

**Note `--line-field`** : la maquette donne `#2A3644`. Sur une carte, cela ne fait que 1,45:1,
sous le minimum de 3:1 demandé pour le contour d'un champ (WCAG 1.4.11). Je propose `#566577`
(3,0 à 3,1:1 sur `--bg` et `--bg-2`) et je garde `#2A3644` pour les bords décoratifs. **À
confirmer par vous.**

**Règles** :
- l'accent ne sert qu'aux actions et aux chiffres sourcés ;
- le risque ne sert qu'à ce qui augmente le risque et aux erreurs ;
- l'ambre ne sert qu'au seuil et aux valeurs simulées ;
- le bleu ne sert qu'à la baisse de risque et aux prêts remboursés ;
- pas d'ombre, pas de dégradé, pas d'emoji, pas de capitales espacées ;
- les remplissages de courbe sont à 16–18 % d'opacité, la seule transparence admise.

## Typographie

- **Source Serif 4**, 500–600 : titres seulement. Ce sont la question posée, « Portefeuille
  BNPL », le titre de connexion, les titres de carte et « Sources ».
- **Public Sans**, 400 / 500 / 600 : tout le texte.
- **JetBrains Mono**, 400 / 500 : **tous** les chiffres, identifiants (n° de demande, nom
  d'outil), durées, raccourcis (⌘K, N) et le SQL. Les chiffres sont tabulaires.

| Pas | Taille / interligne | Usage |
|---|---|---|
| `--t-xs` | 12 / 16 | axes, légendes, durées |
| `--t-sm` | 13 / 20 | notes, rail, métadonnées |
| `--t-md` | 15 / 24 | réponse (65–75 caractères par ligne) |
| `--t-lg` | 17 / 26 | sous-texte de connexion, titres de carte |
| `--t-xl` | 26 / 32 | question (serif) ; « Radar crédit » en 24 / 30 |
| `--t-num` | 40 / 44 | probabilité de la carte Décision (mono) |
| `--t-hero` | 60 / 64 | « Vos agents analysent. Vous décidez. » (serif, 44 px sur téléphone) |

Casse normale partout, `text-wrap: balance` sur les titres. Apostrophe ’, points de suspension …,
espace insécable avant `: ; ? !` et entre un nombre et son unité.

## Espacement, rayons, trame

- Espacement (px) : 2, 4, 8, 12, 16, 24, 32, 48, 64.
- Rayons :
  - 5 : pastilles, badges ;
  - 10 : champs, boutons, tuiles de rail ;
  - 12 : cartes internes (Décision, SHAP, notes) ;
  - 16 : carte réponse, cartes de la page de connexion.
- Hauteurs :
  - champs de connexion 48, bouton de connexion 52 ;
  - bouton d'envoi 44 × 44 ;
  - cible tactile minimale 44 sur téléphone.
- **Trame de fond** : lignes de 1 px `#ffffff08` (clair : `#0f17200a`) tous les 32 px. On la
  trouve **seulement** sur le panneau droit de la page de connexion.

## Logo

Composant SVG `Logo`, 28 × 28 par défaut :
- un carré arrondi (rayon 7) rempli de `--pill` ;
- un « C » tracé en `--accent` (trait 3, extrémités rondes), ouvert à droite ;
- l'ouverture est fermée par un point `--accent` de rayon 2, l'appel de note.

Les couleurs passent par des variables CSS, et le logo suit le thème. Il est décoratif
(`aria-hidden`), à côté du nom écrit.

## Page de connexion (« v3 », une seule colonne)

La page dit d'abord que c'est une **plateforme agentique** : des agents travaillent, l'analyste
décide. Une colonne centrée de 1 120 px au plus, sur la trame fine de 32 px (toute la page).

```
┌──────────────────────────────────────────────────────────────────────┐
│ [C] BNPL Risk Platform                         Créer un compte   [☀] │
│     Plateforme agentique de gestion du risque crédit                 │
│                 ( ● 6 agents · risque de crédit BNPL )               │
│               Vos agents analysent. Vous décidez.  (serif 76)        │
│                 sous-titre centré, 620 px au plus                    │
│      ┌ Nom d'analyste ─┬ Mot de passe ─┬ [Se connecter →] ┐  760 px  │
│ ┌ (Question  Analyse les clients indiens…)  Illustration, données… ┐ │
│ │  graphe des agents (60 %)        │  chronologie (40 %)            │ │
│ │                                  │  l'une après l'autre           │ │
│ └──────────────────────────────────────────────────────────────────┘ │
│  ✓ Aucun chiffre…   ✓ Base en lecture…  ✓ L'agent recommande…  ✓ Chaque… │
└──────────────────────────────────────────────────────────────────────┘
```

- **En-tête** : le logo (40 px), le nom **BNPL Risk Platform** en serif 26 / 30 (`lang="en"`)
  et dessous « Plateforme agentique de gestion du risque crédit » ; à droite, « Créer un
  compte » (« Se connecter » en mode création) et le bouton de thème. Le lien est relié au
  formulaire par un contexte (`LoginMode.tsx`) et met le focus dans le premier champ.
- **Héros centré** : l'accroche mono `--accent` avec un point qui pulse, dans une pastille
  (bordure #2F5A4C, fond #0F1D18 en sombre ; `--accent-line` et `--note-on` en clair) ; le
  titre serif 76 / 80 (60 sous 1 024 px, 44 sous 768 px), retour à la ligne équilibré ; le
  sous-titre, 620 px au plus.
- **Formulaire sur une ligne**, juste sous le sous-titre et visible sans défiler : carte
  `--surface` de 760 px avec Nom, Mot de passe et le bouton. Les libellés restent visibles au
  dessus des champs. Le message d'erreur prend toute la largeur sous la ligne. En mode
  création, les trois champs remplissent la ligne et le bouton passe dessous, à droite. Sous
  640 px, tout s'empile.
- **Panneau d'illustration** (`--bg-2`, bordure `--line`, rayon 20) : la question d'exemple
  dans une pastille et « Illustration, données de démonstration » à droite ; dessous, le
  graphe des agents (`FlowGraph`, disposition `top`) à 60 % et la chronologie (`RunTimeline`,
  en colonne, sans bouton) à 40 % avec la mention « …exécutées l'une après l'autre ». Sous
  1 024 px, la chronologie passe sous le graphe. La hauteur de la chronologie est réservée
  pour que le panneau ne saute pas pendant le rejeu.
- La trace de démonstration statique (`app/login/DemoAgents.tsx`, même forme que
  `/api/ask`) se rejoue en boucle : 14 s, 3,5 s d'arrêt, puis recommence.
  **Mouvement réduit** : graphe et frise sur l'état final, immobiles.
- **Garde-fous** : 4 colonnes (2 en tablette, 1 sur téléphone), chacun avec une coche
  `--accent`, un titre et une phrase :
  - Aucun chiffre sans outil : « Chaque nombre de la réponse vient d'une requête ou du
    modèle, et sa source s'ouvre en un clic. »
  - Base en lecture seule : « Les agents lisent les données, sans jamais pouvoir les
    modifier. »
  - L'agent recommande, vous validez : « Les agents proposent une décision chiffrée ; rien
    ne part sans votre accord. »
  - Chaque étape journalisée : « Chaque question et chaque outil appelé sont enregistrés à
    votre nom. »
- La page est publique : aucune donnée réelle n'y est servie. Elle garde les erreurs par
  champ, le focus sur le premier champ en erreur et l'indicateur d'envoi.

## Espace de travail

```
≥ 1440 px
┌────────────┬──────────────────────────────────────────────┬────────────────────┐
│ rail 220   │      Radar crédit (serif)        [⌕ ⌘K]      │ Sources (serif) N  │
│ [C] Copil. │ ┌tuile┐ ┌tuile┐ ┌tuile┐  (mini-courbe)       │ ┌① Agent SQL     ┐ │
│ ▣ Nouvelle │                                              │ │ source · étape 2│ │
│   question │ ┌ carte réponse (rayon 16) ───────────────┐  │ │ ▸ SQL ▸ Tableau │ │
│ Portefeuil.│ │ Question posée (serif)                   │  │ └─────────────────┘ │
│ Demandes   │ │ ○─✓─●─○ frise  [Voir le déroulé]        │  │ ┌② Agent décision┐ │
│            │ │ ┌ Décision proposée ┐ ┌ Cascade SHAP  ┐ │  │ │ (active : bord  │ │
│ Récent     │ │ │ À risque  0,587   │ │ ▇▇ ▇ ▆  ▃     │ │  │ │  accent)        │ │
│  · …       │ │ │ +0,311 vs seuil ▬┊│ │               │ │  │ └─────────────────┘ │
│  · …       │ │ └───────────────────┘ └───────────────┘ │  │                    │
│            │ │ texte… 0,587 ① …                        │  │                    │
│ compte ·   │ └──────────────────────────────────────────┘  │                    │
│ thème      │ [ Posez une question…               ] [↑]    │ 300–340 (420 max)  │
└────────────┴──────────────────────────────────────────────┴────────────────────┘
```

**Largeurs** :
- rail 220 px ;
- Sources 320 px par défaut, redimensionnable de 300 à 420 px dès 1440 px (souris, flèches,
  Début, Fin) ;
- contenu au centre, au moins 560 px, texte de réponse à 720 px maximum.

**Seuils de largeur** (repris de « Registre », éprouvés) :
- de 1280 à 1439 px : rail replié à 64 px (icônes avec infobulles) ;
- sous 1280 px : Sources en tiroir à droite (bouton « Sources (n) », touche N, Échap) ;
- sous 768 px : rail en barre haute, tuiles en défilement horizontal, Décision et SHAP
  empilées.

**Préférences mémorisées** (localStorage) : thème, rail, Sources, largeur. Elles sont posées sur
`<html>` avant l'affichage par le script d'amorçage existant.

### Rail

- Le logo et « BNPL Risk Platform » (serif 16, sur deux lignes dans le rail de 220 px).
- « Nouvelle conversation » :
  - c'est une tuile de rayon 10, avec un état actif (`--surface-on`, filet `--accent` à
    gauche) tant que l'écran est vide ;
  - elle ouvre une conversation vide (la précédente reste enregistrée) et met le focus dans la
    zone de question.
- « Portefeuille » remonte en haut de la colonne, aux tuiles, sans quitter la conversation. Il ne
  porte pas `aria-current` (seul « Nouvelle conversation » le porte sur l'accueil), pour qu'un
  seul élément du rail soit marqué actif.
- « Demandes » ouvre la palette sur « Ouvrir une demande n° … ». Valider pose la question
  « Explique la décision pour la demande n° X ».
- « Conversations » liste les conversations enregistrées de l'analyste, la dernière active en
  haut, titrées par leur première question (une ligne, tronquée). Un clic rouvre la conversation
  là où elle s'était arrêtée (son fil, ses Sources) : la question suivante la continue. Elle
  porte `aria-current` quand elle est ouverte. La liste se recharge à l'arrivée, après chaque
  réponse et après une suppression ; si la base ne répond pas, une ligne le dit.
- La corbeille d'une conversation apparaît au survol, au focus, et sur la conversation ouverte
  (toujours visible sur un écran tactile). Elle demande confirmation (`confirm`), puis efface la
  conversation et ses échanges ; `audit_log` garde ses lignes. Supprimer la conversation ouverte
  ramène à l'accueil.

### Le fil de la conversation

- Les échanges s'affichent l'un sous l'autre, du plus ancien au plus récent, chacun dans sa
  carte : question, déroulé, décision, réponse, graphiques, contrôle des chiffres et coût. Une
  nouvelle question s'ajoute en bas ; la carte « en cours » ou l'erreur se place après le fil.
- Chaque question part avec le numéro de sa conversation : les agents relisent les cinq derniers
  échanges (D37).
- Un échange sélectionné (le dernier reçu, ou celui qu'on clique ou atteint au clavier) a un
  filet `--line-field` quand le fil en compte plusieurs. Les Sources sont les siennes, avec en tête
  « Question n sur N : … ». Chaque réponse numérote ses notes à partir de 1 : la mise en évidence
  chiffre ↔ note ne joue que dans l'échange sélectionné, les Sources et les dialogues.
- Seule la colonne des réponses défile vers un échange, jamais la page entière. Rouvrir une
  conversation amène sa dernière réponse.
- Une réponse que le serveur n'a pas pu enregistrer le dit dans son pied.
- En pied : le compte (lu côté serveur, inchangé), le thème et la déconnexion.

### En-tête et palette ⌘K

- Au centre de la colonne, le nom en serif « Radar crédit » (24 / 30), et sous lui, en
  `--t-sm` `--text-2`, ce que l'outil couvre : « (risque du paiement fractionné – « Buy Now, Pay
  Later ») ». Une première colonne vide garde le nom centré quelle que soit la largeur des
  boutons. Sur téléphone, le nom passe à gauche.
- Le bouton de recherche « Rechercher ⌘K » (raccourci en mono). ⌘K ou Ctrl+K l'ouvre aussi.
- La palette est un `<dialog>` natif modal, avec un champ et une liste filtrée (`role="listbox"`,
  flèches, Entrée, Échap). Elle propose :
  - « Nouvelle conversation » ;
  - « Ouvrir une demande n° … », quand le texte saisi est un nombre ;
  - « Changer de thème » ;
  - « Replier les Sources » ou « Déplier les Sources » ;
  - « Voir le déroulé », quand une réponse est affichée.
- Le focus revient au bouton à la fermeture.

### Tuiles d'indicateurs

Trois tuiles, chacune avec un intitulé, une valeur en mono, une précision (période, base) et une
mini-courbe de 12 mois. Les données viennent de **`GET /api/portfolio`** :
1. **Demandes du mois** : leur nombre, et la courbe du nombre par mois.
2. **Taux d'acceptation au seuil** : la part de `decision = approve` (les « review » comptent
   comme non acceptées) ; la sous-ligne donne « dont X % en revue, sur N demandes notées en
   <mois> » ; la courbe par mois.
3. **Taux de défaut observé** : seulement sur les prêts échus (`observed_at <= current_date`), « sur N prêts échus » ; la
   courbe par mois.

Le point du mois en cours est mis en avant (`--accent`), et les autres sont en `--text-3`.

- **Chargement** : un squelette de la taille finale.
- **État vide** : si l'appel échoue ou qu'une valeur manque, la tuile affiche « Indisponible »,
  la raison en une ligne (« Le portefeuille n'est pas chargé : lancez `make db-load` puis `make db-score` ») et
  aucune courbe. **Jamais de valeur de remplacement.**

### Carte réponse

Elle est en `--surface`, au rayon 16. Son titre est la question, en serif. Elle contient, dans
l'ordre :

**a. Frise d'exécution (compacte)**
- Une rangée horizontale, avec une étape par **appel d'agent ou d'outil de premier niveau**
  (délégations de l'orchestrateur), puis « Rédaction » (le dernier tour de
  l'orchestrateur).
- Chaque étape porte l'icône de l'agent, son nom, son état et sa durée en mono (« 3,4 s »).
- Les états :

  | État | Marque | Lecteur d'écran |
  |---|---|---|
  | En attente | cercle vide `--text-3` | « en attente » |
  | En cours | cercle `--accent` qui pulse | « en cours » |
  | Terminé | coche ✓ `--accent` | « terminé en 3,4 s » |
  | Erreur | croix `--risk` | « en erreur » |

- **Pendant l'attente, elle remplace le squelette gris** et s'anime en direct grâce au flux SSE.
  Les étapes arrivent quand l'orchestrateur les lance, jamais avant.
- Sans flux (si le repli est actif), elle ne montre que « Orchestrateur, en cours » et le temps
  écoulé.
- Le bouton « Voir le déroulé » est à droite de la frise.

**b. Décision proposée** (seulement si une note porte `data.pd` et `data.threshold`)
- Un badge « À risque » (`--risk` / `--on-risk`) ou « Acceptable » (`--accent` /
  `--on-accent`), avec du texte et pas seulement une couleur.
- La probabilité de défaut en mono 40 px, colorée selon le badge.
- L'écart au seuil en mono, signé : « +0,311 au-dessus du seuil 0,276 ».
- Une jauge horizontale de 0 à 1, avec un marqueur de seuil vertical `--threshold` et un repère
  de la demande. C'est un `role="img"` avec un `aria-label` qui la lit.
- La source : la pastille de la note d'où viennent ces valeurs.

**c. Cascade SHAP** (seulement si une note porte `data.shap_contributions` et `data.base_value`)
- Des barres horizontales, de la valeur de base jusqu'au score du modèle :
  - une barre par variable des 5 premières, puis « Autres variables » (`other_contribution`) ;
  - les barres `--risk` montent le risque, les barres `--blue` le baissent.
- L'axe est étiqueté **« contribution (log-odds) »**. Les valeurs sont en mono, et chaque
  variable s'affiche avec son libellé lisible et sa valeur.
- **La PD est affichée à côté en grand**, en mono 40 px, dans la carte Décision voisine.
  Seule, la cascade montre la PD en en-tête : sa sommation se fait en log-odds, pas en PD.
- Elle est doublée d'un tableau `visually-hidden` (variable, valeur, contribution).

**d. Texte de la réponse**
- Le chiffre sourcé est en mono `--accent`, souligné d'un filet `--accent` à 40 %, suivi de sa
  pastille :
  - inactive : fond `--pill`, texte `--accent`, rayon 5 ;
  - active : fond `--accent`, texte `--on-accent`.
- Le survol ou le focus du chiffre éclaire sa note, et inversement (lien dans les deux sens).
  Un clic fait défiler la note dans la vue, ou ouvre le tiroir.
- Un chiffre sans source a un fond `--risk` à 16 %, un filet plein `--risk` et une icône. Il
  déclenche le bandeau existant (« J'ai vu »).

### Zone de question

Elle est collée en bas de la colonne centrale :
- un champ multi-ligne (Entrée envoie, Maj+Entrée va à la ligne) ;
- un bouton d'envoi carré 44 × 44 `--accent`, avec la flèche ↑ et l'`aria-label` « Envoyer la
  question ».

L'indice pour une soumission vide est conservé.

### Colonne Sources

- Elle a le fond `--bg-2`, le titre « Sources » en serif, le compteur et l'indice de raccourci
  `N` en mono.
- Chaque note est une carte de rayon 12, numérotée par sa pastille. Elle porte :
  - l'agent, l'outil (mono), la source et la version du modèle ;
  - **« Étape n »**, un lien qui ouvre le déroulé détaillé sur l'étape qui l'a produite
    (`note.step`) ;
  - en replis : SQL, Tableau, Paramètres ;
  - pour un graphique, le lien « Voir le graphique dans la réponse ».
- **Graphiques de l'agent visualisation**, sous le texte de la réponse, en grand (420 px de
  haut) : le titre au-dessus (il passe à la ligne), le graphique Plotly interactif (survol,
  zoom, téléchargement), le résumé écrit par l'agent, le repli « Voir les valeurs » (le
  tableau des valeurs dessinées) et le lien « Note n » vers sa source.
- Les graphiques suivent le thème : un template Plotly bâti sur les jetons (police de
  l'interface, séries `--blue`, `--threshold`, `--text-3`, `--link`, grilles `--line`, fonds
  transparents), recalculé quand le thème change. Seules les barres SHAP gardent leurs
  couleurs de sens (rouge vers le défaut, vert à l'opposé).
- Plotly est chargé en import dynamique, seulement quand un graphique s'affiche, dans sa
  version « cartesian » (barres, histogrammes, courbes, nuages, boîtes) : 1,39 Mo, 467 Ko
  compressé, contre 4,8 Mo et 1,48 Mo pour la version complète.
- La note active a un bord `--accent` et le fond `--note-on`.
- Les bandeaux simulé (`--threshold`) et erreur (`--risk`) sont conservés.

## Déroulé détaillé (« Voir le déroulé »)

C'est un **panneau latéral modal** (`<dialog>`) de 720 px à droite, plein écran sous 768 px. Il
garde la réponse visible derrière à grande largeur. Échap le ferme et rend le focus au bouton.
Il contient :

**1. Graphe du flux**, en SVG fait main :
- **Sept nœuds réels** : Orchestrateur, Agent SQL, Agent explicabilité, Agent décision,
  Agent visualisation, Agent surveillance, Agent conformité. Un nœud jamais appelé reste en pointillés `--text-3`, avec « non
  appelé ».
  Sous chaque nœud appelé, son état : « en cours » ou « ✓ terminé ». L'orchestrateur est
  « en cours » tant qu'une étape tourne, puisqu'il attend les agents.
- Le lien vers un agent au travail porte un pointillé qui défile (arrêté en mouvement réduit).
- Les flèches de passage vont de l'orchestrateur vers chaque spécialiste appelé, et retour. Le
  nombre d'appels est indiqué sur la flèche (« ×2 »).
- Les délégations **d'un même tour** sont disposées côte à côte. Un crochet les réunit, avec la
  mention « exécutées l'une après l'autre ». Le backend exécute les outils en séquence ; on ne
  montre jamais de faux parallélisme.
- Le nœud actif (en cours, ou sélectionné) a un bord `--accent`, un fond `--note-on` et un
  halo qui pulse en direct.
- La disposition est fixe : l'orchestrateur à gauche, les six spécialistes en colonne à
  droite. Elle ne dépend d'aucun algorithme de placement.

**2. Chronologie en cascade** :
- un axe de temps en secondes (mono), avec une ligne par étape, y compris les appels internes
  des spécialistes, indentés sous leur délégation ;
- chaque barre va de `started_ms` à `ended_ms`. Elle est colorée par agent dans des tons
  neutres, et `--risk` en cas d'erreur ;
- les étapes en cours s'allongent en direct.

**3. Détail de l'étape sélectionnée** (un clic sur un nœud ou une barre ; flèches haut et bas
dans la liste) :
- l'entrée résumée : la question déléguée, ou les arguments de l'outil ;
- les outils appelés, avec le SQL en bloc mono ;
- la sortie résumée ;
- la durée ;
- le coût, s'il est connu (sinon « non mesuré ») ;
- les notes produites par cette étape (leurs pastilles).

Pour l'accessibilité, la cascade est une liste (`role="listbox"`), et le graphe est un résumé
`aria-label` (« Orchestrateur a appelé l'agent SQL 2 fois, … »). Toute l'information du graphe
existe aussi en texte.

## États

| État | Rendu |
|---|---|
| Accueil | tuiles, puis « Que voulez-vous vérifier ? » et trois exemples (un clic remplit la zone de question) |
| Attente | carte réponse avec la question, la frise en direct, « Les agents travaillent depuis 14 s » (annoncé toutes les 10 s, seule annonce `aria-live`) |
| Réponse | carte complète ; le focus va au titre de la question |
| Erreur | carte titrée (« Le service des agents ne répond pas »), la cause, l'action, « Réessayer » ; la frise garde les étapes atteintes, la fautive en erreur |
| Sans source | bandeau `--risk` existant, focus dessus, « J'ai vu » |
| Tuile sans donnée | « Indisponible » et sa raison, sans courbe |

## Mouvement (motion, déjà installé)

- Survol et surlignage en 150 ms ; apparition de la réponse en 200 ms (opacité et 4 px) ; rail,
  tiroir et panneau de déroulé en 220 ms. Courbe `cubic-bezier(.2,.8,.2,1)`.
- Il y a trois mouvements continus, et chacun signale quelque chose de vrai :
  - le halo de la demande sur la page de connexion ;
  - l'étape en cours (pulsation de 1,6 s) ;
  - le curseur de la démo.
- `MotionConfig reducedMotion="user"`. En mouvement réduit : plus de pulsation, plus d'écriture
  mot à mot (la phrase s'affiche d'un coup), fondus de 0 ms.
- La pastille change de couleur sans transition (le fondu croisé est illisible).

## Accessibilité (acquis à garder)

- Un focus de 2 px `--accent` avec un décalage de 2 px, sur tout élément interactif.
- Le lien d'évitement « Aller à la réponse », et les repères `nav`, `main`, `aside`.
- `aria-live` : uniquement la ligne de temps écoulé et le bandeau sans source. La frise est
  lisible au focus, mais n'est pas annoncée à chaque étape.
- Les notes et les chiffres sont focalisables ; Échap ferme le tiroir, la palette et le
  déroulé ; N replie les Sources hors saisie.
- La couleur n'est jamais seule : il y a un badge texte, des icônes d'état, et la légende des
  courbes.

## Données attendues de l'API (contrat de la phase 3)

Ce sont des ajouts uniquement. `/api/ask` reste compatible.

```ts
type TraceStep = {
  id: string;            // "s1", "s1.3"…
  parent: string | null; // délégation parente
  agent: "orchestrator" | "sql_agent" | "explain_agent" | "decision_agent" | "viz_agent";
  tool: string | null;   // outil appelé, null pour un tour de rédaction
  turn: number;          // tour de la boucle qui l'a demandé
  started_ms: number; ended_ms: number | null;
  status: "running" | "ok" | "error";
  cost_usd: number | null;
  input: string; output: string;  // résumés tronqués (≤ 300 car.), jamais journalisés
};
type Note = /* champs actuels */ & {
  step: string | null;
  data: null | {
    pd?: number; threshold?: number; model_decision?: string;
    recommended_action?: string; risk_band?: string;
    base_value?: number; other_contribution?: number;
    shap_contributions?: { feature: string; feature_value: unknown; contribution: number }[];
    chart?: { kind: string; values: unknown };
  };
};
// /api/ask → { …actuel, trace: TraceStep[] }
// GET /api/portfolio → { months: string[], applications: number[], scored: number[],
//                       acceptance_rate: (number|null)[], review_rate: (number|null)[],
//                       matured: number[], default_rate: (number|null)[] }
//                       | 503 { detail: { code: "NO_PORTFOLIO", … } }
//   un taux vaut null quand il n'y a rien à diviser (mois non noté, aucun prêt échu)
// POST /api/ask/stream (SSE) → event: step_started | step_ended | answer | error
```

---

## Plan de la phase 3

### Python : cinq commits, dans l'ordre validé

| # | Commit | Fichiers | Tests |
|---|---|---|---|
| 1 | Durées des appels | `agent/llm.py` : `started_ms`, `ended_ms`, `turn` sur chaque appel ; horloge `time.perf_counter` relative au début de la question | `tests/…/test_llm.py` : un faux client, deux tours ; les durées sont croissantes et le tour est juste |
| 2 | Champ `trace` + `note.step` | `agent/orchestrator.py` (`delegate` recopie les appels internes, le coût et le `stop_reason` du spécialiste), `agent/steps.py`, `web_backend/app.py` (construit `trace`, tronque `input` et `output` à 300 caractères, rattache `step` aux notes) | la forme de `trace`, les liens parent, la troncature, le rattachement note → étape ; **aucun `input` ni `output` dans les journaux** (test avec `caplog`) |
| 3 | `data` sur les notes, `base_value`, `other_contribution` | `agent/explain_agent.py` (sortir les deux valeurs déjà calculées par `local_contributions`), `web_backend/app.py` (sous-ensemble à taille limitée) | `base + Σ contributions + autres ≈ logit(pd)` (tolérance 1e-6) ; un champ absent donne `data = null` |
| 4 | `GET /api/portfolio` | `web_backend/app.py` : session obligatoire (même dépendance que `/api/ask`), requêtes fixes en lecture seule sur `v_portfolio`, 12 derniers mois ; 503 avec la raison si la base est absente | 401 sans session ; la forme sur une base de test ; le taux de défaut ne compte que les prêts échus |
| 5 | `POST /api/ask/stream` (SSE) | `agent/llm.py` et `orchestrator.py` (rappel facultatif `on_event`, et `threading.Event` d'annulation vérifié avant chaque tour et chaque outil), `web_backend/app.py` (thread de travail, file, `StreamingResponse` `text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`, battement `: ping` toutes les 15 s, délai total de 240 s, annulation à la déconnexion via `request.is_disconnected()`) | 401 sans session ; l'ordre des événements ; une déconnexion pose l'annulation et le thread s'arrête au tour suivant ; le délai dépassé donne `event: error` |

**Limite à connaître** : un appel au modèle déjà parti ne peut pas être interrompu au milieu.
L'annulation prend effet **au prochain tour ou au prochain outil**. Aucun nouvel appel n'est
payé après la déconnexion.

### Next : la route du flux

`web/app/api/ask/stream/route.ts` (nouveau) :
- elle appelle `backend()` **sans le modifier**, en passant `signal: request.signal`, pour
  qu'une déconnexion du navigateur coupe la connexion au backend, qui annule le travail ;
- elle renvoie `new Response(upstream.body, …)` avec `Content-Type: text/event-stream`,
  `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` et `Connection: keep-alive` ;
- elle déclare `maxDuration = 300`.

**Runtime** : avec `cacheComponents`, la doc de Next 16 interdit l'export `runtime`
(`route-segment-config/runtime.md`). Les routes tournent sur Node.js par défaut, qui est le
runtime adapté. Je n'ajoute donc pas d'export. Il n'y a pas de cache à désactiver non plus : une
route `POST` n'est jamais mise en cache.

Il y a aussi `web/app/api/portfolio/route.ts` (nouveau, `GET`), sur le même modèle que `me`.
`proxy.ts` et `lib/backend.ts` ne changent pas.

**Repli côté client** : `lib/ask.ts` ouvre le flux avec `fetch` et lit les événements SSE.
Il revient automatiquement à `POST /api/ask` (frise réduite à « Orchestrateur, en cours ») dans
trois cas :
- l'ouverture échoue (réseau, 404 ou 5xx avant le premier événement) ;
- aucun événement n'arrive pendant 20 s ;
- le flux se coupe sans `answer` ni `error`.

Une réponse 401 ou 422 n'est **pas** rejouée.

### Composants

| Composant | Statut | Rôle |
|---|---|---|
| `app/globals.css` | modifié | nouveaux jetons (sombre par défaut, clair équivalent), trame, `@keyframes pulse` et `blink` |
| `app/layout.tsx` | modifié | ajout de JetBrains Mono (`next/font/google`, `--font-mono`) ; l'amorçage passe au sombre par défaut si rien n'est choisi |
| `components/Logo.tsx` | **nouveau** (remplace `Monogram.tsx`) | SVG : carré `--pill`, C ouvert, point `--accent` |
| `app/login/page.tsx`, `login.module.css` | refaits | deux colonnes, titre 64 px |
| `app/login/LoginForm.tsx` | restylé | logique inchangée |
| `app/login/DemoAgents.tsx` | **nouveau** (client) | trace de démo rejouée en boucle dans `FlowGraph` (disposition `top`) et `RunTimeline` ; mouvement réduit : état final |
| `components/Workspace.tsx` | modifié | coquille 3 colonnes, rail (Portefeuille, Demandes, Récent), en-tête, état d'exécution (étapes reçues), branchement de `lib/ask.ts` ; la mise en évidence des notes, le tiroir, le redimensionnement et N sont conservés |
| `components/CommandPalette.tsx` | **nouveau** | `<dialog>`, filtre, listbox au clavier |
| `components/PortfolioTiles.tsx` | **nouveau** | trois tuiles, squelettes, état « Indisponible » |
| `components/Sparkline.tsx` | **nouveau** | polyligne SVG, point du mois courant, `aria-hidden` (valeur en texte à côté) |
| `components/RunTimeline.tsx` | **nouveau** | frise compacte, états, durées |
| `components/RunDetail.tsx` | **nouveau** | panneau `<dialog>` : graphe, cascade, détail de l'étape |
| `components/FlowGraph.tsx` | **nouveau** | SVG des 5 nœuds, flèches avec ×n, crochet « exécutées l'une après l'autre » |
| `components/DecisionCard.tsx` | **nouveau** | badge, PD 40 px, écart, jauge avec seuil |
| `components/ShapWaterfall.tsx` | **nouveau** | cascade en log-odds, axe étiqueté, tableau masqué |
| `components/Answer.tsx` | modifié | chiffres en mono accent, nouvelles pastilles |
| `components/Notes.tsx` | modifié | carte de rayon 12, note active, lien « Étape n », replis |
| `components/ThemeToggle.tsx`, `Account.tsx` | restylés | logique inchangée |
| `lib/ask.ts` | **nouveau** | lecteur SSE, repli sur `/api/ask`, `AbortController` |
| `lib/types.ts` | modifié | `TraceStep`, `note.step`, `note.data`, `Portfolio` |
| `components/workspace.module.css` | réécrit | nouvelle grille et nouveaux composants |

### Dépendances

**Aucune nouvelle dépendance.**
- `motion` (déjà là) pour les entrées, le panneau et les pulsations.
- `lucide-react` (déjà là) pour les icônes d'agents et d'états.
- `next/font/google` pour JetBrains Mono.

**Graphe : SVG fait main**, plutôt qu'une bibliothèque (React Flow pèse ≈ 45 ko gzip, d3-dag
≈ 15 ko).
- Il y a cinq nœuds connus d'avance et une disposition fixe : un placement automatique,
  du zoom ou du glisser n'apporteraient rien.
- Le rendu est entièrement contrôlé (jetons, focus, mouvement réduit) sans surcharger les styles
  d'une bibliothèque.
- Le coût est d'environ 150 lignes, sans poids ajouté au paquet.

Je n'en ajouterais une que si le nombre d'agents devenait variable et grand, ce qui n'est pas le
cas.

Les mini-courbes, la jauge, la cascade et les densités sont aussi en SVG simple, sans
bibliothèque de graphiques. Seuls les graphiques de l'agent visualisation utilisent Plotly.

### Vérifications prévues

- `npm run lint`, `npm run build` (la route `/` doit rester ◐) ; `pytest`, `ruff`, `mypy`.
- Captures Playwright à 1440, 1280 et 390 px :
  - connexion ;
  - accueil ;
  - attente avec la frise animée (flux SSE simulé) ;
  - réponse complète ;
  - déroulé détaillé ;
  - erreur.
- Contrastes recalculés pour chaque paire, dans les deux thèmes, avec le mouvement réduit.
- Un commit par étape Python, puis le front, sur `design/refonte-ui`, **sans pousser**.
