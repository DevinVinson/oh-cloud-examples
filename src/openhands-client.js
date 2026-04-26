import { existsSync, readFileSync } from 'node:fs';

const DEFAULT_BASE_URL = 'https://app.all-hands.dev';
const LOCAL_ENV_FILE_URL = new URL('../.env', import.meta.url);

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

  if (!existsSync(LOCAL_ENV_FILE_URL)) {
    return;
  }

  const contents = readFileSync(LOCAL_ENV_FILE_URL, 'utf8');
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OpenHandsClient {
  constructor({ baseUrl = DEFAULT_BASE_URL, apiKey, fetchImpl = globalThis.fetch } = {}) {
    if (!fetchImpl) {
      throw new Error('Global fetch is not available. Use Node.js 18 or newer.');
    }

    this.baseUrl = trimTrailingSlash(baseUrl);
    this.apiBaseUrl = `${this.baseUrl}/api/v1`;
    this.apiKey = apiKey;
    this.fetch = fetchImpl;
  }

  static fromEnv() {
    loadLocalEnv();

    return new OpenHandsClient({
      baseUrl: process.env.OPENHANDS_BASE_URL || DEFAULT_BASE_URL,
      apiKey: process.env.OPENHANDS_CLOUD_API_KEY || process.env.OPENHANDS_API_KEY,
    });
  }

  requireApiKey() {
    if (!this.apiKey) {
      throw new Error(
        'OPENHANDS_CLOUD_API_KEY or OPENHANDS_API_KEY is not set. Add one to .env or export it in your shell.',
      );
    }
  }

  async request(path, { method = 'GET', query, body, headers = {}, sessionApiKey } = {}) {
    this.requireApiKey();

    const url = new URL(path.replace(/^\//, ''), `${this.apiBaseUrl}/`);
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

    const finalHeaders = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
      ...headers,
    };

    if (sessionApiKey) {
      finalHeaders['X-Session-API-Key'] = sessionApiKey;
    }

    let requestBody;
    if (body !== undefined) {
      finalHeaders['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }

    const response = await this.fetch(url, {
      method,
      headers: finalHeaders,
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

  getCurrentUser({ exposeSecrets = false, sessionApiKey } = {}) {
    return this.request('users/me', {
      query: exposeSecrets ? { expose_secrets: true } : undefined,
      sessionApiKey,
    });
  }

  listSandboxSpecs({ limit = 10, pageId } = {}) {
    return this.request('sandbox-specs/search', {
      query: { limit, page_id: pageId },
    });
  }

  listSandboxes({ limit = 20, pageId } = {}) {
    return this.request('sandboxes/search', {
      query: { limit, page_id: pageId },
    });
  }

  createSandbox({ sandboxSpecId } = {}) {
    return this.request('sandboxes', {
      method: 'POST',
      query: { sandbox_spec_id: sandboxSpecId },
    });
  }

  pauseSandbox(sandboxId) {
    return this.request(`sandboxes/${sandboxId}/pause`, { method: 'POST' });
  }

  resumeSandbox(sandboxId) {
    return this.request(`sandboxes/${sandboxId}/resume`, { method: 'POST' });
  }

  deleteSandbox(sandboxId) {
    return this.request(`sandboxes/${sandboxId}`, { method: 'DELETE' });
  }

  listConversations({ limit = 20, pageId, includeSubConversations = false } = {}) {
    return this.request('app-conversations/search', {
      query: {
        limit,
        page_id: pageId,
        include_sub_conversations: includeSubConversations,
      },
    });
  }

  getConversationsByIds(ids) {
    return this.request('app-conversations', { query: { ids } });
  }

  startConversation({
    initialText,
    title,
    selectedRepository,
    selectedBranch,
    sandboxId,
    sandboxSpecId,
    llmModel,
    agentType = 'default',
  } = {}) {
    const body = {
      title: title || 'Node REST API hello world',
      agent_type: agentType,
      sandbox_id: sandboxId || null,
      llm_model: llmModel || null,
      selected_repository: selectedRepository || null,
      selected_branch: selectedBranch || null,
    };

    if (initialText) {
      body.initial_message = {
        role: 'user',
        content: [{ type: 'text', text: initialText }],
      };
    }

    return this.request('app-conversations', {
      method: 'POST',
      query: { sandbox_spec_id: sandboxSpecId },
      body,
    });
  }

  getStartTasks(ids) {
    return this.request('app-conversations/start-tasks', { query: { ids } });
  }

  async waitForStartTask(taskId, { timeoutMs = 120000, pollIntervalMs = 2000 } = {}) {
    const startedAt = Date.now();

    while (Date.now() - startedAt <= timeoutMs) {
      const [task] = await this.getStartTasks([taskId]);
      if (!task) {
        throw new Error(`Start task ${taskId} was not found.`);
      }

      if (task.status === 'READY' || task.status === 'ERROR') {
        return task;
      }

      await sleep(pollIntervalMs);
    }

    throw new Error(`Timed out waiting for start task ${taskId} after ${timeoutMs}ms.`);
  }

  getConversationSkills(conversationId) {
    return this.request(`app-conversations/${conversationId}/skills`);
  }

  getConversationHooks(conversationId) {
    return this.request(`app-conversations/${conversationId}/hooks`);
  }

  readConversationFile(conversationId, filePath) {
    return this.request(`app-conversations/${conversationId}/file`, {
      query: { file_path: filePath },
    });
  }
}
