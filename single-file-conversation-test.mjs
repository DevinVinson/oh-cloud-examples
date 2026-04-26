import { existsSync, readFileSync } from 'node:fs';

/*
Standalone OpenHands Cloud V1 lifecycle smoke test.

What it covers:
1. Validate auth with GET /api/v1/users/me
2. List models/providers/sandbox specs
3. Create an app conversation
4. Poll the start task until READY or ERROR
5. Fetch the app conversation record
6. Optionally open POST /api/v1/app-conversations/stream-start

Requirements:
- Node.js 18+
- An OpenHands Cloud API key, or a proxy that injects auth server-side

Run examples:
  node openhands-cloud-v1-live-smoke.mjs --dry-run
  node openhands-cloud-v1-live-smoke.mjs --repo owner/repo
  node openhands-cloud-v1-live-smoke.mjs --repo owner/repo --with-stream-start
  node openhands-cloud-v1-live-smoke.mjs --base-url https://proxy.example --no-auth-header --repo owner/repo

Environment variables:
- OPENHANDS_BASE_URL=https://app.all-hands.dev
- OPENHANDS_CLOUD_API_KEY=...   Preferred bearer token variable
- OPENHANDS_API_KEY=...         Backward-compatible bearer token variable
- OPENHANDS_REPOSITORY=owner/repo
- OPENHANDS_BRANCH=main
- OPENHANDS_LLM_MODEL=...
- OPENHANDS_INITIAL_MESSAGE=...
- OPENHANDS_CONVERSATION_TITLE=...
- OPENHANDS_SANDBOX_ID=...
- OPENHANDS_SANDBOX_SPEC_ID=...
- OPENHANDS_INCLUDE_STREAM_START=1
- OPENHANDS_STREAM_START_INITIAL_MESSAGE=...
- OPENHANDS_DISABLE_AUTH_HEADER=1
- OPENHANDS_START_TASK_TIMEOUT_MS=120000
- OPENHANDS_START_TASK_POLL_INTERVAL_MS=2000
- OPENHANDS_STREAM_TIMEOUT_MS=15000

This file auto-loads a local .env file from the same directory when present.
Shell environment variables still take precedence.
*/

const DEFAULT_BASE_URL = 'https://app.all-hands.dev';
const DEFAULT_INITIAL_MESSAGE =
  'Hello from the OpenHands Cloud V1 lifecycle smoke example. Please reply with a short confirmation.';
const DEFAULT_STREAM_START_MESSAGE =
  'Hello from the OpenHands Cloud V1 stream-start smoke example. Please reply with a short confirmation.';

let localEnvLoaded = false;

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, '');
}

function stripMatchingQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function loadLocalEnv() {
  if (localEnvLoaded) {
    return;
  }

  localEnvLoaded = true;

  const envFileUrl = new URL('./.env', import.meta.url);
  if (!existsSync(envFileUrl)) {
    return;
  }

  const contents = readFileSync(envFileUrl, 'utf8');
  for (const rawLine of contents.split(/\r?\n/)) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine || trimmedLine.startsWith('#')) {
      continue;
    }

    const line = trimmedLine.startsWith('export ')
      ? trimmedLine.slice('export '.length).trim()
      : trimmedLine;
    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    if (!key || process.env[key] !== undefined) {
      continue;
    }

    const value = stripMatchingQuotes(line.slice(separatorIndex + 1).trim());
    process.env[key] = value;
  }
}

function parseBoolean(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

function parseArgs(argv) {
  const options = {
    baseUrl: undefined,
    apiKey: undefined,
    repository: undefined,
    branch: undefined,
    llmModel: undefined,
    sandboxId: undefined,
    sandboxSpecId: undefined,
    title: undefined,
    initialMessage: undefined,
    streamStartMessage: undefined,
    includeStreamStart: false,
    includeAuthHeader: true,
    dryRun: false,
    startTaskTimeoutMs: undefined,
    pollIntervalMs: undefined,
    streamTimeoutMs: undefined,
  };

  const messageParts = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--with-stream-start':
        options.includeStreamStart = true;
        break;
      case '--no-auth-header':
        options.includeAuthHeader = false;
        break;
      case '--base-url':
        options.baseUrl = argv[++index];
        break;
      case '--api-key':
        options.apiKey = argv[++index];
        break;
      case '--repo':
        options.repository = argv[++index];
        break;
      case '--branch':
        options.branch = argv[++index];
        break;
      case '--llm-model':
        options.llmModel = argv[++index];
        break;
      case '--sandbox-id':
        options.sandboxId = argv[++index];
        break;
      case '--sandbox-spec-id':
        options.sandboxSpecId = argv[++index];
        break;
      case '--title':
        options.title = argv[++index];
        break;
      case '--message':
        options.initialMessage = argv[++index];
        break;
      case '--stream-message':
        options.streamStartMessage = argv[++index];
        break;
      case '--start-task-timeout-ms':
        options.startTaskTimeoutMs = Number(argv[++index]);
        break;
      case '--poll-interval-ms':
        options.pollIntervalMs = Number(argv[++index]);
        break;
      case '--stream-timeout-ms':
        options.streamTimeoutMs = Number(argv[++index]);
        break;
      default:
        if (arg.startsWith('--')) {
          throw new Error(`Unknown option: ${arg}`);
        }
        messageParts.push(arg);
    }
  }

  if (!options.initialMessage && messageParts.length > 0) {
    options.initialMessage = messageParts.join(' ');
  }

  return options;
}

function printHelp() {
  console.log(`Standalone OpenHands Cloud V1 lifecycle smoke test

Usage:
  node openhands-cloud-v1-live-smoke.mjs [options] [message words...]

Options:
  --help, -h                 Show this help
  --dry-run                  Print resolved config and payloads without network calls
  --with-stream-start        Exercise POST /api/v1/app-conversations/stream-start
  --no-auth-header           Do not send Authorization header; use this for a proxy that injects auth
  --base-url <url>           Default: https://app.all-hands.dev
  --api-key <key>            Override OPENHANDS_CLOUD_API_KEY / OPENHANDS_API_KEY
  --repo <owner/repo>        Repository to attach to the conversation
  --branch <name>            Repository branch
  --llm-model <model>        Model override
  --sandbox-id <id>          Reuse an existing sandbox
  --sandbox-spec-id <id>     Sandbox spec query parameter
  --title <text>             Conversation title override
  --message <text>           Initial message override
  --stream-message <text>    stream-start initial message override
  --start-task-timeout-ms <n>
  --poll-interval-ms <n>
  --stream-timeout-ms <n>

Environment:
  OPENHANDS_BASE_URL
  OPENHANDS_CLOUD_API_KEY
  OPENHANDS_API_KEY
  OPENHANDS_REPOSITORY
  OPENHANDS_BRANCH
  OPENHANDS_LLM_MODEL
  OPENHANDS_SANDBOX_ID
  OPENHANDS_SANDBOX_SPEC_ID
  OPENHANDS_INITIAL_MESSAGE
  OPENHANDS_STREAM_START_INITIAL_MESSAGE
  OPENHANDS_CONVERSATION_TITLE
  OPENHANDS_INCLUDE_STREAM_START
  OPENHANDS_DISABLE_AUTH_HEADER

Notes:
  - A local .env file in the same directory is loaded automatically.
  - Shell variables override .env values.
  - BearerTokenError usually means auth failed before the request body mattered.
`);
}

function compactObject(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue !== undefined && entryValue !== null && entryValue !== ''),
  );
}

function printJson(label, value) {
  console.log(`\n${label}`);
  console.log(JSON.stringify(value, null, 2));
}

function getItemList(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.items)) {
    return payload.items;
  }

  return [];
}

function maskToken(token) {
  if (!token) {
    return 'missing';
  }

  if (token.length <= 8) {
    return `${token.slice(0, 2)}…${token.slice(-2)}`;
  }

  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function describeToken(token) {
  if (!token) {
    return 'missing';
  }

  if (token.startsWith('oh_')) {
    return 'looks like an OpenHands Cloud API key';
  }

  if (token.startsWith('sk-')) {
    return 'looks like a provider-style key, not a typical OpenHands Cloud API key';
  }

  return 'has an unrecognized prefix';
}

function buildConversationPayload(config, initialText) {
  return compactObject({
    title: config.title || 'OpenHands Cloud V1 lifecycle smoke',
    initial_message: {
      role: 'user',
      content: [{ type: 'text', text: initialText }],
    },
    selected_repository: config.repository,
    selected_branch: config.branch,
    sandbox_id: config.sandboxId,
    llm_model: config.llmModel,
  });
}

function buildHeaders({ apiKey, includeAuthHeader, accept = 'application/json', extraHeaders = {} }) {
  const headers = {
    Accept: accept,
    ...extraHeaders,
  };

  if (includeAuthHeader) {
    if (!apiKey) {
      throw new Error(
        'No bearer token is configured. Set OPENHANDS_CLOUD_API_KEY or OPENHANDS_API_KEY, pass --api-key, or use --no-auth-header with a proxy that injects auth.',
      );
    }

    headers.Authorization = `Bearer ${apiKey}`;
  }

  return headers;
}

async function requestJson({ baseUrl, apiKey, includeAuthHeader, path, method = 'GET', query, body }) {
  const url = new URL(path.replace(/^\//, ''), `${trimTrailingSlash(baseUrl)}/api/v1/`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') {
        continue;
      }

      if (Array.isArray(value)) {
        for (const item of value) {
          url.searchParams.append(key, String(item));
        }
        continue;
      }

      url.searchParams.set(key, String(value));
    }
  }

  const headers = buildHeaders({ apiKey, includeAuthHeader });
  let requestBody;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers,
    body: requestBody,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const detail = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    throw new Error(`${method} ${url} failed (${response.status} ${response.statusText})\n${detail}`);
  }

  return payload;
}

async function waitForStartTask({
  baseUrl,
  apiKey,
  includeAuthHeader,
  startTaskId,
  timeoutMs = 120000,
  pollIntervalMs = 2000,
}) {
  const startedAt = Date.now();

  while (Date.now() - startedAt <= timeoutMs) {
    const [task] = await requestJson({
      baseUrl,
      apiKey,
      includeAuthHeader,
      path: 'app-conversations/start-tasks',
      query: { ids: [startTaskId] },
    });

    if (!task) {
      throw new Error(`Start task ${startTaskId} was not found.`);
    }

    printJson('Current start-task payload:', task);

    if (task.status === 'READY' || task.status === 'ERROR') {
      return task;
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(`Timed out waiting for start task ${startTaskId} after ${timeoutMs}ms.`);
}

async function openStreamStart({
  baseUrl,
  apiKey,
  includeAuthHeader,
  payload,
  sandboxSpecId,
  timeoutMs = 15000,
}) {
  const url = new URL('app-conversations/stream-start', `${trimTrailingSlash(baseUrl)}/api/v1/`);
  if (sandboxSpecId) {
    url.searchParams.set('sandbox_spec_id', sandboxSpecId);
  }

  const headers = buildHeaders({
    apiKey,
    includeAuthHeader,
    accept: 'text/event-stream, application/json',
    extraHeaders: { 'Content-Type': 'application/json' },
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const decoder = new TextDecoder();

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payloadText = isJson
        ? JSON.stringify(await response.json(), null, 2)
        : await response.text();
      throw new Error(`POST ${url} failed (${response.status} ${response.statusText})\n${payloadText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    let preview = '';

    if (response.body) {
      const reader = response.body.getReader();
      try {
        while (preview.length < 2000) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          preview += decoder.decode(value, { stream: true });
          if (preview.includes('\n\n')) {
            break;
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    }

    return {
      status: response.status,
      statusText: response.statusText,
      contentType,
      preview: preview || '[stream opened but no preview chunk was captured before close]',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function resolveConfig(argv) {
  loadLocalEnv();
  const cli = parseArgs(argv);

  if (cli.help) {
    return { help: true };
  }

  return {
    help: false,
    baseUrl: trimTrailingSlash(cli.baseUrl || process.env.OPENHANDS_BASE_URL || DEFAULT_BASE_URL),
    apiKey: cli.apiKey || process.env.OPENHANDS_CLOUD_API_KEY || process.env.OPENHANDS_API_KEY,
    repository: cli.repository || process.env.OPENHANDS_REPOSITORY,
    branch: cli.branch || process.env.OPENHANDS_BRANCH,
    llmModel: cli.llmModel || process.env.OPENHANDS_LLM_MODEL,
    sandboxId: cli.sandboxId || process.env.OPENHANDS_SANDBOX_ID,
    sandboxSpecId: cli.sandboxSpecId || process.env.OPENHANDS_SANDBOX_SPEC_ID,
    title: cli.title || process.env.OPENHANDS_CONVERSATION_TITLE || 'OpenHands Cloud V1 lifecycle smoke',
    initialMessage: cli.initialMessage || process.env.OPENHANDS_INITIAL_MESSAGE || DEFAULT_INITIAL_MESSAGE,
    streamStartMessage:
      cli.streamStartMessage ||
      process.env.OPENHANDS_STREAM_START_INITIAL_MESSAGE ||
      DEFAULT_STREAM_START_MESSAGE,
    includeStreamStart: cli.includeStreamStart || parseBoolean(process.env.OPENHANDS_INCLUDE_STREAM_START),
    includeAuthHeader: cli.includeAuthHeader && !parseBoolean(process.env.OPENHANDS_DISABLE_AUTH_HEADER),
    dryRun: cli.dryRun,
    startTaskTimeoutMs:
      cli.startTaskTimeoutMs || Number(process.env.OPENHANDS_START_TASK_TIMEOUT_MS || 120000),
    pollIntervalMs:
      cli.pollIntervalMs || Number(process.env.OPENHANDS_START_TASK_POLL_INTERVAL_MS || 2000),
    streamTimeoutMs: cli.streamTimeoutMs || Number(process.env.OPENHANDS_STREAM_TIMEOUT_MS || 15000),
  };
}

async function main() {
  const config = resolveConfig(process.argv.slice(2));
  if (config.help) {
    printHelp();
    return;
  }

  const conversationPayload = buildConversationPayload(config, config.initialMessage);
  const streamStartPayload = buildConversationPayload(config, config.streamStartMessage);

  console.log('OpenHands Cloud V1 lifecycle smoke');
  console.log(`Base URL: ${config.baseUrl}`);
  console.log(
    `Auth mode: ${config.includeAuthHeader ? 'direct bearer header from local env/CLI' : 'proxy-injected auth header'}`,
  );
  console.log(`Token summary: ${maskToken(config.apiKey)} (${describeToken(config.apiKey)})`);
  console.log(
    `Selected repository: ${config.repository || '[none configured; pass --repo or set OPENHANDS_REPOSITORY to mirror repo-linked startup]'}`,
  );
  console.log(`Stream-start enabled: ${config.includeStreamStart ? 'yes' : 'no'}`);

  printJson('Conversation start payload:', conversationPayload);

  if (config.dryRun) {
    console.log('\nDry run only. No network calls were made.');
    return;
  }

  console.log('\n=== 1. Validate auth with GET /api/v1/users/me ===');
  const me = await requestJson({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    includeAuthHeader: config.includeAuthHeader,
    path: 'users/me',
  });
  printJson('users/me response:', me);

  console.log('\n=== 2. List models / options ===');
  const [models, providers, sandboxSpecs] = await Promise.all([
    requestJson({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      includeAuthHeader: config.includeAuthHeader,
      path: 'config/models/search',
      query: { limit: 20 },
    }),
    requestJson({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      includeAuthHeader: config.includeAuthHeader,
      path: 'config/providers/search',
      query: { limit: 20 },
    }),
    requestJson({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      includeAuthHeader: config.includeAuthHeader,
      path: 'sandbox-specs/search',
      query: { limit: 10 },
    }),
  ]);

  printJson('Model summary:', {
    count: getItemList(models).length,
    sample: getItemList(models).slice(0, 5),
  });
  printJson('Provider summary:', {
    count: getItemList(providers).length,
    sample: getItemList(providers).slice(0, 5),
  });
  printJson('Sandbox spec summary:', {
    count: getItemList(sandboxSpecs).length,
    sample: getItemList(sandboxSpecs).slice(0, 3),
  });

  console.log('\n=== 3. Create an app conversation ===');
  const startTask = await requestJson({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    includeAuthHeader: config.includeAuthHeader,
    path: 'app-conversations',
    method: 'POST',
    query: { sandbox_spec_id: config.sandboxSpecId },
    body: conversationPayload,
  });
  printJson('Create response:', startTask);

  console.log('\n=== 4. Poll the start task ===');
  const finishedTask = startTask.id
    ? await waitForStartTask({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        includeAuthHeader: config.includeAuthHeader,
        startTaskId: startTask.id,
        timeoutMs: config.startTaskTimeoutMs,
        pollIntervalMs: config.pollIntervalMs,
      })
    : startTask;

  const appConversationId = finishedTask.app_conversation_id || startTask.app_conversation_id;
  if (!appConversationId) {
    throw new Error('No app_conversation_id was returned by the start flow.');
  }

  console.log('\n=== 5. Fetch the app conversation ===');
  const [conversation] = await requestJson({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    includeAuthHeader: config.includeAuthHeader,
    path: 'app-conversations',
    query: { ids: [appConversationId] },
  });
  printJson('Fetched app conversation:', conversation);
  console.log(`\nConversation URL: ${config.baseUrl}/conversations/${appConversationId}`);

  if (!config.includeStreamStart) {
    console.log(
      '\nSkipping stream-start. Re-run with --with-stream-start or OPENHANDS_INCLUDE_STREAM_START=1 to exercise that endpoint too.',
    );
    return;
  }

  console.log('\n=== 6. Open stream-start ===');
  console.log('This step starts a second conversation using the streaming start endpoint.');
  const streamStartResult = await openStreamStart({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    includeAuthHeader: config.includeAuthHeader,
    payload: streamStartPayload,
    sandboxSpecId: config.sandboxSpecId,
    timeoutMs: config.streamTimeoutMs,
  });
  printJson('stream-start result:', streamStartResult);
}

main().catch((error) => {
  console.error('\nLifecycle smoke failed.');
  console.error(error.message || error);

  const text = String(error.message || error);
  if (text.includes('BearerTokenError')) {
    console.error(
      '\nBearerTokenError means auth failed before the request body was accepted. If the token starts with sk-, double-check that it is an OpenHands Cloud API key and not a provider key.',
    );
  }

  process.exitCode = 1;
});
