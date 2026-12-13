# DESIGN.md — Copilote crédit

Statut : **direction A « Registre » retenue** (2026-12-13), avec quatre ajustements repris ou
demandés : touche N pour replier ou déplier les Sources, colonne Sources redimensionnable
(300–420 px) à partir de 1440 px, thème sombre dessiné pour lui-même avec bouton de bascule
(le système décide par défaut), monogramme de marque. La direction B est gardée en annexe
pour mémoire.

## Ce que l'interface doit faire

Un analyste crédit pose une question ; la réponse arrive avec des chiffres sourcés.
Le travail de l'interface : rendre chaque chiffre **vérifiable en un geste** (survol → sa note),
laisser la réponse respirer, et ne jamais faire passer un chiffre non sourcé pour un chiffre sûr.

## Direction A — « Registre »

Intention : un registre de crédit moderne. Papier froid, encre de Prusse, une seule couleur
de vérification (vert régulateur) réservée aux numéros de note. La rigueur d'un rapport
annuel, la vitesse d'un outil. Le seul élément remarquable : **la pastille de note**, qui relie
un chiffre à sa source ; tout le reste se tait.

### Couleurs

| Rôle | Clair | Sombre | Usage |
|---|---|---|---|
| `--bg` | `#F5F7F8` | `#0F151D` | fond de l'application |
| `--surface` | `#FFFFFF` | `#151D27` | colonne réponse, champs |
| `--surface-2` | `#EEF1F3` | `#1B2430` | colonne Sources, survols |
| `--line` | `#D8DEE4` | `#2A3543` | filets, bordures |
| `--text` | `#15202E` | `#E4E9EF` | texte |
| `--text-2` | `#566172` | `#9BA6B5` | texte secondaire (≥ 5,5:1 sur `--surface`) |
| `--ink` | `#1B3A66` | `#8DB0E6` | actions, titre, sélection du rail |
| `--on-ink` | `#FFFFFF` | `#0F151D` | texte sur `--ink` |
| `--note` | `#0B6B60` | `#55C2B1` | pastilles de note, chiffre actif |
| `--note-wash` | `#E2F1EE` | `#16332F` | fond du chiffre et de la note actifs |
| `--alarm` | `#B42318` | `#F2786D` | chiffre sans source, erreurs |
| `--alarm-wash` | `#FCEBE9` | `#3A1C1A` | |
| `--sim` | `#8A5A00` | `#E2B45C` | valeur simulée ou hypothèse |
| `--sim-wash` | `#FBF1DC` | `#342813` | |

Règles : `--note` ne sert **qu'**aux notes ; `--alarm` qu'aux chiffres sans source et aux
erreurs ; aucune autre couleur d'accent. Pas de dégradé, pas de transparence décorative.

### Typographie

- **Titres** : Source Serif 4 (opsz), 600. Seulement la question posée et le titre de connexion.
- **Texte et chiffres** : Public Sans, 400 / 500 / 600, `font-variant-numeric: tabular-nums lining-nums`.
- **Code et SQL** : la police monospace du système, jamais pour des étiquettes.

| Pas | Taille / interligne | Usage |
|---|---|---|
| `--t-xs` | 12 / 16 | légendes de tableau |
| `--t-sm` | 13 / 20 | notes, rail, métadonnées |
| `--t-md` | 15 / 24 | texte de la réponse (65–75 caractères par ligne) |
| `--t-lg` | 17 / 26 | titres internes de la réponse |
| `--t-xl` | 24 / 32 | question (serif) |
| `--t-2xl` | 32 / 38 | titre de connexion (serif) |

Règles : phrases en casse normale, **aucune étiquette en majuscules espacées** ; la hiérarchie
passe par la taille, la graisse et la serif. Titres en `text-wrap: balance`. Apostrophe ’, points
de suspension …, espaces insécables avant `: ; ? !` et entre un nombre et son unité.

### Espacement, rayons, ombres

- Échelle (px) : 2, 4, 8, 12, 16, 24, 32, 48, 64. Rien en dehors.
- Rayons : 3 (pastilles, chiffres), 6 (boutons, champs), 10 (zone de question, tiroirs).
- Ombres : aucune sur la page. Deux niveaux seulement, pour ce qui flotte :
  - `--shadow-1` : `0 1px 2px rgb(21 32 46 / .06)` (zone de question) ;
  - `--shadow-2` : `0 12px 32px rgb(21 32 46 / .14)` (tiroir Sources, menus).
  En sombre, l'élévation passe par `--surface-2` et la ligne, pas par l'ombre.

### Mise en page et largeurs

```
≥ 1440 px
┌──────────┬───────────────────────────────────┬──────────────────┐
│ rail 240 │ réponse (max 720 de texte)        │ Sources 380      │
│          │ question en serif                 │ ① Agent SQL      │
│          │ texte… 0,587 ①  …                 │ ② Agent décision │
│          │ [ zone de question, collée en bas ]│                  │
└──────────┴───────────────────────────────────┴──────────────────┘

1280–1439 px                                     < 1280 px (tablette)
┌──┬───────────────────────────┬──────────┐      ┌───────────────────────────┐
│≡ │ réponse                   │ Sources  │      │ ≡  Copilote   Sources (4) │
│64│                           │ 320      │      │ réponse                   │
│  │                           │ (repli-  │      │                           │
│  │                           │  able ⟷) │      │ [ zone de question ]      │
└──┴───────────────────────────┴──────────┘      └───────────────────────────┘
```

- **Rail** : 240 px ; replié en 64 px (icônes + infobulles) sous 1440 px, ou à la demande.
  Le choix est mémorisé (localStorage).
- **Sources** : 380 px par défaut, **redimensionnable de 300 à 420 px** à partir de 1440 px
  (poignée à la souris, ou flèches, Début et Fin au clavier) ; 320 px de 1280 à 1439 px ;
  repliable en une **bande de pastilles** de 44 px (les numéros seuls, cliquables), par le
  bouton ou la **touche N** (hors saisie). Sous 1280 px : tiroir à droite, ouvert par
  « Sources (n) », par un clic sur une pastille ou par N ; Échap le ferme.
- Ces choix (rail, Sources, largeur) sont mémorisés dans le navigateur et posés sur `<html>`
  avant le premier affichage : rien ne saute au chargement.
- **Téléphone** (< 768 px) : le rail devient une barre en haut (marque, nouvelle question,
  thème, déconnexion).
- La réponse est toujours la colonne prioritaire : elle ne descend jamais sous 560 px.
- Alignement : tout à gauche, chiffres des tableaux à droite.

### Le chiffre sourcé (élément signature)

- Le chiffre garde la couleur du texte, en 600, souligné d'un filet `--note` à 40 % d'opacité.
- Il est suivi d'une **pastille** : numéro en `--t-xs` 600, fond `--note-wash`, texte `--note`,
  rayon 3, hauteur 16.
- Survol ou focus du chiffre → le chiffre et sa note passent en `--note-wash`, et la pastille de
  la note s'inverse (`--note` plein, texte `--on-ink`). C'est vrai dans l'autre sens : survoler ou
  focaliser une note éclaire tous ses chiffres dans la réponse.
- Clic → la note défile dans la vue (ou le tiroir s'ouvre sous 1280 px).
- Un chiffre sans source : `--alarm` sur `--alarm-wash`, filet plein, icône triangle ; il reste
  marqué même après « J’ai vu ».
- Un chiffre simulé hérite de la pastille, et sa note porte le bandeau `--sim`.

### Mouvement (Motion)

- 150 ms pour les survols et le surlignage, 200 ms pour l'apparition de la réponse
  (opacité + 4 px), 220 ms pour le rail et le tiroir (largeur ou `x`). Courbe
  `cubic-bezier(.2, .8, .2, 1)`.
- Un seul moment orchestré : l'arrivée de la réponse (texte, puis notes 60 ms après).
- Aucun mouvement en attente, sauf l'indicateur de chargement.
- `prefers-reduced-motion` : plus de déplacement ni de défilement animé, fondus de 0 ms.

### États

- **Vide** : la question « Que voulez-vous vérifier ? » en serif, trois exemples en liste
  (intitulé + question complète). Un clic **remplit** la zone de question et y met le focus ;
  c'est le même geste dans le rail.
- **Chargement** : la question s'affiche en haut, puis un squelette de 5 lignes de texte et
  3 notes ; une ligne d'état discrète « Les agents travaillent depuis 14 s ». Seule cette ligne est
  annoncée aux lecteurs d'écran (toutes les 10 s), pas la réponse entière.
- **Erreur** : un bloc titré (« Le service des agents ne répond pas »), la cause en une phrase,
  l'action suivante et un bouton « Réessayer » qui renvoie la même question.
- **Réponse sans source** : bandeau `--alarm` titré, liste des chiffres, bouton « J’ai vu ».

### Accessibilité

- Contrastes AA vérifiés pour chaque paire du tableau, dans les deux thèmes.
- Focus : anneau 2 px `--ink` + décalage 2 px, sur tout élément interactif, champ de question
  compris.
- Lien « Aller à la réponse » en tête de page ; repères `nav`, `main`, `aside`.
- Tout ce qui se survole se focalise aussi (chiffres et notes) ; Échap ferme le tiroir.
- Thème : suit le système (`prefers-color-scheme`) tant que l'analyste n'a pas choisi ; le
  bouton de bascule (rail, page de connexion) mémorise son choix. `color-scheme` et
  `theme-color` suivent.

### Marque

Monogramme 28 × 28 (`components/Monogram.tsx`) : un carré bleu de Prusse aux coins de 7, un C
tracé en blanc, et une petite pastille `--note` en haut à droite, l'appel de note qui ferme le C.
Les couleurs passent par les variables : le monogramme suit le thème.

### Implémentation

- Survol et focus : un seul gestionnaire sur la coquille pose `data-active-note` ; une règle CSS
  par numéro éclaire tout élément `data-note` correspondant. La réponse n'est jamais
  re-rendue au survol.
- La pastille change de couleur sans transition : un fondu croisé du fond et du texte la rend
  illisible à mi-chemin.
- Le nom de l'analyste est lu côté serveur (`components/Account.tsx`, derrière `<Suspense>`) :
  la coquille de `/` est pré-rendue, seul le nom arrive en flux.

---

## Annexe — Direction B « Console »

Intention : un terminal de risque modernisé, sombre d'abord, très dense, pour qui garde
l'outil ouvert toute la journée à côté d'autres écrans. Lignes plutôt que cartes, élévation
par la luminosité, un signal ambre pour les notes (clin d'œil aux terminaux de marché).

| Rôle | Sombre (principal) | Clair |
|---|---|---|
| fond | `#121820` | `#F3F5F7` |
| panneau | `#18202A` | `#FFFFFF` |
| ligne | `#27313F` | `#D9DEE5` |
| texte / secondaire | `#DCE3EC` / `#8F9BAC` | `#18202A` / `#5A6576` |
| notes (signal) | `#E8A33D` | `#9A5D05` |
| action | `#5B9BF0` | `#1F5FBF` |
| sans source | `#FF6B5E` | `#B42318` |
| simulé | `#6FC3B2` (souligné pointillé) | `#0E6F62` |

- Polices : IBM Plex Sans Condensed 600 (titres, en-têtes de colonnes, chiffres des tableaux)
  + IBM Plex Sans 400/500 (texte), chiffres tabulaires.
- Espacement serré : 2, 4, 6, 8, 12, 16, 24, 32 ; rayons 4 / 6 ; aucune ombre.
- Rail remplacé par une barre haute de 44 px (session, exemples en menu) : toute la largeur
  va à la réponse et aux Sources ; Sources redimensionnable 300–420 px, repliable (touche N).
- Mouvement : 120–180 ms, uniquement en réponse à une action ; chargement = barre fine
  indéterminée sous la barre haute.
