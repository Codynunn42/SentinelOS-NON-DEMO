# EX-ARG-001 Work Order 04 — finding resolution matrix

**Prepared:** 2026-11-28
**Scope:** Documentation-only correction of Work Order 03 findings
**Execution readiness:** 0/10
**Reviewer:** PENDING — Awaiting MatchBest response

## Revised document digests

| Document | Revised SHA-256 | Status |
|---|---|---|
| `sprint2/RECOVERY_PROTOCOL_DRAFT_v0.1.md` | `02912b54c1ff0f4916ae0af46e20c472dc8cdda0223d6248ec23d504eec5d842` | Revised |
| `sprint2/PROTOCOL_READINESS_TRACKER.md` | `ee972f414c99c0183ac4b1dac5fbf785400ae86df65e7cd936182c43476a4bb0` | Revised |
| `sprint3/CRUX_EAGLE_FACILITY_FIT_WORKSHEET.md` | `fe91b1300c96186b1a57b2ca3d041cfab6829f2f40921575d8267621ad70d90c` | Revised |
| `sprint3/POLARIS_RESOURCE_ESTIMATE_WORKSHEET.md` | `931a3e90ba382bd75eb2aff35c631d05be636201d441222a581380ad1e3a0937` | Revised |

The complete four-file manifest is retained in `DOCUMENT_SHA256SUMS`.

## Finding-by-finding resolution

| Finding | Disposition | Resolution |
|---|---|---|
| Q-01 Identity versus acceptance | Resolved in documentation | Nov 22 source, executable, and input hashes are now labeled `IDENTITY VERIFIED / REFERENCE ACCEPTANCE PENDING`; future binary acceptance remains separate. |
| Q-02 Historical versus future layout | Resolved in documentation | 1 rank, 1 thread, CPU 0, and 600-second timeout are labeled historical candidate values; future layout freeze remains missing. |
| Q-03 Historical checkpoints versus cadence approval | Resolved in documentation | Restart artifacts at steps 50/100 are labeled historical references; checkpoint cadence and PBS/Eagle behavior remain unapproved. |
| Q-04 D4 interpretation and evidence separation | Resolved in documentation | Protocol explicitly keeps Nov 22 and D4 separate and states D4's lower value is reporting-convention sensitivity, not improved dynamics. |
| Q-05 Execution readiness score | Confirmed 0/10 | Manifest identities are verified, but no gate is accepted as an execution prerequisite. |
| Q-06 Recovery cases | Confirmed | ARG-R01 through ARG-R05 remain fully NOT RUN with expected outcome, evidence, and HOLD criteria. |
| Q-07 Crux/Eagle separation and provisional estimate | Resolved / retained with conditions | 40 CPU node-hours and 25 GiB remain provisional, attributable, and explicitly non-transferable to Polaris. |
| Q-08 Polaris calculator | Resolved in documentation | Formula now includes node count, identifies all time/resource inputs as unknown, and requires source/date/owner qualification for entered values. |

## Supported evidence versus pending acceptance

The revisions retain these as verified historical identities:

- Nov 22 source commit `c7ae612a9497437412cb787b78769570f48653dd`;
- Nov 22 executable SHA-256
  `74b22e2fc3bf5da5e08f6d27ff04d76e3b0c093db31248e647a25d63a0d85b39`;
- Nov 22 input SHA-256
  `e9f49494eb5c3d6d5e9cdddd56f97a14ce4836df445906107cc75d22e79c0bb5`;
- Nov 22 1-rank/1-thread/CPU-0/600-second historical layout;
- Nov 22 restart artifacts at steps 50 and 100;
- D4 archive and per-trial manifest integrity.

None establishes scientific acceptance, future cadence/layout/tolerance
approval, or execution authorization.

## Remaining blockers

1. Independent human reviewer: PENDING — Awaiting MatchBest response.
2. Signed scientific verdict on the reference fixture, D4 energy convention,
   sampling cadence, tolerance sufficiency, and repetition count.
3. Nov 20 D4 narrative report provenance link or accepted gap disposition.
4. Approved future MPI/thread layout, checkpoint cadence, and scientific/state/
   timing tolerances.
5. Named execution owner, approver, scope, run identity, and authorization
   record.
6. Reviewer retrieval confirmation for PR #92.
7. ALCF/Crux/Eagle and Polaris facility guidance where facility-specific claims
   are proposed.

## Documentation-only retention proposal

Retain the four revised documents, `DOCUMENT_SHA256SUMS`, and this resolution
matrix as **PREPARATION / NOT ACCEPTED / NOT AUTHORIZED**.

Retention authorization requested: executive documentation review only. Do not
commit, push, merge, deploy, execute, contact ALCF, submit, spend, or infer
governance transition from this retained preparation set.

Proposed disposition: **RETAIN FOR EXECUTIVE DOCUMENT REVIEW — SCIENTIFIC AND
FACILITY ACCEPTANCE PENDING**.
