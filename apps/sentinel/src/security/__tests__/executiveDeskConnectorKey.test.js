const assert = require('assert');
const {
  EXECUTIVE_DESK_CONNECTOR_SCOPES,
  principalHasScope,
  resolveApiKey
} = require('../keyRegistry');
const {
  buildPolicyContext,
  evaluatePolicy,
  getRequiredScope
} = require('../../governance/policyEngine');

describe('Executive Desk connector service identity', () => {
  const envNames = [
    'SENTINEL_API_KEY',
    'SENTINEL_API_KEYS',
    'SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY',
    'SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT'
  ];
  let previousEnvironment;

  beforeEach(() => {
    previousEnvironment = Object.fromEntries(
      envNames.map((name) => [name, process.env[name]])
    );
    delete process.env.SENTINEL_API_KEY;
    delete process.env.SENTINEL_API_KEYS;
    process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY =
      'executive-desk-connector-test-secret';
  });

  afterEach(() => {
    for (const name of envNames) {
      const value = previousEnvironment[name];
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it('fails closed until the dedicated identity has an explicit expiry', () => {
    delete process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT;

    const resolved = resolveApiKey('executive-desk-connector-test-secret');

    assert.strictEqual(resolved.ok, false);
    assert.strictEqual(resolved.error, 'KEY_INACTIVE');
  });

  it('allows only the bounded diagnosis and receipt-read scopes', () => {
    process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT =
      '2099-01-01T00:00:00.000Z';

    const resolved = resolveApiKey('executive-desk-connector-test-secret');

    assert.strictEqual(resolved.ok, true);
    assert.strictEqual(resolved.principal.tenant, 'nunncloud');
    assert.strictEqual(
      resolved.principal.actor,
      'executive-desk.connector@nunncloud.local'
    );
    assert.strictEqual(resolved.principal.role, 'service_connector');
    assert.deepStrictEqual(
      resolved.principal.scopes,
      EXECUTIVE_DESK_CONNECTOR_SCOPES
    );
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
      getRequiredScope('repo.control.workflow.diagnose'),
      'repo:workflow:diagnose'
    );
  });

  it('authorizes diagnosis but blocks another platform command', () => {
    process.env.SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT =
      '2099-01-01T00:00:00.000Z';
    const { principal } = resolveApiKey(
      'executive-desk-connector-test-secret'
    );
    const diagnosis = evaluatePolicy(
      buildPolicyContext(
        {
          tenant: 'nunncloud',
          command: 'repo.control.workflow.diagnose'
        },
        principal
      )
    );
    const retry = evaluatePolicy(
      buildPolicyContext(
        {
          tenant: 'nunncloud',
          command: 'repo.control.workflow.retry'
        },
        principal
      )
    );

    assert.strictEqual(diagnosis.allowed, true);
    assert.strictEqual(retry.allowed, false);
    assert.strictEqual(retry.reason, 'SCOPE_REQUIRED');
  });
});
