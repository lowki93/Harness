# 0006 - bun workspaces, runtime and test runner

**Status:** Accepted
**Date:** 2026-11-27

## Context

The monorepo needs a JS package manager and workspace tool for its JS packages (decision D19).

## Decision

bun workspaces. bun is also the API runtime (locally; staging runs on Cloudflare Workers) and test runner. Root `bun run dev` starts API and web.

## Rationale

bun is already installed and required by agentic.

## Alternatives Considered

- pnpm: rejected, not installed.
- Turborepo: rejected, overkill for two JS packages.

## Consequences

- One tool for install, run and test on the JS side.
- The API depends on bun as its local runtime; staging runs it on Cloudflare Workers.

## History

| Date | Change |
|---|---|
| 2026-11-27 | Created |
| 2026-12-05 | Bun is no longer the only API runtime: staging runs on Cloudflare Workers, see [0027](0027-staging-on-cloudflare-workers.md) |
