# OpenHands Cloud REST API Node Examples

A small zero-dependency Node.js project that demonstrates how to talk to the OpenHands Cloud REST API from JavaScript.

## Why this project exists

The public V1 REST API page is currently very small:

- <https://docs.openhands.dev/openhands/usage/api/v1>

That page only calls out a few endpoints. To flesh out the example project, this repo was also informed by:

- OpenHands source: <https://github.com/OpenHands/OpenHands>
- OpenHands SDK examples: <https://github.com/OpenHands/software-agent-sdk>
- OpenHands SDK docs: <https://docs.openhands.dev/sdk>

This repo stays intentionally small. It includes:

- a safe hello-world flow
- a sandbox listing flow
- a conversation start flow
- a deeper lifecycle smoke test for connectivity debugging
- a curated endpoint inventory derived from source

## Requirements

- Node.js 18+
- An OpenHands Cloud API key

## Setup

```bash
cp .env.example .env
```

Then edit `.env` with your values. The examples automatically load `.env` from the repository root, so you do not need to `source` it before running the npm scripts.

If you prefer, you can still export variables manually in your shell. Explicit shell environment variables take precedence over `.env` values.

```bash
export OPENHANDS_BASE_URL=https://app.all-hands.dev
export OPENHANDS_CLOUD_API_KEY=your_api_key
```

`OPENHANDS_CLOUD_API_KEY` is the preferred variable name. `OPENHANDS_API_KEY` is also supported for backward compatibility.

The examples use built-in `fetch` and a tiny built-in `.env` loader, so there is no `npm install` step and no external dotenv dependency.

## Hello world example

This is the safest first request to run. It verifies that your token works and that the API is reachable.

```bash
npm run hello
```

What it does:

1. `GET /api/v1/users/me`
2. `GET /api/v1/sandbox-specs/search`
3. Prints a friendly summary and the raw user payload

## Sandbox example

```bash
npm run sandboxes
```

What it does:

- `GET /api/v1/sandboxes/search`

## Conversation example

```bash
npm run conversation -- "Say hello from the OpenHands Cloud REST API."
```

What it does:

1. `POST /api/v1/app-conversations`
2. Polls `GET /api/v1/app-conversations/start-tasks?ids=...`
3. Fetches conversation metadata with `GET /api/v1/app-conversations?ids=...`
4. Fetches loaded skills with `GET /api/v1/app-conversations/{conversation_id}/skills`
5. Fetches loaded hooks with `GET /api/v1/app-conversations/{conversation_id}/hooks`

Optional environment variables for this flow:

- `OPENHANDS_REPOSITORY=owner/repo`
- `OPENHANDS_BRANCH=main`
- `OPENHANDS_SANDBOX_ID=...`
- `OPENHANDS_SANDBOX_SPEC_ID=...`
- `OPENHANDS_LLM_MODEL=openhands/claude-sonnet-4-5-20250929`
- `OPENHANDS_FILE_PATH=/workspace/project/PLAN.md`

## Lifecycle smoke example

This example is meant for connectivity debugging when you want to exercise a fuller Cloud V1 startup path end-to-end.

```bash
npm run live-smoke
```

What it does:

1. `GET /api/v1/users/me`
2. `GET /api/v1/config/models/search`
3. `GET /api/v1/config/providers/search`
4. `GET /api/v1/sandbox-specs/search`
5. `POST /api/v1/app-conversations`
6. Polls `GET /api/v1/app-conversations/start-tasks?ids=...`
7. Fetches the conversation with `GET /api/v1/app-conversations?ids=...`
8. Optionally opens `POST /api/v1/app-conversations/stream-start`

Useful options:

- `OPENHANDS_REPOSITORY=owner/repo`
- `OPENHANDS_BRANCH=main`
- `OPENHANDS_INCLUDE_STREAM_START=1`
- `OPENHANDS_DISABLE_AUTH_HEADER=1` when calling a proxy that injects the bearer token server-side

The script also accepts `OPENHANDS_CLOUD_API_KEY` or `OPENHANDS_API_KEY` and prints a small auth-format hint if the API returns `BearerTokenError`.

## Explore the endpoint catalog

Print the curated endpoint catalog:

```bash
npm run endpoints
```

Print only the source-discovered routes and doc mismatches that do not appear cleanly in the public V1 docs:

```bash
npm run compare-docs
```

There is also a machine-readable inventory at `rest-endpoints.json`.
It mirrors `src/endpoint-catalog.js` and adds a small `auth` hint for each entry.
It is not a formal OpenAPI spec; it is a lightweight, source-informed handoff file.

## Authentication notes

For app-server Cloud requests, use:

- `Authorization: Bearer <OPENHANDS_CLOUD_API_KEY>`

The local examples also accept `OPENHANDS_API_KEY` as a backward-compatible alias.

Some endpoints also require:

- `X-Session-API-Key: <SESSION_API_KEY>` for sandbox-scoped secret lookups and `GET /api/v1/users/me?expose_secrets=true`

When relevant, the session API key is returned on sandbox or conversation payloads.

## Inventory caveats

- The public V1 docs page covers only a subset of the routes used by the web app and SDK.
- `GET /api/v1/app-conversations` behaves like a batch-get endpoint by `ids`; use `GET /api/v1/app-conversations/search` to list conversations.
- The current source-informed inventory includes conversation, event, sandbox, sandbox-spec, user, settings, skills, secrets, git/config, web-client, and webhook-related routes.
- Entries labeled `enterprise-source-only` or `internal-or-webhook` should be treated cautiously.
- For the exact current list, use `npm run endpoints`, `npm run compare-docs`, or inspect `rest-endpoints.json`.

## Validation

```bash
npm run check
npm run endpoints
npm run compare-docs
```
