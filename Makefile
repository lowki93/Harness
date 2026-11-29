BUN ?= bun
COMPOSE ?= docker compose
API_ENV := apps/api/.env

.DEFAULT_GOAL := help

.PHONY: help setup check-tools install env db-up db-down db-reset migrate generate dev build test typecheck verify

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  %-12s %s\n", $$1, $$2}'

setup: check-tools ## Install deps, create .env, start Postgres, run migrations
	@$(MAKE) install
	@$(MAKE) env
	@$(MAKE) db-up
	@$(MAKE) migrate

check-tools:
	@command -v $(firstword $(BUN)) >/dev/null 2>&1 || { echo "bun is required but was not found (https://bun.sh)"; exit 1; }
	@command -v docker >/dev/null 2>&1 || { echo "docker is required but was not found (https://docs.docker.com/get-docker/)"; exit 1; }

install: ## Install workspace dependencies
	$(BUN) install

env: ## Create apps/api/.env from .env.example if missing
	@if [ -f $(API_ENV) ]; then \
		echo "$(API_ENV) already exists, left unchanged"; \
	else \
		cp apps/api/.env.example $(API_ENV); \
		echo "Created $(API_ENV) from apps/api/.env.example"; \
	fi

db-up: ## Start local Postgres and wait until healthy
	$(COMPOSE) up -d --wait

db-down: ## Stop local Postgres (keeps data)
	$(COMPOSE) down

db-reset: ## DELETES local database data, then restart Postgres and migrate
	$(COMPOSE) down -v
	@$(MAKE) db-up
	@$(MAKE) migrate

migrate: env ## Run API database migrations
	$(BUN) run --filter @harness/api migrate

generate: ## Regenerate OpenAPI spec and web client
	$(BUN) run generate

dev: ## Run API and web in dev mode
	$(BUN) run dev

build: ## Typecheck, then build the web app
	$(BUN) run typecheck
	$(BUN) run --filter @harness/web build

test: ## Run all tests
	$(BUN) run test

typecheck: ## Typecheck all workspaces
	$(BUN) run typecheck

verify: ## Full CI gate (frozen install, typecheck, test, generate, diff)
	$(BUN) run verify
