// French names for what the backend returns in English identifiers.
export const AGENTS: Record<string, string> = {
  orchestrator: "Orchestrateur",
  sql_agent: "Agent SQL",
  explain_agent: "Agent explicabilité",
  decision_agent: "Agent décision",
};

export const TOOLS: Record<string, string> = {
  list_tables: "Liste des vues",
  describe_table: "Description d'une vue",
  run_select: "Requête SQL",
  explain_application: "Explication d'une demande",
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
    hint: "Profil d'un client retrouvé par son e-mail",
  },
  {
    question: "Est-ce que la demande 106 est à risque, avec quelle probabilité, et pourquoi ?",
    hint: "Probabilité de défaut, raisons et contrefactuel",
  },
  {
    question:
      "Analyse les clients 120 à 340 et dis-moi ce qu'on gagne à les relancer, à 2 $ par contact, avec l'uplift estimé par le modèle.",
    hint: "Gain attendu d'une relance, avec groupe témoin",
  },
];
