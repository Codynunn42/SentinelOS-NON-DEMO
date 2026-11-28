# EX-ARG-001 Work Order 03 — quality and evidence review

**Review date:** 2026-11-28
**Scope:** Four Sprint 2/Sprint 3 preparation documents
**Method:** Read-only consistency review against the retained Sprint 1 manifest
and verified Nov 22/D4 archives
**Disposition:** Documentation corrections recommended; no scientific acceptance
or execution authorization

## Reviewed documents

| Document | SHA-256 | Result |
|---|---|---|
| `sprint2/RECOVERY_PROTOCOL_DRAFT_v0.1.md` | `14913411d58187e611523f31710538560e82708c800c16df09ecb6a014edf8c8` | REVISION RECOMMENDED |
| `sprint2/PROTOCOL_READINESS_TRACKER.md` | `cd1436fb48d30fe303b5a6435b89a1df607596bf048bb2acc62f00d24c01c2d6` | REVISION RECOMMENDED |
| `sprint3/CRUX_EAGLE_FACILITY_FIT_WORKSHEET.md` | `4e436667f430ebdfd8b6f1e2d2ed48d78766aeb08378afc3665f9772c657e846` | ACCEPT FOR PREPARATION WITH CONDITIONS |
| `sprint3/POLARIS_RESOURCE_ESTIMATE_WORKSHEET.md` | `4483ba41e140588ab691412342e750193b793e36b2b8ae083eb8f9c5f80a89aa` | REVISION RECOMMENDED |

## Findings

### Q-01 — Verified identity is conflated with unapproved acceptance — Major

The readiness tracker labels the pinned LAMMPS source/executable and frozen input
as only “Pending verification.” The Nov 22 archive already supports verified
identity values:

- source commit: `c7ae612a9497437412cb787b78769570f48653dd`;
- executable SHA-256:
  `74b22e2fc3bf5da5e08f6d27ff04d76e3b0c093db31248e647a25d63a0d85b39`;
- input SHA-256:
  `e9f49494eb5c3d6d5e9cdddd56f97a14ce4836df445906107cc75d22e79c0bb5`;
- manifest SHA-256:
  `db221523fb736558d24c5af06ade2fe05cd9e1c3b4dbc0bf440afd5b929a2bd1`.

Recommended wording: **IDENTITY VERIFIED / REFERENCE ACCEPTANCE PENDING**.

### Q-02 — Candidate layout is retained but not a frozen future layout — Major

The Nov 22 run supports 1 MPI rank, 1 thread, CPU 0, and a 600-second timeout.
That is retained evidence for the local reference, not approval of the future
two-node or checkpoint-recovery layout. Record it as a candidate baseline and
require a separate layout freeze.

### Q-03 — Checkpoint evidence exists, but cadence approval does not — Major

The Nov 22 archive retains restart files at steps 50 and 100. This supports a
historical checkpoint schedule reference. It does not establish the approved
cadence, synchronization contract, PBS/Eagle behavior, or recovery policy for
ARG-R02 through ARG-R05.

### Q-04 — D4 is described consistently, but must not become the reference by
default — Minor

The four documents correctly avoid combining Crux/Eagle and Polaris estimates.
The reviewer packet must continue to state that D4 changed the reported energy
convention while D1/D4 final states and non-energy thermo matched. The lower
reported value is not evidence of improved physical dynamics.

### Q-05 — Execution readiness score remains 0/10 — Confirmed

Evidence supports several fields, but none of the ten gates are complete enough
to authorize execution:

- scientific reference acceptance remains absent;
- future execution layout/cadence/tolerances are not approved;
- execution owner and human approval are unassigned;
- protocol and invalid-run criteria are drafts, not accepted findings;
- evidence destination/reviewer retrieval is not independently confirmed.

The correct outcome is not to increase an execution-readiness score merely
because historical identities or hashes are verified.

### Q-06 — Recovery cases preserve the required boundaries — Pass

ARG-R01 through ARG-R05 are complete as preparation placeholders:

- all are marked NOT RUN;
- expected outcomes and evidence requirements are explicit;
- invalid-run/HOLD conditions are present;
- R-02 distinguishes unverified from verified checkpoint fallback;
- R-03 requires one attributable continuation;
- R-05 requires HOLD when execution state is uncertain.

No observed result or authorization is implied.

### Q-07 — Crux/Eagle worksheet is bounded and separable — Pass with conditions

The provisional 40 CPU node-hours and 25 GiB Eagle storage are clearly marked
provisional and not approved. The worksheet correctly distinguishes local
results from facility-dependent scheduler/shared-storage questions.

Condition: the estimate remains dependent on Sprint 1 review, local case
results, and facility guidance; it must not appear as a measured requirement.

### Q-08 — Polaris formula needs a reviewable calculator definition — Major

The current worksheet states a one-node scope but does not explicitly multiply
by node count. Although node count is currently 1, the formula should say:

`trial node-hours = node count × trial count × minutes per trial ÷ 60`

It should also define whether build/setup and calibration values are already
node-hours and require an attribution source/date for every entered value.

## Readiness fields supported by existing verified evidence

| Protocol field | Evidence-supported candidate | Acceptance state |
|---|---|---|
| Source commit | `c7ae612a9497437412cb787b78769570f48653dd` | Identity verified; reference selection pending |
| Executable hash | `74b22e2fc…d85b39` | Identity verified; exact future binary pending |
| Nov 22 input hash | `e9f49494…d75d22e79c0bb5` | Identity verified; convention acceptance pending |
| Protocol manifest hash | `db221523…2bd1` | Identity verified; future protocol not accepted |
| Nov 22 historical layout | 1 rank, 1 thread, CPU 0, 600-second timeout | Historical evidence only |
| Nov 22 checkpoint artifacts | steps 50 and 100 | Historical schedule reference only |
| Thermo repeatability rule | 11 rows, `1e-10` absolute/relative | Reported local structural pass; scientific sufficiency pending |
| D4 candidate input hash | `2193b8c75…79d4` | Identity verified; convention review pending |
| D4/archive manifests | outer, kit, and 15/15 trial manifests | Integrity verified |
| D1/D4 state comparison | zero position/velocity difference, 3/3 non-energy match | Verified comparison; scientific interpretation pending |

None of these supported fields authorizes a run.

## Remaining blockers

1. Independent reviewer appointment: PENDING — Awaiting MatchBest response.
2. Signed criterion-level scientific verdict for reference and D4 convention.
3. Approved future tolerances, checkpoint cadence, and layout.
4. Named local execution owner, approver, scope, and authorization record.
5. Nov 20 narrative-report provenance link or accepted gap disposition.
6. Facility-specific guidance for Crux/Eagle and Polaris.
7. Reviewer retrieval confirmation for PR #92.

## Documentation-only retention proposal

Retain the four reviewed documents and this report as a versioned preparation
set:

- do not alter the original scientific archives;
- retain the four document digests in `DOCUMENT_SHA256SUMS`;
- classify the set as `PREPARATION / NOT ACCEPTED`;
- do not merge, deploy, or publish acceptance language from this review;
- accept the retention set for executive review only after proposed wording
  corrections are applied in a new revision;
- keep MatchBest candidate status pending without qualification or acceptance;
- preserve Crux/Eagle and Polaris worksheets as separate records.

Proposed disposition: **RETAIN FOR EXECUTIVE DOCUMENT REVIEW — REVISE BEFORE
SCIENTIFIC/FACILITY REVIEW**.
