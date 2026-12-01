const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getCanaryConfig,
  runCanary
} = require('../scripts/run-executive-desk-connector-canary.js');

const validEnv = {
  EXECUTIVE_DESK_BASE_URL: 'https://executive.example.test',
  EXECUTIVE_DESK_BEARER_TOKEN: 'test-bearer',
  SENTINEL_CANARY_RUN_ID: '45000654154',
  SENTINEL_CANARY_REQUEST_ID: 'canary-request-001'
};

test('builds a safe HTTPS canary configuration', () => {
  const config = getCanaryConfig(validEnv);

  assert.equal(config.baseUrl.origin, 'https://executive.example.test');
  assert.equal(config.runId, '45000654154');
  assert.equal(config.requestId, 'canary-request-001');
});

test('rejects unsafe or incomplete canary configuration', () => {
  assert.throws(
    () => getCanaryConfig({
      ...validEnv,
      EXECUTIVE_DESK_BASE_URL: 'http://executive.example.test'
    }),
    /HTTPS origin/
  );
  assert.throws(
    () => getCanaryConfig({
      ...validEnv,
      SENTINEL_CANARY_RUN_ID: '../unsafe run'
    }),
    /invalid/
  );
});

test('returns verified remote and local receipt references', async () => {
  let captured;
  const result = await runCanary({
    env: validEnv,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return new Response(JSON.stringify({
        data: {
          governedExecution: {
            mode: 'hosted_governed_diagnosis',
            status: 'executed',
            command: 'repo.control.workflow.diagnose',
            requestId: 'canary-request-001',
            remoteReceiptId: 'rcpt_remote_001',
            localReceiptId: 'receipt-local-001',
            diagnosis: { state: 'diagnosed' }
          }
        }
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
  });

  assert.equal(
    captured.url,
    'https://executive.example.test/api/executive/sentinel-ai/scan'
  );
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.redirect, 'error');
  assert.equal(captured.init.headers.authorization, 'Bearer test-bearer');
  assert.deepEqual(JSON.parse(captured.init.body), {
    runId: '45000654154',
    focus: 'receipt-backed governed canary'
  });
  assert.equal(result.remoteReceiptId, 'rcpt_remote_001');
  assert.equal(result.localReceiptId, 'receipt-local-001');
  assert.match(result.receiptFingerprint, /^[a-f0-9]{64}$/);
});

test('fails when either receipt reference is missing', async () => {
  await assert.rejects(
    runCanary({
      env: validEnv,
      fetchImpl: async () => new Response(JSON.stringify({
        data: {
          governedExecution: {
            mode: 'hosted_governed_diagnosis',
            status: 'executed',
            command: 'repo.control.workflow.diagnose',
            requestId: 'canary-request-001',
            remoteReceiptId: 'rcpt_remote_001',
            localReceiptId: '',
            diagnosis: { state: 'diagnosed' }
          }
        }
      }), { status: 200 })
    }),
    /verified remote and local receipts/
  );
});
