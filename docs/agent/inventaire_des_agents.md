# Inventaire des agents : ce qui existe, ce qui manque

> Écrit le 2026-12-16 à partir du code de `src/bnpl_credit_risk/agent/`.
> Le pourquoi de chaque choix est dans [README.md](README.md) et [decisions.md](decisions.md).
>
> **Statut** : les deux agents proposés plus bas sont **construits** (décision D38) :
> `agent/monitoring_agent.py` et `agent/compliance_agent.py`. Ce qui a changé par
> rapport à la proposition est dit dans « Ce qui a été construit », en fin de page.

## En bref

Le projet compte **5 agents** : un orchestrateur et quatre spécialistes. Tous
tournent sur Claude Haiku 5.5, avec la boucle d'outils maison de `agent/llm.py`.
Ils savent **explorer**, **expliquer**, **décider** et **dessiner**.

Aucun ne sait dire **si ce qui a été fait a marché** : le modèle est-il toujours
bon, la campagne de relance a-t-elle réduit les impayés, le modèle traite-t-il
tous les groupes de la même façon ? Le code qui calcule tout cela existe déjà,
mais aucun agent n'y donne accès. Les deux agents proposés plus bas comblent ce manque.

## Les 5 agents actuels

| Agent | Fichier | Ce qu'on lui demande | Outils |
|---|---|---|---|
| **Orchestrateur** | `orchestrator.py` | Toute question de l'analyste : il la découpe, délègue aux spécialistes, rédige la réponse | `ask_sql_agent`, `ask_explain_agent`, `ask_decision_agent`, `ask_viz_agent` |
| **SQL** | `sql_agent.py` | « Combien de demandes en novembre par pays ? » | `list_tables`, `describe_table`, `run_select` |
| **Explicabilité** | `explain_agent.py` | « Pourquoi la demande 106 est-elle à risque ? » | `explain_application`, `global_drivers` |
| **Décision** | `decision_agent.py` | « Faut-il accorder ? Que gagne-t-on à relancer ces clients ? » | `score_application`, `segment_analysis`, `simulate_campaign`, `propose_action` |
| **Visualisation** | `viz_agent.py` | « Montre-moi la distribution des PD » | `list_results`, `plot`, `make_chart` |

À noter :

- `prompts/risk_analyst.md` n'est pas un agent. Ce sont les règles communes à
  tous : chiffres tirés des outils uniquement, aucun calcul fait par le modèle,
  aucune action exécutée.
- `figures.py`, `audit.py`, `steps.py` et `tools.py` sont l'outillage partagé :
  contrôle des chiffres, journal d'audit, étapes affichées, interface des outils.
- Le serveur de l'interface (`web_backend/`) n'est pas un agent : il transmet la
  question à l'orchestrateur.

### Le parcours couvert aujourd'hui

```text
explorer (SQL) → expliquer (explicabilité) → décider (décision) → montrer (visualisation)
                                                    │
                                          brouillon de campagne
                                                    │
                                      validé par un humain (make campaign-approve)
                                                    │
                                                    ✗  personne ne regarde le résultat
```

La boucle s'arrête à la validation. Pour savoir si une campagne a marché ou si
le modèle dérive, il faut lancer `make campaign-measure` ou `make db-monitor`
puis lire un notebook. L'analyste ne peut pas poser la question dans Radar crédit.

## Ce qui manque : deux agents

### 1. Agent surveillance (à faire en premier)

**La question qu'il couvre** : « Le modèle est-il toujours fiable ? » et
« La relance d'octobre a-t-elle marché ? »

**Pourquoi c'est le plus intéressant** : il ferme la boucle. L'agent décision
propose des campagnes, mais personne ne peut ensuite demander si elles ont
fonctionné. Sans lui, la plateforme recommande sans jamais apprendre de ses
recommandations, alors que c'est la première piste de
[pistes-de-maturite.md](pistes-de-maturite.md#1-boucle-de-feedback-et-surveillance-du-modèle).

**Ce qui existe déjà et qu'il réutiliserait** :

| Besoin | Déjà dans le code |
|---|---|
| Santé du modèle par cohorte (ROC-AUC, KS, calibration, perte prévue vs réalisée) | `data_platform/monitoring.py`, table `monitoring_report` |
| Dérive des variables (PSI) et alertes | `data/drift.py`, seuils dans `configs/data.yaml` |
| Effet d'une campagne, groupe ciblé contre groupe témoin | `data_platform/campaigns.py` → `measure_campaign` |
| Liste des campagnes et leur statut | `campaigns.py` → `list_campaigns` |
| Lecture guidée du rapport | `notebooks/agents/monitoring/01_model_monitoring.ipynb` |

**Outils proposés** :

- `model_health(as_of?)` : les cohortes mesurées, leurs métriques et les alertes
  levées, avec la version du modèle ;
- `feature_drift(cohort?)` : le PSI de chaque variable et celles qui dépassent le seuil ;
- `campaign_results(campaign_id)` : impayés du groupe relancé contre ceux du
  groupe témoin, l'écart et son intervalle, ou « pas encore mesurable » si les
  prêts ne sont pas échus.

**Garde-fous** : lecture seule. Une alerte demande une revue humaine et ne
déclenche jamais de réentraînement (décision D22). Une cohorte dont les prêts ne sont
pas tous échus n'est pas jugée, et l'agent doit le dire.

**Travail à prévoir** : le rôle `agent_readonly` ne lit que 4 vues (D18). Il
faut une migration qui ajoute une vue en lecture seule sur `monitoring_report`
et une sur les campagnes (`campaign`, `campaign_target`). Il faut aussi
`agent/monitoring_agent.py`, `prompts/monitoring_agent.md`, un outil
`ask_monitoring_agent` dans l'orchestrateur et quelques questions d'évaluation
dans `tests/agent/`.

### 2. Agent conformité

**La question qu'il couvre** : « Le modèle traite-t-il les moins de 25 ans
comme les autres ? », « Rédige les motifs de refus de la demande 212 »,
« Qui a consulté ce dossier et qu'a répondu l'agent ? »

**Pourquoi** : un modèle de crédit est un système à haut risque au sens de
l'AI Act. Le projet a déjà la model card, l'audit d'équité et le journal
d'audit, mais seulement sous forme de documents ou de commandes. Le responsable
conformité ou l'analyste ne peut pas les interroger. La section 4 de
[pistes-de-maturite.md](pistes-de-maturite.md#4-conformité--ai-act-et-rgpd)
liste aussi les motifs de refus comme un manque.

**Ce qui existe déjà** :

| Besoin | Déjà dans le code |
|---|---|
| Taux d'acceptation et d'erreur par groupe, écarts | `evaluation/fairness.py` → `fairness_table`, `fairness_gaps` |
| Fiche du modèle publié | `evaluation/model_card.py`, `docs/model_card.md` |
| Raisons d'un score, confirmées par deux méthodes | `explain_application` de l'agent explicabilité |
| Trace de chaque question, outil, SQL et version du modèle | table `audit_log` |

**Outils proposés** :

- `fairness_audit(group="age_band" | "country")` : taux par groupe et écarts,
  sur les prêts dont l'issue est connue ;
- `refusal_reasons(application_id)` : 3 ou 4 motifs en phrases, tirés des
  contributions SHAP. Seuls les leviers légitimes sont formulés comme des
  conseils (montant, nombre d'échéances), jamais l'âge ni le pays ;
- `audit_trail(application_id)` : qui a demandé quoi sur ce dossier, quand, et
  avec quelle version du modèle.

**Garde-fous** : `audit_trail` est réservé à un rôle habilité, car le journal
contient le nom des analystes. Les motifs de refus sont un **brouillon** qu'un
humain envoie, comme les campagnes.

**Travail à prévoir** : une vue sur les prédictions échues avec la tranche
d'âge et le pays (pas l'âge exact), une vue sur `audit_log` limitée au rôle
habilité, puis le même ensemble fichier, prompt, outil d'orchestrateur et
évaluation que pour l'agent surveillance.

## Ce qu'il ne faut pas ajouter

- **Un agent vérificateur** qui relirait les réponses : `figures.py` contrôle
  déjà que chaque chiffre vient d'un outil, et le fait sans appel au modèle.
- **Un agent qualité des données** : les contrôles (`data/validation.py`,
  `data/quality.py`) tournent au chargement. Un analyste n'a pas de question à
  leur poser au quotidien.
- **Un agent qui agit** (approuver, contacter un client) : contraire au principe
  du projet, selon lequel l'agent recommande et un humain décide.

## Ordre conseillé

1. **Agent surveillance** : la boucle de feedback est le manque le plus
   visible, et tout son calcul existe déjà.
2. **Agent conformité** : il réutilise l'explicabilité et l'équité. Il demande
   plus de travail sur les droits d'accès.

## Ce qui a été construit (D38)

| Agent | Outils | Lit | Ne fait pas |
|---|---|---|---|
| **Surveillance** (`monitoring_agent`) | `model_health`, `feature_drift`, `campaign_results` | `v_monitoring_report`, `v_campaign`, `v_campaign_outcomes` (migration 0006), rôle `agent_readonly` | simuler une relance avant l'envoi (agent décision) ; décider d'un réentraînement |
| **Conformité** (`compliance_agent`) | `fairness_audit`, `audit_trail` | `v_matured_predictions` + `v_application_features` ; `audit_log` par une requête fixe | expliquer un score, donc les motifs d'un refus (agent explicabilité) ; la santé du modèle mois par mois (agent surveillance) |

Écarts avec la proposition :

- **Pas d'outil `refusal_reasons`** : les motifs d'un refus sont les raisons d'un
  score, et c'est le métier de l'agent explicabilité. Les ajouter à la conformité
  aurait donné deux agents qui expliquent la même demande.
- **Le journal d'audit n'est pas ouvert au rôle `agent_readonly`** : il contient le
  nom des analystes, et l'agent SQL pourrait le lire par du SQL dynamique.
  `audit_trail` le lit par une requête fixe, où le modèle n'écrit aucun SQL.
  Tout analyste connecté peut encore poser la question : à restreindre à un rôle
  conformité quand l'application aura des rôles.
- **L'agent SQL refuse les vues de surveillance**, pour qu'une seule source
  réponde à « la campagne a-t-elle marché ? ».
- `make campaign-measure` lit les mêmes vues que l'agent : la commande et
  l'agent donnent le même chiffre.
