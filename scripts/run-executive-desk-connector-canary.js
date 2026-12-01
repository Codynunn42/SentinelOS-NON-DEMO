const { createHash } = require('node:crypto');

function requiredEnvironment(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function getCanaryConfig(env = process.env) {
  const baseUrl = String(env.EXECUTIVE_DESK_BASE_URL || '').trim();
  const bearerToken = String(env.EXECUTIVE_DESK_BEARER_TOKEN || '').trim();
  const runId = String(env.SENTINEL_CANARY_RUN_ID || '').trim();
  const requestId = String(
    env.SENTINEL_CANARY_REQUEST_ID || `execdesk-canary-${Date.now()}`
  ).trim();

  if (!baseUrl || !bearerToken || !runId) {
    throw new Error(
      'EXECUTIVE_DESK_BASE_URL, EXECUTIVE_DESK_BEARER_TOKEN, and SENTINEL_CANARY_RUN_ID are required'
    );
  }

  const url = new URL(baseUrl);
  if (
    url.protocol !== 'https:'
    || url.username
    || url.password
    || url.port
    || url.pathname !== '/'
    || url.search
    || url.hash
  ) {
    throw new Error('EXECUTIVE_DESK_BASE_URL must be an HTTPS origin');
  }

  if (!/^[A-Za-z0-9._:/-]{1,160}$/.test(runId)) {
    throw new Error('SENTINEL_CANARY_RUN_ID is invalid');
  }

  return { baseUrl: url, bearerToken, runId, requestId };
}

async function runCanary({
  fetchImpl = global.fetch,
  env = process.env
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Fetch is unavailable; run on Node 20+');
  }

  const config = getCanaryConfig(env);
  const endpoint = new URL('/api/executive/sentinel-ai/scan', config.baseUrl);
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: {
      authorization: `Bearer ${config.bearerToken}`,
      'content-type': 'application/json',
      'x-request-id': config.requestId
    },
    body: JSON.stringify({
      runId: config.runId,
      focus: 'receipt-backed governed canary'
    })
  });
  const text = await response.text();
  let payload;

  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Canary returned invalid JSON with HTTP ${response.status}`);
  }

  if (!response.ok) {
    const code = payload && typeof payload.code === 'string'
      ? payload.code
      : 'UNKNOWN_ERROR';
    throw new Error(`Canary failed with HTTP ${response.status}: ${code}`);
  }

  const execution = payload?.data?.governedExecution;
  if (
    execution?.mode !== 'hosted_governed_diagnosis'
    || execution?.status !== 'executed'
    || execution?.command !== 'repo.control.workflow.diagnose'
    || !execution?.remoteReceiptId
    || !execution?.localReceiptId
    || !execution?.diagnosis
  ) {
    throw new Error('Canary response did not contain verified remote and local receipts');
  }

  const receiptFingerprint = createHash('sha256')
    .update(`${execution.remoteReceiptId}\n${execution.localReceiptId}`)
    .digest('hex');

  return {
    status: execution.status,
    mode: execution.mode,
    command: execution.command,
    requestId: execution.requestId,
    remoteReceiptId: execution.remoteReceiptId,
    localReceiptId: execution.localReceiptId,
    receiptFingerprint
  };
}

if (require.main === module) {
  runCanary()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((error) => {
      console.error(`Executive Desk connector canary failed: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = {
  getCanaryConfig,
  runCanary
};
