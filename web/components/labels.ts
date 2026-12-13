// French names for what the backend returns in English identifiers.
export const AGENTS: Record<string, string> = {
  orchestrator: "Orchestrateur",
  sql_agent: "Agent SQL",
  explain_agent: "Agent explicabilité",
  decision_agent: "Agent décision",
  make_chart: "Graphiques",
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
  make_chart: "Graphique",
};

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
      "Analyse les clients 120 à 340 et dis-moi ce qu’on gagne à les relancer, à 2 $ par contact, avec l’uplift estimé par le modèle.",
    hint: "Gain attendu d’une relance, avec groupe témoin",
  },
];
