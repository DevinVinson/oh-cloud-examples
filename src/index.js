import { endpointCatalog, getMissingPublicDocsEndpoints, groupEndpointsByCategory } from './endpoint-catalog.js';
import { OpenHandsClient } from './openhands-client.js';

function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

function printHelp() {
  console.log(`OpenHands Cloud REST API examples\n\nUsage:\n  npm run hello\n  npm run sandboxes\n  npm run conversation -- \"Say hello from Node\"\n  npm run live-smoke\n  npm run endpoints\n  npm run compare-docs\n\nEnvironment:\n  Automatically loads .env from the repository root when present\n  Shell environment variables still take precedence over .env values\n  OPENHANDS_BASE_URL         Defaults to https://app.all-hands.dev\n  OPENHANDS_CLOUD_API_KEY    Preferred API key variable for Cloud requests\n  OPENHANDS_API_KEY          Backward-compatible API key variable\n  OPENHANDS_SESSION_API_KEY  Optional, required for expose_secrets and sandbox settings endpoints\n  OPENHANDS_REPOSITORY       Optional owner/repo for conversation examples\n  OPENHANDS_BRANCH           Optional branch name for conversation examples\n  OPENHANDS_LLM_MODEL        Optional model override for conversation examples\n`);
}

function formatIdentity(user) {
  return (
    user.email ||
    user.name ||
    user.github_user_id ||
    user.user_id ||
    user.id ||
    'unknown-user'
  );
}

async function runHello() {
  const client = OpenHandsClient.fromEnv();
  const user = await client.getCurrentUser();
  const specs = await client.listSandboxSpecs({ limit: 5 });

  console.log(`Hello ${formatIdentity(user)}!`);
  console.log(`Connected to ${client.baseUrl}`);
  console.log(`Found ${specs.items.length} sandbox spec(s) in the first page.`);

  if (specs.items[0]) {
    const first = specs.items[0];
    console.log(`First sandbox spec: ${first.id}${first.title ? ` (${first.title})` : ''}`);
  }

  console.log('\nUser payload:');
  printJson(user);
}

async function runSandboxes() {
  const client = OpenHandsClient.fromEnv();
  const sandboxes = await client.listSandboxes({ limit: 20 });

  console.log(`Fetched ${sandboxes.items.length} sandbox(es) from ${client.baseUrl}`);
  printJson(sandboxes);
}

async function runConversation(messageParts) {
  const client = OpenHandsClient.fromEnv();
  const initialText =
    messageParts.join(' ').trim() ||
    process.env.OPENHANDS_INITIAL_MESSAGE ||
    'Say hello from the OpenHands Cloud REST API.';

  const startTask = await client.startConversation({
    initialText,
    title: process.env.OPENHANDS_CONVERSATION_TITLE || 'Node REST API hello world',
    selectedRepository: process.env.OPENHANDS_REPOSITORY,
    selectedBranch: process.env.OPENHANDS_BRANCH,
    sandboxId: process.env.OPENHANDS_SANDBOX_ID,
    sandboxSpecId: process.env.OPENHANDS_SANDBOX_SPEC_ID,
    llmModel: process.env.OPENHANDS_LLM_MODEL,
  });

  console.log('Conversation start task created:');
  printJson(startTask);

  const finishedTask = await client.waitForStartTask(startTask.id);
  console.log('\nConversation start task finished:');
  printJson(finishedTask);

  if (finishedTask.status !== 'READY' || !finishedTask.app_conversation_id) {
    return;
  }

  const [conversation] = await client.getConversationsByIds([finishedTask.app_conversation_id]);
  const skills = await client.getConversationSkills(finishedTask.app_conversation_id);
  const hooks = await client.getConversationHooks(finishedTask.app_conversation_id);

  console.log('\nConversation metadata:');
  printJson(conversation);
  console.log(`\nLoaded skills: ${skills.skills?.length ?? 0}`);
  console.log(`Loaded hooks: ${hooks.hooks?.length ?? 0}`);

  if (process.env.OPENHANDS_FILE_PATH) {
    const fileContents = await client.readConversationFile(
      finishedTask.app_conversation_id,
      process.env.OPENHANDS_FILE_PATH,
    );
    console.log(`\nRead file ${process.env.OPENHANDS_FILE_PATH}:`);
    console.log(fileContents || '[empty response]');
  }
}

function runEndpoints() {
  const grouped = groupEndpointsByCategory(endpointCatalog);
  for (const [category, endpoints] of Object.entries(grouped)) {
    console.log(`\n## ${category}`);
    for (const endpoint of endpoints) {
      console.log(`- [${endpoint.status}] ${endpoint.method} ${endpoint.path}`);
      if (endpoint.notes) {
        console.log(`  ${endpoint.notes}`);
      }
    }
  }
}

function runCompareDocs() {
  const missing = getMissingPublicDocsEndpoints();
  console.log('Endpoints or behaviors discovered in source but missing or mismatched in the public V1 docs page:\n');
  for (const endpoint of missing) {
    console.log(`- [${endpoint.status}] ${endpoint.method} ${endpoint.path}`);
    console.log(`  ${endpoint.notes}`);
  }
}

async function main() {
  const [, , command = 'help', ...rest] = process.argv;

  switch (command) {
    case 'help':
      printHelp();
      break;
    case 'hello':
      await runHello();
      break;
    case 'sandboxes':
      await runSandboxes();
      break;
    case 'conversation':
      await runConversation(rest);
      break;
    case 'endpoints':
      runEndpoints();
      break;
    case 'compare-docs':
      runCompareDocs();
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
