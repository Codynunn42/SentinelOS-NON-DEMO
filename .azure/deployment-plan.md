# Azure Deployment Plan — Item 4 Connector Activation

> **Status:** Approved — Validation Blocked  
> Generated: 2026-11-24T10:50:56-07:00

## 1. Project Overview

**Goal:** Activate one narrow-scope, receipt-backed Executive Desk connector to
the existing SentinelOS Container App for one governed read-only diagnosis
command.

**Path:** Modify Existing Azure Deployment

**Authority boundary:** internal development canary only; no public launch,
generic command access, retry capability, or `platform:admin` grant.

## 2. Requirements

| Attribute | Value |
|-----------|-------|
| Classification | Development |
| Scale | Small / controlled internal canary |
| Budget | Cost-optimized; reuse existing resources |
| Subscription | Azure subscription 1 (`82bd72d4-00ef-400d-839b-e168e980c510`) |
| Location | East US 2 (`eastus2`) |
| Compliance | Internal governed canary; no public launch claim |
| Supported command | `repo.control.workflow.diagnose` only |
| Remote scope | `repo:workflow:diagnose,receipt:read` |
| Connector expiry | `2026-12-01T23:59:59.000Z` |
| Approved canary run | `45000654154` |
| Existing target | `ca-nc-dev-sentinel` in `rg-nc-dev-sentinel` |
| Executive Desk target | HOLD — dedicated target and GitHub Actions secret reference remain unverified |

## 3. Components Detected

| Component | Type | Technology | Path |
|-----------|------|------------|------|
| Sentinel API | Container API | Node.js | `apps/api` + `apps/sentinel` |
| Executive Desk | Container API/UI | Node.js/TypeScript/Express | `apps/executive-desk` |
| Sentinel deployment | CI/CD | GitHub Actions / Azure Container Apps | `.github/workflows/deploy.yml` |
| Executive Desk deployment | CI/CD | GitHub Actions / Azure Container Apps | `.github/workflows/deploy-executive-desk.yml` |
| Receipt persistence | Dependency | PostgreSQL-backed or controlled backend | `apps/executive-desk/services` |

## 4. Recipe Selection

**Selected:** AZCLI through existing GitHub Actions workflows

**Rationale:**

- Both workloads already deploy with Azure Container Apps CLI workflows.
- This change updates secrets, revision templates, and exact-revision checks.
- No new Azure resource or new IaC stack is required.
- Replacing the existing deployment mechanism would add unrelated risk.

## 5. Architecture

**Stack:** Existing Azure Container Apps

### Service Mapping

| Component | Azure Service | Change |
|-----------|---------------|--------|
| Sentinel API | Azure Container Apps | Add dedicated connector secret and expiry env reference |
| Executive Desk | Azure Container Apps | Add governed mode, allowlisted host, remote key reference, and receipt-backed connector |
| ACR | Existing Azure Container Registry | Build/push exact-SHA images through existing workflows |
| PostgreSQL | Existing runtime dependency | Must be verified as durable Executive Desk receipt backend |
| Front Door + WAF | Approved target architecture | Existing/target perimeter must be evidenced before canary |

### Secret Flow

1. User securely provisions one dedicated random GitHub Actions secret named
   `SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY`.
2. Sentinel deployment binds it to Container App secret
   `sentinel-executive-desk-connector-key`.
3. Sentinel runtime receives:
   - `SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY` by secret reference;
   - `SENTINEL_EXECUTIVE_DESK_CONNECTOR_EXPIRES_AT` as a non-secret value.
4. Executive Desk receives the same secret through its own Container App
   secret reference, plus the fixed base URL, host allowlist, mode, and paths.
5. No secret value is written to a repository file, plan, log, or assistant
   message.

### Activation Contract

- `SENTINEL_AI_SCAN_MODE=governed_command`
- `SENTINEL_AI_BASE_URL=https://ca-nc-dev-sentinel.calmhill-388e1d39.eastus2.azurecontainerapps.io`
- `SENTINEL_AI_ALLOWED_HOSTS=ca-nc-dev-sentinel.calmhill-388e1d39.eastus2.azurecontainerapps.io`
- `SENTINEL_AI_SCAN_PATH=/v1/command`
- `SENTINEL_AI_HEALTH_PATH=/health`
- `SENTINEL_AI_API_KEY_HEADER=x-api-key`
- fixed command: `repo.control.workflow.diagnose`
- fixed tenant: `nunncloud`
- fixed repository: `Codynunn42/SentinelOS-NON-DEMO`
- remote scopes: `repo:workflow:diagnose,receipt:read`

## 6. Provisioning Limit Checklist

No new Azure resource types will be created. Existing Container App revisions
and secret values will be updated through established workflows.

| Resource Type | Number to Deploy | Total After Deployment | Limit/Quota | Notes |
|---------------|------------------|------------------------|-------------|-------|
| New Azure resources | 0 | unchanged | Not applicable | Reuse existing Container Apps, ACR, and database |

**Status:** ✅ No new resource capacity required

Policy constraints could not be queried through the Azure MCP credential path
in this session. Because no new resource is provisioned, activation validation
must separately verify live RBAC, allowed secret updates, and deployment rights
through the workflow identity before mutation.

## 7. Execution Checklist

### Phase 1: Planning

- [x] Analyze workspace
- [x] Gather requirements
- [x] Confirm subscription and location
- [x] Prepare resource inventory
- [x] Determine no new resource quota is required
- [x] Scan workflows and connector code
- [x] Select AZCLI/GitHub Actions recipe
- [x] Plan activation architecture
- [x] **User approves this plan**

### Phase 2: Preparation after approval

- [x] Add Sentinel deployment secret/expiry workflow bindings.
- [x] Add Executive Desk governed-mode workflow bindings.
- [x] Add fail-closed workflow validation for required secrets and expiry.
- [x] Add exact-revision checks for connector environment bindings without
      printing secret values.
- [x] Add a separate receipt-backed canary script limited to the approved run
      ID and diagnosis command.
- [x] Run local tests and workflow/deployment-contract checks.
- [x] Update plan to `Ready for Validation`.
- [ ] Invoke `azure-validate` (next action).

### Phase 3: Validation

- [x] Azure authentication and user RBAC verified.
- [x] Exact source commit and worktree state verified.
- [ ] Dedicated GitHub Actions secret is present without being read/displayed.
- [ ] Durable Executive Desk receipt backend is verified.
- [ ] Front Door/WAF evidence or approved controlled-ingress exception is
      recorded.
- [ ] Validation proof recorded below.

All validation checks pass:

- [ ] 1. Core AZCLI validation: CLI availability, authenticated account,
      selected subscription, and workflow-deployment identity access.
- [x] 2. Docker build validation for the exact activation candidate.
- [ ] 3. Azure policy/RBAC validation for secret and Container App updates.
- [x] 4. Deployment workflow YAML and executable contract validation.
- [ ] 5. Dedicated secret presence and exact secret-reference binding validation.
- [ ] 6. Durable receipt backend, auth, HTTPS, scope, and allowed-origin
      validation.
- [ ] 7. Front Door/WAF or approved controlled-ingress exception validation.

### Phase 4: Controlled Deployment

- [ ] Deploy Sentinel exact-SHA revision.
- [ ] Verify health, exact image, narrow scope behavior, and receipt lookup.
- [ ] Deploy Executive Desk exact-SHA revision.
- [ ] Verify auth, fixed connector mode, exact host, and durable receipts.
- [ ] Run one approved hosted diagnosis canary.
- [ ] Verify remote and local receipts.
- [ ] Record rollback decision and update status.

## 8. Validation Proof

| Check | Command Run | Result | Timestamp |
|-------|-------------|--------|-----------|
| Connector types | `npm run check:executive-desk:types` | ✅ Pass | 2026-11-24 |
| API connector tests | `npm run check:executive-desk:api` | ✅ 70 pass | 2026-11-24 |
| Full suite | `npm test` | ✅ 151 pass, 7 pending | 2026-11-24 |
| Connector auth | `npm run check:executive-desk-connector-auth` | ✅ Pass | 2026-11-24 |
| Deployment gate | `npm run check:deployment-gate` | ✅ 13 pass | 2026-11-24 |
| Workflow YAML | system Ruby YAML parse | ✅ Pass | 2026-11-24 |
| Container build | `docker build --tag sentinel-activation:test .` | ✅ Pass; image digest `7111eb724b4bc98148bcf708bd2fa33d23b2f29c5a18460939d4fd6c8a8db82b` | 2026-11-24 |
| Worktree source state | commit `aab74da` on `agents/can-we-program-a-faceplate-to-your-specification` | ✅ activation-only candidate pushed | 2026-11-24 |
| Azure user RBAC | `az role assignment list --all --include-groups` | ✅ Owner at subscription scope | 2026-11-24 |
| Exact secret bindings | pending controlled workflow validation | not run | pending |
| Hosted canary | pending separate approval | not run | pending |
| Sentinel target | `az containerapp list/show` | ✅ `ca-nc-dev-sentinel` Healthy/Provisioned/100% | 2026-11-24 |
| Current Sentinel revision | `az containerapp revision show` | ⚠️ live revision is `openai-read-20261125-2`; deployment must replace it with exact-SHA revision | 2026-11-24 |
| Executive Desk target | `az containerapp list --resource-group rg-nc-dev-sentinel` | ❌ no Executive Desk Container App found | 2026-11-24 |
| Dedicated workflow secret | GitHub secret inventory unavailable in session | ❌ Not independently verified | 2026-11-24 |

**Validated by:** pending `azure-validate`

## 9. Rollback

- Do not alter existing traffic until the new exact revision is healthy.
- If Sentinel narrow-scope deployment fails, restore the prior exact revision
  and leave the connector disabled.
- If Executive Desk fails, set `SENTINEL_AI_SCAN_MODE=local_synthesis` or
  restore the prior revision.
- Revoke the dedicated connector secret without changing the existing Sentinel
  API key.
- Preserve audit and receipt records.

## 10. Required Human Steps

1. Approve this plan.
2. Provision `SENTINEL_EXECUTIVE_DESK_CONNECTOR_API_KEY` as a GitHub Actions
   repository/environment secret without exposing it here.
3. Choose the connector expiry timestamp before deployment.
4. Approve the exact Sentinel and Executive Desk deployment runs.
5. Approve the one canary `runId` and receipt-backed execution.

## 11. Next Step

Current phase: planning and approval. No secret, Azure resource, workflow run,
deployment, or canary has been changed or executed.

The user explicitly withheld provisioning, secret modification, workflow
dispatch, deployment, and spending authorization. The proposed
`ca-executive-desk-dev` name remains preparation-only and no resource was
created.

## Validation stop

`azure-validate` did not pass. The code/build/workflow preparation is valid,
but deployment validation is blocked because:

1. The GitHub workflow service-principal RBAC remains unverified.
2. The Executive Desk Container App target does not yet exist in the selected
   resource group.
3. The dedicated GitHub Actions secret is not independently verified.
4. Durable Executive Desk PostgreSQL binding and current Front Door/WAF
   evidence have not been captured for this exact activation.
5. The Executive Desk target itself and
   `EXECUTIVE_DESK_CONTAINER_APP_NAME` remain unverified by the user.
6. No new Container App provisioning or additional spending is authorized.

The plan must remain non-validated. Do not invoke deployment until these live
gates pass.

## Role Assignment Verification

- Status: Static review complete; live user role verified, workflow role not
  verified.
- Infrastructure changed: none.
- Managed identity/RBAC relationships changed: none.
- Existing GitHub deployment identity must update the two Container Apps, set
  app secrets, and push/pull exact ACR images.
- Existing application dependencies must retain PostgreSQL data access through
  the established secret/connection path.
- Live signed-in identity is verified as subscription Owner.
- The GitHub workflow service-principal identity remains unverified because
  the workflow credentials and exact Container App target are not available in
  the current session.
