"""Recorded demo of the README's three scenarios, through the web backend the front-end calls.

Signs in as a throwaway demo user, asks each question over HTTP (FastAPI's TestClient,
real database, Claude API) and writes what the workspace shows to docs/agent/demo_web.md.
Run: `make web-demo` (costs a few cents).
"""

import sys
import tempfile
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from bnpl_credit_risk.settings import get_settings, project_root
from bnpl_credit_risk.web_backend.app import create_web_app
from bnpl_credit_risk.web_backend.auth import add_user

SCENARIOS = (
    "Donne-moi les informations du client amelia.walker.00102@example.com.",
    "Est-ce que la demande 106 est à risque, avec quelle probabilité, et pourquoi ?",
    "Analyse les clients 120 à 340 et dis-moi ce qu'on gagne à les relancer, "
    "à 2 $ par contact, avec l'uplift estimé par le modèle.",
)
USER, PASSWORD = "demo", "demo-password-web"


def main() -> int:
    scratch = Path(tempfile.mkdtemp())
    add_user(scratch / "users", USER, PASSWORD)
    settings = get_settings().model_copy(
        update={
            "app_users_file": str(scratch / "users"),
            "web_secret_file": str(scratch / "secret"),
        }
    )
    http = TestClient(create_web_app(settings))
    token = http.post("/api/session", json={"name": USER, "password": PASSWORD}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    lines = [
        "# Démo : les trois scénarios du README dans l'interface web",
        "",
        f"Enregistrée le {date.today():%Y-%m-%d} par `make web-demo` : le backend que "
        f"l'interface Next.js appelle, connecté en tant que `{USER}`, base réelle, Claude Haiku. "
        "Les chiffres sourcés portent leur numéro de note entre crochets.",
    ]
    failed = 0
    for number, question in enumerate(SCENARIOS, 1):
        response = http.post("/api/ask", json={"question": question}, headers=headers)
        lines += ["", f"## Scénario {number}", "", f"**Question** : {question}", ""]
        if response.status_code != 200:
            failed += 1
            lines += [f"**Erreur** ({response.status_code}) : {response.json().get('detail')}"]
            continue
        turn = response.json()
        lines += ["**Réponse**", "", turn["answer"], ""]
        lines += [
            "**Contrôle des chiffres** : "
            + (
                "chiffres sans source : " + ", ".join(turn["unsupported"])
                if turn["unsupported"]
                else "chaque chiffre vient d'un résultat d'outil."
            ),
            "",
            "**Sources et notes**",
            "",
        ]
        for n in turn["notes"]:
            where = f"source `{n['source']}`" if n["source"] else f"erreur : {n['error']}"
            version = f", modèle {n['model_version']}" if n["model_version"] else ""
            lines.append(f"{n['number']}. `{n['agent']}` · `{n['tool']}` : {where}{version}")
            if n["sql"]:
                lines += [
                    "",
                    "   ```sql",
                    *(f"   {row}" for row in n["sql"].splitlines()),
                    "   ```",
                ]
            if n["chart"]:
                lines.append(f"   - graphique : `{n['chart'].rsplit('/', 1)[-1]}`")
        if turn["cost_usd"] is not None:
            lines += ["", f"Coût : {turn['cost_usd']:.4f} $"]

    out = project_root() / "docs" / "agent" / "demo_web.md"
    out.write_text("\n".join(lines) + "\n")
    print(f"{len(SCENARIOS) - failed}/{len(SCENARIOS)} scenarios answered, written to {out}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
