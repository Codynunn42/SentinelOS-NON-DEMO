/**
 * API Routes Test Suite
 * Test all endpoints with various filters and error cases
 */

import assert from 'assert';
import express, { Express } from 'express';
import request from 'supertest';
import { mountApiRoutes } from '../express-adapter';

function restoreEnv(name: string, value: string | undefined): void {
    if (value === undefined) {
        delete process.env[name];
        return;
    }

    process.env[name] = value;
}

function buildUnsignedJwt(payload: Record<string, unknown>): string {
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `e30.${encodedPayload}.signature`;
}

describe('Executive Desk API Routes', () => {
    let app: Express;

    before(() => {
        app = express();
        mountApiRoutes(app);
    });

    describe('Authentication', () => {
        it('should reject requests without principal', async () => {
            const res = await request(app).get('/api/executive/receipts');

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.code, 'MISSING_PRINCIPAL');
        });

        it('should accept requests with principal header', async () => {
            const res = await request(app)
                .get('/api/executive/receipts')
                .set('X-Principal-Id', 'user@example.com');

            // Should succeed (or return empty list) — not 401
            assert(res.status !== 401, `Got 401 but expected success: ${res.body.error}`);
        });

        it('should accept requests with bearer token', async () => {
            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', 'Bearer user@example.com');

            assert(res.status !== 401, `Got 401 but expected success: ${res.body.error}`);
        });

        it('should require bearer token for API routes when AUTH_ENABLED is true by default', async () => {
            const prevAuthEnabled = process.env.AUTH_ENABLED;
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;

            process.env.AUTH_ENABLED = 'true';
            delete process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            process.env.AUTH_BEARER_TOKEN = 'api-default-auth-token';

            try {
                const res = await request(app)
                    .get('/api/executive/receipts')
                    .set('X-Principal-Id', 'user@example.com');

                assert.strictEqual(res.status, 401);
                assert.strictEqual(res.body.code, 'MISSING_OR_INVALID_BEARER');
            } finally {
                restoreEnv('AUTH_ENABLED', prevAuthEnabled);
                restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuth);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });

        it('should require bearer token for API routes when API auth is enabled', async () => {
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;

            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = 'api-test-token';

            try {
                const res = await request(app)
                    .get('/api/executive/receipts')
                    .set('X-Principal-Id', 'user@example.com');

                assert.strictEqual(res.status, 401);
                assert.strictEqual(res.body.code, 'MISSING_OR_INVALID_BEARER');
            } finally {
                if (prevApiAuth === undefined) {
                    delete process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
                } else {
                    process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = prevApiAuth;
                }

                if (prevToken === undefined) {
                    delete process.env.AUTH_BEARER_TOKEN;
                } else {
                    process.env.AUTH_BEARER_TOKEN = prevToken;
                }
            }
        });

        it('should accept bearer token for API routes when API auth is enabled', async () => {
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'user@example.com' });

            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .get('/api/executive/receipts')
                    .set('Authorization', ['Bearer', token].join(' '));

                assert(res.status !== 401, `Got 401 but expected success: ${res.body.error}`);
            } finally {
                restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuth);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });

        it('should reject principal header mismatch when API auth is enabled', async () => {
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'user@example.com' });

            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .get('/api/executive/receipts')
                    .set('Authorization', ['Bearer', token].join(' '))
                    .set('X-Principal-Id', 'other@example.com');

                assert.strictEqual(res.status, 403);
                assert.strictEqual(res.body.code, 'PRINCIPAL_MISMATCH');
            } finally {
                restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuth);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });
    });

    describe('HTTPS Enforcement', () => {
        it('should reject non-HTTPS requests when HTTPS is required', async () => {
            const prevHttps = process.env.EXECUTIVE_DESK_REQUIRE_HTTPS;
            process.env.EXECUTIVE_DESK_REQUIRE_HTTPS = 'true';

            try {
                const res = await request(app).get('/health');

                assert.strictEqual(res.status, 426);
                assert.strictEqual(res.body.code, 'HTTPS_REQUIRED');
            } finally {
                if (prevHttps === undefined) {
                    delete process.env.EXECUTIVE_DESK_REQUIRE_HTTPS;
                } else {
                    process.env.EXECUTIVE_DESK_REQUIRE_HTTPS = prevHttps;
                }
            }
        });

        it('should accept forwarded HTTPS requests when HTTPS is required', async () => {
            const prevHttps = process.env.EXECUTIVE_DESK_REQUIRE_HTTPS;
            const prevTrustProxyHops = process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS;
            process.env.EXECUTIVE_DESK_REQUIRE_HTTPS = 'true';
            process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS = '1';

            const httpsApp = express();
            mountApiRoutes(httpsApp);

            try {
                const res = await request(httpsApp)
                    .get('/health')
                    .set('X-Forwarded-Proto', 'https');

                assert.strictEqual(res.status, 200);
                assert(res.headers['strict-transport-security']);
            } finally {
                restoreEnv('EXECUTIVE_DESK_REQUIRE_HTTPS', prevHttps);
                restoreEnv('EXECUTIVE_DESK_TRUST_PROXY_HOPS', prevTrustProxyHops);
            }
        });

        it('should reject partially parsed trust proxy hop values', () => {
            const prevTrustProxyHops = process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS;

            try {
                for (const configuredHops of ['2foo', '2.5']) {
                    process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS = configuredHops;

                    assert.throws(() => mountApiRoutes(express()), /EXECUTIVE_DESK_TRUST_PROXY_HOPS must be an integer between 1 and 2/);
                }
            } finally {
                restoreEnv('EXECUTIVE_DESK_TRUST_PROXY_HOPS', prevTrustProxyHops);
            }
        });
    });

    describe('Health Check', () => {
        it('should return health status without auth', async () => {
            const res = await request(app).get('/health');

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.status, 'ok');
            assert(res.body.timestamp);
        });
    });

    describe('Sentinel Connect', () => {
        it('should require principal for connect status', async () => {
            const res = await request(app).get('/api/executive/connect/status');

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.code, 'MISSING_PRINCIPAL');
        });

        it('should expose connect status with auth', async () => {
            const res = await request(app)
                .get('/api/executive/connect/status')
                .set('X-Principal-Id', 'user@example.com');

            assert.strictEqual(res.status, 200);
            assert.strictEqual(typeof res.body.data.configured, 'boolean');
        });

        it('should require credentials for sign-in', async () => {
            const res = await request(app)
                .post('/api/executive/connect/signin')
                .set('X-Principal-Id', 'user@example.com')
                .send({ email: 'user@example.com' });

            assert.strictEqual(res.status, 400);
            assert.strictEqual(res.body.code, 'MISSING_CREDENTIALS');
        });

        it('should reject sign-in principal mismatch when API auth is enabled', async () => {
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'founder@example.com' });

            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .post('/api/executive/connect/signin')
                    .set('Authorization', ['Bearer', token].join(' '))
                    .send({ email: 'other@example.com', password: 'secret' });

                assert.strictEqual(res.status, 403);
                assert.strictEqual(res.body.code, 'PRINCIPAL_MISMATCH');
            } finally {
                restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuth);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });
    });

    describe('Scope Authorization', () => {
        const principal = 'user@example.com';

        let prevScopeEnforcement: string | undefined;
        let prevImpersonationFallback: string | undefined;
        let prevAuthEnabled: string | undefined;
        let prevApiAuthRequired: string | undefined;
        let prevAuthBearerToken: string | undefined;

        before(() => {
            prevScopeEnforcement = process.env.ENTRA_SCOPE_ENFORCEMENT;
            prevImpersonationFallback = process.env.ENTRA_ALLOW_USER_IMPERSONATION_FALLBACK;
            prevAuthEnabled = process.env.AUTH_ENABLED;
            prevApiAuthRequired = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            prevAuthBearerToken = process.env.AUTH_BEARER_TOKEN;
            process.env.ENTRA_SCOPE_ENFORCEMENT = 'true';
            process.env.ENTRA_ALLOW_USER_IMPERSONATION_FALLBACK = 'false';
        });

        after(() => {
            if (prevScopeEnforcement === undefined) {
                delete process.env.ENTRA_SCOPE_ENFORCEMENT;
            } else {
                process.env.ENTRA_SCOPE_ENFORCEMENT = prevScopeEnforcement;
            }

            if (prevImpersonationFallback === undefined) {
                delete process.env.ENTRA_ALLOW_USER_IMPERSONATION_FALLBACK;
            } else {
                process.env.ENTRA_ALLOW_USER_IMPERSONATION_FALLBACK = prevImpersonationFallback;
            }

            restoreEnv('AUTH_ENABLED', prevAuthEnabled);
            restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuthRequired);
            restoreEnv('AUTH_BEARER_TOKEN', prevAuthBearerToken);
        });

        it('should reject missing scopes for Vault.Read-protected endpoint', async () => {
            const token = buildUnsignedJwt({ sub: principal });
            const authorization = ['Bearer', token].join(' ');
            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', authorization);

            assert.strictEqual(res.status, 403);
            assert.strictEqual(res.body.code, 'MISSING_REQUIRED_SCOPE');
        });

        it('should reject client-supplied scope headers for Vault.Read-protected endpoint', async () => {
            const token = buildUnsignedJwt({ sub: principal });
            const authorization = ['Bearer', token].join(' ');
            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', authorization)
                .set('X-Auth-Scopes', 'Vault.Read');

            assert.strictEqual(res.status, 403);
            assert.strictEqual(res.body.code, 'MISSING_REQUIRED_SCOPE');
            assert(Array.isArray(res.body.requiredScopes));
            assert.strictEqual(res.body.requiredScopes.includes('Vault.Read'), true);
        });

        it('should reject forged bearer payload scopes that do not match the configured token', async () => {
            const token = buildUnsignedJwt({ sub: principal });
            const forgedToken = buildUnsignedJwt({ sub: principal, scp: 'Vault.Read' });
            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', ['Bearer', forgedToken].join(' '));

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.code, 'MISSING_OR_INVALID_BEARER');
        });

        it('should reject wrong verified token scope for Vault.Read-protected endpoint', async () => {
            const token = buildUnsignedJwt({ sub: principal, scp: 'Executive.Read' });
            const authorization = ['Bearer', token].join(' ');
            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', authorization);

            assert.strictEqual(res.status, 403);
            assert.strictEqual(res.body.code, 'MISSING_REQUIRED_SCOPE');
        });

        it('should accept required verified token scope for Vault.Read-protected endpoint', async () => {
            const token = buildUnsignedJwt({ sub: principal, scp: 'Vault.Read' });
            const authorization = ['Bearer', token].join(' ');
            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            const res = await request(app)
                .get('/api/executive/receipts')
                .set('Authorization', authorization);

            assert.strictEqual(res.status, 200);
        });
    });

    describe('Frontend Surface', () => {
        it('should serve the Executive Desk cockpit', async () => {
            const res = await request(app).get('/executive');

            assert.strictEqual(res.status, 200);
            assert(res.text.includes('Executive Desk'));
            assert(res.text.includes('/executive/app.js'));
        });

        it('should serve frontend JavaScript', async () => {
            const res = await request(app).get('/executive/app.js');

            assert.strictEqual(res.status, 200);
            assert(res.text.includes('/api/executive/risk/status'));
            assert(res.text.includes('X-Principal-Id'));
        });

        it('should serve frontend CSS', async () => {
            const res = await request(app).get('/executive/styles.css');

            assert.strictEqual(res.status, 200);
            assert(res.text.includes('.panel-grid'));
            assert(res.text.includes('grid-template-columns'));
        });

        it('should serve the sovereign demo landing page', async () => {
            const res = await request(app).get('/executive/sovereign-demo');

            assert.strictEqual(res.status, 302);
            assert.strictEqual(res.headers.location, '/executive/sovereign-demo/');
        });

        it('should serve the sovereign demo landing page on the canonical route', async () => {
            const res = await request(app).get('/executive/sovereign-demo/');

            assert.strictEqual(res.status, 200);
            assert(res.text.includes('Sovereign Pilot Package'));
            assert(res.text.includes('White Glove'));
        });

        it('should serve sovereign demo assets', async () => {
            const res = await request(app).get('/executive/sovereign-demo/app.js');

            assert.strictEqual(res.status, 200);
            assert(res.text.includes('PACKAGE_DATA'));
            assert(res.text.includes('__SOVEREIGN_LEDGER__'));
        });
    });

    describe('Proxy Command E2E Surface', () => {
        it('should require bearer token for proxy when auth is enabled', async () => {
            const prevAuthEnabled = process.env.AUTH_ENABLED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'user@example.com' });

            process.env.AUTH_ENABLED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .post('/proxy/command')
                    .send({
                        tenant: 'nunncloud',
                        command: 'repo.control.workflow.diagnose',
                        payload: {
                            principalId: 'user@example.com',
                            repository: 'Codynunn42/SentinelOS-NON-DEMO',
                            workflowName: 'Sentinel Actions Diagnostic',
                        },
                    });

                assert.strictEqual(res.status, 401);
                assert.strictEqual(res.body.code, 'MISSING_OR_INVALID_BEARER');
            } finally {
                restoreEnv('AUTH_ENABLED', prevAuthEnabled);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });

        it('should accept proxy bearer token when auth is enabled', async () => {
            const prevAuthEnabled = process.env.AUTH_ENABLED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'user@example.com' });

            process.env.AUTH_ENABLED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .post('/proxy/command')
                    .set('Authorization', ['Bearer', token].join(' '))
                    .send({
                        tenant: 'nunncloud',
                        command: 'repo.control.workflow.diagnose',
                        payload: {
                            principalId: 'user@example.com',
                            repository: 'Codynunn42/SentinelOS-NON-DEMO',
                            workflowName: 'Sentinel Actions Diagnostic',
                        },
                    });

                assert.strictEqual(res.status, 200);
                assert.strictEqual(res.body.status, 'executed');
                assert.strictEqual(res.body.receipt.executor, 'user@example.com');
            } finally {
                restoreEnv('AUTH_ENABLED', prevAuthEnabled);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });

        it('should reject proxy principal mismatch when auth is enabled', async () => {
            const prevAuthEnabled = process.env.AUTH_ENABLED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const token = buildUnsignedJwt({ sub: 'user@example.com' });

            process.env.AUTH_ENABLED = 'true';
            process.env.AUTH_BEARER_TOKEN = token;

            try {
                const res = await request(app)
                    .post('/proxy/command')
                    .set('Authorization', ['Bearer', token].join(' '))
                    .send({
                        tenant: 'nunncloud',
                        command: 'repo.control.workflow.diagnose',
                        payload: {
                            principalId: 'other@example.com',
                            repository: 'Codynunn42/SentinelOS-NON-DEMO',
                            workflowName: 'Sentinel Actions Diagnostic',
                        },
                    });

                assert.strictEqual(res.status, 403);
                assert.strictEqual(res.body.code, 'PRINCIPAL_MISMATCH');
            } finally {
                restoreEnv('AUTH_ENABLED', prevAuthEnabled);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
            }
        });

        it('should execute the governed read-only diagnosis path', async () => {
            const res = await request(app)
                .post('/proxy/command')
                .send({
                    tenant: 'nunncloud',
                    command: 'repo.control.workflow.diagnose',
                    payload: {
                        principalId: 'user@example.com',
                        repository: 'Codynunn42/SentinelOS-NON-DEMO',
                        workflowName: 'Sentinel Actions Diagnostic',
                        runId: 'gate-8-test',
                    },
                });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.status, 'executed');
            assert.strictEqual(res.body.command, 'repo.control.workflow.diagnose');
            assert.strictEqual(res.body.executionMode, 'read_only_diagnosis');
            assert.strictEqual(res.body.authorityCheckResult.allowed, true);
            assert.strictEqual(res.body.riskGateOutcome.decision, 'pass');
            assert.strictEqual(res.body.receipt.status, 'executed');
            assert.strictEqual(res.body.auditReference, res.body.receipt.id);
            assert.strictEqual(res.body.diagnosis.state, 'diagnosed');
        });

        it('should block unsupported commands before execution', async () => {
            const res = await request(app)
                .post('/proxy/command')
                .send({
                    tenant: 'nunncloud',
                    command: 'exec.deploy.toggle',
                    payload: {
                        principalId: 'user@example.com',
                        resource: 'prod/deployment/feature-x',
                    },
                });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.status, 'blocked');
            assert.strictEqual(res.body.bypassPrevented, true);
            assert.strictEqual(res.body.authorityCheckResult.allowed, false);
            assert.strictEqual(res.body.riskGateOutcome.decision, 'block');
            assert.strictEqual(res.body.receipt.status, 'rejected');
        });
    });

    describe('Receipt Endpoints', () => {
        const principal = 'user@example.com';

        it('should list receipts', async () => {
            const res = await request(app)
                .get('/api/executive/receipts')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(typeof res.body.data, 'object');
            assert.strictEqual(typeof res.body.total, 'number');
            assert.strictEqual(typeof res.body.skip, 'number');
            assert.strictEqual(typeof res.body.limit, 'number');
        });

        it('should support pagination', async () => {
            const res = await request(app)
                .get('/api/executive/receipts?skip=10&limit=20')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.skip, 10);
            assert.strictEqual(res.body.limit, 20);
        });

        it('should filter by status', async () => {
            const res = await request(app)
                .get('/api/executive/receipts?status=executed')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            // All returned receipts should have status 'executed' (if any)
            res.body.data.forEach((receipt: any) => {
                assert.strictEqual(receipt.status, 'executed');
            });
        });

        it('should filter by command', async () => {
            const res = await request(app)
                .get('/api/executive/receipts?command=repo.control.workflow.diagnose')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
        });

        it('should handle invalid skip/limit', async () => {
            const res = await request(app)
                .get('/api/executive/receipts?skip=-1')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 400);
        });

        it('should get receipt by ID', async () => {
            // First list to get an ID
            const listRes = await request(app)
                .get('/api/executive/receipts')
                .set('X-Principal-Id', principal);

            if (listRes.body.data.length > 0) {
                const receiptId = listRes.body.data[0].id;

                const res = await request(app)
                    .get(`/api/executive/receipts/${receiptId}`)
                    .set('X-Principal-Id', principal);

                assert.strictEqual(res.status, 200);
                assert.strictEqual(res.body.data.id, receiptId);
            }
        });

        it('should return 404 for non-existent receipt', async () => {
            const res = await request(app)
                .get('/api/executive/receipts/nonexistent-id')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 404);
            assert.strictEqual(res.body.code, 'RECEIPT_NOT_FOUND');
        });

        it('should export receipts as JSON', async () => {
            const res = await request(app)
                .get('/api/executive/receipts/export?format=json')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('application/json'), true);
        });

        it('should export receipts as JSONL', async () => {
            const res = await request(app)
                .get('/api/executive/receipts/export?format=jsonl')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('application/x-ndjson'), true);
        });

        it('should export receipts as CSV', async () => {
            const res = await request(app)
                .get('/api/executive/receipts/export?format=csv')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('text/csv'), true);
            assert(res.text.includes('ID,Command,Tenant'));
        });

        it('should get receipt statistics', async () => {
            const res = await request(app)
                .get('/api/executive/receipts/stats?window=24h')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(typeof res.body.executedCount, 'number');
            assert.strictEqual(typeof res.body.blockedCount, 'number');
            assert.strictEqual(typeof res.body.avgRiskScore, 'number');
            assert(Array.isArray(res.body.topCommands));
            assert(Array.isArray(res.body.topExecutors));
        });
    });

    describe('Delegation Endpoints', () => {
        const principal = 'user@example.com';

        it('should list delegations', async () => {
            const res = await request(app)
                .get('/api/executive/delegations')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(typeof res.body.data, 'object');
            assert.strictEqual(typeof res.body.total, 'number');
        });

        it('should filter delegations by grantedTo', async () => {
            const res = await request(app)
                .get('/api/executive/delegations?grantedTo=user@example.com')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            // All results should have grantedTo='user@example.com' (if any)
            res.body.data.forEach((del: any) => {
                assert.strictEqual(del.grantedTo, 'user@example.com');
            });
        });

        it('should filter by command', async () => {
            const res = await request(app)
                .get('/api/executive/delegations?command=repo.control.workflow.diagnose')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
        });

        it('should get delegation by ID', async () => {
            // First list to get an ID
            const listRes = await request(app)
                .get('/api/executive/delegations')
                .set('X-Principal-Id', principal);

            if (listRes.body.data.length > 0) {
                const delId = listRes.body.data[0].id;

                const res = await request(app)
                    .get(`/api/executive/delegations/${delId}`)
                    .set('X-Principal-Id', principal);

                assert.strictEqual(res.status, 200);
                assert.strictEqual(res.body.data.id, delId);
            }
        });

        it('should return 404 for non-existent delegation', async () => {
            const res = await request(app)
                .get('/api/executive/delegations/nonexistent-id')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 404);
            assert.strictEqual(res.body.code, 'DELEGATION_NOT_FOUND');
        });
    });

    describe('Risk Assessment Endpoints', () => {
        const principal = 'user@example.com';

        it('should get risk status', async () => {
            const res = await request(app)
                .get('/api/executive/risk/status')
                .set('X-Principal-Id', principal);

            assert(res.status === 200 || res.status === 503); // May fail if health unavailable
            assert.strictEqual(typeof res.body.overallScore, 'number');
            assert(['pass', 'warn', 'block'].includes(res.body.decision));
        });

        it('should get risk factors history', async () => {
            const res = await request(app)
                .get('/api/executive/risk/factors?window=24h')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert(Array.isArray(res.body.timeseries));
            assert(res.body.summary);
            assert.strictEqual(typeof res.body.summary.infraHealth, 'number');
        });

        it('should support different windows', async () => {
            const windows = ['1h', '6h', '24h', '7d', '30d'];

            for (const window of windows) {
                const res = await request(app)
                    .get(`/api/executive/risk/factors?window=${window}`)
                    .set('X-Principal-Id', principal);

                assert.strictEqual(res.status, 200);
            }
        });
    });

    describe('Closeout State Endpoints', () => {
        const principal = 'user@example.com';

        it('should get default closeout state', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/state')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.data.principalId, principal);
            assert.strictEqual(res.body.data.cadence.weeklyDay, 'sunday');
            assert.strictEqual(typeof res.body.data.gbpAttached, 'boolean');
        });

        it('should update closeout state', async () => {
            const res = await request(app)
                .put('/api/executive/closeout/state')
                .set('X-Principal-Id', principal)
                .send({
                    cadence: {
                        mode: 'weekly',
                        weeklyDay: 'sunday',
                    },
                    gbpAttached: true,
                    gbpReference: 'GBP-2026-07',
                    mobTemplateRequired: true,
                });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.data.cadence.mode, 'weekly');
            assert.strictEqual(res.body.data.cadence.weeklyDay, 'sunday');
            assert.strictEqual(res.body.data.gbpAttached, true);
            assert.strictEqual(res.body.data.gbpReference, 'GBP-2026-07');
        });

        it('should reject invalid closeout update payload', async () => {
            const res = await request(app)
                .put('/api/executive/closeout/state')
                .set('X-Principal-Id', principal)
                .send({
                    cadence: {
                        mode: 'weekly',
                        weeklyDay: 'funday',
                    },
                });

            assert.strictEqual(res.status, 400);
            assert.strictEqual(res.body.code, 'INVALID_CLOSEOUT_PAYLOAD');
        });


        describe('Sentinel AI Remote Connector', () => {
            const principal = 'user@example.com';

            it('should report hosted Sentinel AI posture when no remote is configured', async () => {
                const prevBaseUrl = process.env.SENTINEL_AI_BASE_URL;
                const prevBearer = process.env.SENTINEL_AI_BEARER_TOKEN;

                delete process.env.SENTINEL_AI_BASE_URL;
                delete process.env.SENTINEL_AI_BEARER_TOKEN;

                try {
                    const res = await request(app)
                        .get('/api/executive/sentinel-ai/status')
                        .set('X-Principal-Id', principal);

                    assert.strictEqual(res.status, 200);
                    assert.strictEqual(res.body.data.remote.configured, false);
                    assert(Array.isArray(res.body.data.hardeningPaths));
                    assert(res.body.data.hardeningPaths.some((item: string) => item.includes('SENTINEL_AI_BASE_URL')));
                    assert(res.body.data.efficiencyPlan);
                    assert(Array.isArray(res.body.data.efficiencyPlan.costReduction));
                    assert(Array.isArray(res.body.data.efficiencyPlan.latencyReduction));
                    assert(Array.isArray(res.body.data.efficiencyPlan.computeOptimization));
                    assert(Array.isArray(res.body.data.efficiencyPlan.greenMode));
                    assert(Array.isArray(res.body.data.readyToGo));
                    assert(Array.isArray(res.body.data.focusAreas));
                    assert(Array.isArray(res.body.data.recommendedCourse));
                    assert(res.body.data.recommendedCourse.length > 0);
                } finally {
                    if (prevBaseUrl !== undefined) {
                        process.env.SENTINEL_AI_BASE_URL = prevBaseUrl;
                    } else {
                        delete process.env.SENTINEL_AI_BASE_URL;
                    }

                    if (prevBearer !== undefined) {
                        process.env.SENTINEL_AI_BEARER_TOKEN = prevBearer;
                    } else {
                        delete process.env.SENTINEL_AI_BEARER_TOKEN;
                    }
                }
            });

            it('should produce a course-setting scan payload', async () => {
                const res = await request(app)
                    .post('/api/executive/sentinel-ai/scan')
                    .set('X-Principal-Id', principal)
                    .send({ focus: 'hardening' });

                assert.strictEqual(res.status, 200);
                assert.strictEqual(typeof res.body.data.generatedAt, 'string');
                assert(Array.isArray(res.body.data.localSignals));
                assert(res.body.data.efficiencyPlan);
                assert(Array.isArray(res.body.data.readyToGo));
                assert(Array.isArray(res.body.data.focusAreas));
                assert(Array.isArray(res.body.data.recommendedCourse));
                assert(
                    res.body.data.recommendedCourse.some((item: string) =>
                        item.includes('No remote Sentinel AI endpoint') || item.includes('hosted service through Executive Desk'),
                    ),
                );
                assert(
                    res.body.data.readyToGo.some((item: string) =>
                        item.includes('Gate 6 to Gate 8') || item.includes('Government outreach binder'),
                    ),
                );
                assert(
                    res.body.data.focusAreas.some((item: string) =>
                        item.includes('government relationship building') || item.includes('pilot material'),
                    ),
                );
                assert(
                    res.body.data.recommendedCourse.some((item: string) =>
                        item.includes('operating cost') || item.includes('green energy module'),
                    ),
                );
                assert(
                    res.body.data.efficiencyPlan.costReduction.some((item: string) =>
                        item.includes('operating spend') || item.includes('idle services'),
                    ),
                );
                assert(
                    res.body.data.efficiencyPlan.greenMode.some((item: string) =>
                        item.includes('green energy module') || item.includes('carbon-aware'),
                    ),
                );
            });

            it('should execute and verify one bounded hosted diagnosis', async () => {
                const envNames = [
                    'SENTINEL_AI_BASE_URL',
                    'SENTINEL_AI_HEALTH_PATH',
                    'SENTINEL_AI_SCAN_PATH',
                    'SENTINEL_AI_SCAN_MODE',
                    'SENTINEL_AI_ALLOWED_HOSTS',
                    'SENTINEL_AI_API_KEY',
                ];
                const previous = Object.fromEntries(
                    envNames.map((name) => [name, process.env[name]]),
                );
                const originalFetch = globalThis.fetch;
                const requests: Array<{ url: string; method: string; body?: string }> = [];

                process.env.SENTINEL_AI_BASE_URL =
                    'https://sentinel.example.test';
                process.env.SENTINEL_AI_HEALTH_PATH = '/health';
                process.env.SENTINEL_AI_SCAN_PATH = '/v1/command';
                process.env.SENTINEL_AI_SCAN_MODE = 'governed_command';
                process.env.SENTINEL_AI_ALLOWED_HOSTS = 'sentinel.example.test';
                process.env.SENTINEL_AI_API_KEY = 'connector-test-key';

                globalThis.fetch = (async (
                    input: RequestInfo | URL,
                    init?: RequestInit,
                ): Promise<Response> => {
                    const url = String(input);
                    const method = String(init?.method || 'GET');
                    requests.push({
                        url,
                        method,
                        body: typeof init?.body === 'string' ? init.body : undefined,
                    });

                    if (method === 'GET' && url.endsWith('/health')) {
                        return new Response(
                            JSON.stringify({ status: 'ok', service: 'sentinel-api' }),
                            { status: 200, headers: { 'content-type': 'application/json' } },
                        );
                    }

                    if (method === 'POST' && url.endsWith('/v1/command')) {
                        return new Response(
                            JSON.stringify({
                                status: 'executed',
                                command: 'repo.control.workflow.diagnose',
                                result: {
                                    executionMode: 'read_only_diagnosis',
                                    bypassPrevented: true,
                                    diagnosis: {
                                        state: 'diagnosed',
                                        evidence: { logsAvailable: true },
                                    },
                                },
                                receipt: {
                                    receiptId: 'rcpt_hosted_connector_001',
                                    auditId: 'audit_hosted_connector_001',
                                    command: 'repo.control.workflow.diagnose',
                                    tenantId: 'nunncloud',
                                    status: 'executed',
                                    verified: true,
                                },
                            }),
                            { status: 200, headers: { 'content-type': 'application/json' } },
                        );
                    }

                    if (
                        method === 'GET'
                        && url.includes('/v1/receipts/rcpt_hosted_connector_001')
                    ) {
                        return new Response(
                            JSON.stringify({
                                status: 'ok',
                                tenant: 'nunncloud',
                                receiptId: 'rcpt_hosted_connector_001',
                                receipt: {
                                    receiptId: 'rcpt_hosted_connector_001',
                                    auditId: 'audit_hosted_connector_001',
                                    command: 'repo.control.workflow.diagnose',
                                    tenantId: 'nunncloud',
                                    status: 'executed',
                                    verified: true,
                                },
                            }),
                            { status: 200, headers: { 'content-type': 'application/json' } },
                        );
                    }

                    return new Response(
                        JSON.stringify({ status: 'error', error: 'unexpected test request' }),
                        { status: 500, headers: { 'content-type': 'application/json' } },
                    );
                }) as typeof fetch;

                try {
                    const res = await request(app)
                        .post('/api/executive/sentinel-ai/scan')
                        .set('X-Principal-Id', principal)
                        .send({
                            focus: 'hosted connector evidence',
                            runId: '45000654154',
                            tenant: 'ownerfi',
                            command: 'repo.control.workflow.retry',
                            repository: 'attacker/repository',
                        });

                    assert.strictEqual(res.status, 200);
                    assert.strictEqual(
                        res.body.data.governedExecution.mode,
                        'hosted_governed_diagnosis',
                    );
                    assert.strictEqual(
                        res.body.data.governedExecution.remoteReceiptId,
                        'rcpt_hosted_connector_001',
                    );
                    assert.strictEqual(
                        typeof res.body.data.governedExecution.localReceiptId,
                        'string',
                    );

                    const commandRequest = requests.find(
                        (item) => item.method === 'POST' && item.url.endsWith('/v1/command'),
                    );
                    assert(commandRequest?.body);
                    const commandBody = JSON.parse(commandRequest.body);
                    assert.strictEqual(commandBody.tenant, 'nunncloud');
                    assert.strictEqual(commandBody.command, 'repo.control.workflow.diagnose');
                    assert.strictEqual(
                        commandBody.payload.repository,
                        'Codynunn42/SentinelOS-NON-DEMO',
                    );
                    assert.strictEqual(commandBody.payload.runId, '45000654154');

                    const localReceipt = await request(app)
                        .get(
                            `/api/executive/receipts/${res.body.data.governedExecution.localReceiptId}`,
                        )
                        .set('X-Principal-Id', principal);
                    assert.strictEqual(localReceipt.status, 200);
                    assert.strictEqual(
                        localReceipt.body.data.payload.remoteReceiptId,
                        'rcpt_hosted_connector_001',
                    );
                } finally {
                    globalThis.fetch = originalFetch;
                    for (const name of envNames) {
                        restoreEnv(name, previous[name]);
                    }
                }
            });

            it('should reject an unapproved governed connector host', async () => {
                const previous = {
                    baseUrl: process.env.SENTINEL_AI_BASE_URL,
                    scanPath: process.env.SENTINEL_AI_SCAN_PATH,
                    scanMode: process.env.SENTINEL_AI_SCAN_MODE,
                    allowedHosts: process.env.SENTINEL_AI_ALLOWED_HOSTS,
                    apiKey: process.env.SENTINEL_AI_API_KEY,
                };
                const originalFetch = globalThis.fetch;
                let outboundRequests = 0;

                process.env.SENTINEL_AI_BASE_URL = 'https://unapproved.example.test';
                process.env.SENTINEL_AI_SCAN_PATH = '/v1/command';
                process.env.SENTINEL_AI_SCAN_MODE = 'governed_command';
                process.env.SENTINEL_AI_ALLOWED_HOSTS = 'sentinel.example.test';
                process.env.SENTINEL_AI_API_KEY = 'connector-test-key';
                globalThis.fetch = (async (
                    _input: RequestInfo | URL,
                    _init?: RequestInit,
                ): Promise<Response> => {
                    outboundRequests += 1;
                    return new Response(
                        JSON.stringify({ status: 'ok' }),
                        { status: 200, headers: { 'content-type': 'application/json' } },
                    );
                }) as typeof fetch;

                try {
                    const res = await request(app)
                        .post('/api/executive/sentinel-ai/scan')
                        .set('X-Principal-Id', principal)
                        .send({ runId: '45000654154' });

                    assert.strictEqual(res.status, 503);
                    assert.strictEqual(res.body.code, 'SENTINEL_AI_HOST_NOT_ALLOWED');
                    assert.strictEqual(outboundRequests, 0);
                } finally {
                    globalThis.fetch = originalFetch;
                    restoreEnv('SENTINEL_AI_BASE_URL', previous.baseUrl);
                    restoreEnv('SENTINEL_AI_SCAN_PATH', previous.scanPath);
                    restoreEnv('SENTINEL_AI_SCAN_MODE', previous.scanMode);
                    restoreEnv('SENTINEL_AI_ALLOWED_HOSTS', previous.allowedHosts);
                    restoreEnv('SENTINEL_AI_API_KEY', previous.apiKey);
                }
            });

            it('should require a safe runId before governed execution', async () => {
                const previous = {
                    baseUrl: process.env.SENTINEL_AI_BASE_URL,
                    scanPath: process.env.SENTINEL_AI_SCAN_PATH,
                    scanMode: process.env.SENTINEL_AI_SCAN_MODE,
                    allowedHosts: process.env.SENTINEL_AI_ALLOWED_HOSTS,
                    apiKey: process.env.SENTINEL_AI_API_KEY,
                };
                const originalFetch = globalThis.fetch;
                let commandRequests = 0;

                process.env.SENTINEL_AI_BASE_URL = 'https://sentinel.example.test';
                process.env.SENTINEL_AI_SCAN_PATH = '/v1/command';
                process.env.SENTINEL_AI_SCAN_MODE = 'governed_command';
                process.env.SENTINEL_AI_ALLOWED_HOSTS = 'sentinel.example.test';
                process.env.SENTINEL_AI_API_KEY = 'connector-test-key';
                globalThis.fetch = (async (
                    _input: RequestInfo | URL,
                    init?: RequestInit,
                ): Promise<Response> => {
                    if (String(init?.method || 'GET') === 'POST') {
                        commandRequests += 1;
                    }
                    return new Response(
                        JSON.stringify({ status: 'ok' }),
                        { status: 200, headers: { 'content-type': 'application/json' } },
                    );
                }) as typeof fetch;

                try {
                    const res = await request(app)
                        .post('/api/executive/sentinel-ai/scan')
                        .set('X-Principal-Id', principal)
                        .send({ runId: '../unsafe run' });

                    assert.strictEqual(res.status, 400);
                    assert.strictEqual(res.body.code, 'INVALID_SENTINEL_RUN_ID');
                    assert.strictEqual(commandRequests, 0);
                } finally {
                    globalThis.fetch = originalFetch;
                    restoreEnv('SENTINEL_AI_BASE_URL', previous.baseUrl);
                    restoreEnv('SENTINEL_AI_SCAN_PATH', previous.scanPath);
                    restoreEnv('SENTINEL_AI_SCAN_MODE', previous.scanMode);
                    restoreEnv('SENTINEL_AI_ALLOWED_HOSTS', previous.allowedHosts);
                    restoreEnv('SENTINEL_AI_API_KEY', previous.apiKey);
                }
            });

            it('should reject a mismatched hosted receipt', async () => {
                const envNames = [
                    'SENTINEL_AI_BASE_URL',
                    'SENTINEL_AI_SCAN_PATH',
                    'SENTINEL_AI_SCAN_MODE',
                    'SENTINEL_AI_ALLOWED_HOSTS',
                    'SENTINEL_AI_API_KEY',
                ];
                const previous = Object.fromEntries(
                    envNames.map((name) => [name, process.env[name]]),
                );
                const originalFetch = globalThis.fetch;

                process.env.SENTINEL_AI_BASE_URL = 'https://sentinel.example.test';
                process.env.SENTINEL_AI_SCAN_PATH = '/v1/command';
                process.env.SENTINEL_AI_SCAN_MODE = 'governed_command';
                process.env.SENTINEL_AI_ALLOWED_HOSTS = 'sentinel.example.test';
                process.env.SENTINEL_AI_API_KEY = 'connector-test-key';
                globalThis.fetch = (async (
                    input: RequestInfo | URL,
                    init?: RequestInit,
                ): Promise<Response> => {
                    const url = String(input);
                    if (String(init?.method || 'GET') === 'POST') {
                        return new Response(
                            JSON.stringify({
                                status: 'executed',
                                command: 'repo.control.workflow.diagnose',
                                result: {
                                    executionMode: 'read_only_diagnosis',
                                    bypassPrevented: true,
                                    diagnosis: { state: 'diagnosed' },
                                },
                                receipt: {
                                    receiptId: 'rcpt_remote',
                                },
                            }),
                            { status: 200, headers: { 'content-type': 'application/json' } },
                        );
                    }

                    if (url.includes('/v1/receipts/')) {
                        return new Response(
                            JSON.stringify({
                                status: 'ok',
                                receiptId: 'rcpt_remote',
                                receipt: {
                                    receiptId: 'rcpt_other',
                                    command: 'repo.control.workflow.diagnose',
                                    tenantId: 'nunncloud',
                                    verified: true,
                                },
                            }),
                            { status: 200, headers: { 'content-type': 'application/json' } },
                        );
                    }

                    return new Response(
                        JSON.stringify({ status: 'ok' }),
                        { status: 200, headers: { 'content-type': 'application/json' } },
                    );
                }) as typeof fetch;

                try {
                    const res = await request(app)
                        .post('/api/executive/sentinel-ai/scan')
                        .set('X-Principal-Id', principal)
                        .send({ runId: '45000654154' });

                    assert.strictEqual(res.status, 502);
                    assert.strictEqual(
                        res.body.code,
                        'SENTINEL_AI_RECEIPT_MISMATCH',
                    );
                } finally {
                    globalThis.fetch = originalFetch;
                    for (const name of envNames) {
                        restoreEnv(name, previous[name]);
                    }
                }
            });
        });
        it('should record MOB template run', async () => {
            const res = await request(app)
                .post('/api/executive/closeout/mob-runs')
                .set('X-Principal-Id', principal)
                .send({ status: 'completed' });

            assert.strictEqual(res.status, 201);
            assert.strictEqual(res.body.data.status, 'completed');
            assert.strictEqual(res.body.data.principalId, principal);
        });

        it('should list MOB template runs', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/mob-runs?limit=5')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert(Array.isArray(res.body.data));
            assert.strictEqual(typeof res.body.total, 'number');
            assert.strictEqual(typeof res.body.summary.total, 'number');
            assert.strictEqual(typeof res.body.summary.successRate, 'number');
            assert(Array.isArray(res.body.timeseries));
        });

        it('should filter MOB template runs by status', async () => {
            await request(app)
                .post('/api/executive/closeout/mob-runs')
                .set('X-Principal-Id', principal)
                .send({ status: 'failed' });

            const res = await request(app)
                .get('/api/executive/closeout/mob-runs?status=failed&windowDays=30')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            res.body.data.forEach((row: any) => {
                assert.strictEqual(row.status, 'failed');
            });
        });

        it('should export MOB runs as CSV', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/mob-runs/export?format=csv&windowDays=30')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('text/csv'), true);
            assert(res.text.includes('ID,PrincipalId,Executor,Status,Timestamp,Notes'));
        });

        it('should export MOB runs as JSON', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/mob-runs/export?format=json')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('application/json'), true);
            assert(Array.isArray(res.body));
        });

        it('should reject invalid MOB export format', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/mob-runs/export?format=xml')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 400);
            assert.strictEqual(res.body.code, 'INVALID_EXPORT_FORMAT');
        });

        it('should export closeout bundle as JSON', async () => {
            const res = await request(app)
                .get('/api/executive/closeout/export-bundle?windowDays=30&status=all')
                .set('X-Principal-Id', principal);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.headers['content-type'].includes('application/json'), true);
            assert.strictEqual(res.body.principalId, principal);
            assert(res.body.exportedAt);
            assert(res.body.closeoutState);
            assert(Array.isArray(res.body.mobRuns.data));
            assert(res.body.mobRuns.summary);
            assert(Array.isArray(res.body.mobRuns.timeseries));
        });
    });

    describe('Pre-auth Rate Limiting', () => {
        it('should reject the 101st request even when untrusted identity values rotate', async () => {
            const prevAuthEnabled = process.env.AUTH_ENABLED;
            const prevApiAuth = process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED;
            const prevToken = process.env.AUTH_BEARER_TOKEN;
            const prevTrustProxyHops = process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS;

            process.env.AUTH_ENABLED = 'true';
            process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED = 'true';
            process.env.AUTH_BEARER_TOKEN = 'known-good-token';
            process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS = '1';

            const rateLimitApp = express();
            mountApiRoutes(rateLimitApp);

            try {
                for (let i = 0; i < 100; i += 1) {
                    const fakePayload = Buffer.from(JSON.stringify({ sub: `attacker-${i}` })).toString('base64url');
                    const fakeJwt = `e30.${fakePayload}.signature-${i}`;
                    const res = await request(rateLimitApp)
                        .get('/api/executive/receipts')
                        .set('X-Forwarded-For', `198.51.100.${(i % 200) + 1}`)
                        .set('X-Principal-Id', `rotating-${i}@example.com`)
                        .set('Authorization', ['Bearer', fakeJwt].join(' '));

                    assert.strictEqual(res.status, 401);
                    assert.strictEqual(res.body.code, 'MISSING_OR_INVALID_BEARER');
                }

                const blocked = await request(rateLimitApp)
                    .get('/api/executive/receipts')
                    .set('X-Forwarded-For', '203.0.113.101')
                    .set('X-Principal-Id', 'rotating-101@example.com')
                    .set('Authorization', '******');

                assert.strictEqual(blocked.status, 429);
                assert.strictEqual(blocked.body.code, 'RATE_LIMIT_EXCEEDED');
            } finally {
                restoreEnv('AUTH_ENABLED', prevAuthEnabled);
                restoreEnv('EXECUTIVE_DESK_API_AUTH_REQUIRED', prevApiAuth);
                restoreEnv('AUTH_BEARER_TOKEN', prevToken);
                restoreEnv('EXECUTIVE_DESK_TRUST_PROXY_HOPS', prevTrustProxyHops);
            }
        });
    });

    describe('Error Handling', () => {
        it('should return 404 for unknown endpoint', async () => {
            const res = await request(app)
                .get('/api/executive/unknown')
                .set('X-Principal-Id', 'user@example.com');

            assert.strictEqual(res.status, 404);
            assert.strictEqual(res.body.code, 'NOT_FOUND');
        });

        it('should include request ID in response', async () => {
            const res = await request(app)
                .get('/api/executive/receipts')
                .set('X-Principal-Id', 'user@example.com');

            assert(res.headers['x-request-id']);
        });

        it('should include rate limit headers', async () => {
            const res = await request(app)
                .get('/api/executive/receipts')
                .set('X-Principal-Id', 'user@example.com');

            assert(res.headers['x-ratelimit-remaining']);
            assert(res.headers['x-ratelimit-reset']);
        });
    });
});
