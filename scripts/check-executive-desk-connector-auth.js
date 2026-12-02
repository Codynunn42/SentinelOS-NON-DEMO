const assert = require('assert');
const {
  EXECUTIVE_DESK_CONNECTOR_SCOPES,
  principalHasScope,
  resolveApiKey
} = require('../apps/sentinel/src/security/keyRegistry');
const {
  buildPolicyContext,
  evaluatePolicy,
  getRequiredScope
} = require('../apps/sentinel/src/governance/policyEngine');

const previous = {
  apiKey: process.env.SENTINEL_API_KEY,
  apiKeys: process.env.SENTINEL_API_KEYS,
  connectorKey: process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY,
  connectorExpiry: process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT
};

function restoreEnvironment() {
  for (const [key, value] of [
    ['SENTINEL_API_KEY', previous.apiKey],
    ['SENTINEL_API_KEYS', previous.apiKeys],
    ['SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY', previous.connectorKey],
    ['SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT', previous.connectorExpiry]
  ]) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

try {
  delete process.env.SENTINEL_API_KEY;
  delete process.env.SENTINEL_API_KEYS;
  process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY = 'connector-test-secret';

  const inactive = resolveApiKey('connector-test-secret');
  assert.strictEqual(inactive.ok, false);
  assert.strictEqual(inactive.error, 'KEY_INACTIVE');

  process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT =
    '2099-01-01T00:00:00.000Z';

  const resolved = resolveApiKey('connector-test-secret');
  assert.strictEqual(resolved.ok, true);
  assert.strictEqual(resolved.principal.keyId, 'key_execdesk_connector_001');
  assert.strictEqual(resolved.principal.tenant, 'nunncloud');
  assert.strictEqual(resolved.principal.actor, 'executive-desk.connector@nunncloud.local');
  assert.strictEqual(resolved.principal.role, 'service_connector');
  assert.deepStrictEqual(resolved.principal.scopes, EXECUTIVE_DESK_CONNECTOR_SCOPES);
  assert.strictEqual(
    principalHasScope(resolved.principal, 'repo:workflow:diagnose'),
    true
  );
  assert.strictEqual(
    principalHasScope(resolved.principal, 'receipt:read'),
    true
  );
  assert.strictEqual(
    principalHasScope(resolved.principal, 'platform:admin'),
    false
  );
  assert.strictEqual(
    principalHasScope(resolved.principal, 'repo.control.workflow.retry'),
    false
  );

  assert.strictEqual(
    getRequiredScope('repo.control.workflow.diagnose'),
    'repo:workflow:diagnose'
  );

  const diagnosisContext = buildPolicyContext(
    {
      tenant: 'nunncloud',
      command: 'repo.control.workflow.diagnose',
      metadata: {
        actor: resolved.principal.actor,
        role: resolved.principal.role,
        scopes: resolved.principal.scopes
      }
    },
    resolved.principal
  );
  assert.strictEqual(evaluatePolicy(diagnosisContext).allowed, true);

  const retryDecision = evaluatePolicy(
    buildPolicyContext(
      {
        tenant: 'nunncloud',
        command: 'repo.control.workflow.retry'
      },
      resolved.principal
    )
  );
  assert.strictEqual(retryDecision.allowed, false);
  assert.strictEqual(retryDecision.reason, 'SCOPE_REQUIRED');

  console.log('Executive Desk connector auth check passed');
} finally {
  restoreEnvironment();
}
