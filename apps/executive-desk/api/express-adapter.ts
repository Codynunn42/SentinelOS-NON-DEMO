/**
 * Express Adapter for Executive Desk API
 * Mounts all routes, handles middleware, and error handling
 */

import express, {
    Express,
    Request,
    Response,
    NextFunction,
    Router,
} from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { receiptQueriesService } from './receipt-queries';
import { delegationQueriesService } from './delegation-queries';
import { getRiskApiService } from './risk-api';
import {
    getCloseoutState,
    getMobRuns,
    recordMobRun,
    saveCloseoutState,
    validateCloseoutUpdate,
} from './closeout-state';
import { handleCommand, ProxyCommandRequest } from '../proxy/command-handler';
import { getReceiptLedger } from '../services/receipt-ledger';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, '..', 'public');
const executiveDeskRoot = path.join(__dirname, '..');
const sovereignDemoDir = path.join(
    executiveDeskRoot,
    'government-readiness',
    'pilot-packages',
    'cisa-doe-sovereign-demo',
);

type SentinelAiConnectionConfig = {
    baseUrl: string;
    healthPath: string;
    scanPath: string;
    signInPath: string;
    bearerToken: string;
    apiKey: string;
    apiKeyHeader: string;
    timeoutMs: number;
    allowedHosts: string[];
    scanMode: string;
};

type SignInResponse = {
    session: {
        principalId: string;
        accessToken: string;
        expiresAt: string;
    };
    sentinel: {
        configured: boolean;
        baseUrl: string | null;
        signInUrl: string | null;
    };
};

type SentinelAiScanSection = {
    heading: string;
    items: string[];
};

type SentinelAiEfficiencyPlan = {
    costReduction: string[];
    latencyReduction: string[];
    computeOptimization: string[];
    greenMode: string[];
};

type SentinelAiReasoningLens = {
    mode: string;
    objective: string;
    priorities: string[];
    constraints: string[];
};

type SentinelAiRemoteProbe = {
    configured: boolean;
    reachable: boolean;
    healthUrl: string | null;
    scanUrl: string | null;
    statusCode?: number;
    payload?: unknown;
    error?: string;
};

type SentinelAiScanResponse = {
    generatedAt: string;
    currentPosture: string;
    remote: SentinelAiRemoteProbe;
    reasoningLens: SentinelAiReasoningLens;
    localSignals: SentinelAiScanSection[];
    efficiencyPlan: SentinelAiEfficiencyPlan;
    readyToGo: string[];
    focusAreas: string[];
    hardeningPaths: string[];
    recommendedCourse: string[];
    governedExecution?: {
        mode: 'hosted_governed_diagnosis';
        status: 'executed';
        command: 'repo.control.workflow.diagnose';
        endpoint: string;
        requestId: string;
        idempotencyKey: string;
        remoteReceiptId: string;
        localReceiptId: string;
        diagnosis: Record<string, unknown>;
    };
};

// Type extensions for request context
declare global {
    namespace Express {
        interface Request {
            principalId?: string;
            requestId?: string;
            tokenScopes?: string[];
            authenticatedTokenPayload?: Record<string, unknown>;
        }
    }
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 100;

function authEnabled(): boolean {
    return String(process.env.AUTH_ENABLED || 'false').toLowerCase() === 'true';
}

function apiAuthEnabled(): boolean {
    const explicit = String(process.env.EXECUTIVE_DESK_API_AUTH_REQUIRED || '').trim().toLowerCase();
    if (explicit === 'true') {
        return true;
    }
    if (explicit === 'false') {
        return false;
    }
    return authEnabled();
}

function httpsRequired(): boolean {
    return String(process.env.EXECUTIVE_DESK_REQUIRE_HTTPS || 'false').toLowerCase() === 'true';
}

function configureTrustedProxy(app: Express): void {
    const configuredHops = String(process.env.EXECUTIVE_DESK_TRUST_PROXY_HOPS || '').trim();
    if (!configuredHops) {
        return;
    }

    if (!/^[12]$/.test(configuredHops)) {
        throw new Error('EXECUTIVE_DESK_TRUST_PROXY_HOPS must be an integer between 1 and 2');
    }
    const hops = Number(configuredHops);

    // Trust only the explicitly configured number of managed ingress hops.
    // This lets Express derive req.ip from the verified proxy chain without
    // accepting arbitrary client-supplied X-Forwarded-For values.
    app.set('trust proxy', hops);
}

function scopeEnforcementEnabled(): boolean {
    return String(process.env.ENTRA_SCOPE_ENFORCEMENT || 'false').toLowerCase() === 'true';
}

function allowUserImpersonationFallback(): boolean {
    return String(process.env.ENTRA_ALLOW_USER_IMPERSONATION_FALLBACK || 'true').toLowerCase() === 'true';
}

function getExpectedProxyToken(): string {
    const token = process.env.AUTH_BEARER_TOKEN || process.env.JWT_SECRET;
    return String(token || '').trim();
}

function hasExplicitAuthBearerToken(): boolean {
    return Boolean(String(process.env.AUTH_BEARER_TOKEN || '').trim());
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
    const segments = token.split('.');
    if (segments.length !== 3) {
        return null;
    }

    try {
        const payload = segments[1]
            .replace(/-/g, '+')
            .replace(/_/g, '/');
        const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
        const decoded = Buffer.from(padded, 'base64').toString('utf8');
        return JSON.parse(decoded) as Record<string, unknown>;
    } catch {
        return null;
    }
}

function parseScopes(raw: unknown): string[] {
    if (typeof raw !== 'string') {
        return [];
    }

    return raw
        .split(/[\s,]+/)
        .map((scope) => scope.trim())
        .filter(Boolean);
}

function getBearerToken(req: Request): string {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    return match?.[1]?.trim() || '';
}

function getPrincipalFromJwt(token: string): string {
    const payload = decodeJwtPayload(token);
    if (!payload) {
        return '';
    }

    const candidateKeys = ['upn', 'preferred_username', 'email', 'sub'];
    for (const key of candidateKeys) {
        const value = payload[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }

    return '';
}

function getPreAuthRateLimitKey(req: Request): string {
    // This limiter runs before authentication, so request-supplied identity
    // headers, bearer claims, and forwarded-client IP headers are untrusted and
    // must not select the bucket. Use the immediate socket peer instead.
    return ipKeyGenerator(req.socket.remoteAddress || req.ip || 'unknown');
}

function getRequestScopes(req: Request): string[] {
    const scopes = new Set<string>();
    const payload = req.authenticatedTokenPayload;

    if (payload) {
        parseScopes(payload.scp).forEach((scope) => scopes.add(scope));
        parseScopes(payload.scope).forEach((scope) => scopes.add(scope));
    }

    return Array.from(scopes);
}

function setAuthenticatedTokenPayload(req: Request, token: string): void {
    if (!hasExplicitAuthBearerToken()) {
        delete req.authenticatedTokenPayload;
        return;
    }

    const payload = decodeJwtPayload(token);
    if (payload) {
        req.authenticatedTokenPayload = payload;
        return;
    }

    delete req.authenticatedTokenPayload;
}

function requireScopes(requiredScopes: string[], mode: 'any' | 'all' = 'any') {
    return (req: Request, res: Response, next: NextFunction): void => {
        if (!scopeEnforcementEnabled()) {
            next();
            return;
        }

        const granted = getRequestScopes(req);
        req.tokenScopes = granted;

        const hasRequired = mode === 'all'
            ? requiredScopes.every((scope) => granted.includes(scope))
            : requiredScopes.some((scope) => granted.includes(scope));

        if (!hasRequired) {
            const legacyFallback = allowUserImpersonationFallback() && granted.includes('user_impersonation');
            if (legacyFallback) {
                next();
                return;
            }

            res.status(403).json({
                error: 'Forbidden',
                details: 'Token does not include required scope',
                code: 'MISSING_REQUIRED_SCOPE',
                requiredScopes,
                grantedScopes: granted,
            });
            return;
        }

        next();
    };
}

function buildReasoningLens(): SentinelAiReasoningLens {
    const mode = String(process.env.SENTINEL_AI_REASONING_LENS || 'quantitative_accuracy').trim() || 'quantitative_accuracy';

    return {
        mode,
        objective: 'Optimize for accuracy, traceable problem solving, and defensible evidence before speed or headline throughput.',
        priorities: [
            'Quantify problem decomposition and mission-scope fit before recommending action.',
            'Separate verified evidence from proposed next steps in every decision artifact.',
            'Prefer repeatability, variance tracking, and reproducibility over one-off benchmark claims.',
            'Use latency metrics to detect risk to accuracy and operator trust, not as standalone success criteria.'
        ],
        constraints: [
            'No privileged execution should open without governance, receipts, and explicit approval boundaries.',
            'Synthetic results must be labeled synthetic until independently reproduced or compared with hosted execution.',
            'Hosted Sentinel AI optimization remains gated until SENTINEL_AI_BASE_URL and auth controls are configured.'
        ],
    };
}

function getSentinelAiConnectionConfig(): SentinelAiConnectionConfig {
    const baseUrl = String(process.env.SENTINEL_AI_BASE_URL || '').trim();
    const bearerToken = String(process.env.SENTINEL_AI_BEARER_TOKEN || '').trim();
    const apiKey = String(process.env.SENTINEL_AI_API_KEY || '').trim();
    const apiKeyHeader = String(process.env.SENTINEL_AI_API_KEY_HEADER || 'x-api-key').trim() || 'x-api-key';
    const timeoutMs = Number.parseInt(String(process.env.SENTINEL_AI_TIMEOUT_MS || '5000'), 10);
    const allowedHosts = String(process.env.SENTINEL_AI_ALLOWED_HOSTS || '')
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean);

    return {
        baseUrl,
        healthPath: String(process.env.SENTINEL_AI_HEALTH_PATH || '/health').trim(),
        scanPath: String(process.env.SENTINEL_AI_SCAN_PATH || '/scan').trim(),
        signInPath: String(process.env.SENTINEL_AI_SIGNIN_PATH || '/auth/signin').trim(),
        bearerToken,
        apiKey,
        apiKeyHeader,
        timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 5000,
        allowedHosts,
        scanMode: String(process.env.SENTINEL_AI_SCAN_MODE || 'local_synthesis').trim().toLowerCase(),
    };
}

function buildRemoteAuthHeaders(config: SentinelAiConnectionConfig): Record<string, string> {
    const headers: Record<string, string> = {};

    if (config.bearerToken) {
        headers.authorization = `Bearer ${config.bearerToken}`;
    }

    if (config.apiKey) {
        headers[config.apiKeyHeader] = config.apiKey;
    }

    return headers;
}

function joinRemoteUrl(baseUrl: string, endpointPath: string): string {
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const normalizedPath = endpointPath.startsWith('/') ? endpointPath.slice(1) : endpointPath;
    return new URL(normalizedPath, normalizedBase).toString();
}

function connectorError(
    message: string,
    statusCode: number,
    code: string,
): Error {
    return Object.assign(new Error(message), { statusCode, code });
}

function normalizePrincipalId(value: unknown): string {
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    return '';
}

async function signInWithSentinelAi(email: string, password: string): Promise<SignInResponse> {
    const config = getSentinelAiConnectionConfig();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    if (!config.baseUrl) {
        throw Object.assign(new Error('SENTINEL_AI_BASE_URL is not configured'), {
            statusCode: 503,
            code: 'SENTINEL_AI_NOT_CONFIGURED',
        });
    }

    const signInUrl = joinRemoteUrl(config.baseUrl, config.signInPath || '/auth/signin');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
        const response = await fetch(signInUrl, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                ...buildRemoteAuthHeaders(config),
            },
            body: JSON.stringify({ email, password, client: 'executive-desk' }),
            signal: controller.signal,
        });

        const rawText = await response.text();
        const payload = rawText ? JSON.parse(rawText) : {};

        if (!response.ok) {
            const message = typeof payload?.error === 'string'
                ? payload.error
                : typeof payload?.message === 'string'
                    ? payload.message
                    : `Sentinel AI sign-in failed with ${response.status}`;

            throw Object.assign(new Error(message), {
                statusCode: response.status === 401 ? 401 : 502,
                code: response.status === 401 ? 'INVALID_CREDENTIALS' : 'SENTINEL_AI_SIGNIN_FAILED',
            });
        }

        const principalId = normalizePrincipalId(payload?.principalId)
            || normalizePrincipalId(payload?.user?.principalId)
            || normalizePrincipalId(payload?.user?.email)
            || email;

        const accessToken = normalizePrincipalId(payload?.accessToken)
            || normalizePrincipalId(payload?.token)
            || principalId;

        return {
            session: {
                principalId,
                accessToken,
                expiresAt: normalizePrincipalId(payload?.expiresAt) || expiresAt,
            },
            sentinel: {
                configured: true,
                baseUrl: config.baseUrl,
                signInUrl,
            },
        };
    } catch (error) {
        if (error instanceof SyntaxError) {
            throw Object.assign(new Error('Sentinel AI sign-in returned a non-JSON payload'), {
                statusCode: 502,
                code: 'SENTINEL_AI_INVALID_RESPONSE',
            });
        }

        if (error instanceof Error && 'statusCode' in error) {
            throw error;
        }

        throw Object.assign(
            new Error(error instanceof Error ? error.message : 'Unable to reach Sentinel AI sign-in endpoint'),
            {
                statusCode: 502,
                code: 'SENTINEL_AI_UNREACHABLE',
            },
        );
    } finally {
        clearTimeout(timeout);
    }
}

async function readArtifact(relativePath: string): Promise<string> {
    const artifactPath = path.join(executiveDeskRoot, relativePath);
    try {
        return await readFile(artifactPath, 'utf8');
    } catch {
        return '';
    }
}

function collectMatchingLines(content: string, needles: string[]): string[] {
    const lines = content.split(/\r?\n/);
    const matches: string[] = [];

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
            continue;
        }

        if (needles.some((needle) => trimmed.includes(needle))) {
            matches.push(trimmed);
        }
    }

    return matches.slice(0, 12);
}

function buildHardeningPaths(): string[] {
    return [
        'Connect Executive Desk to a hosted Sentinel AI endpoint through SENTINEL_AI_BASE_URL instead of a local process.',
        'Protect the remote Sentinel AI endpoint with bearer auth or API gateway policy before any scan traffic is allowed.',
        'Keep /proxy/command behind AUTH_ENABLED=true, rate limiting, and a trusted gateway/WAF path.',
        'Move receipts and scan evidence to durable storage so remote assessments remain auditable.',
        'Publish HTTPS-only ingress, CORS allowlists, and rollback steps before enabling any production execution workflow.',
        'Keep public GPT concierge scope read-only and route privileged work through authenticated Executive Desk flows.',
        'Use hosted Sentinel AI to assess operating cost once the connection is live, then trim idle services, excess retention, and unused compute.',
        'Apply the known green energy module to prefer lower-carbon execution windows and consolidate inactive workloads where policy allows.',
    ];
}

function buildEfficiencyPlan(): SentinelAiEfficiencyPlan {
    return {
        costReduction: [
            'Use Sentinel AI to identify idle services, unused retention, and low-value scans after the connection is live.',
            'Reduce operating spend by trimming duplicate workflows and offloading repetitive review work to the hosted scan path.',
        ],
        latencyReduction: [
            'Shorten decision loops by caching remote health results and minimizing payload size for scan requests.',
            'Prefer the lowest-latency hosted path that keeps the Executive Desk governance checks intact.',
        ],
        computeOptimization: [
            'Increase compute only for approved bottlenecks while right-sizing everything else.',
            'Consolidate inactive workloads and direct compute toward the highest-value executive workflows.',
        ],
        greenMode: [
            'Enable the known green energy module to bias execution toward lower-carbon windows and placement.',
            'Prefer carbon-aware scheduling and consolidate workloads when policy and availability allow it.',
        ],
    };
}

function buildReadyToGo(sections: SentinelAiScanSection[]): string[] {
    const ready = [
        'Executive Desk architecture, governance doctrine, and evidence-first decision method are already established.',
        'Government outreach binder, executive messaging, and relationship-first positioning are already documented.',
        'GBP mission package structure and closeout-state support are already available for the operating runbook.',
        'Gate 6 to Gate 8 are verified, so the local read-only platform can support demos and receipts.',
        'Sentinel AI remote probing, scan routing, and efficiency planning are already wired into the Executive Desk API.',
    ];

    if (sections.some((section) => section.heading.includes('Government readiness'))) {
        ready.push('Government readiness signals are already present in the scan inputs and can be used as the starting point for outreach work.');
    }

    return ready;
}

function buildFocusAreas(remote: SentinelAiRemoteProbe, sections: SentinelAiScanSection[], focusHint: string): string[] {
    const focus = [
        'GBP mission package references linked into the operating runbook and cadence tracker.',
        'Government relationship building and readiness to start the first engagement.',
        'Customer-facing pilot material, discovery flow, and executive one-pager polish.',
        'Sentinel AI runtime verification so the hosted connection can return read-only evidence-backed output.',
        'Revenue motion: convert outreach into pilot meetings, advisory work, and repeatable engagement offers.',
    ];

    if (!remote.configured) {
        focus.unshift('Connect the hosted Sentinel AI endpoint before attempting scan-driven course setting.');
    } else if (!remote.reachable) {
        focus.unshift('Fix Sentinel AI connectivity or auth before treating it as the operating source of truth.');
    }

    if (focusHint) {
        focus.unshift(`User logic focus: ${focusHint}`);
    }

    if (sections.some((section) => section.heading.includes('Launch hardening'))) {
        focus.push('Keep hardening and evidence quality ahead of any public claims or new commitments.');
    }

    if (sections.some((section) => section.heading.includes('Government readiness'))) {
        focus.push('Use government readiness signals to decide which GBP artifacts should be polished first.');
    }

    return focus;
}

function buildRecommendedCourse(
    remote: SentinelAiRemoteProbe,
    sections: SentinelAiScanSection[],
    focusAreas: string[],
): string[] {
    const course = [
        'Use Sentinel AI as a hosted service through Executive Desk rather than relying on a local runtime.',
        'Wire SENTINEL_AI_BASE_URL, SENTINEL_AI_HEALTH_PATH, and SENTINEL_AI_SCAN_PATH into the Executive Desk runtime.',
        'Require a bearer token or gateway policy before allowing Sentinel AI scan traffic.',
        'Keep the local Executive Desk loop read-only until production auth, durable receipts, and gateway controls are fully enabled.',
        'Use the Government Readiness and Integration Checklist signals as the decision baseline for course correction.',
        'After the connection is live, have Sentinel AI analyze operating cost, then recommend compute, retention, and workflow reductions that lower spend without breaking governance.',
        'Enable the known green energy module to bias execution toward lower-carbon placement and scheduling where the hosting platform supports it.',
    ];

    if (!remote.configured) {
        course.unshift('No remote Sentinel AI endpoint is configured yet, so the next step is to connect a hosted service before enabling scans.');
    } else if (remote.reachable) {
        course.unshift('A remote Sentinel AI endpoint is reachable; keep the connection behind auth and use it for scan-driven course setting.');
    } else {
        course.unshift('A remote Sentinel AI endpoint is configured but not reachable; fix connectivity or authentication before using it as the operating source of truth.');
    }

    if (sections.length > 0) {
        course.push('Use the current checklist and roadmap signals to prioritize public presence, concierge scope, and production hardening in that order.');
    }

    course.push(`Primary focus areas: ${focusAreas.slice(0, 3).join('; ')}.`);

    return course;
}

async function probeRemoteSentinelAi(): Promise<SentinelAiRemoteProbe> {
    const config = getSentinelAiConnectionConfig();

    if (!config.baseUrl) {
        return {
            configured: false,
            reachable: false,
            healthUrl: null,
            scanUrl: null,
            error: 'SENTINEL_AI_BASE_URL is not configured',
        };
    }

    const healthUrl = joinRemoteUrl(config.baseUrl, config.healthPath || '/health');
    const scanUrl = joinRemoteUrl(config.baseUrl, config.scanPath || '/scan');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
        const response = await fetch(healthUrl, {
            method: 'GET',
            headers: buildRemoteAuthHeaders(config),
            redirect: 'error',
            signal: controller.signal,
        });

        const text = await response.text();
        let payload: unknown = text;

        try {
            payload = text ? JSON.parse(text) : text;
        } catch {
            payload = text;
        }

        return {
            configured: true,
            reachable: response.ok,
            healthUrl,
            scanUrl,
            statusCode: response.status,
            payload,
        };
    } catch (error) {
        return {
            configured: true,
            reachable: false,
            healthUrl,
            scanUrl,
            error: error instanceof Error ? error.message : 'Unable to reach Sentinel AI',
        };
    } finally {
        clearTimeout(timeout);
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireGovernedSentinelCommandUrl(
    config: SentinelAiConnectionConfig,
): URL {
    if (!config.baseUrl) {
        throw connectorError(
            'SENTINEL_AI_BASE_URL is not configured',
            503,
            'SENTINEL_AI_NOT_CONFIGURED',
        );
    }

    let baseUrl: URL;
    try {
        baseUrl = new URL(config.baseUrl);
    } catch {
        throw connectorError(
            'SENTINEL_AI_BASE_URL must be a valid absolute URL',
            503,
            'SENTINEL_AI_INVALID_BASE_URL',
        );
    }

    if (
        baseUrl.protocol !== 'https:'
        || baseUrl.username
        || baseUrl.password
        || baseUrl.port
        || baseUrl.search
        || baseUrl.hash
        || baseUrl.pathname !== '/'
    ) {
        throw connectorError(
            'SENTINEL_AI_BASE_URL must be an HTTPS origin without credentials, query, fragment, or path',
            503,
            'SENTINEL_AI_INVALID_BASE_URL',
        );
    }

    if (
        config.allowedHosts.length === 0
        || !config.allowedHosts.includes(baseUrl.hostname.toLowerCase())
    ) {
        throw connectorError(
            'SENTINEL_AI_BASE_URL host is not in SENTINEL_AI_ALLOWED_HOSTS',
            503,
            'SENTINEL_AI_HOST_NOT_ALLOWED',
        );
    }

    if (config.scanPath !== '/v1/command') {
        throw connectorError(
            'SENTINEL_AI_SCAN_PATH must be /v1/command for governed command mode',
            503,
            'SENTINEL_AI_INVALID_COMMAND_PATH',
        );
    }

    if (!config.apiKey) {
        throw connectorError(
            'SENTINEL_AI_API_KEY is required for governed command mode',
            503,
            'SENTINEL_AI_API_KEY_NOT_CONFIGURED',
        );
    }

    if (config.apiKeyHeader.toLowerCase() !== 'x-api-key') {
        throw connectorError(
            'SENTINEL_AI_API_KEY_HEADER must be x-api-key for governed command mode',
            503,
            'SENTINEL_AI_INVALID_API_KEY_HEADER',
        );
    }

    return new URL('/v1/command', baseUrl);
}

async function fetchRemoteJson(
    url: URL,
    init: RequestInit,
    timeoutMs: number,
): Promise<{ response: globalThis.Response; payload: Record<string, unknown> }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            ...init,
            redirect: 'error',
            signal: controller.signal,
        });
        const text = await response.text();
        let payload: unknown = text ? null : {};

        if (text) {
            try {
                payload = JSON.parse(text);
            } catch {
                throw connectorError(
                    'Sentinel AI returned a non-JSON response',
                    502,
                    'SENTINEL_AI_INVALID_RESPONSE',
                );
            }
        }

        if (!isRecord(payload)) {
            throw connectorError(
                'Sentinel AI returned an invalid response object',
                502,
                'SENTINEL_AI_INVALID_RESPONSE',
            );
        }

        return { response, payload };
    } catch (error) {
        if (error instanceof Error && 'statusCode' in error) {
            throw error;
        }

        throw connectorError(
            error instanceof Error ? error.message : 'Unable to reach Sentinel AI',
            502,
            'SENTINEL_AI_UNREACHABLE',
        );
    } finally {
        clearTimeout(timeout);
    }
}

async function executeGovernedSentinelDiagnosis(
    principalId: string,
    runId: string,
    requestId: string,
): Promise<NonNullable<SentinelAiScanResponse['governedExecution']>> {
    const config = getSentinelAiConnectionConfig();
    const commandUrl = requireGovernedSentinelCommandUrl(config);
    const normalizedRunId = runId.trim();

    if (
        !normalizedRunId
        || normalizedRunId.length > 160
        || !/^[A-Za-z0-9._:/-]+$/.test(normalizedRunId)
    ) {
        throw connectorError(
            'runId is required and must contain 1-160 safe identifier characters',
            400,
            'INVALID_SENTINEL_RUN_ID',
        );
    }

    const idempotencyKey = createHash('sha256')
        .update(`${principalId}\n${normalizedRunId}\nrepo.control.workflow.diagnose`)
        .digest('hex');
    const { response, payload } = await fetchRemoteJson(
        commandUrl,
        {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-request-id': requestId,
                [config.apiKeyHeader]: config.apiKey,
            },
            body: JSON.stringify({
                tenant: 'nunncloud',
                command: 'repo.control.workflow.diagnose',
                commandId: idempotencyKey,
                payload: {
                    principalId,
                    repository: 'Codynunn42/SentinelOS-NON-DEMO',
                    workflowName: 'Sentinel Actions Diagnostic',
                    runId: normalizedRunId,
                },
                metadata: {
                    actor: principalId,
                    source: 'executive-desk',
                    requestId,
                    purpose: 'bounded-read-only-hosted-connector-verification',
                    idempotencyKey,
                },
            }),
        },
        config.timeoutMs,
    );

    if (!response.ok) {
        throw connectorError(
            `Sentinel AI governed diagnosis was rejected with HTTP ${response.status}`,
            502,
            'SENTINEL_AI_COMMAND_REJECTED',
        );
    }

    const result = isRecord(payload.result) ? payload.result : null;
    const receipt = isRecord(payload.receipt) ? payload.receipt : null;
    const remoteReceiptId = receipt
        && typeof receipt.receiptId === 'string'
        && receipt.receiptId.length <= 200
        && /^[A-Za-z0-9._:-]+$/.test(receipt.receiptId)
        ? receipt.receiptId
        : '';
    const diagnosis = result && isRecord(result.diagnosis)
        ? result.diagnosis
        : null;

    if (
        payload.status !== 'executed'
        || payload.command !== 'repo.control.workflow.diagnose'
        || !result
        || result.executionMode !== 'read_only_diagnosis'
        || result.bypassPrevented !== true
        || !remoteReceiptId
        || !diagnosis
    ) {
        throw connectorError(
            'Sentinel AI returned an incomplete or non-read-only command result',
            502,
            'SENTINEL_AI_INCOMPLETE_RESULT',
        );
    }

    const receiptUrl = new URL(
        `/v1/receipts/${encodeURIComponent(remoteReceiptId)}?tenant=nunncloud`,
        commandUrl.origin,
    );
    const receiptLookup = await fetchRemoteJson(
        receiptUrl,
        {
            method: 'GET',
            headers: {
                'x-request-id': requestId,
                [config.apiKeyHeader]: config.apiKey,
            },
        },
        config.timeoutMs,
    );

    if (!receiptLookup.response.ok) {
        throw connectorError(
            `Sentinel AI receipt lookup failed with HTTP ${receiptLookup.response.status}`,
            502,
            'SENTINEL_AI_RECEIPT_UNAVAILABLE',
        );
    }

    const verifiedReceipt = isRecord(receiptLookup.payload.receipt)
        ? receiptLookup.payload.receipt
        : null;
    if (
        receiptLookup.payload.status !== 'ok'
        || receiptLookup.payload.receiptId !== remoteReceiptId
        || !verifiedReceipt
        || verifiedReceipt.receiptId !== remoteReceiptId
        || verifiedReceipt.command !== 'repo.control.workflow.diagnose'
        || verifiedReceipt.tenantId !== 'nunncloud'
        || verifiedReceipt.verified !== true
    ) {
        throw connectorError(
            'Sentinel AI receipt does not match the governed diagnosis',
            502,
            'SENTINEL_AI_RECEIPT_MISMATCH',
        );
    }

    const ledger = await getReceiptLedger();
    const localReceipt = await ledger.record({
        command: 'repo.control.workflow.diagnose.hosted',
        tenant: 'nunncloud',
        executor: principalId,
        timestamp: new Date().toISOString(),
        status: 'executed',
        payload: {
            connectorMode: 'hosted_governed_diagnosis',
            repository: 'Codynunn42/SentinelOS-NON-DEMO',
            runId: normalizedRunId,
            requestId,
            idempotencyKey,
            remoteEndpoint: commandUrl.origin,
            remoteReceiptId,
        },
        authorityCheckResult: {
            allowed: true,
            command: 'repo.control.workflow.diagnose',
            principalId,
            scope: 'Infrastructure.Manage',
        },
        riskGateOutcome: {
            decision: 'pass',
            mode: 'read_only_diagnosis',
            bypassPrevented: true,
        },
        reasons: [
            'exact hosted command allowlist',
            'remote receipt verified',
            'idempotent bounded diagnosis',
        ],
        principalContext: {
            id: principalId,
        },
    });

    return {
        mode: 'hosted_governed_diagnosis',
        status: 'executed',
        command: 'repo.control.workflow.diagnose',
        endpoint: commandUrl.origin,
        requestId,
        idempotencyKey,
        remoteReceiptId,
        localReceiptId: localReceipt.id,
        diagnosis,
    };
}

async function buildSentinelAiScanResponse(focusHint: string = ''): Promise<SentinelAiScanResponse> {
    const [checklist, roadmap, workPacket, readinessLibrary] = await Promise.all([
        readArtifact('INTEGRATION_CHECKLIST.md'),
        readArtifact('EXECUTIVE_DESK_V1_ROADMAP.md'),
        readArtifact('SENTINEL_AI_WORK_PACKET_DOE_EXECUTIVE_ASSESSMENT.md'),
        readArtifact(path.join('government-readiness', 'README.md')),
    ]);

    const sections: SentinelAiScanSection[] = [
        {
            heading: 'Roadmap signals',
            items: collectMatchingLines(roadmap, ['Gate 8', 'Gate 9', 'read-only', 'local read-only SentinelOS operation']),
        },
        {
            heading: 'Launch hardening signals',
            items: collectMatchingLines(checklist, ['Stage 1', 'Stage 2', 'Stage 3', 'Hardening', 'Go/No-Go']),
        },
        {
            heading: 'Sentinel AI work packet',
            items: collectMatchingLines(workPacket, ['Job 2', 'Job 3', 'Global Constraints', 'Hardening']),
        },
        {
            heading: 'Government readiness posture',
            items: collectMatchingLines(readinessLibrary, ['Operating Rule', 'Outcome-first', 'evidence']),
        },
    ].filter((section) => section.items.length > 0);

    const remote = await probeRemoteSentinelAi();
    const readyToGo = buildReadyToGo(sections);
    const focusAreas = buildFocusAreas(remote, sections, focusHint);

    return {
        generatedAt: new Date().toISOString(),
        currentPosture:
            'Executive Desk is ready for a hosted Sentinel AI connection, but the local repository still needs production auth, durable receipts, and gateway hardening before privileged execution should open.',
        remote,
        reasoningLens: buildReasoningLens(),
        localSignals: sections,
        efficiencyPlan: buildEfficiencyPlan(),
        readyToGo,
        focusAreas,
        hardeningPaths: buildHardeningPaths(),
        recommendedCourse: buildRecommendedCourse(remote, sections, focusAreas),
    };
}

function createPreAuthRateLimitMiddleware() {
    return rateLimit({
        windowMs: RATE_LIMIT_WINDOW_MS,
        limit: RATE_LIMIT_MAX_REQUESTS,
        legacyHeaders: false,
        standardHeaders: false,
        keyGenerator: getPreAuthRateLimitKey,
        handler: (_req: Request, res: Response): void => {
            res.status(429).json({
                error: 'Too Many Requests',
                details: `Rate limit exceeded: ${RATE_LIMIT_MAX_REQUESTS} requests per minute`,
                code: 'RATE_LIMIT_EXCEEDED',
            });
        },
    });
}

function rateLimitHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
    const rateLimitState = (req as Request & {
        rateLimit?: {
            remaining?: number;
            resetTime?: Date;
        };
    }).rateLimit;

    if (rateLimitState) {
        res.set('X-RateLimit-Remaining', String(rateLimitState.remaining ?? RATE_LIMIT_MAX_REQUESTS));
        res.set('X-RateLimit-Reset', String(rateLimitState.resetTime?.getTime() ?? (Date.now() + RATE_LIMIT_WINDOW_MS)));
    }

    next();
}

/**
 * Principal authentication middleware
 */
function authMiddleware(req: Request, res: Response, next: NextFunction): void {
    delete req.authenticatedTokenPayload;
    const principalFromHeader =
        typeof req.headers['x-principal-id'] === 'string'
            ? req.headers['x-principal-id'].trim()
            : '';

    const bearer = getBearerToken(req);

    if (apiAuthEnabled()) {
        const expectedToken = getExpectedProxyToken();
        if (!expectedToken) {
            res.status(500).json({
                error: 'Internal Server Error',
                details: 'API auth is enabled but no AUTH_BEARER_TOKEN/JWT_SECRET configured',
                code: 'AUTH_MISCONFIGURED',
            });
            return;
        }

        if (!bearer || bearer !== expectedToken) {
            res.status(401).json({
                error: 'Unauthorized',
                details: 'Valid bearer token is required for /api/executive routes',
                code: 'MISSING_OR_INVALID_BEARER',
            });
            return;
        }

        setAuthenticatedTokenPayload(req, expectedToken);

        const principalId = getPrincipalFromJwt(expectedToken);
        if (!principalId) {
            res.status(500).json({
                error: 'Internal Server Error',
                details: 'API auth requires AUTH_BEARER_TOKEN/JWT_SECRET to include a principal subject claim',
                code: 'AUTH_PRINCIPAL_MISCONFIGURED',
            });
            return;
        }

        if (principalFromHeader && principalFromHeader !== principalId) {
            res.status(403).json({
                error: 'Forbidden',
                details: 'X-Principal-Id must match the authenticated bearer principal',
                code: 'PRINCIPAL_MISMATCH',
            });
            return;
        }

        req.principalId = principalId;
        next();
        return;
    }

    const principalId =
        principalFromHeader
        || getPrincipalFromJwt(bearer)
        || (!apiAuthEnabled() ? bearer : '')
        || '';

    if (!principalId) {
        res.status(401).json({
            error: 'Unauthorized',
            details: 'X-Principal-Id header is required',
            code: 'MISSING_PRINCIPAL',
        });
        return;
    }

    req.principalId = principalId;
    next();
}

/**
 * Proxy auth middleware
 *
 * If AUTH_ENABLED=true, requires Authorization: Bearer <token>
 * where token matches AUTH_BEARER_TOKEN (or JWT_SECRET fallback).
 */
function proxyAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
    delete req.authenticatedTokenPayload;
    if (!authEnabled()) {
        next();
        return;
    }

    const expectedToken = getExpectedProxyToken();
    if (!expectedToken) {
        res.status(500).json({
            error: 'Internal Server Error',
            details: 'AUTH_ENABLED=true but no AUTH_BEARER_TOKEN/JWT_SECRET configured',
            code: 'AUTH_MISCONFIGURED',
        });
        return;
    }

    const token = getBearerToken(req);

    if (!token || token !== expectedToken) {
        res.status(401).json({
            error: 'Unauthorized',
            details: 'Valid bearer token is required for /proxy/command',
            code: 'MISSING_OR_INVALID_BEARER',
        });
        return;
    }

    setAuthenticatedTokenPayload(req, expectedToken);

    const principalId = getPrincipalFromJwt(expectedToken);
    if (!principalId) {
        res.status(500).json({
            error: 'Internal Server Error',
            details: 'AUTH_ENABLED=true requires AUTH_BEARER_TOKEN/JWT_SECRET to include a principal subject claim',
            code: 'AUTH_PRINCIPAL_MISCONFIGURED',
        });
        return;
    }

    req.principalId = principalId;
    next();
}

function requireHttpsMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (!httpsRequired()) {
        next();
        return;
    }

    const forwardedProtoRaw = req.headers['x-forwarded-proto'];
    const forwardedProto = Array.isArray(forwardedProtoRaw)
        ? forwardedProtoRaw[0]
        : String(forwardedProtoRaw || '');
    const trustedProxyConfigured = Boolean(req.app.get('trust proxy'));
    const isHttps = req.secure || (
        trustedProxyConfigured
        && forwardedProto.split(',')[0].trim().toLowerCase() === 'https'
    );

    if (!isHttps) {
        res.status(426).json({
            error: 'Upgrade Required',
            details: 'HTTPS is required for this environment',
            code: 'HTTPS_REQUIRED',
        });
        return;
    }

    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
}

/**
 * Request ID middleware
 */
function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
    req.requestId = req.headers['x-request-id'] as string;
    if (!req.requestId) {
        req.requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    res.set('X-Request-Id', req.requestId);
    next();
}

function getAllowedOrigins(): string[] {
    const raw = String(
        process.env.EXECUTIVE_DESK_ALLOWED_ORIGINS
        || process.env.CORS_ORIGIN
        || '',
    ).trim();
    if (!raw) {
        return [];
    }

    return raw
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
}

function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
    const allowedOrigins = getAllowedOrigins();
    const origin = String(req.headers.origin || '').trim();

    if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Principal-Id, X-Request-Id');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
    }

    next();
}

/**
 * Error handling middleware
 */
function errorMiddleware(
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void {
    const message = err instanceof Error ? err.message : String(err);
    const statusCode =
        err instanceof Error && 'statusCode' in err
            ? (err as Record<string, unknown>).statusCode
            : 500;
    const code =
        err instanceof Error && 'code' in err
            ? (err as Record<string, unknown>).code
            : 'INTERNAL_ERROR';

    res.status(statusCode as number || 500).json({
        error: 'Internal Server Error',
        details: message,
        code,
    });
}

/**
 * Mount all API routes
 */
export function mountApiRoutes(app: Express): void {
    const router = Router();
    configureTrustedProxy(app);
    const rateLimitMiddleware = createPreAuthRateLimitMiddleware();

    // Global middleware
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use(requireHttpsMiddleware);
    app.use(corsMiddleware);
    app.get('/executive', (_req: Request, res: Response) => {
        res.sendFile(path.join(publicDir, 'index.html'));
    });
    app.get('/executive/sovereign-demo', (req: Request, res: Response) => {
        if (req.originalUrl.endsWith('/')) {
            res.sendFile(path.join(sovereignDemoDir, 'index.html'));
            return;
        }

        res.redirect(302, '/executive/sovereign-demo/');
    });
    app.use('/executive/sovereign-demo', express.static(sovereignDemoDir));
    app.use('/executive', express.static(publicDir));

    app.get('/api/executive/connect/status', rateLimitMiddleware, rateLimitHeadersMiddleware, authMiddleware, requireScopes(['Executive.Read']), async (_req: Request, res: Response, next: NextFunction) => {
        try {
            const probe = await probeRemoteSentinelAi();
            const config = getSentinelAiConnectionConfig();

            res.json({
                data: {
                    ...probe,
                    signInUrl: probe.configured
                        ? joinRemoteUrl(config.baseUrl, config.signInPath || '/auth/signin')
                        : null,
                },
            });
        } catch (err) {
            next(err);
        }
    });

    app.post('/api/executive/connect/signin', rateLimitMiddleware, rateLimitHeadersMiddleware, authMiddleware, requireScopes(['Infrastructure.Manage']), async (req: Request, res: Response, next: NextFunction) => {
        try {
            const email = normalizePrincipalId(req.body?.email).toLowerCase();
            const password = normalizePrincipalId(req.body?.password);
            const authenticatedPrincipal = normalizePrincipalId(req.principalId).toLowerCase();

            if (!email || !password) {
                res.status(400).json({
                    error: 'Bad Request',
                    details: 'email and password are required',
                    code: 'MISSING_CREDENTIALS',
                });
                return;
            }

            if (apiAuthEnabled() && authenticatedPrincipal && email !== authenticatedPrincipal) {
                res.status(403).json({
                    error: 'Forbidden',
                    details: 'email must match the authenticated bearer principal',
                    code: 'PRINCIPAL_MISMATCH',
                });
                return;
            }

            const data = await signInWithSentinelAi(email, password);
            res.json({ data });
        } catch (err) {
            next(err);
        }
    });

    app.post('/proxy/command', rateLimitMiddleware, rateLimitHeadersMiddleware, proxyAuthMiddleware, requireScopes(['Governance.Approve']), async (
        req: Request,
        res: Response,
        next: NextFunction,
    ) => {
        try {
            const proxyRequest = req.body as ProxyCommandRequest;
            const authenticatedPrincipal = normalizePrincipalId(req.principalId);
            const requestedPrincipal = normalizePrincipalId(proxyRequest?.payload?.principalId);

            if (authenticatedPrincipal) {
                if (!requestedPrincipal || requestedPrincipal !== authenticatedPrincipal) {
                    res.status(403).json({
                        error: 'Forbidden',
                        details: 'payload.principalId must match the authenticated bearer principal',
                        code: 'PRINCIPAL_MISMATCH',
                    });
                    return;
                }
            }

            const response = await handleCommand(authenticatedPrincipal
                ? {
                    ...proxyRequest,
                    payload: {
                        ...(proxyRequest.payload || {}),
                        principalId: authenticatedPrincipal,
                    },
                }
                : proxyRequest);
            res.json(response);
        } catch (err) {
            next(err);
        }
    });

    // Protected routes
    const protectedRouter = Router();
    protectedRouter.use(rateLimitMiddleware);
    protectedRouter.use(rateLimitHeadersMiddleware);
    protectedRouter.use(authMiddleware);

    // Receipt endpoints
    protectedRouter.get('/receipts', requireScopes(['Vault.Read']), async (req: Request, res: Response, next: NextFunction) => {
        try {
            const service = await receiptQueriesService;
            const skip = req.query.skip ? parseInt(req.query.skip as string, 10) : 0;
            const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 100;

            if (!Number.isFinite(skip) || skip < 0) {
                res.status(400).json({
                    error: 'Bad Request',
                    details: 'skip must be >= 0',
                    code: 'INVALID_PAGINATION',
                });
                return;
            }

            if (!Number.isFinite(limit) || limit <= 0 || limit > 1000) {
                res.status(400).json({
                    error: 'Bad Request',
                    details: 'limit must be between 1 and 1000',
                    code: 'INVALID_PAGINATION',
                });
                return;
            }

            const result = await service.listReceipts({
                skip,
                limit,
                status: req.query.status as any,
                command: req.query.command as string,
                executor: req.query.executor as string,
                tenant: req.query.tenant as string,
                startDate: req.query.startDate as string,
                endDate: req.query.endDate as string,
            });

            res.json(result);
        } catch (err) {
            next(err);
        }
    });

    protectedRouter.get(
        '/receipts/export',
        requireScopes(['Vault.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await receiptQueriesService;
                const format = (req.query.format || 'json') as 'json' | 'jsonl' | 'csv';

                // Set response headers for file download
                const filename =
                    format === 'csv'
                        ? 'receipts.csv'
                        : format === 'jsonl'
                            ? 'receipts.jsonl'
                            : 'receipts.json';
                const contentType =
                    format === 'csv'
                        ? 'text/csv'
                        : format === 'jsonl'
                            ? 'application/x-ndjson'
                            : 'application/json';

                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                res.setHeader('Content-Type', contentType);

                // Stream export
                const exporter = service.exportReceipts({
                    format,
                    startDate: req.query.startDate as string,
                    endDate: req.query.endDate as string,
                    status: req.query.status as any,
                    command: req.query.command as string,
                });

                for await (const chunk of exporter) {
                    res.write(chunk);
                }

                res.end();
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/receipts/stats',
        requireScopes(['Executive.Read', 'Vault.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await receiptQueriesService;
                const window = (req.query.window || '24h') as
                    | '1h'
                    | '6h'
                    | '24h'
                    | '7d'
                    | '30d';
                const granularity = (req.query.granularity || 'hour') as
                    | 'minute'
                    | 'hour'
                    | 'day';

                const stats = await service.getStatistics(
                    {
                        status: req.query.status as any,
                        command: req.query.command as string,
                        executor: req.query.executor as string,
                    },
                    window,
                    granularity,
                );

                res.json(stats);
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/receipts/:id',
        requireScopes(['Vault.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await receiptQueriesService;
                const receiptId = String(req.params.id);
                const receipt = await service.getReceiptById(receiptId);

                if (!receipt) {
                    res.status(404).json({
                        error: 'Not Found',
                        details: `Receipt ${receiptId} not found`,
                        code: 'RECEIPT_NOT_FOUND',
                    });
                    return;
                }

                res.json({ data: receipt });
            } catch (err) {
                next(err);
            }
        },
    );

    // Delegation endpoints
    protectedRouter.get(
        '/delegations',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await delegationQueriesService;
                const result = await service.listDelegations({
                    grantedBy: req.query.grantedBy as string,
                    grantedTo: req.query.grantedTo as string,
                    command: req.query.command as string,
                    resource: req.query.resource as string,
                    scope: req.query.scope as any,
                    includeRevoked: req.query.includeRevoked === 'true',
                });

                res.json(result);
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/delegations/:id',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await delegationQueriesService;
                const delegationId = String(req.params.id);
                const delegation = await service.getDelegationById(delegationId);

                if (!delegation) {
                    res.status(404).json({
                        error: 'Not Found',
                        details: `Delegation ${delegationId} not found`,
                        code: 'DELEGATION_NOT_FOUND',
                    });
                    return;
                }

                res.json({ data: delegation });
            } catch (err) {
                next(err);
            }
        },
    );

    // Risk assessment endpoints
    protectedRouter.get(
        '/risk/status',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await getRiskApiService();
                const status = await service.getCurrentRiskStatus();
                res.json(status);
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/risk/factors',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const service = await getRiskApiService();
                const window = (req.query.window || '24h') as
                    | '1h'
                    | '6h'
                    | '24h'
                    | '7d'
                    | '30d';
                const granularity = (req.query.granularity || 'hour') as
                    | 'minute'
                    | 'hour'
                    | 'day';

                const history = await service.getRiskFactorsHistory(window, granularity);
                res.json(history);
            } catch (err) {
                next(err);
            }
        },
    );

    // Closeout state endpoints
    protectedRouter.get(
        '/closeout/state',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const data = await getCloseoutState(principalId);
                res.json({ data });
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.put(
        '/closeout/state',
        requireScopes(['Governance.Approve']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const updates = validateCloseoutUpdate(req.body);
                const data = await saveCloseoutState(principalId, updates, principalId);
                res.json({ data });
            } catch (err) {
                if (err instanceof Error) {
                    res.status(400).json({
                        error: 'Bad Request',
                        details: err.message,
                        code: 'INVALID_CLOSEOUT_PAYLOAD',
                    });
                    return;
                }
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/closeout/mob-runs',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 10;
                const status = req.query.status ? String(req.query.status).toLowerCase() : 'all';
                const windowDays = req.query.windowDays
                    ? parseInt(String(req.query.windowDays), 10)
                    : 7;

                const rows = await getMobRuns(principalId, limit);
                const now = Date.now();
                const windowMs = Math.max(1, Math.min(windowDays, 90)) * 24 * 60 * 60 * 1000;
                const cutoff = now - windowMs;

                const windowed = rows.filter(
                    (row) => new Date(row.timestamp).getTime() >= cutoff,
                );
                const filtered =
                    status === 'completed' || status === 'failed'
                        ? windowed.filter((row) => row.status === status)
                        : windowed;

                const completed = filtered.filter((row) => row.status === 'completed').length;
                const failed = filtered.filter((row) => row.status === 'failed').length;
                const total = filtered.length;

                const timeseriesMap = new Map<string, { completed: number; failed: number }>();
                filtered.forEach((row) => {
                    const day = new Date(row.timestamp).toISOString().slice(0, 10);
                    if (!timeseriesMap.has(day)) {
                        timeseriesMap.set(day, { completed: 0, failed: 0 });
                    }
                    const slot = timeseriesMap.get(day)!;
                    if (row.status === 'completed') {
                        slot.completed += 1;
                    } else {
                        slot.failed += 1;
                    }
                });

                const timeseries = Array.from(timeseriesMap.entries())
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([date, values]) => ({ date, ...values }));

                res.json({
                    data: filtered,
                    total,
                    limit,
                    windowDays,
                    summary: {
                        total,
                        completed,
                        failed,
                        successRate: total > 0 ? completed / total : 0,
                        lastRunAt: filtered[0]?.timestamp || null,
                    },
                    timeseries,
                });
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.post(
        '/closeout/mob-runs',
        requireScopes(['Governance.Approve']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const status = String(req.body?.status || '').toLowerCase();

                if (!['completed', 'failed'].includes(status)) {
                    res.status(400).json({
                        error: 'Bad Request',
                        details: 'status must be completed or failed',
                        code: 'INVALID_MOB_RUN_STATUS',
                    });
                    return;
                }

                const notes =
                    typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 512) : undefined;
                const data = await recordMobRun(
                    principalId,
                    principalId,
                    status as 'completed' | 'failed',
                    notes,
                );
                res.status(201).json({ data });
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/closeout/mob-runs/export',
        requireScopes(['Vault.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
                const status = req.query.status ? String(req.query.status).toLowerCase() : 'all';
                const windowDays = req.query.windowDays
                    ? parseInt(String(req.query.windowDays), 10)
                    : 30;
                const format = req.query.format ? String(req.query.format).toLowerCase() : 'csv';

                if (!['csv', 'json', 'jsonl'].includes(format)) {
                    res.status(400).json({
                        error: 'Bad Request',
                        details: 'format must be csv, json, or jsonl',
                        code: 'INVALID_EXPORT_FORMAT',
                    });
                    return;
                }

                const rows = await getMobRuns(principalId, limit);
                const now = Date.now();
                const windowMs = Math.max(1, Math.min(windowDays, 90)) * 24 * 60 * 60 * 1000;
                const cutoff = now - windowMs;

                const windowed = rows.filter(
                    (row) => new Date(row.timestamp).getTime() >= cutoff,
                );
                const filtered =
                    status === 'completed' || status === 'failed'
                        ? windowed.filter((row) => row.status === status)
                        : windowed;

                const filename =
                    format === 'csv'
                        ? 'mob-runs.csv'
                        : format === 'jsonl'
                            ? 'mob-runs.jsonl'
                            : 'mob-runs.json';
                const contentType =
                    format === 'csv'
                        ? 'text/csv'
                        : format === 'jsonl'
                            ? 'application/x-ndjson'
                            : 'application/json';

                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                res.setHeader('Content-Type', contentType);

                if (format === 'json') {
                    res.end(JSON.stringify(filtered, null, 2));
                    return;
                }

                if (format === 'jsonl') {
                    filtered.forEach((row) => res.write(JSON.stringify(row) + '\n'));
                    res.end();
                    return;
                }

                res.write('ID,PrincipalId,Executor,Status,Timestamp,Notes\n');
                filtered.forEach((row) => {
                    const notes = typeof row.notes === 'string' ? row.notes.replace(/"/g, '""') : '';
                    res.write(
                        [
                            row.id,
                            row.principalId,
                            row.executor,
                            row.status,
                            row.timestamp,
                            `"${notes}"`,
                        ].join(',') + '\n',
                    );
                });
                res.end();
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/closeout/export-bundle',
        requireScopes(['Vault.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const principalId = String(req.principalId || '');
                const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 200;
                const status = req.query.status ? String(req.query.status).toLowerCase() : 'all';
                const windowDays = req.query.windowDays
                    ? parseInt(String(req.query.windowDays), 10)
                    : 30;

                const closeoutState = await getCloseoutState(principalId);
                const rows = await getMobRuns(principalId, limit);

                const now = Date.now();
                const windowMs = Math.max(1, Math.min(windowDays, 90)) * 24 * 60 * 60 * 1000;
                const cutoff = now - windowMs;

                const windowed = rows.filter(
                    (row) => new Date(row.timestamp).getTime() >= cutoff,
                );
                const filtered =
                    status === 'completed' || status === 'failed'
                        ? windowed.filter((row) => row.status === status)
                        : windowed;

                const completed = filtered.filter((row) => row.status === 'completed').length;
                const failed = filtered.filter((row) => row.status === 'failed').length;
                const total = filtered.length;

                const timeseriesMap = new Map<string, { completed: number; failed: number }>();
                filtered.forEach((row) => {
                    const day = new Date(row.timestamp).toISOString().slice(0, 10);
                    if (!timeseriesMap.has(day)) {
                        timeseriesMap.set(day, { completed: 0, failed: 0 });
                    }
                    const slot = timeseriesMap.get(day)!;
                    if (row.status === 'completed') {
                        slot.completed += 1;
                    } else {
                        slot.failed += 1;
                    }
                });

                const timeseries = Array.from(timeseriesMap.entries())
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([date, values]) => ({ date, ...values }));

                const payload = {
                    exportedAt: new Date().toISOString(),
                    principalId,
                    filters: {
                        status,
                        windowDays,
                        limit,
                    },
                    closeoutState,
                    mobRuns: {
                        data: filtered,
                        summary: {
                            total,
                            completed,
                            failed,
                            successRate: total > 0 ? completed / total : 0,
                            lastRunAt: filtered[0]?.timestamp || null,
                        },
                        timeseries,
                    },
                };

                res.setHeader(
                    'Content-Disposition',
                    'attachment; filename="executive-closeout-bundle.json"',
                );
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(payload, null, 2));
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.get(
        '/sentinel-ai/status',
        requireScopes(['Executive.Read']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const focusHint = typeof req.query.focus === 'string' ? req.query.focus : '';
                const data = await buildSentinelAiScanResponse(focusHint);
                res.json({ data });
            } catch (err) {
                next(err);
            }
        },
    );

    protectedRouter.post(
        '/sentinel-ai/scan',
        requireScopes(['Infrastructure.Manage']),
        async (req: Request, res: Response, next: NextFunction) => {
            try {
                const focusHint = typeof req.body?.focus === 'string' ? req.body.focus : '';
                const connectorConfig = getSentinelAiConnectionConfig();
                const governedMode = connectorConfig.scanMode === 'governed_command';
                if (governedMode) {
                    requireGovernedSentinelCommandUrl(connectorConfig);
                }

                const data = await buildSentinelAiScanResponse(focusHint);

                if (governedMode) {
                    const runId = typeof req.body?.runId === 'string' ? req.body.runId : '';
                    data.governedExecution = await executeGovernedSentinelDiagnosis(
                        String(req.principalId || ''),
                        runId,
                        String(req.requestId || ''),
                    );
                }

                res.json({ data });
            } catch (err) {
                next(err);
            }
        },
    );

    // Mount protected routes under /api/executive
    app.use('/api/executive', protectedRouter);

    // Health check (no auth required)
    app.get('/health', (_req: Request, res: Response) => {
        res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // 404 handler
    app.use((_req: Request, res: Response) => {
        res.status(404).json({
            error: 'Not Found',
            details: 'Endpoint not found',
            code: 'NOT_FOUND',
        });
    });

    // Error handler (must be last)
    app.use(errorMiddleware);
}

/**
 * Create and configure Express app with all routes
 */
export function createApiApp(): Express {
    const app = express();
    mountApiRoutes(app);
    return app;
}
