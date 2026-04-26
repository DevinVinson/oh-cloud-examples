import { OpenHandsClient } from './openhands-client.js';

/*
OpenHands Cloud V1 lifecycle smoke example.

Designed to mirror a common connectivity path:
1. Validate auth with GET /api/v1/users/me
2. List models/providers/sandbox specs
3. Create an app conversation
4. Poll the start task until READY or ERROR
5. Fetch the app conversation record
6. Optionally open POST /api/v1/app-conversations/stream-start

This script supports two modes:
- Direct OpenHands Cloud: send Authorization: Bearer <api_key>
- Same-shape proxy: set OPENHANDS_DISABLE_AUTH_HEADER=1 and let the proxy inject auth

Environment variables:
- OPENHANDS_BASE_URL=https://app.all-hands.dev
- OPENHANDS_CLOUD_API_KEY=...   Preferred bearer token variable
- OPENHANDS_API_KEY=...         Backward-compatible bearer token variable
- OPENHANDS_REPOSITORY=owner/repo
- OPENHANDS_BRANCH=main
- OPENHANDS_LLM_MODEL=...
- OPENHANDS_INITIAL_MESSAGE=...
- OPENHANDS_CONVERSATION_TITLE=...
- OPENHANDS_INCLUDE_STREAM_START=1
- OPENHANDS_STREAM_START_INITIAL_MESSAGE=...
- OPENHANDS_DISABLE_AUTH_HEADER=1

Usage:
  npm run live-smoke
  npm run live-smoke -- "Hello from the lifecycle smoke example"
  npm run live-smoke -- --dry-run
  OPENHANDS_DISABLE_AUTH_HEADER=1 OPENHANDS_BASE_URL=https://proxy.example npm run live-smoke
*/

const DEFAULT_BASE_URL = 'https://app.all-hands.dev';
const DEFAULT_INITIAL_MESSAGE =
  'Hello from the OpenHands Cloud V1 lifecycle smoke example. Please reply with a short confirmation.';
const DEFAULT_STREAM_START_MESSAGE =
  'Hello from the OpenHands Cloud V1 stream-start smoke example. Please reply with a short confirmation.';

function parseBoolean(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, '');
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

function buildConversationPayload(initialText) {
  return compactObject({
    title: process.env.OPENHANDS_CONVERSATION_TITLE || 'OpenHands Cloud V1 lifecycle smoke',
    initial_message: {
      role: 'user',
      content: [{ type: 'text', text: initialText }],
    },
    selected_repository: process.env.OPENHANDS_REPOSITORY,
    selected_branch: process.env.OPENHANDS_BRANCH,
    sandbox_id: process.env.OPENHANDS_SANDBOX_ID,
    llm_model: process.env.OPENHANDS_LLM_MODEL,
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
        'No bearer token is configured. Set OPENHANDS_CLOUD_API_KEY or OPENHANDS_API_KEY, or set OPENHANDS_DISABLE_AUTH_HEADER=1 when calling a proxy that injects auth.',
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

async function waitForStartTask({ baseUrl, apiKey, includeAuthHeader, startTaskId, timeoutMs = 120000, pollIntervalMs = 2000 }) {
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
      throw new Error(
        `POST ${url} failed (${response.status} ${response.statusText})\n${payloadText}`,
      );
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

          preview += Buffer.from(value).toString('utf8');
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

async function main() {
  const bootstrapClient = OpenHandsClient.fromEnv();
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const messageParts = args.filter((arg) => !arg.startsWith('--'));

  const includeAuthHeader = !(
    flags.has('--no-auth-header') || parseBoolean(process.env.OPENHANDS_DISABLE_AUTH_HEADER)
  );
  const includeStreamStart =
    flags.has('--with-stream-start') || parseBoolean(process.env.OPENHANDS_INCLUDE_STREAM_START);
  const dryRun = flags.has('--dry-run');
  const baseUrl = trimTrailingSlash(process.env.OPENHANDS_BASE_URL || bootstrapClient.baseUrl || DEFAULT_BASE_URL);
  const apiKey = process.env.OPENHANDS_CLOUD_API_KEY || process.env.OPENHANDS_API_KEY || bootstrapClient.apiKey;
  const initialText = messageParts.join(' ').trim() || process.env.OPENHANDS_INITIAL_MESSAGE || DEFAULT_INITIAL_MESSAGE;
  const streamStartText = process.env.OPENHANDS_STREAM_START_INITIAL_MESSAGE || DEFAULT_STREAM_START_MESSAGE;
  const conversationPayload = buildConversationPayload(initialText);
  const streamStartPayload = buildConversationPayload(streamStartText);
  const streamTimeoutMs = Number(process.env.OPENHANDS_STREAM_TIMEOUT_MS || 15000);

  console.log('OpenHands Cloud V1 lifecycle smoke');
  console.log(`Base URL: ${baseUrl}`);
  console.log(
    `Auth mode: ${includeAuthHeader ? 'direct bearer header from local env' : 'proxy-injected auth header'}`,
  );
  console.log(`Token summary: ${maskToken(apiKey)} (${describeToken(apiKey)})`);
  console.log(
    `Selected repository: ${conversationPayload.selected_repository || '[none configured; set OPENHANDS_REPOSITORY to mirror repo-linked startup]'}`,
  );
  console.log(`Stream-start enabled: ${includeStreamStart ? 'yes' : 'no'}`);

  printJson('Conversation start payload:', conversationPayload);

  if (dryRun) {
    console.log('\nDry run only. No network calls were made.');
    return;
  }

  console.log('\n=== 1. Validate auth with GET /api/v1/users/me ===');
  const me = await requestJson({
    baseUrl,
    apiKey,
    includeAuthHeader,
    path: 'users/me',
  });
  printJson('users/me response:', me);

  console.log('\n=== 2. List models / options ===');
  const [models, providers, sandboxSpecs] = await Promise.all([
    requestJson({
      baseUrl,
      apiKey,
      includeAuthHeader,
      path: 'config/models/search',
      query: { limit: 20 },
    }),
    requestJson({
      baseUrl,
      apiKey,
      includeAuthHeader,
      path: 'config/providers/search',
      query: { limit: 20 },
    }),
    requestJson({
      baseUrl,
      apiKey,
      includeAuthHeader,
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
    baseUrl,
    apiKey,
    includeAuthHeader,
    path: 'app-conversations',
    method: 'POST',
    query: { sandbox_spec_id: process.env.OPENHANDS_SANDBOX_SPEC_ID },
    body: conversationPayload,
  });
  printJson('Create response:', startTask);

  console.log('\n=== 4. Poll the start task ===');
  const finishedTask = startTask.id
    ? await waitForStartTask({
        baseUrl,
        apiKey,
        includeAuthHeader,
        startTaskId: startTask.id,
      })
    : startTask;

  const appConversationId = finishedTask.app_conversation_id || startTask.app_conversation_id;
  if (!appConversationId) {
    throw new Error('No app_conversation_id was returned by the start flow.');
  }

  console.log('\n=== 5. Fetch the app conversation ===');
  const [conversation] = await requestJson({
    baseUrl,
    apiKey,
    includeAuthHeader,
    path: 'app-conversations',
    query: { ids: [appConversationId] },
  });
  printJson('Fetched app conversation:', conversation);
  console.log(`\nConversation URL: ${baseUrl}/conversations/${appConversationId}`);

  if (!includeStreamStart) {
    console.log(
      '\nSkipping stream-start. Re-run with --with-stream-start or OPENHANDS_INCLUDE_STREAM_START=1 to exercise that endpoint too.',
    );
    return;
  }

  console.log('\n=== 6. Open stream-start ===');
  console.log('This step starts a second conversation using the streaming start endpoint.');
  const streamStartResult = await openStreamStart({
    baseUrl,
    apiKey,
    includeAuthHeader,
    payload: streamStartPayload,
    sandboxSpecId: process.env.OPENHANDS_SANDBOX_SPEC_ID,
    timeoutMs: streamTimeoutMs,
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
