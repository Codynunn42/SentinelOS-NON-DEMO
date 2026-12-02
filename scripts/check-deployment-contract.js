const fs = require('node:fs');
const path = require('node:path');

const repoRoot = process.cwd();
const workflowPath = path.join(repoRoot, '.github/workflows/deploy.yml');
const executiveDeskWorkflowPath = path.join(repoRoot, '.github/workflows/deploy-executive-desk.yml');
const ciWorkflowPath = path.join(repoRoot, '.github/workflows/ci.yml');
const healthFixPath = path.join(repoRoot, 'azure/container-app-healthfix.yaml');
const packagePath = path.join(repoRoot, 'package.json');
const validatorPath = path.join(repoRoot, 'scripts/validate-live-azure-deployment-contract.js');

const checks = [
  {
    file: workflowPath,
    required: [
      'uses: ./.github/workflows/ci.yml',
      'needs: validate',
      "'configuration': {'ingress': {'targetPort': 3000}}",
      'node scripts/validate-live-azure-deployment-contract.js',
      'az containerapp revision show --name',
      'curl --fail --show-error --silent --max-time 30 "https://${FQDN}/health"',
      'echo "Testing unauthenticated protected route"',
      'if [[ "$UNAUTH_STATUS" != "401" && "$UNAUTH_STATUS" != "403" ]]; then',
      'echo "Testing authenticated protected route"',
      'if [[ "$AUTH_STATUS" != "200" ]]; then',
      'x-api-key: ${{ secrets.SENTINEL_API_KEY }}',
      'SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY: ${{ secrets.SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY }}',
      "secretRef': 'sentinel-executive-desk-connector-key",
      'EXPECTED_CONNECTOR_EXPIRY="2026-12-01T23:59:59.000Z"'
    ],
    forbidden: [
      'az containerapp ingress update'
    ],
    message: 'Deploy workflow must validate the exact SHA, coordinate ingress with the revision patch, and verify the live security boundary by rejecting unauthenticated access and accepting authenticated access.'
  },
  {
    file: executiveDeskWorkflowPath,
    required: [
      'SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY: ${{ secrets.SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY }}',
      '"SENTINEL_AI_SCAN_MODE": {"value": "governed_command"}',
      '"SENTINEL_AI_API_KEY": {"secretRef": "sentinel-executive-desk-connector-key"}',
      'AUTH_BEARER_TOKEN must be an existing secret reference',
      'DATABASE_URL must be an existing secret reference',
      'SENTINEL_AI_API_KEY must not contain a plaintext value'
    ],
    forbidden: [],
    message: 'Executive Desk deployment must fail closed on governed connector, auth, durable receipt, and secret-reference bindings.'
  },
  {
    file: ciWorkflowPath,
    required: [
      'workflow_call:',
      'pnpm run check:deployment-gate'
    ],
    forbidden: [],
    message: 'CI must expose and run the reusable executable deployment gate.'
  },
  {
    file: packagePath,
    required: [
      '"check:deployment-gate": "pnpm run test:deployment-contract && pnpm run check:deployment-contract"'
    ],
    forbidden: [],
    message: 'Package scripts must bind regression tests and wiring verification into one gate.'
  },
  {
    file: validatorPath,
    required: [
      'Exact revision name is missing; provenance cannot be verified.',
      'exactRevisionName.endsWith(`--${expectedSuffix}`)'
    ],
    forbidden: [],
    message: 'The live validator must reject missing or mismatched exact-revision provenance.'
  },
  {
    file: healthFixPath,
    required: [
      'NON-APPLICABLE REFERENCE ONLY',
      '- type: Startup',
      '- type: Readiness',
      '- type: Liveness',
      'path: /health',
      'port: 3000'
    ],
    forbidden: [
      '/subscriptions/',
      'InstrumentationKey=',
      'image:',
      'SENTINEL_AUTH_MODE',
      'SENTINEL_SMOKE_AUTH'
    ],
    message: 'The reference manifest must describe probes without executable live-resource or mutable-image drift.'
  }
];

function hasMalformedPythonHeredoc(content) {
  const lines = content.split('\n');
  let requiredIndent = null;
  for (const line of lines) {
    if (requiredIndent === null && line.includes("<<'PY'")) {
      requiredIndent = (line.match(/^ */) || [''])[0];
      continue;
    }
    if (requiredIndent !== null) {
      if (line && !line.startsWith(requiredIndent)) return true;
      if (line.trim() === 'PY') requiredIndent = null;
    }
  }
  return requiredIndent !== null;
}

let failed = false;
for (const check of checks) {
  if (!fs.existsSync(check.file)) {
    console.error(`Missing required file: ${check.file}`);
    failed = true;
    continue;
  }

  const content = fs.readFileSync(check.file, 'utf8');
  for (const required of check.required) {
    if (!content.includes(required)) {
      console.error(`Missing deployment evidence: ${check.message} (${check.file} missing: ${required})`);
      failed = true;
    }
  }
  for (const forbidden of check.forbidden) {
    if (content.includes(forbidden)) {
      console.error(`Forbidden deployment drift: ${check.message} (${check.file} contains: ${forbidden})`);
      failed = true;
    }
  }
  if (check.file === workflowPath && hasMalformedPythonHeredoc(content)) {
    console.error('Malformed deployment workflow: embedded Python heredocs must remain inside the YAML run block.');
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

console.log('Deployment gate wiring, provenance, and reference-manifest boundaries are present.');
