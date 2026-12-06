# MAMA-AI documentation

The full research documents live in the **MAMA-AI Research Dossier** (Claude Docs), one tab each; every tab exports to Word, PDF or Markdown from the doc's Export menu:

1. Research proposal
2. Dataset report
3. Technical design (architecture, AI, frontend, backend, security, deployment, ERD, schema, DFD, UML)
4. Implementation roadmap (phases 1-8)
5. KASH paper draft
6. KEMRI pathway (conversion to a clinical study)

This folder holds what belongs next to the code:

* `diagrams/*.mmd` — Mermaid sources: system and AI architecture, simulation workflow, referral state machine, use cases, ERD, data flow, sequence and class diagrams. Render with `npx @mermaid-js/mermaid-cli -i file.mmd -o file.svg` or any Mermaid viewer.
* `api.md` — REST endpoint reference (the live OpenAPI is at `/docs`).
* `synthetic_results.md` — the latest synthetic experiment summary (pipeline verification only).
* `developer_guide.md` — setup, environment variables, tests, extension points.
* `user_guide.md` — how each pilot role uses the system.
* `../deployment/VERCEL.md` — hosting the web app on Vercel.
* `../deployment/CLOUD.md` + `../deployment/cost_model.py` — AWS, Azure and on-premise designs, cost scenarios, scalability.
