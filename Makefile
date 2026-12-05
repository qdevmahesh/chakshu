.DEFAULT_GOAL := help

BINARY_NAME := chakshu
CGO_ENABLED ?= 0

.PHONY: help
help: ## Show this help message
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-18s\033[0m %s\n", $$1, $$2}'

.PHONY: all
all: fmt-check vet test web-build build ## Run format check, vet, tests, web build, and binary build

.PHONY: build
build: ## Build pure-Go CLI binary
	CGO_ENABLED=$(CGO_ENABLED) go build -ldflags="-s -w" -o $(BINARY_NAME) ./cmd/chakshu

.PHONY: test
test: ## Run all unit tests with race detection
	go test -race -count=1 ./...

.PHONY: test-cover
test-cover: ## Run unit tests with package coverage summary
	go test -cover ./...

.PHONY: vet
vet: ## Run go vet static analysis
	go vet ./...

.PHONY: fmt
fmt: ## Format Go source files using gofmt
	gofmt -w .

.PHONY: fmt-check
fmt-check: ## Check for unformatted Go files
	@test -z "$$(gofmt -l .)" || (echo "Unformatted files found:" && gofmt -l . && exit 1)

.PHONY: web-install
web-install: ## Install web dashboard npm dependencies
	cd web && npm install

.PHONY: web-types
web-types: ## Check TypeScript types for web dashboard
	cd web && npx tsc --noEmit

.PHONY: web-build
web-build: web-types ## Compile static Next.js production build and copy to internal/ui/dist
	cd web && npm run build

.PHONY: web-dev
web-dev: ## Run Next.js hot-reloading development server
	cd web && npm run dev

.PHONY: audit
audit: build ## Run security audit on local transcripts
	./$(BINARY_NAME) audit

.PHONY: hooks
hooks: ## Configure git to use project pre-commit hooks
	git config core.hooksPath .githooks
	chmod +x .githooks/*
	@echo "Git hooks configured successfully."

.PHONY: docs-check
docs-check: ## Verify documentation matches CLI, env vars, API routes, and links
	python3 scripts/check-docs.py

.PHONY: docs
docs: docs-check ## Build the GitHub Pages documentation site
	python3 -m mkdocs build -f docs-site/mkdocs.yml --strict

.PHONY: docs-serve
docs-serve: ## Serve the documentation site locally on http://127.0.0.1:8000
	python3 -m mkdocs serve -f docs-site/mkdocs.yml --dev-addr 127.0.0.1:8000

.PHONY: clean
clean: ## Remove compiled binaries and temporary test artifacts
	rm -f $(BINARY_NAME) $(BINARY_NAME)-*
	rm -rf bin/ docs-site/site/
