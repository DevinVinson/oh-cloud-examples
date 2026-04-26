# Repository Memory

## Purpose
This repository is a small zero-dependency Node.js CLI that demonstrates common OpenHands Cloud REST API flows.

## Conventions
- Use built-in `fetch` from Node 18+ instead of external HTTP libraries unless a user explicitly asks for dependencies.
- Keep the project example-driven: small commands, clear console output, minimal setup.
- Treat the public V1 docs page as incomplete and verify behavior against the OpenHands source when needed.
- Treat `src/endpoint-catalog.js` and `rest-endpoints.json` as implementation-informed inventories, not guaranteed public API contracts.

## Local workflow
- Node 18+ is required.
- The CLI automatically loads `.env` from the repository root when present.
- `OPENHANDS_CLOUD_API_KEY` is the preferred bearer token variable; `OPENHANDS_API_KEY` is still supported.
- Explicit shell environment variables override `.env` values.
- Common commands:
  - `npm run help`
  - `npm run hello`
  - `npm run sandboxes`
  - `npm run conversation -- "Say hello from Node"`
  - `npm run live-smoke`
  - `node openhands-cloud-v1-live-smoke.mjs --dry-run`
  - `npm run endpoints`
  - `npm run compare-docs`
  - `npm run check`

## Authentication notes
- Main Cloud app-server auth uses `Authorization: Bearer <OPENHANDS_CLOUD_API_KEY>`.
- Some sandbox-scoped and secret-related endpoints also require `X-Session-API-Key`.
- `GET /api/v1/users/me?expose_secrets=true` requires a valid session API key tied to an active sandbox.

## API caveats
- The public V1 docs page covers only a subset of the routes used by the web app and SDK.
- `GET /api/v1/app-conversations/search` is the real list/search route for conversations.
- `GET /api/v1/app-conversations?ids=...` behaves like a batch-get endpoint, not the main list route.
- Entries labeled `enterprise-source-only` or `internal-or-webhook` should be treated cautiously.

## Validation
- `npm run check` validates JavaScript syntax.
- `npm run endpoints` prints the curated endpoint catalog.
- `npm run compare-docs` highlights source-discovered routes and doc mismatches.

## References
- Public V1 docs: `https://docs.openhands.dev/openhands/usage/api/v1`
- OpenHands CLI docs: `https://docs.openhands.dev/openhands/usage/run-openhands/cli-mode`
- OpenHands SDK docs: `https://docs.openhands.dev/sdk`
