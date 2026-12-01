const assert = require('assert');
const { dispatchCommand } = require('../dispatch');
const {
  resetLocalPassportState,
  signLocalCommand
} = require('../../../../../scripts/lib/sentinelPassport');

describe('governed diagnosis receipt contract', () => {
  beforeEach(() => {
    resetLocalPassportState();
  });

  it('returns the generated workflow receipt in the audited result', async () => {
    const result = await dispatchCommand(signLocalCommand({
      tenant: 'nunncloud',
      command: 'repo.control.workflow.diagnose',
      payload: {
        repository: 'Codynunn42/SentinelOS-NON-DEMO',
        workflowName: 'Sentinel Actions Diagnostic',
        runId: '45000654154'
      },
      metadata: {
        source: 'executive-desk',
        actor: 'executive-desk.connector@nunncloud.local',
        role: 'service_connector',
        scopes: ['repo:workflow:diagnose', 'receipt:read']
      }
    }), {
      principal: {
        keyId: 'key_execdesk_connector_001',
        tenant: 'nunncloud',
        actor: 'executive-desk.connector@nunncloud.local',
        role: 'service_connector',
        scopes: ['repo:workflow:diagnose', 'receipt:read'],
        status: 'active'
      },
      buildReceipt(command, _entity, outcome, tenantId) {
        return {
          receiptId: 'rcpt_test_diagnosis',
          auditId: 'audit_test_diagnosis',
          command,
          tenantId,
          status: outcome.success ? 'executed' : 'blocked',
          verified: outcome.success === true
        };
      },
      source: 'sentinel'
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.command, 'repo.control.workflow.diagnose');
    assert.strictEqual(result.result.executionMode, 'read_only_diagnosis');
    assert.strictEqual(result.data.receipt.receiptId, 'rcpt_test_diagnosis');
    assert.strictEqual(result.data.receipt.command, result.command);
  });
});
