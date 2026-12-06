.PHONY: test test-ai test-backend test-int test-web e2e web web-dev train up down local
test: test-ai test-backend test-int test-web
test-ai: ; cd ai_models && python -m pytest -q
test-backend: ; cd backend && python -m pytest -q
test-int: ; python -m pytest -q tests
test-web: ; cd web && npm run typecheck && npm test
e2e: ; cd web && npm run build && npx playwright test
web: ; cd web && npm run build
web-dev: ; cd web && npm run dev
train: ; deployment/scripts/train_synthetic.sh
up: ; deployment/scripts/deploy.sh
down: ; docker compose down
local: ; deployment/scripts/run_local.sh
