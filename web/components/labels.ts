// French names for what the backend returns in English identifiers.
export const AGENTS: Record<string, string> = {
  orchestrator: "Orchestrateur",
  sql_agent: "Agent SQL",
  explain_agent: "Agent explicabilité",
  decision_agent: "Agent décision",
  viz_agent: "Agent visualisation",
  monitoring_agent: "Agent surveillance",
  compliance_agent: "Agent conformité",
};

// Figures are written the French way, in the mono face (class "num").
const decimal = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const signed = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3, signDisplay: "always" });
const seconds = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });
const dollars = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 });
const integer = new Intl.NumberFormat("fr-FR");

export const fmt = {
  pd: (x: number) => decimal.format(x),
  signed: (x: number) => signed.format(x),
  duration: (ms: number) => `${seconds.format(ms / 1000)} s`,
  percent: (x: number) => percent.format(x),
  cost: (x: number) => dollars.format(x),
  count: (x: number) => integer.format(x),
};

/** What a step of the trace is, in plain words. */
export function stepName(step: { agent: string; tool: string | null; turn: number }): string {
  const agent = AGENTS[step.agent] ?? step.agent;
  if (step.tool?.startsWith("ask_")) return `Délégation : ${agent}`;
  if (step.tool) return TOOLS[step.tool] ?? step.tool;
  return `${agent}, tour ${step.turn}`;
}

// Model features, as an analyst reads them.
export const FEATURES: Record<string, string> = {
  credit_score: "Score de crédit",
  purchase_amount: "Montant financé",
  debt_to_income_ratio: "Taux d’endettement",
  age: "Âge",
  employment_type: "Type d’emploi",
  monthly_income: "Revenu mensuel",
  bnpl_installments: "Nombre d’échéances",
  app_usage_frequency: "Usage de l’application",
  product_category: "Catégorie de produit",
  location: "Pays",
};
export const TOOLS: Record<string, string> = {
  list_tables: "Liste des vues",
  describe_table: "Description d’une vue",
  run_select: "Requête SQL",
  explain_application: "Explication d’une demande",
  global_drivers: "Facteurs de risque du portefeuille",
  score_application: "Score et action recommandée",
  segment_analysis: "Analyse par segment",
  simulate_campaign: "Simulation de relance",
  propose_action: "Brouillon de campagne",
  list_results: "Résultats disponibles",
  plot: "Graphique",
  make_chart: "Graphique métier",
  model_health: "Santé du modèle",
  feature_drift: "Dérive des variables",
  campaign_results: "Résultats de campagne",
  fairness_audit: "Audit d’équité",
  audit_trail: "Historique d’un dossier",
};

// The views the agents read, in plain words. A view not listed keeps its technical name.
export const VIEWS: Record<string, string> = {
  v_portfolio: "le portefeuille",
  v_application_features: "les caractéristiques des demandes",
  v_customer_masked: "les clients (anonymisés)",
  v_matured_predictions: "les prêts échus",
  v_monitoring_report: "le rapport de surveillance",
  v_campaign: "les campagnes",
  v_campaign_outcomes: "les résultats des campagnes",
};

/** Where a tool looked, from the views named in its source: « le portefeuille et les prêts échus ». */
export function places(source: string | null): string | null {
  const views = [...new Set(source?.match(/\bv_[a-z0-9_]+\b/gi)?.map((v) => v.toLowerCase()) ?? [])];
  if (views.length === 0) return null;
  const names = views.map((v) => VIEWS[v] ?? v);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
}

/** For notes made by the same tool in the same mission (same parent step), their rank:
 * « recherche 1 sur 2 ». A tool called once gets nothing. */
export function callRanks(notes: { number: number; tool: string; agent: string; step: string | null }[]) {
  const mission = (n: (typeof notes)[number]) => `${n.step ? n.step.split(".")[0] : n.agent}|${n.tool}`;
  const groups = new Map<string, number[]>();
  for (const n of notes) groups.set(mission(n), [...(groups.get(mission(n)) ?? []), n.number]);
  const ranks = new Map<number, { rank: number; total: number }>();
  for (const numbers of groups.values()) {
    if (numbers.length > 1) numbers.forEach((number, i) => ranks.set(number, { rank: i + 1, total: numbers.length }));
  }
  return ranks;
}

export const EXAMPLES = [
  {
    question: "Donne-moi les informations du client amelia.walker.00102@example.com.",
    hint: "Profil d’un client retrouvé par son e-mail",
  },
  {
    question: "Est-ce que la demande 106 est à risque, avec quelle probabilité, et pourquoi ?",
    hint: "Probabilité de défaut, raisons et contrefactuel",
  },
  {
    question:
      "Compare les demandes 55, 77, 79 et 161 : leur probabilité de défaut, leur classe de risque et ce qui les distingue, avec un graphique.",
    hint: "Comparaison de 4 demandes, avec graphique",
  },
  {
    question:
      "Sur les demandes 1 à 1088 du portefeuille, soit 100 demandes notées : combien sont à risque, combien pourrait-on toucher par une relance à 2 $ par contact, avec l’uplift estimé par le modèle, et combien gagnerait-on ? Ajoute un graphique.",
    hint: "Analyse de 100 demandes et gain d’une relance",
  },
  {
    question:
      "Le modèle est-il toujours fiable sur les prêts dont on connaît l’issue ? Y a-t-il des alertes ou des variables qui dérivent ?",
    hint: "Santé du modèle et dérive des variables",
  },
  {
    question:
      "Le modèle traite-t-il toutes les tranches d’âge de la même façon : taux d’acceptation et bons payeurs refusés ?",
    hint: "Audit d’équité par tranche d’âge",
  },
];
